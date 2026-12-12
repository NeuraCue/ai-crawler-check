// One GET to a site, with what reading a stranger's server needs: a size cap, a timeout over the
// whole read, and redirects followed one hop at a time (http and https only, at most 3).

import { request as httpRequest, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";

const MAX_REDIRECTS = 3;
export const DEFAULT_TIMEOUT_MS = 8000;
// Google reads the first 500 KiB of a robots.txt and ignores the rest; an llms.txt past that is
// already far bigger than the format intends.
export const FILE_MAX_BYTES = 500 * 1024;
// The home-page fetch reads a status, not the page: a small cap, so a big page costs little.
export const PAGE_MAX_BYTES = 16 * 1024;

export type FetchResult =
  | { kind: "ok"; status: number; text: string; truncated: boolean; finalUrl: string }
  | { kind: "http-error"; status: number; finalUrl: string }
  | { kind: "unreachable"; reason: string };

export interface FetchOptions {
  userAgent: string;
  accept: string;
  maxBytes: number;
  timeoutMs: number;
}

function once(url: URL, options: FetchOptions): Promise<{ res: IncomingMessage; body: string; truncated: boolean }> {
  const { maxBytes } = options;
  return new Promise((resolve, reject) => {
    const send = url.protocol === "https:" ? httpsRequest : httpRequest;
    const req = send(url, { method: "GET", headers: { "User-Agent": options.userAgent, Accept: options.accept } }, (res) => {
      const chunks: Buffer[] = [];
      let size = 0;
      let truncated = false;
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve({ res, body: Buffer.concat(chunks).toString("utf8"), truncated });
      };
      res.on("data", (chunk: Buffer) => {
        if (truncated) return;
        size += chunk.length;
        if (size > maxBytes) {
          chunks.push(chunk.subarray(0, chunk.length - (size - maxBytes)));
          truncated = true;
          res.destroy();
          finish();
          return;
        }
        chunks.push(chunk);
      });
      res.on("end", finish);
      res.on("close", finish);
      res.on("error", (err) => {
        if (!truncated) reject(err);
      });
    });
    const timer = setTimeout(() => req.destroy(new Error("timed out")), options.timeoutMs);
    req.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    req.end();
  });
}

function unreachableReason(err: unknown): string {
  const code = (err as NodeJS.ErrnoException).code;
  if (err instanceof Error && err.message === "timed out") return "timed out";
  if (code === "ENOTFOUND") return "domain not found";
  if (code === "ECONNREFUSED") return "connection refused";
  if (code === "ECONNRESET") return "connection reset";
  if (typeof code === "string" && (code.startsWith("ERR_TLS") || code.includes("CERT"))) return "TLS certificate error";
  return "couldn't connect";
}

export async function fetchUrl(start: URL, options: FetchOptions): Promise<FetchResult> {
  let url = start;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    let response;
    try {
      response = await once(url, options);
    } catch (err) {
      return { kind: "unreachable", reason: unreachableReason(err) };
    }
    const { res, body, truncated } = response;
    const status = res.statusCode ?? 0;
    if (status >= 300 && status < 400 && res.headers.location) {
      let next: URL;
      try {
        next = new URL(res.headers.location, url);
      } catch {
        return { kind: "unreachable", reason: "redirects to an invalid address" };
      }
      if (next.protocol !== "https:" && next.protocol !== "http:") return { kind: "unreachable", reason: "redirects to a non-web address" };
      url = next;
      continue;
    }
    if (status >= 200 && status < 300) return { kind: "ok", status, text: body, truncated, finalUrl: url.toString() };
    return { kind: "http-error", status, finalUrl: url.toString() };
  }
  return { kind: "unreachable", reason: "too many redirects" };
}

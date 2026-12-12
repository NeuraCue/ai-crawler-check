import { afterEach, describe, expect, it } from "vitest";
import { fetchUrl } from "../src/fetch.js";
import { serve, text } from "./server.js";

const options = { userAgent: "test", accept: "*/*", maxBytes: 1024, timeoutMs: 2000 };
let close: (() => Promise<void>) | null = null;
afterEach(async () => {
  await close?.();
  close = null;
});

describe("fetchUrl", () => {
  it("reads a 2xx body and reports an HTTP error as such", async () => {
    const site = await serve((req, res) => (req.url === "/robots.txt" ? text(res, 200, "User-agent: *") : text(res, 404, "nope")));
    close = site.close;
    expect(await fetchUrl(new URL("/robots.txt", site.origin), options)).toMatchObject({ kind: "ok", status: 200, text: "User-agent: *", truncated: false });
    expect(await fetchUrl(new URL("/llms.txt", site.origin), options)).toMatchObject({ kind: "http-error", status: 404 });
  });

  it("follows up to 3 redirects, then gives up", async () => {
    const site = await serve((req, res) => {
      const n = Number(req.url?.slice(1) || "0");
      if (req.url === "/loop") return void res.writeHead(302, { Location: "/loop" }).end();
      if (n < 3) return void res.writeHead(301, { Location: `/${n + 1}` }).end();
      text(res, 200, "made it");
    });
    close = site.close;
    expect(await fetchUrl(new URL("/0", site.origin), options)).toMatchObject({ kind: "ok", text: "made it", finalUrl: `${site.origin.origin}/3` });
    expect(await fetchUrl(new URL("/loop", site.origin), options)).toEqual({ kind: "unreachable", reason: "too many redirects" });
  });

  it("refuses a redirect to anything but http or https", async () => {
    const site = await serve((_req, res) => void res.writeHead(302, { Location: "ftp://example.com/robots.txt" }).end());
    close = site.close;
    expect(await fetchUrl(site.origin, options)).toEqual({ kind: "unreachable", reason: "redirects to a non-web address" });
  });

  it("stops reading at the size cap", async () => {
    const site = await serve((_req, res) => text(res, 200, "x".repeat(5000)));
    close = site.close;
    const result = await fetchUrl(site.origin, options);
    expect(result).toMatchObject({ kind: "ok", truncated: true });
    expect(result.kind === "ok" && result.text.length).toBe(1024);
  });

  it("times out a server that never answers", async () => {
    const site = await serve(() => {});
    close = site.close;
    expect(await fetchUrl(site.origin, { ...options, timeoutMs: 200 })).toEqual({ kind: "unreachable", reason: "timed out" });
  });

  it("says when nothing is listening", async () => {
    const site = await serve(() => {});
    const origin = site.origin;
    await site.close();
    expect(await fetchUrl(origin, options)).toEqual({ kind: "unreachable", reason: "connection refused" });
  });
});

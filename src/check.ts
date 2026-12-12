// The whole check for one site: its robots.txt read per AI crawler, its llms.txt, and its home page
// fetched once as a browser and once as each crawler. Then which crawlers count as failures, for a
// CLI exit code or a failed CI job.

import {
  AI_CRAWLERS,
  BROWSER_USER_AGENT,
  crawlerAccess,
  liveAccess,
  looksLikeHtml,
  parseRobotsTxt,
  summarizeLlmsTxt,
  type CrawlerAccess,
  type CrawlerRole,
  type LiveAccess,
  type PageFetchOutcome,
} from "./crawlers.js";
import { DEFAULT_TIMEOUT_MS, fetchUrl, FILE_MAX_BYTES, PAGE_MAX_BYTES, type FetchResult } from "./fetch.js";
import { USER_AGENT } from "./version.js";

export type RobotsState =
  | { kind: "parsed"; sitemaps: number; truncated: boolean }
  // RFC 9309 §2.3.1.3: a 4xx means no restrictions.
  | { kind: "missing"; status: number }
  // A web page where the file should be: no rules a crawler can read.
  | { kind: "html" }
  // RFC 9309 §2.3.1.4: a 5xx or unreachable robots.txt means crawlers assume everything is disallowed.
  | { kind: "error"; detail: string };

export type LlmsState =
  | { kind: "found"; hasTitle: boolean; linkCount: number; bytes: number }
  | { kind: "missing"; status: number }
  | { kind: "html" }
  | { kind: "error"; detail: string };

export interface CrawlerResult {
  token: string;
  vendor: string;
  role: CrawlerRole;
  // Null when robots.txt couldn't be read: crawlers then treat the whole site as disallowed.
  robots: CrawlerAccess | null;
  // Null with the live check off, or for a robots.txt-only token with no crawler of its own.
  live: { outcome: PageFetchOutcome; access: LiveAccess } | null;
}

export interface CheckReport {
  site: string;
  robots: RobotsState;
  llms: LlmsState;
  // The home page fetched as an ordinary browser, the baseline each crawler's fetch is read against.
  browser: PageFetchOutcome | null;
  crawlers: CrawlerResult[];
}

export interface CheckOptions {
  live?: boolean;
  timeoutMs?: number;
}

// What someone types — "example.com", "https://www.example.com/about", "http://localhost:3000" — as
// the origin to check, or null if it isn't one. No scheme means https.
export function parseTarget(input: string): URL | null {
  let value = input.trim();
  if (!value) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) value = `https://${value}`;
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (url.username || url.password || !url.hostname) return null;
    return new URL(url.origin);
  } catch {
    return null;
  }
}

function pageOutcome(result: FetchResult): PageFetchOutcome {
  if (result.kind === "ok") return { kind: "reached", status: result.status };
  if (result.kind === "http-error") return { kind: "refused", status: result.status };
  return { kind: "unreachable", reason: result.reason };
}

export class UnreachableSiteError extends Error {
  constructor(site: string, reason: string) {
    super(`Couldn't reach ${site}: ${reason}.`);
    this.name = "UnreachableSiteError";
  }
}

export async function checkSite(origin: URL, { live = true, timeoutMs = DEFAULT_TIMEOUT_MS }: CheckOptions = {}): Promise<CheckReport> {
  const file = (path: string) =>
    fetchUrl(new URL(path, origin), { userAgent: USER_AGENT, accept: "text/plain, */*;q=0.5", maxBytes: FILE_MAX_BYTES, timeoutMs });
  const page = (userAgent: string) =>
    fetchUrl(new URL("/", origin), { userAgent, accept: "text/html,application/xhtml+xml,*/*;q=0.8", maxBytes: PAGE_MAX_BYTES, timeoutMs });

  const fetchable = live ? AI_CRAWLERS.filter((c) => c.userAgent !== null) : [];
  const [robotsFile, llmsFile, browserPage, ...crawlerPages] = await Promise.all([
    file("/robots.txt"),
    file("/llms.txt"),
    live ? page(BROWSER_USER_AGENT) : Promise.resolve(null),
    ...fetchable.map((c) => page(c.userAgent!)),
  ]);

  const site = origin.host;
  if (robotsFile.kind === "unreachable" && llmsFile.kind === "unreachable") throw new UnreachableSiteError(site, robotsFile.reason);

  let robots: RobotsState;
  let parsed = parseRobotsTxt("");
  if (robotsFile.kind === "ok") {
    if (looksLikeHtml(robotsFile.text)) {
      robots = { kind: "html" };
    } else {
      parsed = parseRobotsTxt(robotsFile.text);
      robots = { kind: "parsed", sitemaps: parsed.sitemaps.length, truncated: robotsFile.truncated };
    }
  } else if (robotsFile.kind === "http-error" && robotsFile.status >= 400 && robotsFile.status < 500) {
    robots = { kind: "missing", status: robotsFile.status };
  } else {
    robots = { kind: "error", detail: robotsFile.kind === "http-error" ? `HTTP ${robotsFile.status}` : robotsFile.reason };
  }

  let llms: LlmsState;
  if (llmsFile.kind === "ok") {
    llms = looksLikeHtml(llmsFile.text) ? { kind: "html" } : { kind: "found", ...summarizeLlmsTxt(llmsFile.text), bytes: Buffer.byteLength(llmsFile.text) };
  } else if (llmsFile.kind === "http-error") {
    llms = llmsFile.status >= 400 && llmsFile.status < 500 ? { kind: "missing", status: llmsFile.status } : { kind: "error", detail: `HTTP ${llmsFile.status}` };
  } else {
    llms = { kind: "error", detail: llmsFile.reason };
  }

  const browser = browserPage ? pageOutcome(browserPage) : null;
  const crawlers = AI_CRAWLERS.map((c): CrawlerResult => {
    const i = fetchable.indexOf(c);
    const outcome = i === -1 ? null : pageOutcome(crawlerPages[i]);
    return {
      token: c.token,
      vendor: c.vendor,
      role: c.role,
      robots: robots.kind === "error" ? null : crawlerAccess(parsed, c.token),
      live: outcome && browser ? { outcome, access: liveAccess(outcome, browser) } : null,
    };
  });

  return { site, robots, llms, browser, crawlers };
}

// Which crawlers to fail on: none, the search crawlers (the default — they put pages into AI
// answers), every crawler, or a list of tokens.
export type FailOn = { kind: "none" } | { kind: "role"; roles: CrawlerRole[] } | { kind: "all" } | { kind: "tokens"; tokens: string[] };

export function parseFailOn(value: string): FailOn | null {
  const v = value.trim();
  if (v === "" || v === "search") return { kind: "role", roles: ["search"] };
  if (v === "none") return { kind: "none" };
  if (v === "all") return { kind: "all" };
  const tokens = v.split(",").map((t) => t.trim()).filter(Boolean);
  const known = new Map(AI_CRAWLERS.map((c) => [c.token.toLowerCase(), c.token]));
  const resolved = tokens.map((t) => known.get(t.toLowerCase()));
  if (resolved.length === 0 || resolved.some((t) => t === undefined)) return null;
  return { kind: "tokens", tokens: resolved as string[] };
}

function watched(crawler: CrawlerResult, failOn: FailOn): boolean {
  if (failOn.kind === "none") return false;
  if (failOn.kind === "all") return true;
  if (failOn.kind === "role") return failOn.roles.includes(crawler.role);
  return failOn.tokens.includes(crawler.token);
}

export interface Failure {
  token: string;
  why: string;
}

// A watched crawler fails when robots.txt blocks its home page, or can't be read at all. A live
// "blocked" fails only when asked: it may be bot protection turning away a request that names a
// crawler from an address that isn't the vendor's, which the real crawler wouldn't meet.
export function failures(report: CheckReport, failOn: FailOn, { live = false }: { live?: boolean } = {}): Failure[] {
  const out: Failure[] = [];
  for (const c of report.crawlers) {
    if (!watched(c, failOn)) continue;
    if (report.robots.kind === "error") out.push({ token: c.token, why: `robots.txt couldn't be read (${report.robots.detail}), so crawlers treat the site as disallowed` });
    else if (c.robots === "blocked") out.push({ token: c.token, why: "robots.txt blocks the home page" });
    else if (live && c.live?.access === "blocked") out.push({ token: c.token, why: "the home page refused its user agent but let a browser in" });
  }
  return out;
}

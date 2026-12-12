import { afterEach, describe, expect, it } from "vitest";
import { checkSite, failures, parseFailOn, parseTarget, UnreachableSiteError } from "../src/check.js";
import { serve, text, type Handler } from "./server.js";

let close: (() => Promise<void>) | null = null;
afterEach(async () => {
  await close?.();
  close = null;
});

async function site(handler: Handler) {
  const s = await serve(handler);
  close = s.close;
  return s.origin;
}

// robots.txt blocks GPTBot (training) and PerplexityBot (search); a firewall refuses ClaudeBot's user agent.
const handler: Handler = (req, res) => {
  if (req.url === "/robots.txt") return text(res, 200, "User-agent: *\nAllow: /\n\nUser-agent: GPTBot\nUser-agent: PerplexityBot\nDisallow: /\n\nSitemap: /sitemap.xml\n");
  if (req.url === "/llms.txt") return text(res, 200, "# Example\n\n- [Docs](https://example.com/docs)\n");
  if (String(req.headers["user-agent"]).includes("ClaudeBot")) return text(res, 403, "no bots");
  text(res, 200, "<!doctype html><title>Home</title>", "text/html");
};

describe("checkSite", () => {
  it("reads robots.txt per crawler, llms.txt, and each crawler's live fetch", async () => {
    const report = await checkSite(await site(handler));
    expect(report.robots).toEqual({ kind: "parsed", sitemaps: 1, truncated: false });
    expect(report.llms).toEqual({ kind: "found", hasTitle: true, linkCount: 1, bytes: 46 });
    const by = Object.fromEntries(report.crawlers.map((c) => [c.token, c]));
    expect(by.GPTBot.robots).toBe("blocked");
    expect(by.PerplexityBot.robots).toBe("blocked");
    expect(by["OAI-SearchBot"].robots).toBe("allowed");
    expect(by.ClaudeBot.live?.access).toBe("blocked");
    expect(by["OAI-SearchBot"].live?.access).toBe("open");
    // A robots.txt control with no crawler of its own isn't fetched.
    expect(by["Google-Extended"].live).toBeNull();
  });

  it("skips the home-page fetches with live off", async () => {
    const report = await checkSite(await site(handler), { live: false });
    expect(report.browser).toBeNull();
    expect(report.crawlers.every((c) => c.live === null)).toBe(true);
  });

  it("reads a missing robots.txt as no rules, and a 5xx one as everything disallowed", async () => {
    const missing = await checkSite(await site((_req, res) => text(res, 404, "")), { live: false });
    expect(missing.robots).toEqual({ kind: "missing", status: 404 });
    expect(missing.crawlers.every((c) => c.robots === "no-rules")).toBe(true);
    await close?.();
    const broken = await checkSite(await site((_req, res) => text(res, 503, "")), { live: false });
    expect(broken.robots).toEqual({ kind: "error", detail: "HTTP 503" });
    expect(broken.crawlers.every((c) => c.robots === null)).toBe(true);
    expect(failures(broken, parseFailOn("search")!).map((f) => f.token)).toContain("OAI-SearchBot");
  });

  it("treats a web page served as robots.txt as no rules", async () => {
    const report = await checkSite(await site((_req, res) => text(res, 200, "<!DOCTYPE html><html>", "text/html")), { live: false });
    expect(report.robots).toEqual({ kind: "html" });
    expect(report.llms).toEqual({ kind: "html" });
  });

  it("throws for a site it can't reach at all", async () => {
    const s = await serve(() => {});
    const origin = s.origin;
    await s.close();
    await expect(checkSite(origin, { live: false })).rejects.toBeInstanceOf(UnreachableSiteError);
  });
});

describe("failures", () => {
  it("fails search crawlers by default, any with all, the named ones with a list, and none with none", async () => {
    const report = await checkSite(await site(handler));
    const tokens = (failOn: string, live = false) => failures(report, parseFailOn(failOn)!, { live }).map((f) => f.token);
    expect(tokens("search")).toEqual(["PerplexityBot"]);
    expect(tokens("all")).toEqual(["GPTBot", "PerplexityBot"]);
    expect(tokens("gptbot")).toEqual(["GPTBot"]);
    expect(tokens("none")).toEqual([]);
    // A live refusal fails only when asked, and only for a watched crawler.
    expect(tokens("all", true)).toEqual(["GPTBot", "ClaudeBot", "PerplexityBot"]);
    expect(tokens("search", true)).toEqual(["PerplexityBot"]);
  });
});

describe("parseFailOn", () => {
  it("refuses an unknown crawler token", () => {
    expect(parseFailOn("GPTBot,NotABot")).toBeNull();
  });
});

describe("parseTarget", () => {
  it("takes a bare domain, a URL or a local address, as its origin", () => {
    expect(parseTarget("example.com")?.href).toBe("https://example.com/");
    expect(parseTarget("https://www.example.com/about?x=1")?.href).toBe("https://www.example.com/");
    expect(parseTarget("http://localhost:3000/x")?.href).toBe("http://localhost:3000/");
  });

  it("refuses anything that isn't a web address", () => {
    for (const bad of ["", "ftp://example.com", "https://user:pw@example.com", "http://"]) expect(parseTarget(bad), bad).toBeNull();
  });
});

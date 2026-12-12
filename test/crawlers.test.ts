import { describe, expect, it } from "vitest";
import { crawlerAccess, isPathAllowed, liveAccess, looksLikeHtml, parseRobotsTxt, summarizeLlmsTxt } from "../src/crawlers.js";

describe("parseRobotsTxt + crawlerAccess", () => {
  it("applies a crawler's own group over the * group", () => {
    const robots = parseRobotsTxt("User-agent: *\nAllow: /\n\nUser-agent: GPTBot\nDisallow: /\n");
    expect(crawlerAccess(robots, "GPTBot")).toBe("blocked");
    expect(crawlerAccess(robots, "OAI-SearchBot")).toBe("allowed");
  });

  it("matches tokens case-insensitively and ignores a version suffix", () => {
    const robots = parseRobotsTxt("user-agent: claudebot/1.0\ndisallow: /");
    expect(crawlerAccess(robots, "ClaudeBot")).toBe("blocked");
  });

  it("shares rules across consecutive user-agent lines", () => {
    const robots = parseRobotsTxt("User-agent: GPTBot\nUser-agent: ClaudeBot\nDisallow: /\n");
    expect(crawlerAccess(robots, "GPTBot")).toBe("blocked");
    expect(crawlerAccess(robots, "ClaudeBot")).toBe("blocked");
    expect(crawlerAccess(robots, "PerplexityBot")).toBe("no-rules");
  });

  it("starts a new group when a user-agent line follows a rule", () => {
    const robots = parseRobotsTxt("User-agent: GPTBot\nDisallow: /\nUser-agent: ClaudeBot\nAllow: /\n");
    expect(crawlerAccess(robots, "ClaudeBot")).toBe("allowed");
  });

  it("merges every group that names the same crawler", () => {
    const robots = parseRobotsTxt("User-agent: Googlebot\nDisallow: /private\n\nUser-agent: Googlebot\nDisallow: /tmp\n");
    expect(crawlerAccess(robots, "Googlebot")).toBe("partial");
  });

  it("reads an empty disallow as allow-all and ignores comments", () => {
    const robots = parseRobotsTxt("# hello\nUser-agent: * # everyone\nDisallow:\n");
    expect(crawlerAccess(robots, "Bingbot")).toBe("allowed");
  });

  it("calls a home-page-allowed crawler with some disallowed paths partial", () => {
    const robots = parseRobotsTxt("User-agent: *\nDisallow: /admin\n");
    expect(crawlerAccess(robots, "PerplexityBot")).toBe("partial");
  });

  it("collects sitemap lines from anywhere in the file", () => {
    expect(parseRobotsTxt("Sitemap: https://a.com/s.xml\nUser-agent: *\nDisallow:\n").sitemaps).toEqual(["https://a.com/s.xml"]);
  });

  it("returns no-rules for an empty file", () => {
    expect(crawlerAccess(parseRobotsTxt(""), "GPTBot")).toBe("no-rules");
  });
});

describe("isPathAllowed", () => {
  it("lets the longest match win, and allow win a tie", () => {
    expect(isPathAllowed([{ allow: false, pattern: "/" }, { allow: true, pattern: "/blog" }], "/blog/post")).toBe(true);
    expect(isPathAllowed([{ allow: false, pattern: "/a" }, { allow: true, pattern: "/a" }], "/a")).toBe(true);
  });

  it("supports * and $", () => {
    expect(isPathAllowed([{ allow: false, pattern: "/*.pdf$" }], "/files/x.pdf")).toBe(false);
    expect(isPathAllowed([{ allow: false, pattern: "/*.pdf$" }], "/files/x.pdf?y")).toBe(true);
    expect(isPathAllowed([{ allow: false, pattern: "/$" }], "/")).toBe(false);
  });
});

describe("looksLikeHtml", () => {
  it("spots a web page served as a text file", () => {
    expect(looksLikeHtml("  <!DOCTYPE html><html>")).toBe(true);
    expect(looksLikeHtml("User-agent: *")).toBe(false);
  });
});

describe("summarizeLlmsTxt", () => {
  it("finds the title and counts links", () => {
    expect(summarizeLlmsTxt("\n# Site\n\n> about\n\n- [A](https://a.com)\n- [B](https://b.com): x\n")).toEqual({ hasTitle: true, linkCount: 2 });
    expect(summarizeLlmsTxt("Site\n- [A](https://a.com)")).toEqual({ hasTitle: false, linkCount: 1 });
  });
});

describe("liveAccess", () => {
  it("calls a crawler blocked only when a browser got in and it didn't", () => {
    const reached = { kind: "reached" as const, status: 200 };
    const refused = { kind: "refused" as const, status: 403 };
    expect(liveAccess(reached, reached)).toBe("open");
    expect(liveAccess(refused, reached)).toBe("blocked");
    expect(liveAccess(refused, refused)).toBe("inconclusive");
  });
});

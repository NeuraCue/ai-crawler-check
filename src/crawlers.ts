// Which AI crawlers a site lets in, read from its robots.txt (RFC 9309), and what its llms.txt holds.
// Pure: no network here, so the rules are unit-tested on their own.
//
// Crawler tokens and what each one does come from each vendor's own page (CRAWLER_VENDOR_DOCS,
// checked 2026-10-17). They change: re-check the vendor page before adding or renaming one.

export type CrawlerRole = "search" | "user" | "training";

export interface AiCrawler {
  // The robots.txt product token, as the vendor documents it.
  token: string;
  vendor: string;
  role: CrawlerRole;
  // What blocking it does, in plain words.
  effect: string;
  // The User-Agent the live check sends as this crawler. The vendor's own example string
  // where it prints one (checked 2026-11-06; version numbers move), else one built around the token,
  // which is what a CDN or firewall rule matches. Null for a token with no crawler of its own:
  // Google-Extended is a robots.txt control only — Google crawls with Googlebot.
  userAgent: string | null;
  // Whether `userAgent` is the vendor's printed example, not one built from the token.
  userAgentDocumented: boolean;
}

// For crawlers whose vendor names the token but prints no full string.
function tokenUserAgent(token: string, docs: string): string {
  return `Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ${token}/1.0; +${docs})`;
}

export const CRAWLER_VENDOR_DOCS: Record<string, string> = {
  OpenAI: "https://developers.openai.com/api/docs/bots",
  Anthropic: "https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler",
  Perplexity: "https://docs.perplexity.ai/guides/bots",
  Google: "https://developers.google.com/crawling/docs/crawlers-fetchers/google-common-crawlers",
  Microsoft: "https://www.bing.com/webmasters/help/which-crawlers-does-bing-use-8c184ec0",
};

const ANTHROPIC_DOCS = "https://www.anthropic.com/claude";

export const AI_CRAWLERS: AiCrawler[] = [
  {
    token: "OAI-SearchBot",
    vendor: "OpenAI",
    role: "search",
    effect: "Blocking it keeps your pages out of ChatGPT search answers.",
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36; compatible; OAI-SearchBot/1.4; +https://openai.com/searchbot",
    userAgentDocumented: true,
  },
  {
    token: "ChatGPT-User",
    vendor: "OpenAI",
    role: "user",
    effect: "Visits a page when someone asks ChatGPT about it; OpenAI says robots.txt rules may not apply.",
    userAgent: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot",
    userAgentDocumented: true,
  },
  {
    token: "GPTBot",
    vendor: "OpenAI",
    role: "training",
    effect: "Blocking it opts your content out of training OpenAI's models.",
    userAgent: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.4; +https://openai.com/gptbot",
    userAgentDocumented: true,
  },
  {
    token: "Claude-SearchBot",
    vendor: "Anthropic",
    role: "search",
    effect: "Blocking it can reduce your visibility in Claude's search answers.",
    userAgent: tokenUserAgent("Claude-SearchBot", ANTHROPIC_DOCS),
    userAgentDocumented: false,
  },
  {
    token: "Claude-User",
    vendor: "Anthropic",
    role: "user",
    effect: "Visits a page when someone asks Claude about it; blocking it can reduce your visibility.",
    userAgent: tokenUserAgent("Claude-User", ANTHROPIC_DOCS),
    userAgentDocumented: false,
  },
  {
    token: "ClaudeBot",
    vendor: "Anthropic",
    role: "training",
    effect: "Blocking it opts your future content out of training Anthropic's models.",
    userAgent: tokenUserAgent("ClaudeBot", ANTHROPIC_DOCS),
    userAgentDocumented: false,
  },
  {
    token: "PerplexityBot",
    vendor: "Perplexity",
    role: "search",
    effect: "Blocking it keeps your pages out of Perplexity's answers and links.",
    userAgent: "Mozilla/5.0 (compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)",
    userAgentDocumented: true,
  },
  {
    token: "Perplexity-User",
    vendor: "Perplexity",
    role: "user",
    effect: "Visits a page when someone asks Perplexity about it; Perplexity says it generally ignores robots.txt.",
    userAgent: "Mozilla/5.0 (compatible; Perplexity-User/1.0; +https://perplexity.ai/perplexity-user)",
    userAgentDocumented: true,
  },
  {
    token: "Googlebot",
    vendor: "Google",
    role: "search",
    effect: "Blocking it keeps your pages out of Google Search, including AI Overviews and AI Mode.",
    // Google prints "Chrome/W.X.Y.Z" as a placeholder for the current Chrome version.
    userAgent: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Googlebot/2.1; +http://www.google.com/bot.html) Chrome/131.0.0.0 Safari/537.36",
    userAgentDocumented: true,
  },
  {
    token: "Google-Extended",
    vendor: "Google",
    role: "training",
    effect: "Controls Gemini training and grounding; Google says it doesn't affect Search.",
    userAgent: null,
    userAgentDocumented: false,
  },
  {
    token: "Bingbot",
    vendor: "Microsoft",
    role: "search",
    effect: "Blocking it keeps your pages out of Bing, whose index Microsoft Copilot answers from.",
    userAgent: "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
    userAgentDocumented: false,
  },
];

// The live check's comparison fetch, as an ordinary browser — a crawler refused where this
// gets in is refused for its user agent.
export const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

// What one home-page fetch got back. "reached": a 2xx. "refused": an HTTP error. "unreachable": no
// answer — a dropped connection or a timeout, which some firewalls give bots instead of a status.
export type PageFetchOutcome = { kind: "reached"; status: number } | { kind: "refused"; status: number } | { kind: "unreachable"; reason: string };

// A crawler's live result against the browser's: "blocked" when the browser got in, and it didn't —
// a rule on its user agent, or bot protection turning away a request that names a crawler from an
// address that isn't the vendor's. The two look the same from where the check runs, so "blocked" is a
// warning to check, never a verdict that the real crawler is kept out. "inconclusive" when the
// browser didn't get in either, so a refusal says nothing about the crawler. "open" when it got in.
export type LiveAccess = "open" | "blocked" | "inconclusive";

export function liveAccess(crawler: PageFetchOutcome, browser: PageFetchOutcome): LiveAccess {
  if (crawler.kind === "reached") return "open";
  return browser.kind === "reached" ? "blocked" : "inconclusive";
}

export const CRAWLER_ROLE_LABEL: Record<CrawlerRole, string> = {
  search: "Search and answers",
  user: "Fetches for a user",
  training: "Model training",
};

interface Rule {
  allow: boolean;
  pattern: string;
}

interface Group {
  agents: string[];
  rules: Rule[];
}

export interface ParsedRobots {
  groups: Group[];
  sitemaps: string[];
}

// RFC 9309: a group is one or more user-agent lines followed by its rules; a user-agent line after
// a rule starts a new group. Unknown fields (crawl-delay, host) are ignored.
export function parseRobotsTxt(text: string): ParsedRobots {
  const groups: Group[] = [];
  const sitemaps: string[] = [];
  let current: Group | null = null;
  let lastWasAgent = false;

  for (const raw of text.split(/\r\n|\r|\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    const colon = line.indexOf(":");
    if (colon === -1) continue;
    const field = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();

    if (field === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if (field === "allow" || field === "disallow") {
      lastWasAgent = false;
      // A rule before any user-agent line belongs to no group (RFC 9309 §2.1).
      if (!current) continue;
      // An empty disallow allows everything — the same as no rule.
      if (value === "") continue;
      current.rules.push({ allow: field === "allow", pattern: value });
    } else if (field === "sitemap") {
      if (value) sitemaps.push(value);
    } else {
      lastWasAgent = false;
    }
  }
  return { groups, sitemaps };
}

// The rules that apply to one crawler: every group naming its token (case-insensitive, any
// "/version" suffix ignored), merged; else the "*" groups; else none.
function rulesFor(robots: ParsedRobots, token: string): Rule[] | null {
  const want = token.toLowerCase();
  const named = robots.groups.filter((g) => g.agents.some((a) => a.split("/")[0].trim() === want));
  const groups = named.length > 0 ? named : robots.groups.filter((g) => g.agents.includes("*"));
  if (groups.length === 0) return null;
  return groups.flatMap((g) => g.rules);
}

function patternMatches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith("$");
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const regex = body
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${regex}${anchored ? "$" : ""}`).test(path);
}

// Longest matching pattern wins; on a tie, allow wins (RFC 9309 §2.2.2).
export function isPathAllowed(rules: Rule[], path: string): boolean {
  let best: Rule | null = null;
  for (const rule of rules) {
    if (!patternMatches(rule.pattern, path)) continue;
    if (!best || rule.pattern.length > best.pattern.length || (rule.pattern.length === best.pattern.length && rule.allow)) {
      best = rule;
    }
  }
  return best ? best.allow : true;
}

// "blocked": can't read the home page. "partial": home page allowed, some paths disallowed.
// "allowed": a rule applies and allows everything. "no-rules": nothing in the file names it or "*".
export type CrawlerAccess = "allowed" | "partial" | "blocked" | "no-rules";

export function crawlerAccess(robots: ParsedRobots, token: string): CrawlerAccess {
  const rules = rulesFor(robots, token);
  if (rules === null) return "no-rules";
  if (!isPathAllowed(rules, "/")) return "blocked";
  return rules.some((r) => !r.allow) ? "partial" : "allowed";
}

// A soft 404: the server answered robots.txt or llms.txt with a web page.
export function looksLikeHtml(text: string): boolean {
  return /^\s*(<!doctype html|<html|<head|<body)/i.test(text);
}

// What a fetched llms.txt holds: an H1 title is the one required part (llmstxt.org), links are
// what makes it useful.
export function summarizeLlmsTxt(text: string): { hasTitle: boolean; linkCount: number } {
  const firstLine = text.split(/\r?\n/).find((line) => line.trim() !== "") ?? "";
  return {
    hasTitle: /^#\s+\S/.test(firstLine.trim()),
    linkCount: (text.match(/\[[^\]]*\]\([^)]+\)/g) ?? []).length,
  };
}

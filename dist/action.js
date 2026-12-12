// src/action.ts
import { appendFileSync } from "node:fs";

// src/crawlers.ts
function tokenUserAgent(token, docs) {
  return `Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ${token}/1.0; +${docs})`;
}
var ANTHROPIC_DOCS = "https://www.anthropic.com/claude";
var AI_CRAWLERS = [
  {
    token: "OAI-SearchBot",
    vendor: "OpenAI",
    role: "search",
    effect: "Blocking it keeps your pages out of ChatGPT search answers.",
    userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36; compatible; OAI-SearchBot/1.4; +https://openai.com/searchbot",
    userAgentDocumented: true
  },
  {
    token: "ChatGPT-User",
    vendor: "OpenAI",
    role: "user",
    effect: "Visits a page when someone asks ChatGPT about it; OpenAI says robots.txt rules may not apply.",
    userAgent: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot",
    userAgentDocumented: true
  },
  {
    token: "GPTBot",
    vendor: "OpenAI",
    role: "training",
    effect: "Blocking it opts your content out of training OpenAI's models.",
    userAgent: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.4; +https://openai.com/gptbot",
    userAgentDocumented: true
  },
  {
    token: "Claude-SearchBot",
    vendor: "Anthropic",
    role: "search",
    effect: "Blocking it can reduce your visibility in Claude's search answers.",
    userAgent: tokenUserAgent("Claude-SearchBot", ANTHROPIC_DOCS),
    userAgentDocumented: false
  },
  {
    token: "Claude-User",
    vendor: "Anthropic",
    role: "user",
    effect: "Visits a page when someone asks Claude about it; blocking it can reduce your visibility.",
    userAgent: tokenUserAgent("Claude-User", ANTHROPIC_DOCS),
    userAgentDocumented: false
  },
  {
    token: "ClaudeBot",
    vendor: "Anthropic",
    role: "training",
    effect: "Blocking it opts your future content out of training Anthropic's models.",
    userAgent: tokenUserAgent("ClaudeBot", ANTHROPIC_DOCS),
    userAgentDocumented: false
  },
  {
    token: "PerplexityBot",
    vendor: "Perplexity",
    role: "search",
    effect: "Blocking it keeps your pages out of Perplexity's answers and links.",
    userAgent: "Mozilla/5.0 (compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)",
    userAgentDocumented: true
  },
  {
    token: "Perplexity-User",
    vendor: "Perplexity",
    role: "user",
    effect: "Visits a page when someone asks Perplexity about it; Perplexity says it generally ignores robots.txt.",
    userAgent: "Mozilla/5.0 (compatible; Perplexity-User/1.0; +https://perplexity.ai/perplexity-user)",
    userAgentDocumented: true
  },
  {
    token: "Googlebot",
    vendor: "Google",
    role: "search",
    effect: "Blocking it keeps your pages out of Google Search, including AI Overviews and AI Mode.",
    // Google prints "Chrome/W.X.Y.Z" as a placeholder for the current Chrome version.
    userAgent: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Googlebot/2.1; +http://www.google.com/bot.html) Chrome/131.0.0.0 Safari/537.36",
    userAgentDocumented: true
  },
  {
    token: "Google-Extended",
    vendor: "Google",
    role: "training",
    effect: "Controls Gemini training and grounding; Google says it doesn't affect Search.",
    userAgent: null,
    userAgentDocumented: false
  },
  {
    token: "Bingbot",
    vendor: "Microsoft",
    role: "search",
    effect: "Blocking it keeps your pages out of Bing, whose index Microsoft Copilot answers from.",
    userAgent: "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
    userAgentDocumented: false
  }
];
var BROWSER_USER_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
function liveAccess(crawler, browser) {
  if (crawler.kind === "reached") return "open";
  return browser.kind === "reached" ? "blocked" : "inconclusive";
}
var CRAWLER_ROLE_LABEL = {
  search: "Search and answers",
  user: "Fetches for a user",
  training: "Model training"
};
function parseRobotsTxt(text) {
  const groups = [];
  const sitemaps = [];
  let current = null;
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
      if (!current) continue;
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
function rulesFor(robots, token) {
  const want = token.toLowerCase();
  const named = robots.groups.filter((g) => g.agents.some((a) => a.split("/")[0].trim() === want));
  const groups = named.length > 0 ? named : robots.groups.filter((g) => g.agents.includes("*"));
  if (groups.length === 0) return null;
  return groups.flatMap((g) => g.rules);
}
function patternMatches(pattern, path) {
  const anchored = pattern.endsWith("$");
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const regex = body.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*");
  return new RegExp(`^${regex}${anchored ? "$" : ""}`).test(path);
}
function isPathAllowed(rules, path) {
  let best = null;
  for (const rule of rules) {
    if (!patternMatches(rule.pattern, path)) continue;
    if (!best || rule.pattern.length > best.pattern.length || rule.pattern.length === best.pattern.length && rule.allow) {
      best = rule;
    }
  }
  return best ? best.allow : true;
}
function crawlerAccess(robots, token) {
  const rules = rulesFor(robots, token);
  if (rules === null) return "no-rules";
  if (!isPathAllowed(rules, "/")) return "blocked";
  return rules.some((r) => !r.allow) ? "partial" : "allowed";
}
function looksLikeHtml(text) {
  return /^\s*(<!doctype html|<html|<head|<body)/i.test(text);
}
function summarizeLlmsTxt(text) {
  const firstLine = text.split(/\r?\n/).find((line) => line.trim() !== "") ?? "";
  return {
    hasTitle: /^#\s+\S/.test(firstLine.trim()),
    linkCount: (text.match(/\[[^\]]*\]\([^)]+\)/g) ?? []).length
  };
}

// src/fetch.ts
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
var MAX_REDIRECTS = 3;
var DEFAULT_TIMEOUT_MS = 8e3;
var FILE_MAX_BYTES = 500 * 1024;
var PAGE_MAX_BYTES = 16 * 1024;
function once(url, options) {
  const { maxBytes } = options;
  return new Promise((resolve, reject) => {
    const send = url.protocol === "https:" ? httpsRequest : httpRequest;
    const req = send(url, { method: "GET", headers: { "User-Agent": options.userAgent, Accept: options.accept } }, (res) => {
      const chunks = [];
      let size = 0;
      let truncated = false;
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve({ res, body: Buffer.concat(chunks).toString("utf8"), truncated });
      };
      res.on("data", (chunk) => {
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
function unreachableReason(err) {
  const code = err.code;
  if (err instanceof Error && err.message === "timed out") return "timed out";
  if (code === "ENOTFOUND") return "domain not found";
  if (code === "ECONNREFUSED") return "connection refused";
  if (code === "ECONNRESET") return "connection reset";
  if (typeof code === "string" && (code.startsWith("ERR_TLS") || code.includes("CERT"))) return "TLS certificate error";
  return "couldn't connect";
}
async function fetchUrl(start, options) {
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
      let next;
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

// src/version.ts
var VERSION = true ? "0.1.0" : "0.0.0-dev";
var REPO_URL = "https://github.com/NeuraCue/ai-crawler-check";
var WEB_TOOL_URL = "https://nodellgraph.ai/tools/ai-crawler-check";
var USER_AGENT = `ai-crawler-check/${VERSION} (+${REPO_URL})`;

// src/check.ts
function parseTarget(input2) {
  let value = input2.trim();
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
function pageOutcome(result) {
  if (result.kind === "ok") return { kind: "reached", status: result.status };
  if (result.kind === "http-error") return { kind: "refused", status: result.status };
  return { kind: "unreachable", reason: result.reason };
}
var UnreachableSiteError = class extends Error {
  constructor(site, reason) {
    super(`Couldn't reach ${site}: ${reason}.`);
    this.name = "UnreachableSiteError";
  }
};
async function checkSite(origin, { live = true, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  const file = (path) => fetchUrl(new URL(path, origin), { userAgent: USER_AGENT, accept: "text/plain, */*;q=0.5", maxBytes: FILE_MAX_BYTES, timeoutMs });
  const page = (userAgent) => fetchUrl(new URL("/", origin), { userAgent, accept: "text/html,application/xhtml+xml,*/*;q=0.8", maxBytes: PAGE_MAX_BYTES, timeoutMs });
  const fetchable = live ? AI_CRAWLERS.filter((c) => c.userAgent !== null) : [];
  const [robotsFile, llmsFile, browserPage, ...crawlerPages] = await Promise.all([
    file("/robots.txt"),
    file("/llms.txt"),
    live ? page(BROWSER_USER_AGENT) : Promise.resolve(null),
    ...fetchable.map((c) => page(c.userAgent))
  ]);
  const site = origin.host;
  if (robotsFile.kind === "unreachable" && llmsFile.kind === "unreachable") throw new UnreachableSiteError(site, robotsFile.reason);
  let robots;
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
  let llms;
  if (llmsFile.kind === "ok") {
    llms = looksLikeHtml(llmsFile.text) ? { kind: "html" } : { kind: "found", ...summarizeLlmsTxt(llmsFile.text), bytes: Buffer.byteLength(llmsFile.text) };
  } else if (llmsFile.kind === "http-error") {
    llms = llmsFile.status >= 400 && llmsFile.status < 500 ? { kind: "missing", status: llmsFile.status } : { kind: "error", detail: `HTTP ${llmsFile.status}` };
  } else {
    llms = { kind: "error", detail: llmsFile.reason };
  }
  const browser = browserPage ? pageOutcome(browserPage) : null;
  const crawlers = AI_CRAWLERS.map((c) => {
    const i = fetchable.indexOf(c);
    const outcome = i === -1 ? null : pageOutcome(crawlerPages[i]);
    return {
      token: c.token,
      vendor: c.vendor,
      role: c.role,
      robots: robots.kind === "error" ? null : crawlerAccess(parsed, c.token),
      live: outcome && browser ? { outcome, access: liveAccess(outcome, browser) } : null
    };
  });
  return { site, robots, llms, browser, crawlers };
}
function parseFailOn(value) {
  const v = value.trim();
  if (v === "" || v === "search") return { kind: "role", roles: ["search"] };
  if (v === "none") return { kind: "none" };
  if (v === "all") return { kind: "all" };
  const tokens = v.split(",").map((t) => t.trim()).filter(Boolean);
  const known = new Map(AI_CRAWLERS.map((c) => [c.token.toLowerCase(), c.token]));
  const resolved = tokens.map((t) => known.get(t.toLowerCase()));
  if (resolved.length === 0 || resolved.some((t) => t === void 0)) return null;
  return { kind: "tokens", tokens: resolved };
}
function watched(crawler, failOn) {
  if (failOn.kind === "none") return false;
  if (failOn.kind === "all") return true;
  if (failOn.kind === "role") return failOn.roles.includes(crawler.role);
  return failOn.tokens.includes(crawler.token);
}
function failures(report, failOn, { live = false } = {}) {
  const out = [];
  for (const c of report.crawlers) {
    if (!watched(c, failOn)) continue;
    if (report.robots.kind === "error") out.push({ token: c.token, why: `robots.txt couldn't be read (${report.robots.detail}), so crawlers treat the site as disallowed` });
    else if (c.robots === "blocked") out.push({ token: c.token, why: "robots.txt blocks the home page" });
    else if (live && c.live?.access === "blocked") out.push({ token: c.token, why: "the home page refused its user agent but let a browser in" });
  }
  return out;
}

// src/format.ts
function robotsText(robots) {
  switch (robots.kind) {
    case "parsed":
      return `found${robots.sitemaps ? `, ${robots.sitemaps} sitemap${robots.sitemaps === 1 ? "" : "s"}` : ""}${robots.truncated ? ", read up to 500 KiB" : ""}`;
    case "missing":
      return `none (HTTP ${robots.status}): no rules, every crawler may read the site`;
    case "html":
      return "answered with a web page: no rules a crawler can read";
    case "error":
      return `couldn't be read (${robots.detail}): crawlers treat the whole site as disallowed`;
  }
}
function llmsText(llms) {
  switch (llms.kind) {
    case "found":
      return `found, ${llms.hasTitle ? "with a title" : "no # title line"}, ${llms.linkCount} link${llms.linkCount === 1 ? "" : "s"}`;
    case "missing":
      return `none (HTTP ${llms.status})`;
    case "html":
      return "answered with a web page: no llms.txt";
    case "error":
      return `couldn't be read (${llms.detail})`;
  }
}
function outcomeText(outcome) {
  if (outcome.kind === "unreachable") return outcome.reason;
  return `HTTP ${outcome.status}`;
}
function liveText(c) {
  if (!c.live) return "\u2014";
  if (c.live.access === "open") return "open";
  if (c.live.access === "blocked") return `blocked (${outcomeText(c.live.outcome)})`;
  return "inconclusive";
}
function robotsCell(c) {
  return c.robots ?? "disallowed";
}
function pad(rows) {
  const widths = rows[0].map((_, i) => Math.max(...rows.map((r) => r[i].length)));
  return rows.map((r) => r.map((cell, i) => i === r.length - 1 ? cell : cell.padEnd(widths[i])).join("  ")).join("\n");
}
var NOTES = [
  "robots.txt: allowed / partial (home page allowed, some paths not) / blocked / no-rules (nothing names it or *, so it may read everything).",
  `Live: the home page fetched with each crawler's user agent, against a browser's. "blocked" means a rule on that user agent, or bot protection turning away a crawler name from an address that isn't the vendor's \u2014 worth checking, not proof the real crawler is kept out. "inconclusive": the browser didn't get in either.`
];
function formatText(report, fails) {
  const lines = [`AI crawler check: ${report.site}`, "", `robots.txt  ${robotsText(report.robots)}`, `llms.txt    ${llmsText(report.llms)}`];
  if (report.browser) lines.push(`home page   ${report.browser.kind === "reached" ? "reached" : outcomeText(report.browser)} as a browser`);
  lines.push("");
  const header = report.browser ? ["Crawler", "Vendor", "Role", "robots.txt", "Live"] : ["Crawler", "Vendor", "Role", "robots.txt"];
  const rows = report.crawlers.map((c) => {
    const row = [c.token, c.vendor, CRAWLER_ROLE_LABEL[c.role], robotsCell(c)];
    return report.browser ? [...row, liveText(c)] : row;
  });
  lines.push(pad([header, ...rows]), "");
  if (fails.length > 0) {
    lines.push(`Failed: ${fails.length} crawler${fails.length === 1 ? "" : "s"}`);
    for (const f of fails) lines.push(`  ${f.token}: ${f.why}`);
  } else {
    lines.push("Passed: no watched crawler is blocked.");
  }
  lines.push("", ...NOTES, "", `Also on the web: ${WEB_TOOL_URL}`);
  return lines.join("\n");
}
function md(text) {
  return text.replace(/\|/g, "\\|");
}
function formatMarkdown(report, fails) {
  const lines = [
    `## AI crawler check: ${md(report.site)}`,
    "",
    fails.length > 0 ? `**Failed:** ${fails.length} crawler${fails.length === 1 ? "" : "s"} blocked.` : "**Passed:** no watched crawler is blocked.",
    "",
    `- **robots.txt:** ${md(robotsText(report.robots))}`,
    `- **llms.txt:** ${md(llmsText(report.llms))}`,
    ""
  ];
  const live = report.browser !== null;
  lines.push(live ? "| Crawler | Vendor | Role | robots.txt | Live |" : "| Crawler | Vendor | Role | robots.txt |");
  lines.push(live ? "|:--|:--|:--|:--|:--|" : "|:--|:--|:--|:--|");
  for (const c of report.crawlers) {
    const cells = [`\`${c.token}\``, c.vendor, CRAWLER_ROLE_LABEL[c.role], robotsCell(c), ...live ? [liveText(c)] : []];
    lines.push(`| ${cells.map(md).join(" | ")} |`);
  }
  if (fails.length > 0) {
    lines.push("", ...fails.map((f) => `- \`${f.token}\`: ${md(f.why)}`));
  }
  lines.push("", ...NOTES.map((n) => `> ${n}`), "", `Check any site on the web: ${WEB_TOOL_URL}`, "");
  return lines.join("\n");
}

// src/action.ts
var input = (env, name) => (env[`INPUT_${name.toUpperCase()}`] ?? "").trim();
var escapeCommand = (text) => text.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
function setOutput(env, io, name, value) {
  if (env.GITHUB_OUTPUT) io.append(env.GITHUB_OUTPUT, `${name}<<__AI_CRAWLER_CHECK__
${value}
__AI_CRAWLER_CHECK__
`);
}
async function runAction(env, io) {
  const fail = (message) => {
    io.log(`::error::${escapeCommand(message)}`);
    return 1;
  };
  const origin = parseTarget(input(env, "site"));
  if (!origin) return fail(`site: "${input(env, "site")}" isn't a website address`);
  const failOn = parseFailOn(input(env, "fail_on") || "search");
  if (!failOn) return fail(`fail_on: "${input(env, "fail_on")}" isn't search, all, none or a list of known crawler tokens`);
  const live = input(env, "live") !== "false";
  const failOnLive = input(env, "fail_on_live") === "true";
  const timeout = Number(input(env, "timeout") || "8000");
  if (!Number.isInteger(timeout) || timeout <= 0) return fail("timeout: a positive number of milliseconds");
  let report;
  try {
    report = await checkSite(origin, { live, timeoutMs: timeout });
  } catch (err) {
    if (err instanceof UnreachableSiteError) return fail(err.message);
    throw err;
  }
  const fails = failures(report, failOn, { live: live && failOnLive });
  io.log(formatText(report, fails));
  if (env.GITHUB_STEP_SUMMARY) io.append(env.GITHUB_STEP_SUMMARY, formatMarkdown(report, fails));
  setOutput(env, io, "passed", String(fails.length === 0));
  setOutput(env, io, "blocked", fails.map((f) => f.token).join(","));
  setOutput(env, io, "report", JSON.stringify(report));
  if (fails.length === 0) return 0;
  return fail(`${fails.length} AI crawler${fails.length === 1 ? "" : "s"} blocked on ${report.site}: ${fails.map((f) => `${f.token} (${f.why})`).join("; ")}`);
}
if (process.env.GITHUB_ACTIONS === "true" && process.env.AI_CRAWLER_CHECK_TEST !== "1") {
  runAction(process.env, { log: (t) => console.log(t), append: (p, t) => appendFileSync(p, t) }).then(
    (code) => {
      process.exitCode = code;
    },
    (err) => {
      console.log(`::error::${escapeCommand(err instanceof Error ? err.message : String(err))}`);
      process.exitCode = 1;
    }
  );
}
export {
  runAction
};

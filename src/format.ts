// A check report as text for a terminal, and as Markdown for a GitHub job summary.

import { CRAWLER_ROLE_LABEL, type PageFetchOutcome } from "./crawlers.js";
import type { CheckReport, CrawlerResult, Failure, LlmsState, RobotsState } from "./check.js";
import { WEB_TOOL_URL } from "./version.js";

export function robotsText(robots: RobotsState): string {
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

export function llmsText(llms: LlmsState): string {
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

function outcomeText(outcome: PageFetchOutcome): string {
  if (outcome.kind === "unreachable") return outcome.reason;
  return `HTTP ${outcome.status}`;
}

function liveText(c: CrawlerResult): string {
  if (!c.live) return "—";
  if (c.live.access === "open") return "open";
  if (c.live.access === "blocked") return `blocked (${outcomeText(c.live.outcome)})`;
  return "inconclusive";
}

function robotsCell(c: CrawlerResult): string {
  return c.robots ?? "disallowed";
}

function pad(rows: string[][]): string {
  const widths = rows[0].map((_, i) => Math.max(...rows.map((r) => r[i].length)));
  return rows.map((r) => r.map((cell, i) => (i === r.length - 1 ? cell : cell.padEnd(widths[i]))).join("  ")).join("\n");
}

const NOTES = [
  "robots.txt: allowed / partial (home page allowed, some paths not) / blocked / no-rules (nothing names it or *, so it may read everything).",
  "Live: the home page fetched with each crawler's user agent, against a browser's. \"blocked\" means a rule on that user agent, or bot protection turning away a crawler name from an address that isn't the vendor's — worth checking, not proof the real crawler is kept out. \"inconclusive\": the browser didn't get in either.",
];

export function formatText(report: CheckReport, fails: Failure[]): string {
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

function md(text: string): string {
  return text.replace(/\|/g, "\\|");
}

export function formatMarkdown(report: CheckReport, fails: Failure[]): string {
  const lines = [
    `## AI crawler check: ${md(report.site)}`,
    "",
    fails.length > 0 ? `**Failed:** ${fails.length} crawler${fails.length === 1 ? "" : "s"} blocked.` : "**Passed:** no watched crawler is blocked.",
    "",
    `- **robots.txt:** ${md(robotsText(report.robots))}`,
    `- **llms.txt:** ${md(llmsText(report.llms))}`,
    "",
  ];
  const live = report.browser !== null;
  lines.push(live ? "| Crawler | Vendor | Role | robots.txt | Live |" : "| Crawler | Vendor | Role | robots.txt |");
  lines.push(live ? "|:--|:--|:--|:--|:--|" : "|:--|:--|:--|:--|");
  for (const c of report.crawlers) {
    const cells = [`\`${c.token}\``, c.vendor, CRAWLER_ROLE_LABEL[c.role], robotsCell(c), ...(live ? [liveText(c)] : [])];
    lines.push(`| ${cells.map(md).join(" | ")} |`);
  }
  if (fails.length > 0) {
    lines.push("", ...fails.map((f) => `- \`${f.token}\`: ${md(f.why)}`));
  }
  lines.push("", ...NOTES.map((n) => `> ${n}`), "", `Check any site on the web: ${WEB_TOOL_URL}`, "");
  return lines.join("\n");
}

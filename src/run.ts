// The CLI, as a function of its arguments: what it prints and the exit code it returns, so tests
// can run it without a process.
//
// Exit codes: 0 passed, 1 a watched crawler is blocked, 2 bad arguments or a site that can't be reached.

import { checkSite, failures, parseFailOn, parseTarget, UnreachableSiteError } from "./check.js";
import { formatText } from "./format.js";
import { VERSION } from "./version.js";

export interface Io {
  out: (text: string) => void;
  err: (text: string) => void;
}

export const HELP = `Usage: ai-crawler-check <site> [options]

Checks which AI crawlers (OpenAI, Anthropic, Perplexity, Google, Microsoft) a site lets in:
its robots.txt per crawler, its llms.txt, and its home page fetched as each crawler.

  <site>              example.com, https://www.example.com or http://localhost:3000

Options:
  --fail-on <which>   search (default): fail when a search crawler is blocked
                      all: any crawler, training crawlers included
                      none: never fail, just report
                      GPTBot,ClaudeBot,...: these crawlers only
  --fail-on-live      also fail when a crawler's user agent is refused but a browser isn't
  --no-live           skip the home-page fetches; read robots.txt and llms.txt only
  --timeout <ms>      per request (default 8000)
  --json              print the report as JSON
  -h, --help          show this help
  -v, --version       show the version

Exit codes: 0 passed, 1 a crawler is blocked, 2 bad arguments or the site can't be reached.`;

export async function run(argv: string[], io: Io): Promise<number> {
  let site: string | null = null;
  let failOnValue = "search";
  let failOnLive = false;
  let live = true;
  let json = false;
  let timeoutMs: number | undefined;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const [flag, inline] = arg.startsWith("--") && arg.includes("=") ? [arg.slice(0, arg.indexOf("=")), arg.slice(arg.indexOf("=") + 1)] : [arg, undefined];
    const value = () => inline ?? argv[++i];
    if (flag === "-h" || flag === "--help") {
      io.out(HELP);
      return 0;
    } else if (flag === "-v" || flag === "--version") {
      io.out(VERSION);
      return 0;
    } else if (flag === "--json") json = true;
    else if (flag === "--no-live") live = false;
    else if (flag === "--fail-on-live") failOnLive = true;
    else if (flag === "--fail-on") {
      const v = value();
      if (v === undefined) return usage(io, "--fail-on needs a value");
      failOnValue = v;
    } else if (flag === "--timeout") {
      const n = Number(value());
      if (!Number.isInteger(n) || n <= 0) return usage(io, "--timeout needs a positive number of milliseconds");
      timeoutMs = n;
    } else if (arg.startsWith("-")) return usage(io, `unknown option ${arg}`);
    else if (site === null) site = arg;
    else return usage(io, "give one site at a time");
  }

  if (site === null) return usage(io, "which site? e.g. ai-crawler-check example.com");
  const origin = parseTarget(site);
  if (!origin) return usage(io, `${site} isn't a website address`);
  const failOn = parseFailOn(failOnValue);
  if (!failOn) return usage(io, `--fail-on: ${failOnValue} isn't search, all, none or a list of known crawler tokens`);
  if (failOnLive && !live) return usage(io, "--fail-on-live needs the live check; drop --no-live");

  let report;
  try {
    report = await checkSite(origin, { live, timeoutMs });
  } catch (err) {
    if (err instanceof UnreachableSiteError) {
      io.err(err.message);
      return 2;
    }
    throw err;
  }
  const fails = failures(report, failOn, { live: failOnLive });
  io.out(json ? JSON.stringify({ ...report, failures: fails, passed: fails.length === 0 }, null, 2) : formatText(report, fails));
  return fails.length > 0 ? 1 : 0;
}

function usage(io: Io, message: string): number {
  io.err(`ai-crawler-check: ${message}\nRun ai-crawler-check --help for usage.`);
  return 2;
}

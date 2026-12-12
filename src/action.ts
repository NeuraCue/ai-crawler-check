// The GitHub Action: the same check, read from the step's inputs, written to the job summary and the
// step's outputs, and failing the job on a blocked crawler. No toolkit dependency: inputs arrive as
// INPUT_* environment variables, outputs and the summary go to the files GitHub names.

import { appendFileSync } from "node:fs";
import { checkSite, failures, parseFailOn, parseTarget, UnreachableSiteError } from "./check.js";
import { formatMarkdown, formatText } from "./format.js";

type Env = Record<string, string | undefined>;

export interface ActionIo {
  log: (text: string) => void;
  append: (path: string, text: string) => void;
}

const input = (env: Env, name: string) => (env[`INPUT_${name.toUpperCase()}`] ?? "").trim();

// Workflow commands need %, CR and LF escaped in a message.
const escapeCommand = (text: string) => text.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");

function setOutput(env: Env, io: ActionIo, name: string, value: string) {
  if (env.GITHUB_OUTPUT) io.append(env.GITHUB_OUTPUT, `${name}<<__AI_CRAWLER_CHECK__\n${value}\n__AI_CRAWLER_CHECK__\n`);
}

// Returns the exit code: 0 passed, 1 failed.
export async function runAction(env: Env, io: ActionIo): Promise<number> {
  const fail = (message: string) => {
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

// Run when GitHub starts the bundle, not when a test imports it.
if (process.env.GITHUB_ACTIONS === "true" && process.env.AI_CRAWLER_CHECK_TEST !== "1") {
  runAction(process.env, { log: (t) => console.log(t), append: (p, t) => appendFileSync(p, t) }).then(
    (code) => {
      process.exitCode = code;
    },
    (err: unknown) => {
      console.log(`::error::${escapeCommand(err instanceof Error ? err.message : String(err))}`);
      process.exitCode = 1;
    }
  );
}

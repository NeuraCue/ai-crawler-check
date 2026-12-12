import { afterEach, describe, expect, it } from "vitest";
import { run } from "../src/run.js";
import { runAction } from "../src/action.js";
import { serve, text } from "./server.js";

let close: (() => Promise<void>) | null = null;
afterEach(async () => {
  await close?.();
  close = null;
});

async function blockingSite() {
  const s = await serve((req, res) => (req.url === "/robots.txt" ? text(res, 200, "User-agent: OAI-SearchBot\nDisallow: /\n") : text(res, 404, "")));
  close = s.close;
  return s.origin.origin;
}

async function cli(...argv: string[]) {
  let out = "";
  let err = "";
  const code = await run(argv, { out: (t) => (out += t), err: (t) => (err += t) });
  return { code, out, err };
}

describe("the CLI", () => {
  it("exits 1 with a blocked search crawler, 0 when told to fail on none", async () => {
    const origin = await blockingSite();
    const failed = await cli(origin, "--no-live");
    expect(failed.code).toBe(1);
    expect(failed.out).toContain("OAI-SearchBot: robots.txt blocks the home page");
    expect((await cli(origin, "--no-live", "--fail-on", "none")).code).toBe(0);
  });

  it("prints JSON with --json", async () => {
    const { out, code } = await cli(await blockingSite(), "--no-live", "--json");
    expect(code).toBe(1);
    expect(JSON.parse(out)).toMatchObject({ passed: false, failures: [{ token: "OAI-SearchBot" }] });
  });

  it("exits 2 on bad arguments", async () => {
    expect((await cli()).code).toBe(2);
    expect((await cli("example.com", "--fail-on", "NotABot")).code).toBe(2);
    expect((await cli("example.com", "--bogus")).code).toBe(2);
    expect((await cli("example.com", "--no-live", "--fail-on-live")).code).toBe(2);
    expect((await cli("--help")).code).toBe(0);
  });
});

describe("the Action", () => {
  it("fails the job, writes the summary and outputs", async () => {
    const origin = await blockingSite();
    const logs: string[] = [];
    const files: Record<string, string> = {};
    const code = await runAction(
      { INPUT_SITE: origin, INPUT_LIVE: "false", GITHUB_STEP_SUMMARY: "summary", GITHUB_OUTPUT: "output" },
      { log: (t) => logs.push(t), append: (p, t) => (files[p] = (files[p] ?? "") + t) }
    );
    expect(code).toBe(1);
    expect(logs.at(-1)).toMatch(/^::error::1 AI crawler blocked/);
    expect(files.summary).toContain("**Failed:** 1 crawler blocked.");
    expect(files.output).toContain("passed<<__AI_CRAWLER_CHECK__\nfalse\n");
    expect(files.output).toContain("blocked<<__AI_CRAWLER_CHECK__\nOAI-SearchBot\n");
  });

  it("passes with fail_on none, and refuses a bad site input", async () => {
    const origin = await blockingSite();
    const quiet = { log: () => {}, append: () => {} };
    expect(await runAction({ INPUT_SITE: origin, INPUT_LIVE: "false", INPUT_FAIL_ON: "none" }, quiet)).toBe(0);
    expect(await runAction({ INPUT_SITE: "ftp://x" }, quiet)).toBe(1);
  });
});

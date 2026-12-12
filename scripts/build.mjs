// Bundles the CLI, the GitHub Action and the library into dist/. The Action's bundle is committed:
// GitHub runs it straight from the repo, with no install step.
import { readFileSync } from "node:fs";
import { build } from "esbuild";

const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const common = { bundle: true, platform: "node", target: "node20", format: "esm", define: { __VERSION__: JSON.stringify(version) }, logLevel: "warning" };

await build({ ...common, entryPoints: ["src/cli.ts"], outfile: "dist/cli.js", banner: { js: "#!/usr/bin/env node" } });
await build({ ...common, entryPoints: ["src/action.ts"], outfile: "dist/action.js" });
await build({ ...common, entryPoints: ["src/index.ts"], outfile: "dist/index.js" });

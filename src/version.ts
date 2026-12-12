// The build writes the package version in; tests and type checks see the fallback.
declare const __VERSION__: string | undefined;

export const VERSION = typeof __VERSION__ === "string" ? __VERSION__ : "0.0.0-dev";
export const REPO_URL = "https://github.com/NeuraCue/ai-crawler-check";
export const WEB_TOOL_URL = "https://nodellgraph.ai/tools/ai-crawler-check";

// Who's asking, for robots.txt and llms.txt: a name and a page a site owner can look up.
export const USER_AGENT = `ai-crawler-check/${VERSION} (+${REPO_URL})`;

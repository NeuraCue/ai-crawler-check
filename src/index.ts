// The library: run the check from code, or use the robots.txt rules on their own.

export {
  checkSite,
  failures,
  parseFailOn,
  parseTarget,
  UnreachableSiteError,
  type CheckOptions,
  type CheckReport,
  type CrawlerResult,
  type Failure,
  type FailOn,
  type LlmsState,
  type RobotsState,
} from "./check.js";
export {
  AI_CRAWLERS,
  CRAWLER_ROLE_LABEL,
  CRAWLER_VENDOR_DOCS,
  crawlerAccess,
  isPathAllowed,
  liveAccess,
  parseRobotsTxt,
  summarizeLlmsTxt,
  type AiCrawler,
  type CrawlerAccess,
  type CrawlerRole,
  type LiveAccess,
  type PageFetchOutcome,
  type ParsedRobots,
} from "./crawlers.js";
export { formatMarkdown, formatText } from "./format.js";
export { VERSION } from "./version.js";

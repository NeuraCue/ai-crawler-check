# AI crawler check

Can ChatGPT, Claude, Perplexity and Google's AI read your site? This checks, from your terminal or
your CI:

- **robots.txt, per AI crawler** — which of 11 crawlers from OpenAI, Anthropic, Perplexity, Google
  and Microsoft it allows, read by the rules crawlers follow ([RFC 9309](https://www.rfc-editor.org/rfc/rfc9309))
- **llms.txt** — whether the site has one, with a title and links ([llmstxt.org](https://llmstxt.org))
- **Live access** — the home page fetched with each crawler's user agent and with a browser's, which
  catches a firewall or CDN rule that robots.txt doesn't show

No API keys, no account, nothing stored. Prefer a web page? The same check runs at
[nodellgraph.ai/tools/ai-crawler-check](https://nodellgraph.ai/tools/ai-crawler-check).

## CLI

```bash
npx @nodellgraph/ai-crawler-check example.com
```

```text
AI crawler check: example.com

robots.txt  found, 1 sitemap
llms.txt    found, with a title, 42 links
home page   reached as a browser

Crawler           Vendor      Role                robots.txt  Live
OAI-SearchBot     OpenAI      Search and answers  allowed     open
GPTBot            OpenAI      Model training      blocked     blocked (HTTP 403)
PerplexityBot     Perplexity  Search and answers  allowed     open
...
```

| Option | What it does |
|:--|:--|
| `--fail-on search` | Default. Exit 1 when a search crawler is blocked — the ones that put pages into AI answers |
| `--fail-on all` | Any crawler, training crawlers included |
| `--fail-on none` | Report only |
| `--fail-on GPTBot,ClaudeBot` | These crawlers only |
| `--fail-on-live` | Also fail when a crawler's user agent is refused but a browser isn't |
| `--no-live` | Read robots.txt and llms.txt only |
| `--json` | The report as JSON |
| `--timeout 8000` | Per request, in milliseconds |

Exit codes: `0` passed, `1` a watched crawler is blocked, `2` bad arguments or the site can't be
reached. Local and staging sites work too: `npx @nodellgraph/ai-crawler-check http://localhost:3000`.

## GitHub Action

Fail a deploy before it shuts AI search out:

```yaml
- uses: NeuraCue/ai-crawler-check@v1
  with:
    site: https://staging.example.com
    fail_on: search        # or all, none, or GPTBot,ClaudeBot
```

The job summary shows the full table. Outputs: `passed` (`true`/`false`), `blocked` (the failing
tokens, comma-separated) and `report` (JSON).

| Input | Default | |
|:--|:--|:--|
| `site` | — | Required |
| `fail_on` | `search` | `search`, `all`, `none`, or a list of tokens |
| `fail_on_live` | `false` | Also fail on a refused user agent |
| `live` | `true` | `false` reads robots.txt and llms.txt only |
| `timeout` | `8000` | Per request, in milliseconds |

## Library

```ts
import { checkSite, failures, parseFailOn, parseTarget } from "@nodellgraph/ai-crawler-check";

const report = await checkSite(parseTarget("example.com")!);
const blocked = failures(report, parseFailOn("search")!);
```

## Reading the results

- **robots.txt:** `allowed`, `partial` (home page allowed, some paths not), `blocked`, or
  `no-rules` (nothing names the crawler or `*`, so it may read everything). A robots.txt that
  answers with a server error or can't be reached counts as everything disallowed, as RFC 9309 says.
- **Live:** `blocked` means the home page refused that crawler's user agent but let a browser in.
  That's a rule on the user agent, or bot protection turning away a request that names a crawler
  from an address that isn't the vendor's. The two look the same from outside, so treat it as
  something to check, not proof the real crawler is kept out. A rule on a vendor's published IP
  ranges doesn't show here. `inconclusive` means the browser didn't get in either.
- **Fetches for a user** (ChatGPT-User, Claude-User, Perplexity-User) visit when someone asks about
  a page; some vendors say robots.txt may not apply to them.

Crawler tokens and what each one does come from each vendor's own documentation, linked in
[`src/crawlers.ts`](src/crawlers.ts). They change — issues and pull requests welcome.

## License

MIT. Made by [NodellGraph](https://nodellgraph.ai), which tracks how AI engines recommend your brand
versus your competitors.

# cleanfetch-cli

Zero-context CLI for the [CleanFetch](https://cleanfetch.dev) public data API. Search the catalog, check your balance, and call any endpoint from a terminal without reading a thousand API docs into your agent's context window.

- One API key for pages, media, repositories, search and trends.
- One JSON envelope: `data` plus `meta.lookupStatus`, `meta.creditsCharged`, `meta.cached`.
- Cache hits cost 0 credits. A verified `not_found` bills once; 5xx responses and unconnected mapped routes cost 0.
- The same key works for REST, MCP and this CLI.

## Install

```bash
# one-off
npx -y cleanfetch-cli --help

# or install it
npm install -g cleanfetch-cli
```

Create a free key at <https://cleanfetch.dev/settings/apikeys> (30 credits on a first verified OAuth signup).

## Authenticate

```bash
npx -y cleanfetch-cli auth
# paste cf_live_...
```

`auth` saves the key under your user config with `0600` permissions and never writes it into the current project. The `CLEANFETCH_API_KEY` environment variable wins over the saved key.

```bash
export CLEANFETCH_API_KEY=cf_live_...
```

## Commands

### whoami

```bash
npx -y cleanfetch-cli whoami
# Account: user_...
# Plan:    free
# Credits: 30
```

### balance

```bash
npx -y cleanfetch-cli balance
# Credits: 30

npx -y cleanfetch-cli balance --json
```

### search

Searches the full catalog for 0 credits and returns operation ids, prices, availability and required params.

```bash
npx -y cleanfetch-cli search "youtube transcript"
npx -y cleanfetch-cli search "company jobs" --platform linkedin --limit 5
```

### call

Calls any operation by id or `/v1` path. GET params use `--param`; a JSON body uses `--json` and switches the method to POST unless `--method` says otherwise. `--raw` prints the upstream text for strict pipes.

```bash
# GET
npx -y cleanfetch-cli call hackernews/top --param limit=3

# POST
npx -y cleanfetch-cli call google-trends/interest \
  --json '{"keywords":["cleanfetch","scraping api"]}'

# explicit method
npx -y cleanfetch-cli call x/profile --param url=https://x.com/openbot --method GET

# pipe the envelope
npx -y cleanfetch-cli call hackernews/top --param limit=3 \
  | jq -r '.data.items[].title'
```

## Global flags

| Flag | Environment | Default |
| --- | --- | --- |
| `--api-key` | `CLEANFETCH_API_KEY` | saved config |
| `--base-url` | `CLEANFETCH_BASE_URL` | `https://api.cleanfetch.dev` |

## For agents

- MCP: `npx -y cleanfetch-cli-mcp` (stdio) or `https://api.cleanfetch.dev/mcp` (HTTP).
- Plain-text catalog and retry rules: <https://cleanfetch.dev/skill.md>.
- Errors and billing boundaries: <https://cleanfetch.dev/docs/errors>.
- CLI and agent patterns: <https://cleanfetch.dev/docs/cli-and-agents>.

The pattern that keeps context small: search first with `cleanfetch search` (0 credits), then call only the endpoint the agent chose.

## License

MIT

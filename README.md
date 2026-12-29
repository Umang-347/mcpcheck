<div align="center">

# mcpcheck

**Lint, audit, and score your MCP server — then drop a trust badge in your README.**

[![npm version](https://img.shields.io/npm/v/mcpcheck.svg)](https://www.npmjs.com/package/mcpcheck)
[![CI](https://github.com/Umang-347/mcpcheck/actions/workflows/ci.yml/badge.svg)](https://github.com/Umang-347/mcpcheck/actions/workflows/ci.yml)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![node >= 18](https://img.shields.io/badge/node-%3E%3D18-3c873a.svg)](#requirements)

</div>

![mcpcheck auditing the flawed example server](docs/demo.svg)

`mcpcheck` connects to any [Model Context Protocol](https://modelcontextprotocol.io) server, reads what it **declares** (it never calls your tools), checks it against 21 rules across protocol, schema, safety, and docs, and returns a **0–100 trust score**, a **README badge**, and reports for CI.

## Quick start

```bash
# Audit a stdio server — same command you'd put in claude_desktop_config.json
npx -y mcpcheck npx -y @modelcontextprotocol/server-everything

# Audit the bundled examples (no install needed inside a clone)
npx -y mcpcheck examples/clean-server.mjs      # 100/100  A+
npx -y mcpcheck examples/flawed-server.mjs     # 20/100   F

# Audit a remote server
npx -y mcpcheck https://example.com/mcp --header "Authorization: Bearer $TOKEN"

# Write a badge for your README
npx -y mcpcheck node dist/server.js --badge    # → mcpcheck-badge.svg
```

## What it checks

21 rules in four categories — see [docs/rules.md](docs/rules.md) for every rule and how to fix it.

| Category | Rules | Examples |
| --- | --- | --- |
| **Protocol & lifecycle** | MCP101–MCP105 | `serverInfo` name/version, advertised capabilities, ping, `instructions`, list errors |
| **Tool schema & documentation** | MCP201–MCP208 | tool & parameter descriptions, naming, object `inputSchema`, `required` consistency, behavior annotations, `additionalProperties` |
| **Safety & security** | MCP301–MCP306 | prompt-injection phrases, hidden Unicode / HTML comments / encoded blobs, webhook & paste-site URLs, shell/destructive/credential capabilities, arbitrary URL inputs, context-exfiltration instructions |
| **Docs, resources & prompts** | MCP104, MCP401–MCP402 | resource descriptions & `mimeType`, prompt & argument descriptions |

### Scoring

Start at **100**. Each rule deducts once when it fires, no matter how many findings it produces:

| Severity | Deduction | Examples |
| --- | --- | --- |
| error | −10 | missing tool description, prompt injection, broken `required` |
| warn | −4 | too-short description, missing annotations, shell execution |
| info | −1 | no `instructions`, missing `additionalProperties: false` |

| Score | 95–100 | 90–94 | 80–89 | 70–79 | 60–69 | 0–59 |
| --- | --- | --- | --- | --- | --- | --- |
| **Grade** | A+ | A | B | C | D | F |

## Usage

```text
mcpcheck [options] <server...>
```

`<server...>` is either a command that launches a stdio server, or an `http(s)` URL.

```bash
# stdio: explicit command (flags after the command are fine)
mcpcheck node dist/server.js --env API_KEY=sk-... --cwd ./server
mcpcheck "python server.py --port 8080"          # quoted command works too
mcpcheck ./server.js                             # local .js / .mjs / .cjs / .py auto-detected

# remote: streamable HTTP by default, SSE on request
mcpcheck https://example.com/mcp --header "Authorization: Bearer $TOKEN"
mcpcheck https://example.com/sse --transport sse
```

### Options

| Option | Description |
| --- | --- |
| `-t, --transport <kind>` | `auto` (default), `stdio`, `http`, or `sse` |
| `-H, --header <header>` | HTTP header for remote servers, e.g. `"Authorization: Bearer x"` (repeatable) |
| `-e, --env <pair>` | Extra env var `KEY=VALUE` for stdio servers (repeatable) |
| `--cwd <dir>` | Working directory for stdio servers |
| `--timeout <ms>` | Connect and request timeout (default `15000`) |
| `--json` / `--sarif` / `--markdown` | Print a single machine-readable report to stdout |
| `--json-file <path>` | Also write the JSON report to a file |
| `--sarif-file <path>` | Also write a SARIF 2.1.0 report (GitHub code scanning, CI dashboards) |
| `--markdown-file <path>` | Also write a Markdown summary (GitHub job summaries) |
| `--badge` | Write an SVG badge to `mcpcheck-badge.svg` |
| `--badge-file <path>` | Write the SVG badge to a custom path (implies `--badge`) |
| `--fail-on <level>` | Exit `1` on findings at `error` (default), `warn`, `info`, or `none` |
| `--fail-under <score>` | Exit `1` when the score is below `<score>` |
| `--no-color` | Disable ANSI colors |
| `--list-rules` | Print every rule and exit |
| `-v, --version` | Print the version |

**Exit codes:** `0` passed · `1` policy failed (`--fail-on` / `--fail-under`) · `2` usage or connection error.

### Requirements

- Node.js **18+**
- Stdio servers are spawned with a minimal, safe environment (`PATH`, `HOME`, etc. — the same defaults as the official MCP SDK). Pass secrets explicitly with `--env`.

## Add a badge to your README

```bash
npx -y mcpcheck node dist/server.js --badge
git add mcpcheck-badge.svg && git commit -m "docs: add mcpcheck badge"
```

```md
[![mcpcheck](mcpcheck-badge.svg)](https://github.com/Umang-347/mcpcheck)
```

The badge shows your grade and score at the time you ran the audit — regenerate it when your server changes.

## GitHub Actions

A composite action lives in [`action.yml`](action.yml). It runs the audit, writes the badge, JSON, SARIF and Markdown reports, and appends the summary to the job page:

```yaml
name: mcpcheck

on: [push, pull_request]

jobs:
  audit:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npm ci && npm run build
      - uses: Umang-347/mcpcheck@main
        with:
          target: "node dist/server.js"
          fail-under: "80"
          badge-path: mcpcheck-badge.svg
```

Or run the CLI directly with full control:

```yaml
      - run: |
          npx -y mcpcheck node dist/server.js \
            --fail-under 80 \
            --badge-file mcpcheck-badge.svg \
            --json-file mcpcheck-report.json \
            --sarif-file mcpcheck-report.sarif \
            --markdown-file mcpcheck-report.md
      - run: cat mcpcheck-report.md >> "$GITHUB_STEP_SUMMARY"
      - uses: github/codeql-action/upload-sarif@v3
        if: always()
        with:
          sarif_file: mcpcheck-report.sarif
```

## Programmatic API

```ts
import { audit, formatReport, renderBadge } from "mcpcheck";

const report = await audit({ args: ["node", "dist/server.js"] });

console.log(report.summary.score, report.summary.grade); // 92 "A"
console.log(formatReport(report));

const svg = renderBadge({ score: report.summary.score, grade: report.summary.grade });
```

Lower-level pieces are exported too: `collectSnapshot`, `scan`, `buildReport`, `buildSarif`, `formatMarkdown`, `RULES`, and all types.

## How it works

1. **Connect** — spawns a stdio server (or connects over Streamable HTTP / SSE) with the official `@modelcontextprotocol/sdk` client.
2. **Collect declarations** — reads `serverInfo`, capabilities, `instructions`, and paginates `tools/list`, `resources/list`, and `prompts/list`. It also sends the protocol `ping`. **No tool, resource, or prompt is ever executed.**
3. **Scan** — runs all 21 rules against the collected snapshot.
4. **Report** — score, grade, findings grouped by rule, plus badge / JSON / SARIF / Markdown output.

### Design notes

- **Never calls tools.** Auditing a hostile server cannot make it run a command through `tools/call`. You should still only audit servers you trust: a malicious server controls its own initialize response.
- **Static + live.** Protocol checks come from a real handshake; safety checks read every string a model would read — tool names, titles, descriptions, parameter docs, enum values, annotations, instructions, resources, and prompts.
- **Advisory rules stay advisory.** Powerful-but-legitimate tools (shell, file writers, credential tools) are warnings, not errors. Declare `destructiveHint` / `openWorldHint` and document them, or tune `--fail-on` / `--fail-under` in CI.
- **Deterministic scoring.** Same declarations in, same score out — no LLM-as-judge, no network calls other than your server.

## Development

```bash
npm install
npm run typecheck
npm run build
npm test              # 79 tests, including end-to-end audits over stdio and HTTP
npm run docs          # regenerate docs/rules.md from the rule registry
node scripts/render-demo.mjs 34   # regenerate docs/demo.svg (after npm run build)
```

```
src/
  cli.ts          command-line entry point
  index.ts        programmatic API
  connect.ts      transports, discovery, timeouts
  scan.ts         rule runner, scoring, exit policy
  report.ts       report model
  rules/          protocol, schema, safety, docs rules + registry
  output/         console, badge (SVG), SARIF, Markdown formatters
examples/         clean-server.mjs (100/100) and flawed-server.mjs (20/100)
test/             vitest suite (unit + e2e + CLI)
docs/             rules reference and generated demo SVG
```

## License

[MIT](LICENSE)

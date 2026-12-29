<div align="center">

# mcpcheck

**Audit your MCP server. Get a 0–100 trust score, a README badge, and reports CI can gate on.**

[![npm version](https://img.shields.io/npm/v/mcpcheck.svg)](https://www.npmjs.com/package/mcpcheck)
[![CI](https://github.com/Umang-347/mcpcheck/actions/workflows/ci.yml/badge.svg)](https://github.com/Umang-347/mcpcheck/actions/workflows/ci.yml)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![node >= 18](https://img.shields.io/badge/node-%3E%3D18-3c873a.svg)](#requirements)
[![25 rules](https://img.shields.io/badge/rules-25-6f42c1.svg)](docs/rules.md)
[![docs site](https://img.shields.io/badge/docs-landing%20page-0969da.svg)](https://umang-347.github.io/mcpcheck/)

[Quick start](#quick-start) · [Rules](#what-it-checks) · [Configuration](#configuration--multi-server-audits) · [GitHub Actions](#github-actions) · [API](#programmatic-api) · [Contributing](CONTRIBUTING.md)

</div>

![mcpcheck auditing the flawed example server](docs/demo.svg)

`mcpcheck` connects to any [Model Context Protocol](https://modelcontextprotocol.io) server, reads what it **declares** — it never calls your tools, reads your resources, or fetches your prompts — and checks it against **25 rules** across protocol, schema, safety, and docs. You get a **0–100 trust score**, a **shields-style SVG badge** for your README, and six output formats for humans and CI.

```console
$ npx -y mcpcheck examples/flawed-server.mjs
  Score    15/100 F  ████░░░░░░░░░░░░░░░░░░░░
  Checks   Protocol 99 · Schema 61 · Safety 58 · Docs 97
  ✖ 7 errors   ⚠ 12 warnings   ℹ 22 info
```

<p align="center">
  <a href="docs/report.html"><img src="docs/report.png" alt="mcpcheck HTML report for the flawed example server — 15/100 grade F with category bars and findings grouped by rule" width="820"></a>
  <br>
  <sub>The self-contained HTML report (<code>--html-file</code>) for <code>examples/flawed-server.mjs</code>. No scripts, no external requests, light &amp; dark aware. <a href="docs/report.html">Open the live report →</a></sub>
</p>

## Quick start

```bash
# Audit a stdio server — the same command you'd put in claude_desktop_config.json
npx -y mcpcheck npx -y @modelcontextprotocol/server-everything

# Audit the bundled examples (inside a clone, no install needed)
npx -y mcpcheck examples/clean-server.mjs      # 100/100  A+
npx -y mcpcheck examples/flawed-server.mjs     # 15/100   F

# Audit a remote server
npx -y mcpcheck https://example.com/mcp --header "Authorization: Bearer $TOKEN"

# Write a badge + HTML report for your README
npx -y mcpcheck node dist/server.js --badge --html-file report.html

# Audit every server in a config file, concurrently
npx -y mcpcheck --config examples/mcpcheck.json
```

## Highlights

- **25 rules in 4 categories** — handshake and capabilities, JSON Schema quality, prompt-injection and exfiltration patterns, and resource/prompt documentation. Every rule is documented with examples and a fix in [docs/rules.md](docs/rules.md).
- **Never executes tools.** Only `initialize`, `ping`, and the `list` methods are sent. Auditing a server cannot trigger a side effect through `tools/call`.
- **Six output formats.** Console, JSON, Markdown, SARIF 2.1.0 (GitHub code scanning), a self-contained HTML report, and an SVG badge.
- **Every transport.** stdio (with flags passed straight through to your server), Streamable HTTP, and SSE, with custom headers, env vars, working directory, and timeouts.
- **Bring your existing config.** Native `mcpcheck.json`, Claude Desktop / Cursor `mcpServers`, and VS Code `servers` dialects are all understood. Multi-server audits run concurrently and score by the worst server.
- **CI-ready policy.** `--fail-on error|warn|info|none`, `--fail-under <score>`, distinct exit codes, SARIF for code scanning, and a GitHub Action with a job summary and outputs.
- **Tune it honestly.** `--ignore MCP208,MCP104` (or `ignore` in config) disables rules with validation and a visible note in every report.
- **Deterministic and private.** No LLM-as-judge, no accounts, no telemetry, no network calls beyond the server you point it at.

## What it checks

25 rules across four categories. See [docs/rules.md](docs/rules.md) for each rule's rationale, examples, and remediation.

| Category | Rules | What it covers |
| --- | --- | --- |
| **Protocol & lifecycle** | 5 · `MCP101`–`MCP106` | `serverInfo` name/version, advertised capabilities, ping health, complete list methods, self-describing server metadata (`title` / `description`) |
| **Tool schema & documentation** | 10 · `MCP201`–`MCP210` | tool & parameter descriptions and quality, tool naming, object `inputSchema`, `required` consistency, behavior annotations, `additionalProperties`, `outputSchema`, tool titles |
| **Safety & security** | 6 · `MCP301`–`MCP306` | prompt-injection phrases, hidden Unicode / HTML comments / encoded blobs, suspicious webhook & paste-site URLs, dangerous capabilities (shell, destructive, credentials), arbitrary URL inputs, context-exfiltration instructions |
| **Docs, resources & prompts** | 4 · `MCP104`, `MCP401`–`MCP403` | `instructions`, resource descriptions & MIME types, valid resource URI schemes, prompt & argument descriptions |

### Scoring

Start at **100**. Each rule deducts points **once** when it fires, no matter how many findings it produces — so one messy tool can't bury the rest of the report. The overall score is clamped at 0, and each category is scored independently from its own rules so you can see where a server is weak.

| Severity | Deduction | Examples |
| --- | --- | --- |
| `error` | −10 | missing tool description, `required` field not in schema, prompt injection, hidden content |
| `warn` | −4 | thin description, missing annotations, shell execution capability, arbitrary URL input |
| `info` | −1 | no `instructions`, missing `additionalProperties: false`, no tool `title` or `outputSchema` |

| Score | 95–100 | 90–94 | 80–89 | 70–79 | 60–69 | 0–59 |
| --- | --- | --- | --- | --- | --- | --- |
| **Grade** | A+ | A | B | C | D | F |

Powerful-but-legitimate capabilities (shell access, file writers, credential tools) are **warnings**, not errors. Declare `destructiveHint` / `openWorldHint`, document the tool well, and gate with `--fail-on` / `--fail-under`. Ignored rules are removed from findings, scores, and SARIF, and are listed in the report.

## Usage

```text
mcpcheck [options] [server...]
```

Each `<server>` is either a command that launches a stdio server or an `http(s)` URL. Trailing flags after a server command are passed to the server, not to `mcpcheck`. You can pass several targets; they are audited concurrently and combined into one report.

```bash
# stdio: explicit command (flags after the command go to the server)
mcpcheck node dist/server.js --env API_KEY=sk-... --cwd ./server

# quoted command string, or a local script that is auto-detected
mcpcheck "python server.py --port 8080"
mcpcheck ./server.js

# remote: Streamable HTTP by default, SSE on request
mcpcheck https://example.com/mcp --header "Authorization: Bearer $TOKEN"
mcpcheck https://example.com/sse --transport sse

# write every artifact at once
mcpcheck node dist/server.js \
  --badge-file mcpcheck-badge.svg \
  --html-file mcpcheck-report.html \
  --json-file mcpcheck-report.json \
  --sarif-file mcpcheck-report.sarif \
  --markdown-file mcpcheck-report.md \
  --fail-under 80
```

### Options

| Option | Description |
| --- | --- |
| `-c, --config <path>` | Audit every server in a config file (mcpcheck, Claude Desktop/Cursor, or VS Code `mcp.json`) |
| `-t, --transport <kind>` | `auto` (default), `stdio`, `http`, or `sse` |
| `-H, --header <header>` | HTTP header for remote servers, e.g. `"Authorization: Bearer x"` (repeatable) |
| `-e, --env <pair>` | Extra env var `KEY=VALUE` for stdio servers (repeatable) |
| `--cwd <dir>` | Working directory for stdio servers |
| `--timeout <ms>` | Connect and request timeout (default `15000`) |
| `--ignore <ids>` | Rule IDs to skip, comma-separated or repeated (e.g. `MCP208,MCP104`) |
| `--json` / `--sarif` / `--markdown` / `--html` | Print one machine-readable report to stdout (mutually exclusive) |
| `--json-file <path>` | Also write the JSON report to a file |
| `--sarif-file <path>` | Also write a SARIF 2.1.0 report (GitHub code scanning, CI dashboards) |
| `--markdown-file <path>` | Also write a Markdown summary (GitHub job summaries) |
| `--html-file <path>` | Also write the self-contained HTML report |
| `--badge` | Write an SVG badge to `mcpcheck-badge.svg` |
| `--badge-file <path>` | Write the SVG badge to a custom path (implies `--badge`) |
| `--fail-on <level>` | Exit `1` on findings at `error` (default), `warn`, `info`, or `none` |
| `--fail-under <score>` | Exit `1` when the score is below `<score>` (0–100) |
| `--no-color` | Disable ANSI colors |
| `--list-rules` | Print every rule and exit |
| `-v, --version` | Print the version |

**Exit codes**

| Code | Meaning |
| --- | --- |
| `0` | Audit completed and the policy passed |
| `1` | Policy failed — findings at or above `--fail-on`, or score below `--fail-under` |
| `2` | Usage, configuration, or connection error (for multi-server audits, any unreachable server) |

With a multi-server config, policy is checked against the **worst** score and the combined finding counts; the individual server reports are still included in every output.

### Requirements

- Node.js **18+**
- Stdio servers are spawned with a minimal, safe environment (`PATH`, `HOME`, etc. — the same defaults as the official MCP SDK). Pass secrets explicitly with `--env` or the config `env` map.

## Configuration & multi-server audits

Keep one `mcpcheck.json` (or `.mcpcheckrc.json`) in your repo and run `mcpcheck` with no target — the file is discovered automatically in the current directory. Or reuse the config your client already has.

```json
{
  "servers": {
    "weather": {
      "command": "node",
      "args": ["dist/server.js"],
      "env": { "LOG_LEVEL": "info" }
    },
    "billing": {
      "url": "https://billing.example.com/mcp",
      "headers": { "Authorization": "Bearer …" }
    },
    "quick": "npx -y @modelcontextprotocol/server-everything"
  },
  "ignore": ["MCP208"],
  "failOn": "warn",
  "failUnder": 80,
  "timeout": 15000,
  "concurrency": 4
}
```

**Supported dialects**

| Shape | Typical source |
| --- | --- |
| `{ "servers": { "<name>": { command, args, env, cwd, type } \| { url, headers } \| "command string" } }` | `mcpcheck.json` / `.mcpcheckrc.json` (object form) |
| `{ "servers": [ { "name": "...", ... } ] }` | `mcpcheck.json` (array form) |
| `{ "mcpServers": { "<name>": { command, args, env, ... } } }` | Claude Desktop / Cursor `claude_desktop_config.json`, `.cursor/mcp.json` |
| `{ "servers": { "<name>": { "type": "stdio" \| "http" \| "sse", command, args, env, cwd, url, headers } } }` | VS Code `.vscode/mcp.json` |

- **Top-level lint settings** (optional): `ignore` (rule IDs), `failOn` (`error` \| `warn` \| `info` \| `none`), `failUnder` (0–100), `timeout` (ms), `concurrency` (1–16, default `4`).
- **Relative paths**: a server's `cwd` defaults to the directory containing the config file, so `node dist/server.js` resolves like it does in your client config. Override per server with `cwd`.
- **Precedence**: explicit CLI flags override config values (for example `--fail-on info` beats `"failOn": "warn"`). `ignore` lists are merged, and `--timeout` overrides `timeout`.
- **Discovery**: `.mcpcheckrc.json` is checked first, then `mcpcheck.json`. A discovered config's lint settings also apply to a CLI target; a config with servers and a positional target together is an error only when you pass `--config` explicitly.
- **Single vs. many**: a config with one server produces the same plain report as the CLI. Two or more produce a combined report where `summary.score` is the **lowest** server score, `summary.averageScore` is the mean, and each server's full report lives in `results`.
- **Failures are isolated**: an unreachable server is recorded in `results` with its error while the rest are still audited; the run exits `2`.

## Ignoring rules

```bash
mcpcheck node dist/server.js --ignore MCP208,MCP104
mcpcheck node dist/server.js --ignore MCP208 --ignore MCP104   # repeatable
```

Unknown rule IDs are rejected with exit code `2` and a pointer to `mcpcheck --list-rules`. Ignored rules produce no findings, do not affect any score, are omitted from SARIF results, and are listed in console, Markdown, HTML, JSON (`ignoredRules`), and multi-server reports.

## Add a badge to your README

```bash
npx -y mcpcheck node dist/server.js --badge
git add mcpcheck-badge.svg && git commit -m "docs: add mcpcheck badge"
```

```md
[![mcpcheck](mcpcheck-badge.svg)](https://github.com/Umang-347/mcpcheck)
```

The badge is a static, shields-style SVG generated locally — no network calls, no external badge service. It shows your grade and score at the time you ran the audit, so regenerate it when the server changes (or let the GitHub Action do it).

## GitHub Actions

A composite action lives in [`action.yml`](action.yml). It runs the audit, writes the badge, JSON, SARIF, HTML and Markdown reports, appends the Markdown summary to the job page, and exposes outputs.

```yaml
name: mcpcheck

on: [push, pull_request]

jobs:
  audit:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
      - uses: actions/setup-node@v5
        with:
          node-version: 22
      - run: npm ci && npm run build
      - uses: Umang-347/mcpcheck@main
        id: mcpcheck
        with:
          target: "node dist/server.js"
          fail-under: "80"
          badge-path: mcpcheck-badge.svg
          html-path: mcpcheck-report.html
      - run: echo "Score ${{ steps.mcpcheck.outputs.score }} (${{ steps.mcpcheck.outputs.grade }})"
```

Audit a whole config file instead of a single target:

```yaml
      - uses: Umang-347/mcpcheck@main
        with:
          config: examples/mcpcheck.json
          ignore: MCP208
          fail-on: warn
```

**Inputs**

| Input | Default | Description |
| --- | --- | --- |
| `target` | — | Command that launches a stdio server, or an `http(s)` URL |
| `config` | — | Config file to audit every listed server (takes precedence over `target`) |
| `transport` | `auto` | `auto`, `stdio`, `http`, or `sse` for `target` |
| `headers` | — | Extra HTTP headers for remote targets, one `Name: Value` per line |
| `ignore` | — | Comma-separated rule IDs to skip |
| `fail-on` | `error` | `error`, `warn`, `info`, or `none` |
| `fail-under` | — | Minimum passing score (0–100) |
| `badge-path` | `mcpcheck-badge.svg` | Where to write the SVG badge |
| `report-path` | `mcpcheck-report.json` | Where to write the JSON report |
| `sarif-path` | `mcpcheck-report.sarif` | Where to write the SARIF report |
| `html-path` | `mcpcheck-report.html` | Where to write the HTML report |
| `markdown-path` | `mcpcheck-report.md` | Where to write the Markdown summary (also appended to `$GITHUB_STEP_SUMMARY`) |
| `version` | `latest` | mcpcheck version to run |

**Outputs**: `score`, `grade`, `badge-path`, `report-path`, `sarif-path`, `html-path`, `markdown-path`.

Or run the CLI directly and upload SARIF to code scanning:

```yaml
      - run: |
          npx -y mcpcheck node dist/server.js \
            --fail-under 80 \
            --badge-file mcpcheck-badge.svg \
            --html-file mcpcheck-report.html \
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
import {
  audit,
  auditServers,
  loadConfigFile,
  renderBadge,
  renderHtmlReport,
  formatReport,
  formatMultiReport,
} from "mcpcheck";

// One server
const report = await audit({ args: ["node", "dist/server.js"] }, { ignore: ["MCP208"] });
console.log(report.summary.score, report.summary.grade); // 92 "A"
console.log(formatReport(report));

// Badge + HTML report from the same result
const svg = renderBadge({ score: report.summary.score, grade: report.summary.grade });
const html = renderHtmlReport(report);

// Many servers, concurrently, with failures captured per server
const config = loadConfigFile("mcpcheck.json");
const multi = await auditServers(config.servers, {
  concurrency: config.concurrency,
  ignore: config.ignore,
  timeoutMs: config.timeoutMs,
});
console.log(multi.summary.score, multi.summary.averageScore, multi.summary.unreachable);
```

Everything else is exported too: `collectSnapshot`, `scan`, `buildReport`, `buildMultiReport`, `auditOne`, `parseConfig`, `findConfigFile`, `ConfigError`, `renderHtmlReport`, `isMultiReport`, `buildSarif`, `buildMultiSarif`, `formatMarkdown`, `formatMultiMarkdown`, `formatRuleList`, `shouldFail`, `resolveIgnoredRules`, `unknownRuleIds`, `RULES`, `RULES_BY_ID`, `PENALTIES`, `gradeFor`, `colorFor`, `CATEGORIES`, and all types.

## How it works

1. **Connect** — spawns a stdio server (or connects over Streamable HTTP / SSE) with the official `@modelcontextprotocol/sdk` client.
2. **Collect declarations** — reads `serverInfo`, capabilities, `instructions`, and paginates `tools/list`, `resources/list`, and `prompts/list`. It also sends the protocol `ping`. **No tool, resource, or prompt is ever executed.**
3. **Scan** — runs all 25 rules against the collected snapshot and computes the score, grade, and category scores.
4. **Report** — console, JSON, Markdown, SARIF, HTML, and badge from the same report model.

### Design notes

- **Never calls tools.** Auditing a hostile server cannot make it run a command through `tools/call`. You should still only audit servers you trust enough to launch: a malicious server controls its own `initialize` response and list payloads.
- **Static + live.** Protocol checks come from a real handshake; safety checks read every string a model would read — tool names, titles, descriptions, parameter docs, enum values, annotations, instructions, resources, and prompts.
- **Advisory rules stay advisory.** Powerful-but-legitimate tools are warnings, not errors. Declare `destructiveHint` / `openWorldHint` and document them, or tune `--fail-on` / `--fail-under` in CI.
- **Deterministic scoring.** Same declarations in, same score out — no LLM judge, no randomness, no network calls other than your server.
- **Safe reports.** Server-provided strings are escaped in HTML/Markdown/SARIF; the HTML report has inline CSS, no scripts, and no external resources.

## Development

```bash
npm install
npm run typecheck
npm run build
npm test                  # 135 tests: unit, HTTP/SSE, HTML, config, multi-server, CLI end-to-end
npm run docs              # regenerate docs/rules.md from the rule registry
node scripts/render-demo.mjs 36   # regenerate docs/demo.svg from a live audit (after npm run build)
```

```
src/
  cli.ts          command-line entry point
  index.ts        programmatic API
  connect.ts      transports, discovery, timeouts
  config.ts       config dialects, validation, auto-discovery
  multi.ts        concurrent multi-server audits, failure isolation
  scan.ts         rule runner, scoring, ignore lists, exit policy
  report.ts       report model
  rules/          protocol, schema, safety, docs rules + registry
  output/         console, badge (SVG), HTML, Markdown, SARIF formatters
examples/         clean-server.mjs (100/100), flawed-server.mjs (15/100), mcpcheck.json
test/             vitest suite (unit + e2e + CLI)
docs/             rules reference, demo SVG, sample HTML report, landing page
scripts/          rule doc generator and demo renderer
```

The HTML report demo and landing page are plain files under `docs/`:

- [`docs/index.html`](docs/index.html) — landing page (GitHub Pages source: `main` / `/docs`)
- [`docs/report.html`](docs/report.html) — sample HTML report for the flawed example
- [`docs/rules.md`](docs/rules.md) — generated rule reference

## Contributing

Contributions are welcome — new rules, better messages, fixtures, docs, and bug reports. Start with [CONTRIBUTING.md](CONTRIBUTING.md) (it includes a step-by-step guide to adding a rule) and our [Code of Conduct](CODE_OF_CONDUCT.md). Found a security issue? See [SECURITY.md](SECURITY.md). Notable changes are tracked in [CHANGELOG.md](CHANGELOG.md).

## License

[MIT](LICENSE) © Umang Gupta

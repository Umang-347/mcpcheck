# Changelog

All notable changes to `mcpcheck` are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] — 2026-12-30

Initial public release.

### Added

- **CLI** (`mcpcheck [options] [server...]`) that connects to any MCP server over **stdio**,
  **Streamable HTTP**, or **SSE**; trailing flags after a server command are passed through.
  Supports multiple positional targets (audited concurrently), quoted command strings, and local
  `.js` / `.mjs` / `.cjs` / `.py` files.
- **25 rules** in four categories, each linking back to a concrete fix:
  - Protocol & lifecycle (5): `MCP101`–`MCP103`, `MCP105`, `MCP106`
  - Tool schema & documentation (10): `MCP201`–`MCP210`
  - Safety & security (6): `MCP301`–`MCP306`
  - Docs, resources & prompts (4): `MCP104`, `MCP401`–`MCP403`
- **0–100 trust score** with letter grades (`A+` to `F`), per-category scores, and single-deduction
  scoring per fired rule (`error` −10, `warn` −4, `info` −1).
- **Six output formats**: colored console report, JSON, Markdown, SARIF 2.1.0, a self-contained
  HTML report (no scripts, no external requests, light/dark aware), and a shields-style SVG badge.
- **Config files & multi-server audits** with three dialects: native `mcpcheck.json` /
  `.mcpcheckrc.json` (`servers` object or array), Claude Desktop / Cursor (`mcpServers`), and
  VS Code (`servers` with `type` / `url` / `headers`). Shared `ignore`, `failOn`, `failUnder`,
  `timeout`, and `concurrency` (1–16) settings; auto-discovery in the current directory; CLI flags
  override config values. Multi-server reports combine results with the worst score as the overall
  score plus an average and reachability count.
- **Rule ignoring** via `--ignore MCP208,MCP104` or the config `ignore` array, with validation of
  unknown rule IDs and reporting of ignored rules in every output format.
- **CI policy controls**: `--fail-on error|warn|info|none`, `--fail-under <score>`, and exit codes
  `0` (passed), `1` (policy failed), `2` (usage, config, or connection error).
- **GitHub Action** (`action.yml`) with inputs for target/config, headers, ignore, failure
  thresholds and output paths, plus `score`, `grade`, and artifact path outputs and an automatic
  job summary.
- **Programmatic API** exported from `mcpcheck`: `audit`, `auditOne`, `auditServers`,
  `buildMultiReport`, `collectSnapshot`, `scan`, `buildReport`, `parseConfig`, `loadConfigFile`,
  `findConfigFile`, `renderHtmlReport`, `renderBadge`, `buildSarif`, `buildMultiSarif`,
  `formatReport`, `formatMultiReport`, `formatMarkdown`, `formatMultiMarkdown`, `RULES`, and all
  types.
- **Documentation**: README, generated rule reference (`docs/rules.md`), sample HTML report
  (`docs/report.html`), console demo SVG, and a landing page suitable for GitHub Pages
  (`docs/index.html`).
- **Examples**: `examples/clean-server.mjs` (100/100), `examples/flawed-server.mjs` (15/100), and
  `examples/mcpcheck.json` for multi-server audits.
- **Project health**: unit, integration, and end-to-end CLI tests; CI matrix on Ubuntu and Windows
  with Node 20 and 22; issue templates, PR template, Dependabot, security policy, and a release
  workflow using npm trusted publishing with provenance.

[0.1.0]: https://github.com/Umang-347/mcpcheck/releases/tag/v0.1.0

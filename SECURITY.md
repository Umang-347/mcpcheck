# Security policy

## Supported versions

The latest `0.x` release receives security fixes.

| Version | Supported |
| --- | --- |
| 0.1.x | ✅ |
| < 0.1 | ❌ |

## Reporting a vulnerability

Please **do not** open a public issue for security problems. Report them privately by email to
**gumang420@gmail.com** with `mcpcheck security` in the subject line. Include:

- a description of the issue and its impact,
- steps to reproduce (a proof of concept if possible),
- the `mcpcheck` version and your Node.js version,
- any suggested fix or mitigation.

You can expect an acknowledgement within 72 hours and a fix or mitigation plan within 7 days.
Once a fix is released, credit is given in the changelog unless you ask to stay anonymous.

## Scope and threat model

`mcpcheck` is a **static audit tool**. Understanding what it does — and deliberately does not do —
matters when interpreting the results.

What `mcpcheck` does:

- Performs an MCP handshake and calls only discovery methods: `initialize`, `ping`,
  `tools/list`, `resources/list`, `prompts/list` (with pagination).
- **Never** calls `tools/call`, `resources/read`, `prompts/get`, or any other method that executes
  server-side behavior.
- Runs stdio servers with the minimal default environment from the official MCP SDK; secrets are
  only passed when you supply them with `--env`.
- Writes the HTML report as static markup with inline CSS only — no scripts, no external
  resources — and escapes all server-provided strings.

What `mcpcheck` cannot do:

- It cannot make a malicious server safe. A hostile server controls its own `initialize`
  response and list payloads; auditing it still starts a process or makes an HTTP request that
  you choose to point at it. **Only audit servers you trust enough to launch or contact.**
- A high score is not a security guarantee. It means the server declares complete, well-formed
  metadata without obvious red flags. The 25 rules are heuristics for quality and safety, not a
  formal verification.
- Remote targets (HTTP/SSE) are contacted over the network as configured; `mcpcheck` does not
  probe other endpoints or fetch URLs found in declarations.

Reports of the following are especially welcome:

- ways to make `mcpcheck` execute a tool, resource read, or prompt despite the discovery-only
  design,
- injection (script, HTML, terminal escape, or Markdown) through server-controlled strings into
  any report format,
- SSRF-style behavior beyond the target URL explicitly provided by the user,
- denial of service from malformed server responses (unbounded memory or hangs).

## Dependency updates

Dependencies are monitored by Dependabot (npm, GitHub Actions) and updated via pull requests that
run the full test suite and CI matrix before merge.

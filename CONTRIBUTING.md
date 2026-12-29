# Contributing to mcpcheck

Thanks for wanting to make MCP servers more trustworthy! Contributions of every size are welcome:
new rules, better rule copy, bug fixes, output polish, docs, and examples.

This guide covers the essentials. By participating you agree to follow our
[Code of Conduct](CODE_OF_CONDUCT.md).

## Good first contributions

- **Propose a rule** — open a "New rule" issue (or a PR) with a real-world false negative it catches.
- **Improve a rule's message or fix hint** — findings should tell people exactly what to change.
- **Add fixtures** — servers that exercise stdio, HTTP, pagination, or unusual schema shapes.
- **Docs and examples** — clearer explanations, screenshots, config samples for popular hosts.

## Development setup

Requirements: **Node.js 18+** and npm.

```bash
git clone https://github.com/Umang-347/mcpcheck.git
cd mcpcheck
npm install
npm run typecheck
npm run build
npm test
```

Useful scripts:

| Command | What it does |
| --- | --- |
| `npm run build` | Bundle `src/` to `dist/` with tsup (CLI + library + types) |
| `npm run dev -- <args>` | Run the TypeScript CLI directly with tsx |
| `npm run typecheck` | Strict TypeScript check (`tsc --noEmit`) |
| `npm test` | Vitest suite: unit, integration, HTTP/SSE, HTML, and CLI end-to-end tests |
| `npm run docs` | Regenerate `docs/rules.md` from the rule registry |
| `node scripts/render-demo.mjs 36` | Regenerate `docs/demo.svg` from a live audit of the flawed example |

To try the CLI against the bundled fixtures:

```bash
node dist/cli.js examples/clean-server.mjs        # 100/100 A+
node dist/cli.js examples/flawed-server.mjs       # 15/100 F
node dist/cli.js --config examples/mcpcheck.json  # two servers, concurrent audit
```

## Project layout

```text
src/
  cli.ts            command-line entry point (commander)
  index.ts          public programmatic API
  connect.ts        stdio / Streamable HTTP / SSE transports and discovery
  config.ts         config dialects, validation, auto-discovery
  multi.ts          concurrent multi-server audits and failure isolation
  scan.ts           rule runner, scoring, ignore lists, exit policy
  report.ts         report model assembly
  types.ts          shared types
  rules/            protocol, schema, safety, docs rules + registry
  output/           console, badge (SVG), HTML, Markdown, SARIF formatters
examples/           clean-server.mjs, flawed-server.mjs, mcpcheck.json
test/               vitest suite
scripts/            rules doc generator, demo renderer
docs/               rule reference, demo SVG, sample report, landing page
```

## Adding a rule

Rules are plain objects in `src/rules/{protocol,schema,safety,docs}.ts` and registered in
`src/rules/index.ts`. Every rule runs against an in-memory `ServerSnapshot` and returns findings.

1. **Pick the category and ID.** IDs use `MCP<category><number>`: `1xx` protocol, `2xx` schema,
   `3xx` safety, `4xx` docs. Take the next free number in the category.
2. **Create the rule** with a stable `id`, kebab-case `title`, `severity` (`error`, `warn`, or
   `info`), and `check(snapshot)` that returns `{ message, target?, evidence?, help? }[]`.

   ```ts
   // src/rules/schema.ts
   {
     id: "MCP211",
     title: "example-rule",
     severity: "info",
     description: "One sentence on what the rule enforces.",
     help: "How to fix it, shown as the remediation in reports.",
     check: (snapshot) => {
       const findings = [];
       for (const tool of snapshot.tools) {
         if (/* problem */) {
           findings.push({
             target: tool.name,
             message: `Tool "${tool.name}" ...`,
             evidence: "...",
             help: "Add ...",
           });
         }
       }
       return findings;
     },
   }
   ```

3. **Register it** in the appropriate exported array in `src/rules/index.ts`.
4. **Write tests** in `test/rules.test.ts` (fires on a broken snapshot, does not fire on a clean
   one) and, if the rule needs mock servers, add cases to `test/connect.test.ts` or
   `test/helpers.ts`.
5. **Regenerate docs**: `npm run docs` updates `docs/rules.md`. If the rule changes the scoring of
   one of the bundled examples, update `examples/` and the expected numbers in the tests and
   README.
6. **Verify**: `npm run typecheck && npm run build && npm test`.

Rule guidelines:

- **Never execute tools, read resources, or fetch prompts.** Rules only inspect the snapshot.
- **Be deterministic and cheap.** No network calls, no randomness, no LLM calls.
- **Be precise.** Avoid false positives on valid servers; prefer `info`/`warn` unless the problem
  clearly breaks clients or endangers users.
- **Make findings actionable.** Say what is wrong, where, and how to fix it. Redact secrets and
  cap long evidence strings.
- **Do not multiply deductions.** A rule deducts once per audit no matter how many findings it
  returns, so report each affected tool (capped sensibly) in its findings.

## Changing scoring or output formats

Scoring lives in `src/scan.ts` (`PENALTIES`, `gradeFor`, `shouldFail`) and every output formatter
reads the same `Report` / `MultiReport` model from `src/types.ts`. If you change a formatter,
update its tests in `test/output.test.ts`, `test/html.test.ts`, or `test/multi.test.ts`, and check
that `docs/report.html` still renders well by regenerating it:

```bash
node dist/cli.js examples/flawed-server.mjs --fail-on none --html-file docs/report.html
```

## Pull request checklist

- [ ] `npm run typecheck` passes.
- [ ] `npm test` passes locally.
- [ ] New behavior has tests; bug fixes include a regression test.
- [ ] `npm run docs` was run if rules changed (`docs/rules.md` is committed).
- [ ] Public API changes are reflected in `src/index.ts` and the README.
- [ ] Commits are focused; PR description explains **what** and **why**.

Small, focused pull requests get reviewed faster. If you are planning a large change — new config
dialect, scoring model change, new transport — open an issue first so we can agree on the design.

## Releasing (maintainers)

1. Update `CHANGELOG.md` and the version in `package.json`.
2. Commit, tag `v<version>`, and push the tag. The release workflow publishes to npm with
   provenance and creates a GitHub release.
3. For the first publish, npm trusted publishing must be configured for this repository and
   workflow on npmjs.com (or run `npm publish --access public` locally after `npm login`).
4. Deploy docs: push `docs/` to GitHub Pages (Settings → Pages → Source: `main` / `/docs`).

## Questions

Open a [discussion or issue](https://github.com/Umang-347/mcpcheck/issues), or email
gumang420@gmail.com.

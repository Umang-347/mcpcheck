#!/usr/bin/env node
import { writeFileSync } from "node:fs";
import { Command, InvalidArgumentError, Option } from "commander";
import pico from "picocolors";
import { collectSnapshot, ConnectionError, type CollectOptions } from "./connect.js";
import { renderBadge } from "./output/badge.js";
import { formatReport, formatRuleList } from "./output/console.js";
import { formatMarkdown } from "./output/markdown.js";
import { buildSarif } from "./output/sarif.js";
import { buildReport } from "./report.js";
import { scan, shouldFail } from "./scan.js";
import type { Severity, TransportKind } from "./types.js";
import { VERSION } from "./version.js";

const TRANSPORTS = ["auto", "stdio", "http", "sse"] as const;
type CliTransport = (typeof TRANSPORTS)[number];

interface CliOptions {
  transport: CliTransport;
  header: string[];
  env: string[];
  cwd?: string;
  timeout: number;
  json?: boolean;
  sarif?: boolean;
  markdown?: boolean;
  jsonFile?: string;
  sarifFile?: string;
  markdownFile?: string;
  badge?: boolean;
  badgeFile?: string;
  failOn: "error" | "warn" | "info" | "none";
  failUnder?: number;
  color: boolean;
  listRules?: boolean;
}

function collect(value: string, previous: string[]): string[] {
  return [...previous, value];
}

function parseInteger(value: string): number {
  const n = Number(value);
  if (!Number.isFinite(n) || !Number.isInteger(n)) {
    throw new InvalidArgumentError(`Expected an integer, got ${JSON.stringify(value)}`);
  }
  return n;
}

function parsePositiveInteger(value: string): number {
  const n = parseInteger(value);
  if (n <= 0) throw new InvalidArgumentError("Expected a positive integer");
  return n;
}

function writeFile(path: string, content: string): void {
  try {
    writeFileSync(path, content, "utf8");
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`could not write ${path}: ${message}`);
  }
}

function countAtOrAbove(counts: Record<Severity, number>, level: "error" | "warn" | "info"): number {
  if (level === "error") return counts.error;
  if (level === "warn") return counts.error + counts.warn;
  return counts.error + counts.warn + counts.info;
}

async function run(server: string[], opts: CliOptions, program: Command): Promise<void> {
  const color = opts.color && pico.isColorSupported;

  if (opts.listRules) {
    process.stdout.write(formatRuleList(color));
    return;
  }

  if (server.length === 0) {
    program.error(
      "error: provide an MCP server command or URL\n\n  Example: mcpcheck npx -y @modelcontextprotocol/server-everything\n           mcpcheck https://example.com/mcp",
      { exitCode: 2 },
    );
  }
  if (!TRANSPORTS.includes(opts.transport)) {
    program.error(`error: --transport must be one of: ${TRANSPORTS.join(", ")}`, { exitCode: 2 });
  }
  if (opts.failUnder !== undefined && (opts.failUnder < 0 || opts.failUnder > 100)) {
    program.error("error: --fail-under must be between 0 and 100", { exitCode: 2 });
  }
  const stdoutFormats = [opts.json, opts.sarif, opts.markdown].filter(Boolean).length;
  if (stdoutFormats > 1) {
    program.error("error: use only one of --json, --sarif, --markdown for stdout", { exitCode: 2 });
  }

  const collectOptions: CollectOptions = {
    args: server,
    transport: opts.transport as CliTransport | TransportKind,
    headers: opts.header,
    env: opts.env,
    cwd: opts.cwd,
    timeoutMs: opts.timeout,
  };

  let snapshot;
  try {
    snapshot = await collectSnapshot(collectOptions);
  } catch (err) {
    const paint = pico.createColors(pico.isColorSupported);
    const message = err instanceof Error ? err.message : String(err);
    const detail = err instanceof ConnectionError ? err.detail : undefined;
    process.stderr.write(`${paint.red("mcpcheck error:")} ${message}\n`);
    if (detail) process.stderr.write(`${paint.dim(detail.slice(-800))}\n`);
    process.exit(2);
  }

  const result = scan(snapshot);
  const report = buildReport(snapshot, result);

  const badgePath = opts.badgeFile ?? (opts.badge ? "mcpcheck-badge.svg" : undefined);
  try {
    if (badgePath) writeFile(badgePath, renderBadge({ score: report.summary.score, grade: report.summary.grade }));
    if (opts.jsonFile) writeFile(opts.jsonFile, `${JSON.stringify(report, null, 2)}\n`);
    if (opts.sarifFile) writeFile(opts.sarifFile, `${JSON.stringify(buildSarif(report), null, 2)}\n`);
    if (opts.markdownFile) writeFile(opts.markdownFile, formatMarkdown(report));
  } catch (err) {
    program.error(`error: ${err instanceof Error ? err.message : String(err)}`, { exitCode: 2 });
  }

  if (opts.json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else if (opts.sarif) {
    process.stdout.write(`${JSON.stringify(buildSarif(report), null, 2)}\n`);
  } else if (opts.markdown) {
    process.stdout.write(formatMarkdown(report));
  } else {
    process.stdout.write(formatReport(report, { color, badgePath }));
  }

  if (shouldFail(report.summary, { failOn: opts.failOn, failUnder: opts.failUnder })) {
    const reasons: string[] = [];
    if (opts.failUnder !== undefined && report.summary.score < opts.failUnder) {
      reasons.push(`score ${report.summary.score} is below --fail-under ${opts.failUnder}`);
    }
    if (opts.failOn !== "none") {
      const count = countAtOrAbove(report.summary.counts, opts.failOn);
      if (count > 0) reasons.push(`${count} finding${count === 1 ? "" : "s"} at ${opts.failOn} level or higher (--fail-on ${opts.failOn})`);
    }
    process.stderr.write(`mcpcheck: failing build — ${reasons.join("; ")}\n`);
    process.exitCode = 1;
  }
}

const program = new Command();

program
  .name("mcpcheck")
  .description("Lint, audit, and score MCP servers — then show off a trust badge in your README.")
  .version(VERSION, "-v, --version", "print the mcpcheck version")
  .argument("[server...]", "command that launches an MCP server over stdio, or an http(s) URL")
  .option("-t, --transport <kind>", "transport: auto, stdio, http, or sse", "auto")
  .option("-H, --header <header>", 'HTTP header for http/sse targets, e.g. "Authorization: Bearer x" (repeatable)', collect, [])
  .option("-e, --env <pair>", "extra environment variable KEY=VALUE for stdio servers (repeatable)", collect, [])
  .option("--cwd <dir>", "working directory for stdio servers")
  .option("--timeout <ms>", "connect and request timeout in milliseconds", parsePositiveInteger, 15_000)
  .option("--json", "print the JSON report to stdout")
  .option("--sarif", "print a SARIF 2.1.0 report to stdout")
  .option("--markdown", "print a Markdown report to stdout")
  .option("--json-file <path>", "also write the JSON report to <path>")
  .option("--sarif-file <path>", "also write the SARIF report to <path>")
  .option("--markdown-file <path>", "also write the Markdown report to <path>")
  .option("--badge", "write an SVG badge to mcpcheck-badge.svg")
  .option("--badge-file <path>", "write the SVG badge to <path> (implies --badge)")
  .addOption(
    new Option("--fail-on <level>", "exit 1 when findings of this severity or higher exist")
      .choices(["error", "warn", "info", "none"])
      .default("error"),
  )
  .option("--fail-under <score>", "exit 1 when the score is below <score> (0-100)", parseInteger)
  .option("--no-color", "disable colored output")
  .option("--list-rules", "list every rule and exit")
  .allowUnknownOption(true)
  .action(async (server: string[], opts: CliOptions) => {
    await run(server, opts, program);
  });

await program.parseAsync(process.argv);

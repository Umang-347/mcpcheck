#!/usr/bin/env node
import { writeFileSync } from "node:fs";
import { Command, InvalidArgumentError, Option } from "commander";
import pico from "picocolors";
import { ConfigError, findConfigFile, loadConfigFile, type FailOn, type LoadedConfig } from "./config.js";
import type { CollectOptions } from "./connect.js";
import { auditOne, auditServers } from "./multi.js";
import { renderBadge } from "./output/badge.js";
import { formatMultiReport, formatReport, formatRuleList } from "./output/console.js";
import { renderHtmlReport } from "./output/html.js";
import { formatMarkdown, formatMultiMarkdown } from "./output/markdown.js";
import { buildMultiSarif, buildSarif } from "./output/sarif.js";
import { resolveIgnoredRules, shouldFail, unknownRuleIds } from "./scan.js";
import type { MultiReport, Report, Severity, TransportKind } from "./types.js";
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
  html?: boolean;
  jsonFile?: string;
  sarifFile?: string;
  markdownFile?: string;
  htmlFile?: string;
  badge?: boolean;
  badgeFile?: string;
  failOn: FailOn;
  failUnder?: number;
  config?: string;
  ignore: string[];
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

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function splitIgnoreValues(values: string[]): string[] {
  return values
    .flatMap((value) => value.split(","))
    .map((value) => value.trim())
    .filter(Boolean);
}

function printConnectionError(message: string, detail: string | undefined, color: boolean): void {
  const paint = pico.createColors(color);
  process.stderr.write(`${paint.red("mcpcheck error:")} ${message}\n`);
  if (detail) process.stderr.write(`${paint.dim(detail.slice(-800))}\n`);
}

async function run(server: string[], opts: CliOptions, program: Command): Promise<void> {
  const color = opts.color && pico.isColorSupported;

  if (opts.listRules) {
    process.stdout.write(formatRuleList(color));
    return;
  }

  if (!TRANSPORTS.includes(opts.transport)) {
    program.error(`error: --transport must be one of: ${TRANSPORTS.join(", ")}`, { exitCode: 2 });
  }
  if (opts.failUnder !== undefined && (opts.failUnder < 0 || opts.failUnder > 100)) {
    program.error("error: --fail-under must be between 0 and 100", { exitCode: 2 });
  }
  const stdoutFormats = [opts.json, opts.sarif, opts.markdown, opts.html].filter(Boolean).length;
  if (stdoutFormats > 1) {
    program.error("error: use only one of --json, --sarif, --markdown, --html for stdout", { exitCode: 2 });
  }

  // ---- config file (explicit or auto-discovered in the current directory) ----
  const explicitConfig = opts.config !== undefined;
  const configPath = opts.config ?? findConfigFile(process.cwd());
  let config: LoadedConfig | undefined;
  if (configPath) {
    try {
      config = loadConfigFile(configPath);
    } catch (err) {
      if (err instanceof ConfigError) program.error(`error: ${err.message}`, { exitCode: 2 });
      throw err;
    }
  }

  const cliTarget = server.length > 0;
  const configServers = config?.servers ?? [];
  if (cliTarget && explicitConfig && configServers.length > 0) {
    program.error("error: use either a server target or --config <file> with servers, not both", { exitCode: 2 });
  }
  if (!cliTarget && configServers.length === 0) {
    if (config?.path) {
      program.error(`error: ${config.path} defines no servers; provide a server command or URL`, { exitCode: 2 });
    }
    program.error(
      "error: provide an MCP server command, URL, or --config <file>\n\n  Examples: mcpcheck npx -y @modelcontextprotocol/server-everything\n            mcpcheck https://example.com/mcp\n            mcpcheck --config mcpcheck.json",
      { exitCode: 2 },
    );
  }

  // ---- lint settings: CLI flags override config, config overrides defaults ----
  const rawIgnore = [...(config?.ignore ?? []), ...splitIgnoreValues(opts.ignore)];
  const unknown = unknownRuleIds(rawIgnore);
  if (unknown.length > 0) {
    program.error(`error: unknown rule id${unknown.length === 1 ? "" : "s"}: ${unknown.join(", ")} (run mcpcheck --list-rules to see valid IDs)`, {
      exitCode: 2,
    });
  }
  const ignoredRules = resolveIgnoredRules(rawIgnore);
  const failOn: FailOn = program.getOptionValueSource("failOn") === "cli" ? opts.failOn : (config?.failOn ?? opts.failOn);
  const failUnder =
    program.getOptionValueSource("failUnder") === "cli" ? opts.failUnder : (config?.failUnder ?? opts.failUnder);
  const timeoutMs =
    program.getOptionValueSource("timeout") === "cli" ? opts.timeout : (config?.timeoutMs ?? opts.timeout);

  // ---- run the audit ----
  const targets: Array<{ name?: string; collect: CollectOptions }> = cliTarget
    ? [
        {
          collect: {
            args: server,
            transport: opts.transport as CliTransport | TransportKind,
            headers: opts.header,
            env: opts.env,
            cwd: opts.cwd,
          },
        },
      ]
    : configServers.map((spec) => ({ name: spec.name, collect: spec.collect }));

  let single: Report | undefined;
  let multi: MultiReport | undefined;

  if (targets.length === 1) {
    const result = await auditOne(targets[0]!, { timeoutMs, ignore: ignoredRules });
    if (!result.report) {
      printConnectionError(result.error ?? "Could not connect to the MCP server", result.detail, color);
      process.exitCode = 2;
      return;
    }
    single = result.report;
  } else {
    multi = await auditServers(targets, { timeoutMs, ignore: ignoredRules, concurrency: config?.concurrency });
  }

  const isMulti = multi !== undefined;
  const document: Report | MultiReport = multi ?? single!;
  const headline = isMulti ? multi!.summary : single!.summary;
  const badgePath = opts.badgeFile ?? (opts.badge ? "mcpcheck-badge.svg" : undefined);
  const sarifDoc = isMulti ? buildMultiSarif(multi!) : buildSarif(single!);
  const markdownText = isMulti ? formatMultiMarkdown(multi!) : formatMarkdown(single!);
  const htmlText = renderHtmlReport(document);

  // ---- write files ----
  try {
    if (badgePath) writeFile(badgePath, renderBadge({ score: headline.score, grade: headline.grade }));
    if (opts.jsonFile) writeFile(opts.jsonFile, `${JSON.stringify(document, null, 2)}\n`);
    if (opts.sarifFile) writeFile(opts.sarifFile, `${JSON.stringify(sarifDoc, null, 2)}\n`);
    if (opts.markdownFile) writeFile(opts.markdownFile, markdownText);
    if (opts.htmlFile) writeFile(opts.htmlFile, htmlText);
  } catch (err) {
    program.error(`error: ${err instanceof Error ? err.message : String(err)}`, { exitCode: 2 });
  }

  // ---- stdout ----
  if (opts.json) {
    process.stdout.write(`${JSON.stringify(document, null, 2)}\n`);
  } else if (opts.sarif) {
    process.stdout.write(`${JSON.stringify(sarifDoc, null, 2)}\n`);
  } else if (opts.markdown) {
    process.stdout.write(markdownText);
  } else if (opts.html) {
    process.stdout.write(htmlText);
  } else if (isMulti) {
    process.stdout.write(formatMultiReport(multi!, { color, badgePath }));
  } else {
    process.stdout.write(formatReport(single!, { color, badgePath }));
  }

  // ---- exit code ----
  let exitCode = 0;
  if (isMulti && multi!.summary.unreachable > 0) {
    process.stderr.write(
      `mcpcheck: ${multi!.summary.unreachable} of ${plural(multi!.summary.servers, "server")} could not be audited\n`,
    );
    exitCode = 2;
  }
  if (shouldFail({ score: headline.score, counts: headline.counts }, { failOn, failUnder })) {
    const reasons: string[] = [];
    if (failUnder !== undefined && headline.score < failUnder) {
      reasons.push(`${isMulti ? "lowest score" : "score"} ${headline.score} is below --fail-under ${failUnder}`);
    }
    if (failOn !== "none") {
      const count = countAtOrAbove(headline.counts, failOn);
      if (count > 0) {
        reasons.push(`${count} finding${count === 1 ? "" : "s"} at ${failOn} level or higher (--fail-on ${failOn})`);
      }
    }
    process.stderr.write(`mcpcheck: failing build — ${reasons.join("; ")}\n`);
    if (exitCode === 0) exitCode = 1;
  }
  if (exitCode !== 0) process.exitCode = exitCode;
}

const program = new Command();

program
  .name("mcpcheck")
  .description("Lint, audit, and score MCP servers — then show off a trust badge in your README.")
  .version(VERSION, "-v, --version", "print the mcpcheck version")
  .argument("[server...]", "command that launches an MCP server over stdio, or an http(s) URL")
  .option("-c, --config <path>", "audit every server in a config file (mcpcheck, Claude Desktop, or VS Code mcp.json)")
  .option("-t, --transport <kind>", "transport: auto, stdio, http, or sse", "auto")
  .option("-H, --header <header>", 'HTTP header for http/sse targets, e.g. "Authorization: Bearer x" (repeatable)', collect, [])
  .option("-e, --env <pair>", "extra environment variable KEY=VALUE for stdio servers (repeatable)", collect, [])
  .option("--cwd <dir>", "working directory for stdio servers")
  .option("--timeout <ms>", "connect and request timeout in milliseconds", parsePositiveInteger, 15_000)
  .option("--ignore <ids>", "rule IDs to skip, comma-separated or repeated (e.g. MCP208,MCP104)", collect, [])
  .option("--json", "print the JSON report to stdout")
  .option("--sarif", "print a SARIF 2.1.0 report to stdout")
  .option("--markdown", "print a Markdown report to stdout")
  .option("--html", "print a self-contained HTML report to stdout")
  .option("--json-file <path>", "also write the JSON report to <path>")
  .option("--sarif-file <path>", "also write the SARIF report to <path>")
  .option("--markdown-file <path>", "also write the Markdown report to <path>")
  .option("--html-file <path>", "also write the HTML report to <path>")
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

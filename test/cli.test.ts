import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const TSX = path.resolve("node_modules/tsx/dist/cli.mjs");
const CLI = path.resolve("src/cli.ts");
const CLEAN = path.resolve("examples/clean-server.mjs");
const FLAWED = path.resolve("examples/flawed-server.mjs");
const MISSING = "mcpcheck-definitely-not-a-real-binary-xyz";
const tmp = mkdtempSync(path.join(tmpdir(), "mcpcheck-test-"));

afterAll(() => {
  rmSync(tmp, { recursive: true, force: true });
});

interface CliResult {
  status: number | null;
  stdout: string;
  stderr: string;
}

function runCli(args: string[], options: { cwd?: string } = {}): Promise<CliResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [TSX, CLI, ...args], {
      cwd: options.cwd,
      env: { ...process.env, NO_COLOR: "1" },
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => (stdout += chunk));
    child.stderr.on("data", (chunk: string) => (stderr += chunk));
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`CLI timed out: ${args.join(" ")}`));
    }, 30_000);
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ status: code, stdout, stderr });
    });
  });
}

function writeConfig(name: string, data: unknown): string {
  const file = path.join(tmp, name);
  writeFileSync(file, JSON.stringify(data, null, 2), "utf8");
  return file;
}

function serverEntry(command: string, args: string[] = []) {
  return { command, args };
}

describe("cli", () => {
  it("prints the version", async () => {
    const result = await runCli(["--version"]);
    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe("0.1.0");
  });

  it("lists all rules", async () => {
    const result = await runCli(["--list-rules"]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("MCP101");
    expect(result.stdout).toContain("MCP306");
    expect(result.stdout).toContain("MCP402");
  });

  it("passes a clean server by default", async () => {
    const result = await runCli(["examples/clean-server.mjs"]);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain("100/100");
    expect(result.stdout).toContain("A+");
    expect(result.stdout).toContain("No findings");
    expect(result.stdout).toContain("Checks   Protocol 100 · Schema 100 · Safety 100 · Docs 100");
  }, 30_000);

  it("fails a flawed server by default and can be relaxed with --fail-on", async () => {
    const failing = await runCli(["examples/flawed-server.mjs"]);
    expect(failing.status).toBe(1);
    expect(failing.stdout).toContain("15/100");
    expect(failing.stdout).toContain("Checks   Protocol 99 · Schema 61 · Safety 58 · Docs 97");
    expect(failing.stderr).toContain("failing build");

    const relaxed = await runCli(["examples/flawed-server.mjs", "--fail-on", "none"]);
    expect(relaxed.status).toBe(0);
  }, 30_000);

  it("honours --fail-under", async () => {
    const result = await runCli(["examples/flawed-server.mjs", "--fail-under", "50", "--fail-on", "none"]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("below --fail-under 50");
  }, 30_000);

  it("emits JSON, SARIF, Markdown, and HTML to stdout and to files", async () => {
    const jsonFile = path.join(tmp, "report.json");
    const sarifFile = path.join(tmp, "report.sarif");
    const mdFile = path.join(tmp, "report.md");
    const htmlFile = path.join(tmp, "report.html");
    const badgeFile = path.join(tmp, "badge.svg");

    const json = await runCli([
      "examples/flawed-server.mjs",
      "--json",
      "--fail-on",
      "none",
      "--json-file",
      jsonFile,
      "--sarif-file",
      sarifFile,
      "--markdown-file",
      mdFile,
      "--html-file",
      htmlFile,
      "--badge-file",
      badgeFile,
    ]);
    expect(json.status, json.stderr).toBe(0);
    const report = JSON.parse(json.stdout);
    expect(report.summary.score).toBe(15);
    expect(JSON.parse(readFileSync(jsonFile, "utf8"))).toEqual(report);

    const sarif = JSON.parse(readFileSync(sarifFile, "utf8"));
    expect(sarif.version).toBe("2.1.0");
    expect(sarif.runs[0].results.length).toBe(report.findings.length);

    expect(readFileSync(mdFile, "utf8")).toContain("## mcpcheck: 15/100 (F)");
    const html = readFileSync(htmlFile, "utf8");
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).toContain("<title>flawed-example — mcpcheck 15/100 (F)</title>");
    expect(readFileSync(badgeFile, "utf8")).toContain("F 15/100");
  }, 30_000);

  it("prints a self-contained HTML report to stdout", async () => {
    const result = await runCli(["examples/clean-server.mjs", "--html"]);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout.startsWith("<!doctype html>")).toBe(true);
    expect(result.stdout).toContain("No findings — clean audit.");
    expect(result.stdout).not.toMatch(/<script|<link\b/i);

    const conflicting = await runCli(["examples/clean-server.mjs", "--html", "--json"]);
    expect(conflicting.status).toBe(2);
    expect(conflicting.stderr).toContain("only one of --json, --sarif, --markdown, --html");
  }, 30_000);

  it("skips rules with --ignore (repeatable or comma-separated) and reports them", async () => {
    const json = await runCli([
      "examples/flawed-server.mjs",
      "--json",
      "--fail-on",
      "none",
      "--ignore",
      "mcp301,mcp302",
      "--ignore",
      "MCP303",
    ]);
    expect(json.status, json.stderr).toBe(0);
    const report = JSON.parse(json.stdout);
    expect(report.ignoredRules).toEqual(["MCP301", "MCP302", "MCP303"]);
    for (const id of ["MCP301", "MCP302", "MCP303"]) {
      expect(report.summary.rulesFailed).not.toContain(id);
      expect(report.findings.some((finding: { ruleId: string }) => finding.ruleId === id)).toBe(false);
    }
    expect(report.summary.score).toBe(45);

    const text = await runCli(["examples/flawed-server.mjs", "--fail-on", "none", "--ignore", "MCP301,MCP302,MCP303"]);
    expect(text.stdout).toContain("Ignored  MCP301, MCP302, MCP303");
    expect(text.stdout).toContain("45/100");

    const unknown = await runCli(["examples/clean-server.mjs", "--ignore", "MCP999"]);
    expect(unknown.status).toBe(2);
    expect(unknown.stderr).toContain("unknown rule id: MCP999");
  }, 30_000);

  it("prints pure SARIF and Markdown to stdout", async () => {
    const sarif = await runCli(["examples/clean-server.mjs", "--sarif"]);
    expect(sarif.status).toBe(0);
    expect(JSON.parse(sarif.stdout).runs[0].results).toEqual([]);

    const md = await runCli(["examples/clean-server.mjs", "--markdown"]);
    expect(md.status).toBe(0);
    expect(md.stdout).toContain("## mcpcheck: 100/100 (A+)");
    expect(md.stdout).toContain("**Categories:** Protocol 100 · Schema 100 · Safety 100 · Docs 100");
  }, 30_000);

  it("audits a single-server config file and lets CLI flags override config policy", async () => {
    const config = writeConfig("single.json", {
      servers: { demo: serverEntry(process.execPath, [CLEAN]) },
      failOn: "none",
      failUnder: 100,
    });
    const passing = await runCli(["--config", config]);
    expect(passing.status, passing.stderr).toBe(0);
    expect(passing.stdout).toContain("100/100");
    expect(passing.stdout).not.toContain("Audit summary");

    const flawedConfig = writeConfig("single-flawed.json", {
      servers: { demo: serverEntry(process.execPath, [FLAWED]) },
      failOn: "none",
      failUnder: 50,
    });
    const failing = await runCli(["--config", flawedConfig]);
    expect(failing.status).toBe(1);
    expect(failing.stderr).toContain("score 15 is below --fail-under 50");

    // Explicit CLI flags win over the config file.
    const overridden = await runCli(["--config", flawedConfig, "--fail-under", "10"]);
    expect(overridden.status, overridden.stderr).toBe(0);

    // Config failOn applies when --fail-on is not passed on the command line.
    const configFailOn = writeConfig("single-failon.json", {
      servers: { demo: serverEntry(process.execPath, [FLAWED]) },
      failOn: "error",
    });
    expect((await runCli(["--config", configFailOn])).status).toBe(1);
    expect((await runCli(["--config", configFailOn, "--fail-on", "none"])).status).toBe(0);
  }, 60_000);

  it("audits every server in a multi-server config in every output format", async () => {
    const jsonFile = path.join(tmp, "multi-report.json");
    const sarifFile = path.join(tmp, "multi.sarif");
    const mdFile = path.join(tmp, "multi.md");
    const htmlFile = path.join(tmp, "multi.html");
    const badgeFile = path.join(tmp, "multi-badge.svg");
    const config = writeConfig("multi.json", {
      servers: {
        clean: serverEntry(process.execPath, [CLEAN]),
        flawed: serverEntry(process.execPath, [FLAWED]),
      },
      failOn: "none",
      concurrency: 2,
    });

    const json = await runCli([
      "--config",
      config,
      "--json",
      "--json-file",
      jsonFile,
      "--sarif-file",
      sarifFile,
      "--markdown-file",
      mdFile,
      "--html-file",
      htmlFile,
      "--badge-file",
      badgeFile,
    ]);
    expect(json.status, json.stderr).toBe(0);
    const report = JSON.parse(json.stdout);
    expect(report.summary).toMatchObject({ servers: 2, audited: 2, unreachable: 0, score: 15, averageScore: 58, grade: "F" });
    expect(report.results.map((result: { name: string }) => result.name)).toEqual(["clean", "flawed"]);
    expect(report.results[0].report.summary.score).toBe(100);
    expect(report.results[1].report.summary.score).toBe(15);
    expect(JSON.parse(readFileSync(jsonFile, "utf8"))).toEqual(report);

    const sarif = JSON.parse(readFileSync(sarifFile, "utf8"));
    expect(sarif.runs).toHaveLength(2);
    expect(sarif.runs[1].properties.name).toBe("flawed");

    const md = readFileSync(mdFile, "utf8");
    expect(md).toContain("## mcpcheck: 15/100 (F) across 2 servers");
    expect(md).toContain("| clean | 100 | A+ | 0 | 0 | 0 | clean |");

    const html = readFileSync(htmlFile, "utf8");
    expect(html).toContain("2 servers audited");
    expect(html).toContain('id="server-2"');

    expect(readFileSync(badgeFile, "utf8")).toContain("F 15/100");

    const text = await runCli(["--config", config]);
    expect(text.status, text.stderr).toBe(0);
    expect(text.stdout).toContain("Audit summary");
    expect(text.stdout).toContain("worst of 2 servers · average 58/100");
    expect(text.stderr).toBe("");
  }, 60_000);

  it("exits 2 when any server in a multi-server config is unreachable", async () => {
    const config = writeConfig("multi-missing.json", {
      servers: {
        clean: serverEntry(process.execPath, [CLEAN]),
        missing: serverEntry(MISSING),
      },
      failOn: "none",
    });
    const result = await runCli(["--config", config, "--json"]);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("1 of 2 servers could not be audited");
    const report = JSON.parse(result.stdout);
    expect(report.summary).toMatchObject({ servers: 2, audited: 1, unreachable: 1, score: 100 });
    expect(report.results[1].report).toBeUndefined();
    expect(report.results[1].error).toBeTruthy();
  }, 30_000);

  it("auto-discovers mcpcheck.json and applies its settings to CLI targets", async () => {
    const dir = mkdtempSync(path.join(tmp, "discover-"));
    writeFileSync(
      path.join(dir, "mcpcheck.json"),
      JSON.stringify({ servers: { only: serverEntry(process.execPath, [CLEAN]) } }),
      "utf8",
    );
    const discovered = await runCli([], { cwd: dir });
    expect(discovered.status, discovered.stderr).toBe(0);
    expect(discovered.stdout).toContain("100/100");
    expect(discovered.stdout).toContain("clean-example");
    expect(discovered.stdout).not.toContain("Audit summary");

    // Auto-discovered lint settings apply to an explicit CLI target.
    writeFileSync(path.join(dir, "mcpcheck.json"), JSON.stringify({ ignore: ["MCP301"], failOn: "none" }), "utf8");
    const withTarget = await runCli([FLAWED, "--json"], { cwd: dir });
    expect(withTarget.status, withTarget.stderr).toBe(0);
    const report = JSON.parse(withTarget.stdout);
    expect(report.ignoredRules).toEqual(["MCP301"]);
    expect(report.summary.score).toBe(25);
  }, 45_000);

  it("reports config errors with exit code 2", async () => {
    const missing = await runCli(["--config", path.join(tmp, "nope.json")]);
    expect(missing.status).toBe(2);
    expect(missing.stderr).toContain("Config file not found");

    const badJson = path.join(tmp, "bad.json");
    writeFileSync(badJson, "{ not json", "utf8");
    const invalid = await runCli(["--config", badJson]);
    expect(invalid.status).toBe(2);
    expect(invalid.stderr).toContain("Invalid JSON");

    const empty = writeConfig("empty.json", {});
    const noServers = await runCli(["--config", empty]);
    expect(noServers.status).toBe(2);
    expect(noServers.stderr).toContain("defines no servers");

    const withServers = writeConfig("conflict.json", { servers: { a: serverEntry(process.execPath, [CLEAN]) } });
    const conflict = await runCli([CLEAN, "--config", withServers]);
    expect(conflict.status).toBe(2);
    expect(conflict.stderr).toContain("use either a server target or --config");

    const badIgnore = writeConfig("bad-ignore.json", { ignore: ["MCP999"] });
    const unknown = await runCli(["--config", badIgnore, CLEAN]);
    expect(unknown.status).toBe(2);
    expect(unknown.stderr).toContain("unknown rule id: MCP999");
  }, 30_000);

  it("exits 2 on usage errors", async () => {
    const noTarget = await runCli([]);
    expect(noTarget.status).toBe(2);
    expect(noTarget.stderr).toContain("provide an MCP server command");

    const conflicting = await runCli(["examples/clean-server.mjs", "--json", "--sarif"]);
    expect(conflicting.status).toBe(2);
    expect(conflicting.stderr).toContain("only one of --json, --sarif, --markdown");

    const badFailUnder = await runCli(["examples/clean-server.mjs", "--fail-under", "101"]);
    expect(badFailUnder.status).toBe(2);
    expect(badFailUnder.stderr).toContain("--fail-under must be between 0 and 100");
  }, 30_000);

  it("exits 2 when the server cannot be reached", async () => {
    const result = await runCli([MISSING, "--timeout", "5000"]);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("mcpcheck error:");
  }, 30_000);
});

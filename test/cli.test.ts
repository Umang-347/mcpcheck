import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const TSX = path.resolve("node_modules/tsx/dist/cli.mjs");
const CLI = path.resolve("src/cli.ts");
const tmp = mkdtempSync(path.join(tmpdir(), "mcpcheck-test-"));

afterAll(() => {
  rmSync(tmp, { recursive: true, force: true });
});

function runCli(args: string[]) {
  return spawnSync(process.execPath, [TSX, CLI, ...args], {
    encoding: "utf8",
    timeout: 30_000,
    env: { ...process.env, NO_COLOR: "1" },
  });
}

describe("cli", () => {
  it("prints the version", () => {
    const result = runCli(["--version"]);
    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe("0.1.0");
  });

  it("lists all rules", () => {
    const result = runCli(["--list-rules"]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("MCP101");
    expect(result.stdout).toContain("MCP306");
    expect(result.stdout).toContain("MCP402");
  });

  it("passes a clean server by default", () => {
    const result = runCli(["examples/clean-server.mjs"]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("100/100");
    expect(result.stdout).toContain("A+");
    expect(result.stdout).toContain("No findings");
  }, 30_000);

  it("fails a flawed server by default and can be relaxed with --fail-on", () => {
    const failing = runCli(["examples/flawed-server.mjs"]);
    expect(failing.status).toBe(1);
    expect(failing.stdout).toContain("20/100");
    expect(failing.stderr).toContain("failing build");

    const relaxed = runCli(["examples/flawed-server.mjs", "--fail-on", "none"]);
    expect(relaxed.status).toBe(0);
  }, 30_000);

  it("honours --fail-under", () => {
    const result = runCli(["examples/flawed-server.mjs", "--fail-under", "50", "--fail-on", "none"]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("below --fail-under 50");
  }, 30_000);

  it("emits JSON, SARIF, and Markdown to stdout and to files", () => {
    const jsonFile = path.join(tmp, "report.json");
    const sarifFile = path.join(tmp, "report.sarif");
    const mdFile = path.join(tmp, "report.md");
    const badgeFile = path.join(tmp, "badge.svg");

    const json = runCli([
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
      "--badge-file",
      badgeFile,
    ]);
    expect(json.status).toBe(0);
    const report = JSON.parse(json.stdout);
    expect(report.summary.score).toBe(20);
    expect(JSON.parse(readFileSync(jsonFile, "utf8"))).toEqual(report);

    const sarif = JSON.parse(readFileSync(sarifFile, "utf8"));
    expect(sarif.version).toBe("2.1.0");
    expect(sarif.runs[0].results.length).toBe(report.findings.length);

    expect(readFileSync(mdFile, "utf8")).toContain("## mcpcheck: 20/100 (F)");
    expect(readFileSync(badgeFile, "utf8")).toContain("F 20/100");
  }, 30_000);

  it("prints pure SARIF and Markdown to stdout", () => {
    const sarif = runCli(["examples/clean-server.mjs", "--sarif"]);
    expect(sarif.status).toBe(0);
    expect(JSON.parse(sarif.stdout).runs[0].results).toEqual([]);

    const md = runCli(["examples/clean-server.mjs", "--markdown"]);
    expect(md.status).toBe(0);
    expect(md.stdout).toContain("## mcpcheck: 100/100 (A+)");
  }, 30_000);

  it("exits 2 on usage errors", () => {
    const noTarget = runCli([]);
    expect(noTarget.status).toBe(2);
    expect(noTarget.stderr).toContain("provide an MCP server command or URL");

    const conflicting = runCli(["examples/clean-server.mjs", "--json", "--sarif"]);
    expect(conflicting.status).toBe(2);
    expect(conflicting.stderr).toContain("only one of --json, --sarif, --markdown");

    const badFailUnder = runCli(["examples/clean-server.mjs", "--fail-under", "101"]);
    expect(badFailUnder.status).toBe(2);
    expect(badFailUnder.stderr).toContain("--fail-under must be between 0 and 100");
  }, 30_000);

  it("exits 2 when the server cannot be reached", () => {
    const result = runCli(["mcpcheck-definitely-not-a-real-binary-xyz", "--timeout", "5000"]);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("mcpcheck error:");
  }, 30_000);
});

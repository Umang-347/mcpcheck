import { describe, expect, it } from "vitest";
import { auditServers, buildMultiReport } from "../src/multi.js";
import { formatMultiReport } from "../src/output/console.js";
import { renderHtmlReport } from "../src/output/html.js";
import { formatMultiMarkdown } from "../src/output/markdown.js";
import { buildMultiSarif } from "../src/output/sarif.js";

const clean = { name: "clean-example", collect: { args: ["examples/clean-server.mjs"] } };
const flawed = { name: "flawed-example", collect: { args: ["examples/flawed-server.mjs"] } };
const missing = { name: "missing-example", collect: { args: ["mcpcheck-definitely-not-a-real-binary-xyz"] } };

const FLAWED_RULES = [
  "MCP104",
  "MCP106",
  "MCP201",
  "MCP202",
  "MCP203",
  "MCP205",
  "MCP206",
  "MCP207",
  "MCP208",
  "MCP209",
  "MCP210",
  "MCP301",
  "MCP302",
  "MCP303",
  "MCP304",
  "MCP305",
  "MCP306",
  "MCP401",
  "MCP403",
];

describe("multi-server audits", () => {
  it("audits several servers, isolates connection failures, and aggregates the results", async () => {
    const report = await auditServers([clean, flawed, missing], { timeoutMs: 15_000, concurrency: 3 });

    expect(report.schemaVersion).toBe(1);
    expect(report.generator.name).toBe("mcpcheck");
    expect(report.summary).toEqual({
      servers: 3,
      audited: 2,
      unreachable: 1,
      score: 15,
      grade: "F",
      averageScore: 58,
      counts: { error: 7, warn: 12, info: 22 },
      rulesFailed: FLAWED_RULES,
    });

    expect(report.results.map((result) => result.name)).toEqual(["clean-example", "flawed-example", "missing-example"]);
    expect(report.results[0]!.report?.summary.score).toBe(100);
    expect(report.results[0]!.report?.summary.grade).toBe("A+");
    expect(report.results[1]!.report?.summary.score).toBe(15);
    expect(report.results[1]!.report?.findings).toHaveLength(41);
    expect(report.results[2]!.report).toBeUndefined();
    expect(report.results[2]!.error).toMatch(/Could not connect|ENOENT/i);
  }, 45_000);

  it("propagates ignored rules into each server report and the aggregate", async () => {
    const report = await auditServers([clean, flawed], { ignore: ["MCP104", "MCP208"], timeoutMs: 15_000 });
    expect(report.ignoredRules).toEqual(["MCP104", "MCP208"]);
    expect(report.results[1]!.report?.ignoredRules).toEqual(["MCP104", "MCP208"]);
    expect(report.summary.rulesFailed).not.toContain("MCP104");
    expect(report.summary.rulesFailed).not.toContain("MCP208");
    expect(report.summary.score).toBe(17);
    expect(report.summary.counts.info).toBe(20);
  }, 45_000);

  it("handles an empty result list without dividing by zero", () => {
    const report = buildMultiReport([]);
    expect(report.summary).toEqual({
      servers: 0,
      audited: 0,
      unreachable: 0,
      score: 0,
      grade: "F",
      averageScore: 0,
      counts: { error: 0, warn: 0, info: 0 },
      rulesFailed: [],
    });
  });
});

describe("multi-server outputs", () => {
  async function sample() {
    return auditServers([clean, flawed, missing], { timeoutMs: 15_000, concurrency: 3 });
  }

  it("prints each server report followed by a summary table", async () => {
    const report = await sample();
    const output = formatMultiReport(report, { color: false, badgePath: "badge.svg" });
    expect(output).not.toMatch(/\u001b\[/);
    expect(output).toContain("Audit summary");
    expect(output).toContain("clean-example");
    expect(output).toContain("flawed-example");
    expect(output).toContain("missing-example");
    expect(output).toContain("unreachable");
    expect(output).toContain("Could not audit this server");
    expect(output).toContain("worst of 2 servers · average 58/100");
    expect(output).toContain("1 of 3 servers could not be audited");
    expect(output).toContain("badge.svg");
    // Individual reports do not repeat the footer.
    expect(output.match(/https:\/\/github\.com\/Umang-347\/mcpcheck#rules/g)).toHaveLength(1);
  }, 45_000);

  it("renders a combined Markdown report", async () => {
    const report = await sample();
    const md = formatMultiMarkdown(report);
    expect(md).toContain("## mcpcheck: 15/100 (F) across 3 servers");
    expect(md).toContain("**Audited:** 2 · **Unreachable:** 1 · **Average score:** 58/100");
    expect(md).toContain("| Server | Score | Grade | Errors | Warnings | Info | Status |");
    expect(md).toContain("| clean-example | 100 | A+ | 0 | 0 | 0 | clean |");
    expect(md).toContain("| flawed-example | 15 | F | 7 | 12 | 22 | 41 findings |");
    expect(md).toContain("| missing-example | — | — | — | — | — | unreachable |");
    expect(md).toContain("<details><summary><strong>flawed-example</strong> — 15/100 (F)</summary>");
    expect(md).toContain("<details><summary><strong>missing-example</strong> — unreachable</summary>");
    expect(md).not.toContain("<details><summary><strong>clean-example</strong>");
  }, 45_000);

  it("builds one SARIF run per server, including failed servers", async () => {
    const report = await sample();
    const sarif = buildMultiSarif(report) as any;
    expect(sarif.version).toBe("2.1.0");
    expect(sarif.runs).toHaveLength(3);
    expect(sarif.runs[0].properties).toMatchObject({ name: "clean-example", score: 100, grade: "A+" });
    expect(sarif.runs[0].results).toEqual([]);
    expect(sarif.runs[1].properties).toMatchObject({ name: "flawed-example", score: 15, grade: "F" });
    expect(sarif.runs[1].results).toHaveLength(41);
    expect(sarif.runs[1].tool.driver.rules).toHaveLength(25);
    expect(sarif.runs[2].results).toEqual([]);
    expect(sarif.runs[2].invocations[0].executionSuccessful).toBe(false);
    expect(sarif.runs[2].properties.error).toBeTruthy();
  }, 45_000);

  it("renders a combined HTML report with per-server sections", async () => {
    const report = await sample();
    const html = renderHtmlReport(report);
    expect(html).toContain("<title>3 MCP servers — mcpcheck 15/100 (F)</title>");
    expect(html).toContain("3 servers audited");
    expect(html).toContain('id="server-1"');
    expect(html).toContain('id="server-3"');
    expect(html).toContain("Could not audit this server");
    expect(html).toContain("No findings — clean audit.");
    expect(html).toContain("flawed-example");
    expect(html).toContain("missing-example");
    expect(html).toContain("Average score");
  }, 45_000);
});

import { describe, expect, it } from "vitest";
import { renderBadge } from "../src/output/badge.js";
import { formatReport, formatRuleList } from "../src/output/console.js";
import { formatMarkdown } from "../src/output/markdown.js";
import { buildSarif } from "../src/output/sarif.js";
import { buildReport } from "../src/report.js";
import { RULES } from "../src/rules/index.js";
import { scan } from "../src/scan.js";
import { baseSnapshot, goodTool } from "./helpers.js";

function sampleReport() {
  const snapshot = baseSnapshot({
    target: "node examples/demo.mjs",
    instructions: undefined,
    tools: [goodTool({ description: undefined }), goodTool({ name: "search_docs", description: "Search the docs." })],
  });
  const result = scan(snapshot);
  return buildReport(snapshot, result, new Date("2026-01-02T03:04:05.000Z"));
}

describe("report", () => {
  it("builds a stable, JSON-serialisable report", () => {
    const report = sampleReport();
    const roundTripped = JSON.parse(JSON.stringify(report));
    expect(roundTripped).toEqual(report);
    expect(report.schemaVersion).toBe(1);
    expect(report.generator.name).toBe("mcpcheck");
    expect(report.transport).toBe("stdio");
    expect(report.server?.name).toBe("test-server");
    expect(report.server?.hasInstructions).toBe(false);
    expect(report.stats).toMatchObject({ tools: 2, resources: 0, prompts: 0 });
    expect(report.summary.rulesFailed).toEqual(["MCP104", "MCP201", "MCP202"]);
    expect(report.summary.score).toBe(100 - 1 - 10 - 4);
    expect(report.summary.grade).toBe("B");
    expect(report.timestamp).toBe("2026-01-02T03:04:05.000Z");
  });
});

describe("console formatter", () => {
  it("prints the summary and groups findings by rule", () => {
    const output = formatReport(sampleReport(), { color: false });
    expect(output).toContain("MCP server trust report");
    expect(output).toContain("85/100");
    expect(output).toContain("B");
    expect(output).toContain("MCP201");
    expect(output).toContain("tool-description");
    expect(output).toContain("1 error");
    expect(output).toContain("1 warning");
    expect(output).toContain("1 info");
    expect(output).not.toMatch(/\u001b\[/);
  });

  it("prints a clean audit message, category scores, and optional badge path", () => {
    const snapshot = baseSnapshot({ tools: [goodTool()] });
    const report = buildReport(snapshot, scan(snapshot));
    const output = formatReport(report, { color: false, badgePath: "mcpcheck-badge.svg" });
    expect(output).toContain("100/100");
    expect(output).toContain("A+");
    expect(output).toContain("No findings");
    expect(output).toContain("Checks   Protocol 100 · Schema 100 · Safety 100 · Docs 100");
    expect(output).toContain("Badge");
    expect(output).toContain("mcpcheck-badge.svg");
  });

  it("shows ignored rules and can omit the footer", () => {
    const report = sampleReport();
    const output = formatReport(report, { color: false });
    expect(output).toContain("Checks   Protocol 100 · Schema 86 · Safety 100 · Docs 99");

    const snapshot = baseSnapshot({ instructions: undefined, tools: [goodTool()] });
    const ignored = buildReport(snapshot, scan(snapshot, { ignore: ["MCP104"] }));
    const withIgnored = formatReport(ignored, { color: false });
    expect(withIgnored).toContain("Ignored  MCP104");
    expect(withIgnored).toContain("100/100");

    const bare = formatReport(ignored, { color: false, showFooter: false });
    expect(bare).not.toContain("https://github.com/Umang-347/mcpcheck#rules");
    expect(bare.trimEnd().endsWith("Ignored  MCP104")).toBe(true);
  });

  it("emits ANSI codes only when colors are enabled", () => {
    const report = sampleReport();
    expect(formatReport(report, { color: true })).toMatch(/\u001b\[/);
    expect(formatReport(report, { color: false })).not.toMatch(/\u001b\[/);
  });

  it("lists every rule", () => {
    const output = formatRuleList(false);
    for (const rule of RULES) expect(output).toContain(rule.id);
    expect(output).not.toMatch(/\u001b\[/);
  });
});

describe("badge", () => {
  it("renders a shields-style SVG with the score and grade", () => {
    const svg = renderBadge({ score: 100, grade: "A+" });
    expect(svg).toContain("<svg xmlns=\"http://www.w3.org/2000/svg\"");
    expect(svg).toContain("aria-label=\"mcpcheck: A+ 100/100\"");
    expect(svg).toContain("#4c1");
    expect(svg).toContain(">A+ 100/100</text>");

    const bad = renderBadge({ score: 20, grade: "F" });
    expect(bad).toContain("#e05d44");
    expect(bad).toContain("F 20/100");
  });

  it("supports a custom label and escapes XML", () => {
    const svg = renderBadge({ label: "my<server>", score: 85, grade: "B" });
    expect(svg).toContain("my&lt;server&gt;");
    expect(svg).toContain("B 85/100");
  });
});

describe("sarif", () => {
  it("maps rules, results, and levels to SARIF 2.1.0", () => {
    const report = sampleReport();
    const sarif = buildSarif(report) as any;
    expect(sarif.version).toBe("2.1.0");
    const run = sarif.runs[0];
    expect(run.tool.driver.name).toBe("mcpcheck");
    expect(run.tool.driver.rules).toHaveLength(RULES.length);
    expect(run.results).toHaveLength(report.findings.length);
    expect(run.results[0]).toMatchObject({ ruleId: "MCP104", level: "note" });
    expect(run.results.find((r: any) => r.ruleId === "MCP201")?.level).toBe("error");
    expect(run.results.find((r: any) => r.ruleId === "MCP202")?.level).toBe("warning");
    expect(run.properties).toMatchObject({ target: report.target, grade: "B" });
  });

  it("records ignored rules in the SARIF run properties", () => {
    const snapshot = baseSnapshot({ tools: [goodTool()] });
    const report = buildReport(snapshot, scan(snapshot, { ignore: ["MCP104", "MCP208"] }));
    const sarif = buildSarif(report) as any;
    expect(sarif.runs[0].properties.ignoredRules).toEqual(["MCP104", "MCP208"]);
  });
});

describe("markdown", () => {
  it("renders a table with every finding", () => {
    const report = sampleReport();
    const md = formatMarkdown(report);
    expect(md).toContain("## mcpcheck: 85/100 (B)");
    expect(md).toContain("| Rule | Severity | Finding |");
    for (const finding of report.findings) expect(md).toContain(`| ${finding.ruleId} ${finding.title} | ${finding.severity} |`);
  });

  it("renders a clean summary when there are no findings", () => {
    const snapshot = baseSnapshot({ tools: [goodTool()] });
    const md = formatMarkdown(buildReport(snapshot, scan(snapshot)));
    expect(md).toContain("No findings");
  });

  it("lists category scores and ignored rules", () => {
    const report = sampleReport();
    const md = formatMarkdown(report);
    expect(md).toContain("**Categories:** Protocol 100 · Schema 86 · Safety 100 · Docs 99");

    const snapshot = baseSnapshot({ instructions: undefined, tools: [goodTool()] });
    const ignored = buildReport(snapshot, scan(snapshot, { ignore: ["MCP104"] }));
    expect(formatMarkdown(ignored)).toContain("_Ignored rules: MCP104._");
  });
});

import { RULES } from "../rules/index.js";
import { PENALTIES } from "../scan.js";
import type { Finding, MultiReport, Report, Severity } from "../types.js";
import { REPO_URL, VERSION } from "../version.js";

type SarifLevel = "error" | "warning" | "note";

const LEVEL: Record<Severity, SarifLevel> = { error: "error", warn: "warning", info: "note" };
const SARIF_SCHEMA = "https://json.schemastore.org/sarif-2.1.0.json";
const RULE_INDEX = new Map(RULES.map((rule, index) => [rule.id, index]));

function driver() {
  return {
    name: "mcpcheck",
    version: VERSION,
    informationUri: REPO_URL,
    rules: RULES.map((rule) => ({
      id: rule.id,
      name: rule.title,
      shortDescription: { text: rule.description },
      fullDescription: { text: `${rule.description} ${rule.help}` },
      helpUri: `${REPO_URL}/blob/main/docs/rules.md#${rule.id.toLowerCase()}`,
      defaultConfiguration: { level: LEVEL[rule.severity] },
      properties: { category: rule.category, severity: rule.severity, penalty: PENALTIES[rule.severity] },
    })),
  };
}

function resultFor(finding: Finding) {
  return {
    ruleId: finding.ruleId,
    ruleIndex: RULE_INDEX.get(finding.ruleId) ?? -1,
    level: LEVEL[finding.severity],
    message: { text: finding.message },
    locations: [
      {
        physicalLocation: {
          artifactLocation: { uri: "mcp-server" },
          region: { startLine: 1 },
        },
      },
    ],
    properties: { evidence: finding.evidence, subject: finding.subject, penalty: finding.penalty },
  };
}

function runFor(report: Report, name?: string) {
  return {
    tool: { driver: driver() },
    results: report.findings.map(resultFor),
    properties: {
      ...(name ? { name } : {}),
      target: report.target,
      transport: report.transport,
      score: report.summary.score,
      grade: report.summary.grade,
      ...(report.ignoredRules && report.ignoredRules.length > 0 ? { ignoredRules: report.ignoredRules } : {}),
    },
  };
}

/** Build a SARIF 2.1.0 document suitable for GitHub code scanning and most CI dashboards. */
export function buildSarif(report: Report): Record<string, unknown> {
  return { $schema: SARIF_SCHEMA, version: "2.1.0", runs: [runFor(report)] };
}

/** Build a SARIF 2.1.0 document with one run per audited server. */
export function buildMultiSarif(report: MultiReport): Record<string, unknown> {
  const runs = report.results.map((result) => {
    if (result.report) return runFor(result.report, result.name);
    const message = result.error ?? "Could not connect to the server";
    return {
      tool: { driver: driver() },
      results: [],
      properties: {
        name: result.name,
        target: result.target,
        ...(result.transport ? { transport: result.transport } : {}),
        error: message,
      },
      invocations: [
        {
          executionSuccessful: false,
          toolExecutionNotifications: [{ level: "error", message: { text: message } }],
        },
      ],
    };
  });
  return { $schema: SARIF_SCHEMA, version: "2.1.0", runs };
}

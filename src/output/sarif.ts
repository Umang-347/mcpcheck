import { RULES } from "../rules/index.js";
import { PENALTIES } from "../scan.js";
import type { Report, Severity } from "../types.js";
import { REPO_URL, VERSION } from "../version.js";

type SarifLevel = "error" | "warning" | "note";

const LEVEL: Record<Severity, SarifLevel> = { error: "error", warn: "warning", info: "note" };

/** Build a SARIF 2.1.0 document suitable for GitHub code scanning and most CI dashboards. */
export function buildSarif(report: Report): Record<string, unknown> {
  const ruleIndex = new Map(RULES.map((rule, index) => [rule.id, index]));

  return {
    $schema: "https://json.schemastore.org/sarif-2.1.0.json",
    version: "2.1.0",
    runs: [
      {
        tool: {
          driver: {
            name: "mcpcheck",
            version: VERSION,
            informationUri: REPO_URL,
            rules: RULES.map((rule) => ({
              id: rule.id,
              name: rule.title,
              shortDescription: { text: rule.description },
              fullDescription: { text: `${rule.description} ${rule.help}` },
              helpUri: `${REPO_URL}#${rule.id.toLowerCase()}`,
              defaultConfiguration: { level: LEVEL[rule.severity] },
              properties: { category: rule.category, severity: rule.severity, penalty: PENALTIES[rule.severity] },
            })),
          },
        },
        results: report.findings.map((finding) => ({
          ruleId: finding.ruleId,
          ruleIndex: ruleIndex.get(finding.ruleId) ?? -1,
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
        })),
        properties: {
          target: report.target,
          transport: report.transport,
          score: report.summary.score,
          grade: report.summary.grade,
        },
      },
    ],
  };
}

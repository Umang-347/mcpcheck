export { NAME, REPO_URL, VERSION } from "./version.js";
export type {
  Category,
  Finding,
  Grade,
  JsonSchemaObject,
  PromptArgument,
  PromptInfo,
  Report,
  ReportSummary,
  ResourceInfo,
  Rule,
  RuleHit,
  ScanResult,
  ServerInfo,
  ServerSnapshot,
  Severity,
  ToolAnnotations,
  ToolInfo,
  TransportKind,
} from "./types.js";
export { RULES, RULES_BY_ID } from "./rules/index.js";
export { colorFor, gradeFor, PENALTIES, scan, shouldFail } from "./scan.js";
export type { ExitPolicy } from "./scan.js";
export { collectSnapshot, ConnectionError, DEFAULT_TIMEOUT_MS, looksLikeUrl, parseEnv, parseHeaders, splitCommand } from "./connect.js";
export type { CollectOptions } from "./connect.js";
export { buildReport } from "./report.js";
export { formatReport, formatRuleList } from "./output/console.js";
export type { ConsoleFormatOptions } from "./output/console.js";
export { renderBadge } from "./output/badge.js";
export type { BadgeOptions } from "./output/badge.js";
export { buildSarif } from "./output/sarif.js";
export { formatMarkdown } from "./output/markdown.js";

import { collectSnapshot, type CollectOptions } from "./connect.js";
import { buildReport } from "./report.js";
import { scan } from "./scan.js";
import type { Report } from "./types.js";

/** One-call convenience: connect to the server, audit what it declares, and build the report. */
export async function audit(options: CollectOptions): Promise<Report> {
  const snapshot = await collectSnapshot(options);
  const result = scan(snapshot);
  return buildReport(snapshot, result);
}

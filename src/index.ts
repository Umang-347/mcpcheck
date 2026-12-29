export { NAME, REPO_URL, VERSION } from "./version.js";
export type {
  Category,
  CategorySummary,
  Finding,
  Grade,
  JsonSchemaObject,
  MultiReport,
  MultiServerResult,
  MultiSummary,
  PromptArgument,
  PromptInfo,
  Report,
  ReportSummary,
  ResourceInfo,
  Rule,
  RuleHit,
  ScanOptions,
  ScanResult,
  ServerInfo,
  ServerSnapshot,
  Severity,
  ToolAnnotations,
  ToolInfo,
  TransportKind,
} from "./types.js";
export { CATEGORIES } from "./types.js";
export { RULES, RULES_BY_ID } from "./rules/index.js";
export { colorFor, gradeFor, normalizeRuleId, PENALTIES, resolveIgnoredRules, scan, shouldFail, unknownRuleIds } from "./scan.js";
export type { ExitPolicy } from "./scan.js";
export {
  collectSnapshot,
  ConnectionError,
  DEFAULT_TIMEOUT_MS,
  looksLikeUrl,
  parseEnv,
  parseHeaders,
  splitCommand,
} from "./connect.js";
export type { CollectOptions } from "./connect.js";
export { CONFIG_FILENAMES, ConfigError, findConfigFile, loadConfigFile, parseConfig } from "./config.js";
export type { FailOn, LoadedConfig, ServerSpec } from "./config.js";
export { auditOne, auditServers, buildMultiReport } from "./multi.js";
export type { AuditServerSpec, MultiAuditOptions } from "./multi.js";
export { buildReport } from "./report.js";
export { formatMultiReport, formatReport, formatRuleList } from "./output/console.js";
export type { ConsoleFormatOptions } from "./output/console.js";
export { renderBadge } from "./output/badge.js";
export type { BadgeOptions } from "./output/badge.js";
export { buildMultiSarif, buildSarif } from "./output/sarif.js";
export { formatMarkdown, formatMultiMarkdown } from "./output/markdown.js";
export { isMultiReport, renderHtmlReport } from "./output/html.js";
export type { HtmlReportOptions } from "./output/html.js";

import { collectSnapshot, type CollectOptions } from "./connect.js";
import { buildReport } from "./report.js";
import { scan } from "./scan.js";
import type { Report } from "./types.js";

/** One-call convenience: connect to the server, audit what it declares, and build the report. */
export async function audit(options: CollectOptions, policy: { ignore?: string[] } = {}): Promise<Report> {
  const snapshot = await collectSnapshot(options);
  const result = scan(snapshot, { ignore: policy.ignore });
  return buildReport(snapshot, result);
}

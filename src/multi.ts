import { collectSnapshot, ConnectionError, type CollectOptions } from "./connect.js";
import { buildReport } from "./report.js";
import { RULES } from "./rules/index.js";
import { gradeFor, resolveIgnoredRules, scan } from "./scan.js";
import type { MultiReport, MultiServerResult, MultiSummary, Report, Severity, TransportKind } from "./types.js";
import { NAME, VERSION } from "./version.js";

export interface AuditServerSpec {
  /** Display name (config key). Defaults to the server name reported during initialize. */
  name?: string;
  collect: CollectOptions;
}

export interface MultiAuditOptions {
  timeoutMs?: number;
  ignore?: string[];
  /** How many servers to audit in parallel. Default 4, clamped to 1..16. */
  concurrency?: number;
}

function collectTarget(collect: CollectOptions): string {
  if (collect.target) return collect.target;
  return (collect.args ?? []).join(" ");
}

function transportHint(collect: CollectOptions): TransportKind | undefined {
  return collect.transport === "http" || collect.transport === "sse" || collect.transport === "stdio"
    ? collect.transport
    : undefined;
}

/** Audit one server. Connection problems are captured in the result instead of thrown. */
export async function auditOne(spec: AuditServerSpec, options: Pick<MultiAuditOptions, "timeoutMs" | "ignore"> = {}): Promise<MultiServerResult> {
  const collect: CollectOptions = { ...spec.collect, timeoutMs: options.timeoutMs ?? spec.collect.timeoutMs };
  try {
    const snapshot = await collectSnapshot(collect);
    const report = buildReport(snapshot, scan(snapshot, { ignore: options.ignore }));
    return {
      name: spec.name ?? report.server?.name ?? collectTarget(collect),
      target: report.target,
      transport: snapshot.transport,
      report,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const detail = err instanceof ConnectionError ? err.detail : undefined;
    return {
      name: spec.name ?? collectTarget(collect),
      target: collectTarget(collect),
      ...(collect.transport && collect.transport !== "auto" ? { transport: transportHint(collect) } : {}),
      error: message,
      ...(detail ? { detail } : {}),
    };
  }
}

/** Combine per-server results into one aggregate report. */
export function buildMultiReport(results: MultiServerResult[], now: Date = new Date(), ignoredRules?: string[]): MultiReport {
  const audited = results.filter((result): result is MultiServerResult & { report: Report } => Boolean(result.report));

  const counts: Record<Severity, number> = { error: 0, warn: 0, info: 0 };
  for (const result of audited) {
    counts.error += result.report.summary.counts.error;
    counts.warn += result.report.summary.counts.warn;
    counts.info += result.report.summary.counts.info;
  }

  const scores = audited.map((result) => result.report.summary.score);
  const worst = scores.length > 0 ? Math.min(...scores) : 0;
  const averageScore = scores.length > 0 ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length) : 0;
  const failed = new Set<string>();
  for (const result of audited) for (const id of result.report.summary.rulesFailed) failed.add(id);
  const rulesFailed = RULES.filter((rule) => failed.has(rule.id)).map((rule) => rule.id);

  const summary: MultiSummary = {
    servers: results.length,
    audited: audited.length,
    unreachable: results.length - audited.length,
    score: worst,
    grade: gradeFor(worst),
    averageScore,
    counts,
    rulesFailed,
  };

  const ignored = ignoredRules && ignoredRules.length > 0 ? resolveIgnoredRules(ignoredRules) : undefined;

  return {
    schemaVersion: 1,
    generator: { name: NAME, version: VERSION },
    timestamp: now.toISOString(),
    summary,
    results,
    ...(ignored && ignored.length > 0 ? { ignoredRules: ignored } : {}),
  };
}

/** Audit many servers with bounded concurrency and return the combined report. */
export async function auditServers(specs: AuditServerSpec[], options: MultiAuditOptions = {}): Promise<MultiReport> {
  if (specs.length === 0) return buildMultiReport([], new Date(), options.ignore);
  const limit = Math.max(1, Math.min(16, Math.floor(options.concurrency ?? 4)));
  const results: MultiServerResult[] = new Array(specs.length);
  let next = 0;

  const worker = async (): Promise<void> => {
    for (;;) {
      const index = next++;
      if (index >= specs.length) return;
      results[index] = await auditOne(specs[index]!, options);
    }
  };

  await Promise.all(Array.from({ length: Math.min(limit, specs.length) }, () => worker()));
  return buildMultiReport(results, new Date(), options.ignore);
}

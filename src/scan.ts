import { RULES, RULES_BY_ID } from "./rules/index.js";
import type { Finding, Grade, ScanResult, ServerSnapshot, Severity } from "./types.js";

/** Points deducted once per fired rule, regardless of how many findings it produced. */
export const PENALTIES: Record<Severity, number> = { error: 10, warn: 4, info: 1 };

export function gradeFor(score: number): Grade {
  if (score >= 95) return "A+";
  if (score >= 90) return "A";
  if (score >= 80) return "B";
  if (score >= 70) return "C";
  if (score >= 60) return "D";
  return "F";
}

/** Hexadecimal color used by the badge (shields.io palette). */
export function colorFor(score: number): string {
  if (score >= 95) return "#4c1"; // brightgreen
  if (score >= 90) return "#97ca00"; // green
  if (score >= 80) return "#a4a61d"; // yellowgreen
  if (score >= 70) return "#dfb317"; // yellow
  if (score >= 60) return "#fe7d37"; // orange
  return "#e05d44"; // red
}

export function scan(snapshot: ServerSnapshot): ScanResult {
  const findings: Finding[] = [];
  const failed: string[] = [];

  for (const rule of RULES) {
    let hits;
    try {
      hits = rule.check(snapshot);
    } catch {
      // A malformed server must never crash the scanner.
      continue;
    }
    if (hits.length === 0) continue;
    failed.push(rule.id);
    for (const hit of hits) {
      findings.push({
        ruleId: rule.id,
        title: rule.title,
        severity: rule.severity,
        category: rule.category,
        penalty: PENALTIES[rule.severity],
        message: hit.message,
        subject: hit.subject,
        evidence: hit.evidence,
        help: hit.help ?? rule.help,
      });
    }
  }

  const counts: Record<Severity, number> = { error: 0, warn: 0, info: 0 };
  for (const finding of findings) counts[finding.severity] += 1;

  const totalPenalty = failed.reduce((sum, id) => {
    const rule = RULES_BY_ID.get(id);
    return sum + (rule ? PENALTIES[rule.severity] : 0);
  }, 0);
  const score = Math.max(0, Math.min(100, 100 - totalPenalty));

  return {
    findings,
    summary: {
      score,
      grade: gradeFor(score),
      counts,
      rulesFailed: failed,
      totalPenalty,
    },
  };
}

export interface ExitPolicy {
  failOn?: "error" | "warn" | "info" | "none";
  failUnder?: number;
}

/** Returns true when the report should fail the build. */
export function shouldFail(summary: ScanResult["summary"], policy: ExitPolicy): boolean {
  if (policy.failUnder !== undefined && summary.score < policy.failUnder) return true;
  const level = policy.failOn ?? "error";
  if (level === "none") return false;
  if (level === "info") return summary.counts.info + summary.counts.warn + summary.counts.error > 0;
  if (level === "warn") return summary.counts.warn + summary.counts.error > 0;
  return summary.counts.error > 0;
}

import pico from "picocolors";
import { RULES } from "../rules/index.js";
import type { Finding, Report, Severity } from "../types.js";
import { REPO_URL } from "../version.js";

export interface ConsoleFormatOptions {
  color?: boolean;
  badgePath?: string;
}

const SEVERITY_ICON: Record<Severity, string> = { error: "✖", warn: "⚠", info: "ℹ" };
const BAR_WIDTH = 24;

function wrap(text: string, width: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= width) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export function formatReport(report: Report, options: ConsoleFormatOptions = {}): string {
  const c = pico.createColors(options.color ?? pico.isColorSupported);
  const lines: string[] = [];
  const pad = "  ";

  const score = report.summary.score;
  const grade = report.summary.grade;
  const scorePaint = score >= 90 ? c.green : score >= 70 ? c.yellow : c.red;
  const filled = Math.max(0, Math.min(BAR_WIDTH, Math.round((score / 100) * BAR_WIDTH)));
  const bar = scorePaint("█".repeat(filled)) + c.dim("░".repeat(BAR_WIDTH - filled));

  lines.push("");
  lines.push(`${pad}${c.bold("mcpcheck")} ${c.dim(`v${report.generator.version}`)} ${c.dim("·")} ${c.bold("MCP server trust report")}`);
  lines.push("");
  lines.push(`${pad}${c.dim("Target".padEnd(8))} ${report.target} ${c.dim(`[${report.transport}]`)}`);
  if (report.server) {
    const name = report.server.name ?? "unknown";
    const version = report.server.version ? ` ${report.server.version}` : "";
    lines.push(`${pad}${c.dim("Server".padEnd(8))} ${name}${version}`);
  }
  const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;
  lines.push(
    `${pad}${c.dim("Surface".padEnd(8))} ${plural(report.stats.tools, "tool")} ${c.dim("·")} ${plural(report.stats.resources, "resource")} ${c.dim("·")} ${plural(report.stats.prompts, "prompt")} ${c.dim("·")} ${(report.stats.durationMs / 1000).toFixed(1)}s`,
  );
  lines.push(`${pad}${c.dim("Score".padEnd(8))} ${scorePaint(c.bold(`${score}/100`))} ${scorePaint(grade.padEnd(2))} ${bar}`);
  lines.push("");

  const { counts } = report.summary;
  const parts: string[] = [];
  if (counts.error > 0) parts.push(c.red(`${SEVERITY_ICON.error} ${counts.error} error${counts.error === 1 ? "" : "s"}`));
  if (counts.warn > 0) parts.push(c.yellow(`${SEVERITY_ICON.warn} ${counts.warn} warning${counts.warn === 1 ? "" : "s"}`));
  if (counts.info > 0) parts.push(c.blue(`${SEVERITY_ICON.info} ${counts.info} info`));
  if (parts.length === 0) {
    lines.push(`${pad}${c.green("✔ No findings — clean audit.")}`);
  } else {
    lines.push(`${pad}${parts.join(c.dim("   "))}`);
  }

  const groups = new Map<string, Finding[]>();
  for (const finding of report.findings) {
    const list = groups.get(finding.ruleId);
    if (list) list.push(finding);
    else groups.set(finding.ruleId, [finding]);
  }

  for (const [ruleId, items] of groups) {
    const first = items[0]!;
    const paint = first.severity === "error" ? c.red : first.severity === "warn" ? c.yellow : c.blue;
    const count = items.length > 1 ? c.dim(` ×${items.length}`) : "";
    lines.push("");
    lines.push(`${pad}${paint(SEVERITY_ICON[first.severity])} ${paint(c.bold(ruleId))} ${c.dim(first.title)}${count}`);
    for (const item of items) {
      for (const part of wrap(item.message, 84)) {
        lines.push(`${pad}    ${part}`);
      }
      if (item.evidence) {
        for (const [i, part] of wrap(item.evidence, 80).entries()) {
          lines.push(`${pad}    ${c.dim(`${i === 0 ? "↳ " : "  "}${part}`)}`);
        }
      }
    }
    if (first.help) {
      const wrapped = wrap(first.help, 80);
      for (const [i, part] of wrapped.entries()) {
        lines.push(`${pad}    ${c.dim(`${i === 0 ? "→ " : "  "}${part}`)}`);
      }
    }
  }

  lines.push("");
  if (options.badgePath) {
    lines.push(`${pad}${c.dim("Badge".padEnd(8))} ${options.badgePath}`);
  }
  lines.push(`${pad}${c.dim("Docs".padEnd(8))} ${REPO_URL}#rules`);
  lines.push("");

  return lines.join("\n");
}

export function formatRuleList(color: boolean): string {
  const c = pico.createColors(color);
  const lines: string[] = [];
  lines.push("");
  lines.push(`${"  "}${c.bold("mcpcheck rules")}`);
  for (const rule of RULES) {
    const paint = rule.severity === "error" ? c.red : rule.severity === "warn" ? c.yellow : c.blue;
    const label = `${rule.id}  ${rule.severity.padEnd(5)}  ${rule.title}`;
    lines.push(`  ${paint(label.padEnd(38))} ${c.dim(rule.description)}`);
  }
  lines.push("");
  return lines.join("\n");
}

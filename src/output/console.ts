import pico from "picocolors";
import { RULES } from "../rules/index.js";
import { CATEGORIES, type Category, type Finding, type MultiReport, type Report, type Severity } from "../types.js";
import { REPO_URL } from "../version.js";

export interface ConsoleFormatOptions {
  color?: boolean;
  badgePath?: string;
  /** Set to false to omit the Badge / Docs footer (used inside multi-server output). */
  showFooter?: boolean;
}

const SEVERITY_ICON: Record<Severity, string> = { error: "✖", warn: "⚠", info: "ℹ" };
const CATEGORY_LABEL: Record<Category, string> = { protocol: "Protocol", schema: "Schema", safety: "Safety", docs: "Docs" };
const BAR_WIDTH = 24;

type Paint = (text: string) => string;

function scorePaint(c: ReturnType<typeof pico.createColors>, score: number): Paint {
  return score >= 90 ? c.green : score >= 70 ? c.yellow : c.red;
}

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

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

export function formatReport(report: Report, options: ConsoleFormatOptions = {}): string {
  const c = pico.createColors(options.color ?? pico.isColorSupported);
  const lines: string[] = [];
  const pad = "  ";
  const showFooter = options.showFooter ?? true;

  const score = report.summary.score;
  const grade = report.summary.grade;
  const paint = scorePaint(c, score);
  const filled = Math.max(0, Math.min(BAR_WIDTH, Math.round((score / 100) * BAR_WIDTH)));
  const bar = paint("█".repeat(filled)) + c.dim("░".repeat(BAR_WIDTH - filled));

  lines.push("");
  lines.push(`${pad}${c.bold("mcpcheck")} ${c.dim(`v${report.generator.version}`)} ${c.dim("·")} ${c.bold("MCP server trust report")}`);
  lines.push("");
  lines.push(`${pad}${c.dim("Target".padEnd(8))} ${report.target} ${c.dim(`[${report.transport}]`)}`);
  if (report.server) {
    const name = report.server.name ?? "unknown";
    const version = report.server.version ? ` ${report.server.version}` : "";
    lines.push(`${pad}${c.dim("Server".padEnd(8))} ${name}${version}`);
  }
  lines.push(
    `${pad}${c.dim("Surface".padEnd(8))} ${plural(report.stats.tools, "tool")} ${c.dim("·")} ${plural(report.stats.resources, "resource")} ${c.dim("·")} ${plural(report.stats.prompts, "prompt")} ${c.dim("·")} ${(report.stats.durationMs / 1000).toFixed(1)}s`,
  );
  lines.push(`${pad}${c.dim("Score".padEnd(8))} ${paint(c.bold(`${score}/100`))} ${paint(grade.padEnd(2))} ${bar}`);
  const categories = report.summary.categories
    ? CATEGORIES.map((category) => {
        const value = report.summary.categories[category];
        return `${c.dim(CATEGORY_LABEL[category])} ${scorePaint(c, value.score)(String(value.score))}`;
      }).join(c.dim(" · "))
    : "";
  if (categories) lines.push(`${pad}${c.dim("Checks".padEnd(8))} ${categories}`);
  lines.push("");

  const { counts } = report.summary;
  const parts: string[] = [];
  if (counts.error > 0) parts.push(c.red(`${SEVERITY_ICON.error} ${plural(counts.error, "error")}`));
  if (counts.warn > 0) parts.push(c.yellow(`${SEVERITY_ICON.warn} ${plural(counts.warn, "warning")}`));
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
    const itemPaint = first.severity === "error" ? c.red : first.severity === "warn" ? c.yellow : c.blue;
    const count = items.length > 1 ? c.dim(` ×${items.length}`) : "";
    lines.push("");
    lines.push(`${pad}${itemPaint(SEVERITY_ICON[first.severity])} ${itemPaint(c.bold(ruleId))} ${c.dim(first.title)}${count}`);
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
      for (const [i, part] of wrap(first.help, 80).entries()) {
        lines.push(`${pad}    ${c.dim(`${i === 0 ? "→ " : "  "}${part}`)}`);
      }
    }
  }

  if (report.ignoredRules && report.ignoredRules.length > 0) {
    lines.push("");
    lines.push(`${pad}${c.dim("Ignored".padEnd(8))} ${report.ignoredRules.join(", ")}`);
  }

  if (showFooter) {
    lines.push("");
    if (options.badgePath) lines.push(`${pad}${c.dim("Badge".padEnd(8))} ${options.badgePath}`);
    lines.push(`${pad}${c.dim("Docs".padEnd(8))} ${REPO_URL}#rules`);
  }
  lines.push("");

  return lines.join("\n");
}

/** Console output for a combined multi-server audit: one report per server, then a summary table. */
export function formatMultiReport(report: MultiReport, options: ConsoleFormatOptions = {}): string {
  const c = pico.createColors(options.color ?? pico.isColorSupported);
  const pad = "  ";
  const lines: string[] = [];
  const { summary } = report;

  for (const result of report.results) {
    if (result.report) {
      const chunk = formatReport(result.report, { color: options.color, showFooter: false });
      lines.push(chunk.replace(/\n+$/, ""));
      continue;
    }
    lines.push("");
    lines.push(`${pad}${c.bold("mcpcheck")} ${c.dim(`v${report.generator.version}`)} ${c.dim("·")} ${c.bold("MCP server trust report")}`);
    lines.push("");
    lines.push(`${pad}${c.dim("Target".padEnd(8))} ${result.target}`);
    lines.push(`${pad}${c.dim("Server".padEnd(8))} ${result.name}`);
    lines.push("");
    lines.push(`${pad}${c.red(`${SEVERITY_ICON.error} Could not audit this server`)} ${c.dim(`— ${result.error ?? "unknown error"}`)}`);
    if (result.detail) {
      for (const [i, part] of wrap(result.detail.trim(), 84).slice(-6).entries()) {
        lines.push(`${pad}    ${c.dim(`${i === 0 ? "↳ " : "  "}${part}`)}`);
      }
    }
  }

  lines.push("");
  lines.push(`${pad}${c.bold("Audit summary")}`);
  lines.push("");
  const nameWidth = Math.min(28, Math.max(6, ...report.results.map((result) => result.name.length)));
  lines.push(
    `${pad}  ${c.dim("Server".padEnd(nameWidth))}  ${c.dim("Score".padEnd(11))} ${c.dim("Errors".padStart(6))} ${c.dim("Warnings".padStart(8))} ${c.dim("Info".padStart(5))}`,
  );
  for (const result of report.results) {
    const name = result.name.length > nameWidth ? `${result.name.slice(0, nameWidth - 1)}…` : result.name;
    if (result.report) {
      const s = result.report.summary;
      const paint = scorePaint(c, s.score);
      const scoreText = `${String(s.score).padStart(3)}/100 ${s.grade.padEnd(2)}`;
      lines.push(
        `${pad}  ${name.padEnd(nameWidth)}  ${paint(scoreText)}  ${String(s.counts.error).padStart(6)} ${String(s.counts.warn).padStart(8)} ${String(s.counts.info).padStart(5)}`,
      );
    } else {
      lines.push(`${pad}  ${name.padEnd(nameWidth)}  ${c.red("unreachable")}`);
    }
  }
  lines.push("");

  if (summary.audited > 0) {
    const paint = scorePaint(c, summary.score);
    lines.push(
      `${pad}${c.dim("Overall".padEnd(8))} ${paint(c.bold(`${summary.score}/100`))} ${paint(summary.grade.padEnd(2))} ${c.dim(`· worst of ${plural(summary.audited, "server")} · average ${summary.averageScore}/100`)}`,
    );
    const { counts } = summary;
    const parts: string[] = [];
    if (counts.error > 0) parts.push(c.red(`${SEVERITY_ICON.error} ${plural(counts.error, "error")}`));
    if (counts.warn > 0) parts.push(c.yellow(`${SEVERITY_ICON.warn} ${plural(counts.warn, "warning")}`));
    if (counts.info > 0) parts.push(c.blue(`${SEVERITY_ICON.info} ${counts.info} info`));
    if (parts.length === 0) {
      lines.push(`${pad}${c.dim("Findings".padEnd(8))} ${c.green("✔ No findings across all servers — clean audit.")}`);
    } else {
      lines.push(`${pad}${c.dim("Findings".padEnd(8))} ${parts.join(c.dim("   "))}`);
    }
  }
  if (summary.unreachable > 0) {
    lines.push(`${pad}${c.dim("Reachability".padEnd(8))} ${c.red(`${summary.unreachable} of ${plural(summary.servers, "server")} could not be audited`)}`);
  }
  if (report.ignoredRules && report.ignoredRules.length > 0) {
    lines.push(`${pad}${c.dim("Ignored".padEnd(8))} ${report.ignoredRules.join(", ")}`);
  }

  lines.push("");
  if (options.badgePath) lines.push(`${pad}${c.dim("Badge".padEnd(8))} ${options.badgePath}`);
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

import { RULES } from "../rules/index.js";
import { colorFor } from "../scan.js";
import {
  CATEGORIES,
  type Category,
  type Finding,
  type Grade,
  type MultiReport,
  type Report,
  type Severity,
} from "../types.js";
import { NAME, REPO_URL, VERSION } from "../version.js";

export interface HtmlReportOptions {
  /** Override the document <title>. */
  title?: string;
}

const CATEGORY_LABEL: Record<Category, string> = {
  protocol: "Protocol & lifecycle",
  schema: "Tool schema & docs",
  safety: "Safety & security",
  docs: "Resources & prompts",
};

const SEVERITY_LABEL: Record<Severity, string> = { error: "error", warn: "warning", info: "info" };
const SEVERITY_ICON: Record<Severity, string> = { error: "✖", warn: "⚠", info: "ℹ" };

function esc(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function scoreColor(score: number): string {
  return score >= 90 ? "var(--ok)" : score >= 70 ? "var(--warn)" : "var(--err)";
}

function gauge(score: number, grade: Grade, size: number): string {
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, score));
  const filled = (clamped / 100) * circumference;
  const color = colorFor(clamped);
  return `<svg class="gauge" width="${size}" height="${size}" viewBox="0 0 120 120" role="img" aria-label="Score ${score} out of 100, grade ${esc(grade)}">
  <circle cx="60" cy="60" r="${radius}" fill="none" stroke="var(--track)" stroke-width="9"/>
  <circle cx="60" cy="60" r="${radius}" fill="none" stroke="${color}" stroke-width="9" stroke-linecap="round" stroke-dasharray="${filled.toFixed(2)} ${(circumference - filled).toFixed(2)}" transform="rotate(-90 60 60)"/>
  <text x="60" y="60" text-anchor="middle" class="gauge-score">${score}</text>
  <text x="60" y="78" text-anchor="middle" class="gauge-grade">${esc(grade)} · /100</text>
</svg>`;
}

function categoryBars(report: Report): string {
  const categories = report.summary.categories;
  if (!categories) return "";
  return `<div class="cats">
${CATEGORIES.map((category) => {
  const value = categories[category];
  const note =
    value.failed.length === 0 ? "No findings" : `${value.failed.join(", ")} · −${value.penalty}`;
  return `    <div class="cat">
      <div class="cat-head"><span>${esc(CATEGORY_LABEL[category])}</span><span class="num" style="color:${scoreColor(value.score)}">${value.score}</span></div>
      <div class="bar"><span style="width:${Math.max(0, Math.min(100, value.score))}%;background:${colorFor(value.score)}"></span></div>
      <div class="cat-note">${esc(note)}</div>
    </div>`;
}).join("\n")}
  </div>`;
}

function findingsHtml(report: Report): string {
  if (report.findings.length === 0) {
    return `<div class="clean"><div class="clean-icon" aria-hidden="true">✓</div><div><div class="clean-title">No findings — clean audit.</div><div class="clean-sub">Every rule in the enabled rule set passed.</div></div></div>`;
  }

  const groups = new Map<string, Finding[]>();
  for (const finding of report.findings) {
    const list = groups.get(finding.ruleId);
    if (list) list.push(finding);
    else groups.set(finding.ruleId, [finding]);
  }

  const cards: string[] = [];
  for (const [ruleId, items] of groups) {
    const first = items[0]!;
    const sevClass = first.severity === "warn" ? "warn" : first.severity;
    const messages = items
      .map((item) => {
        const evidence = item.evidence ? `<div class="evidence">↳ ${esc(item.evidence)}</div>` : "";
        return `<li><span>${esc(item.message)}</span>${evidence}</li>`;
      })
      .join("");
    const help = first.help ? `<div class="help"><span class="arrow">→</span> ${esc(first.help)}</div>` : "";
    const extra = items.length > 1 ? `<span class="times">×${items.length}</span>` : "";
    cards.push(`    <article class="finding ${sevClass}">
      <div class="finding-head">
        <span class="sev ${sevClass}">${SEVERITY_ICON[first.severity]} ${SEVERITY_LABEL[first.severity]}</span>
        <span class="rule-id">${esc(ruleId)}</span>
        <span class="rule-title">${esc(first.title)}</span>${extra}
        <span class="penalty">−${first.penalty}</span>
      </div>
      <ul class="messages">${messages}</ul>
      ${help}
    </article>`);
  }
  return `<div class="findings">\n${cards.join("\n")}\n  </div>`;
}

function tile(label: string, value: string, tone = ""): string {
  return `    <div class="tile${tone ? ` ${tone}` : ""}"><div class="label">${esc(label)}</div><div class="value">${esc(value)}</div></div>`;
}

function singleBody(report: Report): string {
  const { summary } = report;
  const serverName = report.server?.name ?? "Unknown server";
  const serverVersion = report.server?.version ? `v${report.server.version}` : "";
  const serverTitle = report.server?.title && report.server.title !== report.server.name ? report.server.title : "";
  const { counts } = summary;

  const tiles = [
    tile("Errors", String(counts.error), counts.error > 0 ? "err" : "zero"),
    tile("Warnings", String(counts.warn), counts.warn > 0 ? "warn" : "zero"),
    tile("Info", String(counts.info), counts.info > 0 ? "info" : "zero"),
    tile("Rules failed", `${summary.rulesFailed.length} / ${RULES.length - (report.ignoredRules?.length ?? 0)}`),
  ].join("\n");

  const ignored = report.ignoredRules?.length
    ? `\n  <p class="note">Ignored rules: ${report.ignoredRules.map((id) => `<code>${esc(id)}</code>`).join(" ")}</p>`
    : "";

  return `<section class="hero">
    <div class="hero-main">
      <div class="eyebrow">MCP server trust report</div>
      <h1>${esc(serverName)}${serverVersion ? ` <span class="version">${esc(serverVersion)}</span>` : ""}</h1>
      ${serverTitle ? `<div class="server-subtitle">${esc(serverTitle)}</div>` : ""}
      <div class="target"><span class="chip">${esc(report.transport)}</span><code>${esc(report.target)}</code></div>
      <div class="stats"><strong>${plural(report.stats.tools, "tool")}</strong> · ${plural(report.stats.resources, "resource")} · ${plural(report.stats.prompts, "prompt")} · audited in ${(report.stats.durationMs / 1000).toFixed(1)}s</div>
    </div>
    <div class="gauge-wrap">${gauge(summary.score, summary.grade, 168)}</div>
  </section>

  <section class="tiles">
${tiles}
  </section>

  <section class="panel">
    <div class="panel-head"><h2>Category scores</h2></div>
    ${categoryBars(report)}
  </section>

  <section class="panel">
    <div class="panel-head"><h2>Findings</h2><span class="count-pill">${report.findings.length}</span></div>
    ${findingsHtml(report)}
  </section>${ignored}`;
}

function serverSection(result: MultiReport["results"][number], index: number): string {
  if (!result.report) {
    return `  <section class="panel server" id="server-${index + 1}">
    <div class="server-head">
      <div>
        <div class="server-title"><h3>${esc(result.name)}</h3><span class="sev error">✖ unreachable</span></div>
        <div class="server-meta"><code>${esc(result.target)}</code></div>
      </div>
    </div>
    <div class="unreachable">
      <div class="unreachable-title">Could not audit this server</div>
      <div>${esc(result.error ?? "unknown error")}</div>
      ${result.detail ? `<pre class="detail">${esc(result.detail.trim().slice(-1200))}</pre>` : ""}
    </div>
  </section>`;
  }

  const report = result.report;
  const { summary } = report;
  const version = report.server?.version ? `v${report.server.version}` : "";
  return `  <section class="panel server" id="server-${index + 1}">
    <div class="server-head">
      <div>
        <div class="server-title"><h3>${esc(result.name)}</h3><span class="version">${esc(version)}</span><span class="chip">${esc(report.transport)}</span></div>
        <div class="server-meta"><code>${esc(report.target)}</code> · ${plural(report.stats.tools, "tool")} · ${plural(report.stats.resources, "resource")} · ${plural(report.stats.prompts, "prompt")}</div>
      </div>
      <div class="server-score">
        <div class="score-chip" style="color:${scoreColor(summary.score)}"><span>${summary.score}/100</span><span class="grade-pill" style="background:${colorFor(summary.score)}">${esc(summary.grade)}</span></div>
      </div>
    </div>
    ${categoryBars(report)}
    <div class="server-findings">${findingsHtml(report)}</div>
  </section>`;
}

function multiBody(report: MultiReport): string {
  const { summary } = report;
  const clean = report.results.filter((result) => result.report && result.report.findings.length === 0).length;

  const tiles = [
    tile("Servers", String(summary.servers)),
    tile("Average score", `${summary.averageScore}/100`),
    tile("Clean audits", `${clean} / ${summary.audited}`),
    tile("Unreachable", String(summary.unreachable), summary.unreachable > 0 ? "err" : "zero"),
  ].join("\n");

  const rows = report.results
    .map((result, index) => {
      if (!result.report) {
        return `      <tr><td><a href="#server-${index + 1}"><strong>${esc(result.name)}</strong></a></td><td class="num">—</td><td>—</td><td><span class="status bad">unreachable</span></td></tr>`;
      }
      const s = result.report.summary;
      const status =
        result.report.findings.length === 0
          ? `<span class="status ok">clean</span>`
          : `<span class="status">${plural(result.report.findings.length, "finding")}</span>`;
      return `      <tr><td><a href="#server-${index + 1}"><strong>${esc(result.name)}</strong></a></td><td class="num"><span class="dot" style="background:${colorFor(s.score)}"></span> <strong>${s.score}</strong>/100 ${esc(s.grade)}</td><td class="num">${s.counts.error} / ${s.counts.warn} / ${s.counts.info}</td><td>${status}</td></tr>`;
    })
    .join("\n");

  const sections = report.results.map((result, index) => serverSection(result, index)).join("\n\n");

  const ignored = report.ignoredRules?.length
    ? `\n  <p class="note">Ignored rules: ${report.ignoredRules.map((id) => `<code>${esc(id)}</code>`).join(" ")}</p>`
    : "";

  return `<section class="hero">
    <div class="hero-main">
      <div class="eyebrow">MCP server trust report · multi-server</div>
      <h1>${plural(summary.servers, "server")} audited</h1>
      <div class="target"><span class="chip">worst score shown</span><span>${summary.audited} audited · ${summary.unreachable} unreachable · average ${summary.averageScore}/100</span></div>
      <div class="stats"><strong>${summary.counts.error} errors</strong> · ${plural(summary.counts.warn, "warning")} · ${summary.counts.info} info · ${plural(summary.rulesFailed.length, "rule")} failed</div>
    </div>
    <div class="gauge-wrap">${gauge(summary.score, summary.grade, 168)}</div>
  </section>

  <section class="tiles">
${tiles}
  </section>

  <section class="panel">
    <div class="panel-head"><h2>Servers</h2><span class="count-pill">${summary.servers}</span></div>
    <div class="table-wrap">
    <table class="table">
      <thead><tr><th>Server</th><th>Score</th><th class="num">Err / Warn / Info</th><th>Status</th></tr></thead>
      <tbody>
${rows}
      </tbody>
    </table>
    </div>
  </section>

${sections}${ignored}`;
}

const STYLES = `
:root {
  color-scheme: light dark;
  --bg: #f4f6fa;
  --card: #ffffff;
  --card-2: #f6f8fa;
  --text: #1f2328;
  --muted: #59636e;
  --border: #d0d7de;
  --border-soft: #e4e8ee;
  --brand: #6f42c1;
  --brand-2: #0969da;
  --track: #e6e9ef;
  --ok: #1a7f37;
  --ok-bg: #dafbe1;
  --err: #cf222e;
  --err-bg: #ffebe9;
  --warn: #9a6700;
  --warn-bg: #fff8c5;
  --info: #0969da;
  --info-bg: #ddf4ff;
  --code-bg: #eff1f4;
  --shadow: 0 1px 2px rgba(31, 35, 40, .05), 0 10px 28px -16px rgba(31, 35, 40, .22);
  --mono: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace;
  --sans: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif;
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #0b0e14;
    --card: #12161f;
    --card-2: #171c27;
    --text: #e6edf3;
    --muted: #9198a1;
    --border: #2c3440;
    --border-soft: #212836;
    --brand: #a371f7;
    --brand-2: #58a6ff;
    --track: #262e3b;
    --ok: #3fb950;
    --ok-bg: rgba(63, 185, 80, .15);
    --err: #f85149;
    --err-bg: rgba(248, 81, 73, .15);
    --warn: #d29922;
    --warn-bg: rgba(210, 153, 34, .16);
    --info: #58a6ff;
    --info-bg: rgba(88, 166, 255, .15);
    --code-bg: #1c2330;
    --shadow: 0 1px 2px rgba(0, 0, 0, .35), 0 14px 36px -18px rgba(0, 0, 0, .75);
  }
}
* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body { margin: 0; background: var(--bg); color: var(--text); font-family: var(--sans); font-size: 15px; line-height: 1.55; -webkit-font-smoothing: antialiased; }
a { color: var(--brand-2); text-decoration: none; }
a:hover { text-decoration: underline; }
code { font-family: var(--mono); font-size: .88em; background: var(--code-bg); padding: .12em .4em; border-radius: 5px; }
.page { max-width: 940px; margin: 0 auto; padding: 26px 22px 56px; }
.topbar { display: flex; align-items: center; justify-content: space-between; gap: 10px 18px; flex-wrap: wrap; margin-bottom: 20px; }
.brand { display: inline-flex; align-items: center; gap: 9px; font-weight: 700; font-size: 15px; letter-spacing: -.01em; color: var(--text); }
.mark { width: 27px; height: 27px; border-radius: 8px; background: linear-gradient(135deg, #6f42c1, #0969da); display: grid; place-items: center; color: #fff; flex: none; }
.brand .v { font-weight: 500; color: var(--muted); font-size: 12.5px; }
.topbar .meta { color: var(--muted); font-size: 12.5px; }
.hero { position: relative; overflow: hidden; display: flex; align-items: center; justify-content: space-between; gap: 22px; background: var(--card); border: 1px solid var(--border-soft); border-radius: 18px; padding: 28px 28px 26px; box-shadow: var(--shadow); }
.hero::before { content: ""; position: absolute; left: 0; right: 0; top: 0; height: 4px; background: linear-gradient(90deg, #6f42c1, #0969da, #1a7f37); }
.eyebrow { font-size: 11px; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; color: var(--brand); margin-bottom: 7px; }
.hero h1 { margin: 0; font-size: 27px; line-height: 1.2; letter-spacing: -.022em; display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 10px; }
.hero h1 .version, .server-title .version { font-size: 13.5px; font-weight: 500; color: var(--muted); letter-spacing: 0; }
.server-subtitle { margin-top: 4px; color: var(--muted); font-size: 14px; }
.target { display: flex; flex-wrap: wrap; align-items: center; gap: 7px 9px; margin-top: 12px; color: var(--muted); font-size: 13px; word-break: break-word; }
.stats { margin-top: 12px; color: var(--muted); font-size: 13px; }
.stats strong { color: var(--text); font-weight: 600; }
.chip { display: inline-flex; align-items: center; font-family: var(--mono); font-size: 11px; line-height: 1.6; padding: 1px 8px; border-radius: 999px; border: 1px solid var(--border); background: var(--card-2); color: var(--muted); white-space: nowrap; }
.gauge-wrap { flex: none; line-height: 0; }
.gauge-score { font: 700 29px var(--sans); fill: var(--text); letter-spacing: -.02em; }
.gauge-grade { font: 600 10.5px var(--sans); fill: var(--muted); letter-spacing: .02em; }
.tiles { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-top: 16px; }
.tile { background: var(--card); border: 1px solid var(--border-soft); border-radius: 14px; padding: 13px 16px 12px; box-shadow: var(--shadow); }
.tile .label { font-size: 11px; font-weight: 600; letter-spacing: .07em; text-transform: uppercase; color: var(--muted); }
.tile .value { margin-top: 3px; font-size: 23px; font-weight: 700; line-height: 1.15; letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
.tile.err .value { color: var(--err); }
.tile.warn .value { color: var(--warn); }
.tile.info .value { color: var(--info); }
.tile.zero .value { color: var(--ok); }
.panel { background: var(--card); border: 1px solid var(--border-soft); border-radius: 18px; padding: 22px 26px 24px; margin-top: 16px; box-shadow: var(--shadow); }
.panel-head { display: flex; align-items: center; gap: 9px; margin-bottom: 15px; }
.panel h2 { margin: 0; font-size: 15px; letter-spacing: -.005em; }
.count-pill { font-size: 11.5px; font-weight: 700; font-variant-numeric: tabular-nums; padding: 1px 9px; border-radius: 999px; background: var(--code-bg); color: var(--muted); }
.cats { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 15px 26px; }
.cat-head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; font-size: 13px; font-weight: 600; }
.cat-head .num { font-variant-numeric: tabular-nums; font-size: 14px; }
.bar { height: 7px; border-radius: 999px; background: var(--track); overflow: hidden; margin: 6px 0 5px; }
.bar > span { display: block; height: 100%; border-radius: 999px; }
.cat-note { font-size: 12px; color: var(--muted); word-break: break-word; }
.findings { display: grid; gap: 11px; }
.finding { --sev: var(--muted); --sev-bg: var(--card-2); border: 1px solid var(--border-soft); border-left: 3px solid var(--sev); border-radius: 12px; padding: 13px 16px 13px 15px; background: var(--card-2); }
.finding.error { --sev: var(--err); --sev-bg: var(--err-bg); }
.finding.warn { --sev: var(--warn); --sev-bg: var(--warn-bg); }
.finding.info { --sev: var(--info); --sev-bg: var(--info-bg); }
.finding-head { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 9px; }
.sev { display: inline-flex; align-items: center; gap: 4px; font-size: 10.5px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; padding: 1px 8px; border-radius: 999px; background: var(--sev-bg); color: var(--sev); white-space: nowrap; }
.sev.error { --sev: var(--err); --sev-bg: var(--err-bg); }
.sev.warn { --sev: var(--warn); --sev-bg: var(--warn-bg); }
.sev.info { --sev: var(--info); --sev-bg: var(--info-bg); }
.rule-id { font-family: var(--mono); font-size: 13px; font-weight: 700; }
.rule-title { color: var(--muted); font-size: 13px; }
.times { font-size: 11.5px; font-weight: 600; color: var(--muted); background: var(--code-bg); border-radius: 999px; padding: 0 7px; }
.penalty { margin-left: auto; font-family: var(--mono); font-size: 12.5px; font-weight: 600; color: var(--sev); }
.messages { margin: 9px 0 0; padding-left: 19px; font-size: 14px; }
.messages li { margin: 4px 0; }
.messages li::marker { color: var(--sev); }
.evidence { margin-top: 3px; font-family: var(--mono); font-size: 12px; color: var(--muted); word-break: break-word; white-space: pre-wrap; }
.help { margin-top: 11px; padding-top: 9px; border-top: 1px dashed var(--border); font-size: 13px; color: var(--muted); }
.help .arrow { color: var(--brand-2); font-weight: 700; margin-right: 2px; }
.clean { display: flex; align-items: center; gap: 13px; padding: 8px 2px 4px; }
.clean-icon { flex: none; width: 38px; height: 38px; border-radius: 50%; background: var(--ok-bg); color: var(--ok); display: grid; place-items: center; font-size: 18px; font-weight: 700; }
.clean-title { font-weight: 650; font-size: 15px; }
.clean-sub { color: var(--muted); font-size: 13px; }
.note { margin: 16px 2px 0; color: var(--muted); font-size: 12.5px; }
.table-wrap { overflow-x: auto; margin: 0 -4px; padding: 0 4px; }
.table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
.table th { text-align: left; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: .07em; color: var(--muted); padding: 0 12px 8px 0; border-bottom: 1px solid var(--border-soft); white-space: nowrap; }
.table td { padding: 10px 12px 10px 0; border-bottom: 1px solid var(--border-soft); vertical-align: middle; }
.table tbody tr:last-child td { border-bottom: 0; padding-bottom: 2px; }
.table .num { font-variant-numeric: tabular-nums; white-space: nowrap; }
.dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; vertical-align: 1px; }
.status { display: inline-block; font-size: 12px; font-weight: 600; color: var(--muted); }
.status.ok { color: var(--ok); }
.status.bad { color: var(--err); }
.server { scroll-margin-top: 16px; }
.server-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px 18px; flex-wrap: wrap; margin-bottom: 16px; }
.server-title { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 9px; }
.server-title h3 { margin: 0; font-size: 18px; letter-spacing: -.015em; }
.server-meta { margin-top: 5px; color: var(--muted); font-size: 12.5px; word-break: break-word; }
.server-score { display: flex; align-items: center; gap: 10px; }
.score-chip { display: inline-flex; align-items: center; gap: 8px; font-weight: 700; font-size: 15px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.grade-pill { display: inline-block; padding: 1px 7px; border-radius: 6px; color: #fff; font-size: 12px; font-weight: 700; }
.server-findings { margin-top: 18px; }
.unreachable { border: 1px solid var(--border-soft); border-left: 3px solid var(--err); border-radius: 12px; padding: 13px 16px; background: var(--err-bg); font-size: 13.5px; }
.unreachable-title { font-weight: 700; color: var(--err); margin-bottom: 2px; }
.detail { margin: 10px 0 0; padding: 10px 12px; border-radius: 9px; background: var(--card); color: var(--muted); font-family: var(--mono); font-size: 12px; white-space: pre-wrap; word-break: break-word; overflow-x: auto; }
.foot { margin-top: 22px; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px 16px; color: var(--muted); font-size: 12.5px; }
@media (max-width: 700px) {
  .page { padding: 18px 14px 40px; }
  .hero { flex-direction: column; align-items: flex-start; padding: 22px 20px; }
  .hero h1 { font-size: 23px; }
  .tiles { grid-template-columns: repeat(2, 1fr); }
  .cats { grid-template-columns: 1fr; }
  .panel { padding: 18px 16px 20px; border-radius: 16px; }
}
@media print {
  body { background: #fff; }
  .panel, .hero, .tile { box-shadow: none; }
  .finding, .tile, .cat { break-inside: avoid; }
}
`.trim();

function shell(title: string, body: string, timestamp: string): string {
  const generated = timestamp.slice(0, 16).replace("T", " ");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="${esc(NAME)} v${esc(VERSION)}">
<title>${esc(title)}</title>
<style>
${STYLES}
</style>
</head>
<body>
<main class="page">
  <header class="topbar">
    <span class="brand"><span class="mark" aria-hidden="true"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z"/><path d="M9 12l2 2 4-4"/></svg></span>mcpcheck <span class="v">v${esc(VERSION)}</span></span>
    <span class="meta">Generated ${esc(generated)} UTC · <a href="${esc(REPO_URL)}">${esc(REPO_URL.replace(/^https?:\/\//, ""))}</a></span>
  </header>

${body}

  <footer class="foot">
    <span>Generated by <a href="${esc(REPO_URL)}">${esc(NAME)}</a> v${esc(VERSION)} — static audit of declared MCP metadata; no tools were executed.</span>
    <a href="${esc(REPO_URL)}#rules">Rule reference</a>
  </footer>
</main>
</body>
</html>
`;
}

export function isMultiReport(report: Report | MultiReport): report is MultiReport {
  return "results" in report;
}

/** Render a self-contained HTML report (inline CSS, no external requests). */
export function renderHtmlReport(input: Report | MultiReport, options: HtmlReportOptions = {}): string {
  if (isMultiReport(input)) {
    const title = options.title ?? `${plural(input.summary.servers, "MCP server")} — mcpcheck ${input.summary.score}/100 (${input.summary.grade})`;
    return shell(title, multiBody(input), input.timestamp);
  }
  const name = input.server?.name ?? "MCP server";
  const title = options.title ?? `${name} — mcpcheck ${input.summary.score}/100 (${input.summary.grade})`;
  return shell(title, singleBody(input), input.timestamp);
}

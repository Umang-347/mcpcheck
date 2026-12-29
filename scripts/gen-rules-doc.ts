import { mkdirSync, writeFileSync } from "node:fs";
import { RULES } from "../src/rules/index.js";
import { PENALTIES } from "../src/scan.js";
import type { Category, Severity } from "../src/types.js";

const CATEGORY_TITLES: Record<Category, string> = {
  protocol: "Protocol & lifecycle",
  schema: "Tool schema & documentation",
  safety: "Safety & security",
  docs: "Docs, resources & prompts",
};

const cell = (text: string): string => text.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
const cap = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

const lines: string[] = [];
lines.push("# mcpcheck rules");
lines.push("");
lines.push(`\`mcpcheck\` connects to an MCP server, reads only its **declarations** (initialize, \`tools/list\`,`);
lines.push(`\`resources/list\`, \`prompts/list\` — tools are never executed), and applies the **${RULES.length} rules** below.`);
lines.push("");
lines.push("Every rule fires at most once per audit for scoring purposes, no matter how many findings it produces.");
lines.push("");
lines.push("## Scoring");
lines.push("");
lines.push("| Severity | Deduction when the rule fires |");
lines.push("| --- | --- |");
lines.push(`| error | -${PENALTIES.error} |`);
lines.push(`| warn | -${PENALTIES.warn} |`);
lines.push(`| info | -${PENALTIES.info} |`);
lines.push("");
lines.push("The overall score starts at 100 and is clamped at 0. The four categories (protocol, schema, safety, docs) are");
lines.push("scored the same way using only their own rules, so you can see where a server is weak at a glance.");
lines.push("");
lines.push("| Score | Grade | Badge color |");
lines.push("| --- | --- | --- |");
lines.push("| 95–100 | A+ | brightgreen |");
lines.push("| 90–94 | A | green |");
lines.push("| 80–89 | B | yellowgreen |");
lines.push("| 70–79 | C | yellow |");
lines.push("| 60–69 | D | orange |");
lines.push("| 0–59 | F | red |");
lines.push("");
lines.push("## Ignoring rules");
lines.push("");
lines.push("Skip rules that do not apply to your server with `--ignore MCP208,MCP104` or an `ignore` array in your");
lines.push("[config file](../README.md#configuration--multi-server-audits). Ignored rules produce no findings and do not");
lines.push("affect the score or category breakdown; unknown rule IDs are rejected with exit code 2.");
lines.push("");

for (const category of Object.keys(CATEGORY_TITLES) as Category[]) {
  const rules = RULES.filter((rule) => rule.category === category);
  if (rules.length === 0) continue;
  lines.push(`## ${CATEGORY_TITLES[category]}`);
  lines.push("");
  lines.push("| Rule | Severity | What it checks | How to fix |");
  lines.push("| --- | --- | --- | --- |");
  for (const rule of rules) {
    lines.push(
      `| <a id="${rule.id.toLowerCase()}" name="${rule.id.toLowerCase()}"></a>**${rule.id}** \`${rule.title}\` | ${rule.severity} | ${cell(rule.description)} | ${cell(rule.help)} |`,
    );
  }
  lines.push("");
}

lines.push("## Rule index by severity");
lines.push("");
for (const severity of ["error", "warn", "info"] as Severity[]) {
  const ids = RULES.filter((rule) => rule.severity === severity).map((rule) => `${rule.id} (${rule.title})`);
  lines.push(`- **${cap(severity)}**: ${ids.join(", ")}`);
}
lines.push("");

mkdirSync("docs", { recursive: true });
writeFileSync("docs/rules.md", lines.join("\n"), "utf8");
console.log(`docs/rules.md written (${RULES.length} rules)`);

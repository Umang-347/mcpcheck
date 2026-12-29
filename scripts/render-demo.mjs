// Renders an actual mcpcheck run into a terminal-style SVG for the README.
// Usage: node scripts/render-demo.mjs [maxLines]
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";

const MAX_LINES = Number(process.argv[2] ?? 0) || 40;
const cli = path.resolve("dist/cli.js");
const env = { ...process.env, FORCE_COLOR: "1" };
delete env.NO_COLOR;

const run = spawnSync(process.execPath, [cli, "examples/flawed-server.mjs", "--fail-on", "none"], {
  encoding: "utf8",
  env,
});
if (run.status !== 0 && !run.stdout) {
  console.error(run.stderr);
  process.exit(1);
}

const rawLines = run.stdout.replace(/\r/g, "").split("\n");
while (rawLines.length && rawLines[rawLines.length - 1] === "") rawLines.pop();
const ANSI = /\x1b\[([0-9;]*)m/g;
const truncated = rawLines.length > MAX_LINES;
let lines = rawLines.slice(0, MAX_LINES);
if (truncated) {
  // Back up to the last blank line so a rule explanation is never cut in half.
  let cut = lines.length - 1;
  while (cut > 0 && lines[cut].replace(ANSI, "").trim() !== "") cut--;
  if (cut > 10) lines = lines.slice(0, cut);
  lines.push("\x1b[2m  …\x1b[0m");
}
const FG = { 31: "#f85149", 32: "#3fb950", 33: "#e3b341", 34: "#58a6ff", 35: "#bc8cff", 36: "#39c5cf", 37: "#c9d1d9" };
const DEFAULT_FG = "#c9d1d9";

const xml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function parseLine(line) {
  const segments = [];
  let fg = null;
  let bold = false;
  let dim = false;
  let last = 0;
  let open = false;
  const push = (text) => {
    if (!text) return;
    segments.push({ text, fg: fg ?? DEFAULT_FG, bold, dim });
  };
  for (const match of line.matchAll(ANSI)) {
    push(line.slice(last, match.index));
    last = match.index + match[0].length;
    const codes = match[1] === "" ? [0] : match[1].split(";").map(Number);
    for (const code of codes) {
      if (code === 0) {
        fg = null;
        bold = false;
        dim = false;
      } else if (code === 1) bold = true;
      else if (code === 2) dim = true;
      else if (code === 22) {
        bold = false;
        dim = false;
      } else if (code === 39) fg = null;
      else if (FG[code]) {
        fg = FG[code];
        open = true;
      }
    }
  }
  push(line.slice(last));
  return segments;
}

const visibleLength = (line) => line.replace(ANSI, "").length;
const maxLen = Math.max(...rawLines.map(visibleLength), 40);

const FONT = 13.5;
const CHAR_W = 8.15;
const LINE_H = 20;
const PAD_X = 22;
const TOPBAR = 34;
const PAD_TOP = 16;
const PAD_BOTTOM = 18;

const width = Math.ceil(PAD_X * 2 + maxLen * CHAR_W);
const height = TOPBAR + PAD_TOP + lines.length * LINE_H + PAD_BOTTOM;

const rows = [];
const plainRows = [];
lines.forEach((line, i) => {
  const y = TOPBAR + PAD_TOP + i * LINE_H + 13;
  const segments = parseLine(line);
  const tspan = segments
    .map((seg) => {
      const attrs = [`fill="${seg.fg}"`];
      if (seg.bold) attrs.push('font-weight="700"');
      if (seg.dim) attrs.push('fill-opacity="0.62"');
      return `<tspan ${attrs.join(" ")}>${xml(seg.text)}</tspan>`;
    })
    .join("");
  rows.push(`  <text x="${PAD_X}" y="${y}" xml:space="preserve">${tspan}</text>`);
  plainRows.push(line.replace(ANSI, ""));
});

const title = "mcpcheck — examples/flawed-server.mjs";
const scoreLine = plainRows.map((l) => l.trim()).find((l) => l.startsWith("Score"))?.replace(/\s+/g, " ") ?? "";
const aria = `${title}: ${scoreLine}`;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${xml(aria)}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#161b22"/>
      <stop offset="1" stop-color="#0d1117"/>
    </linearGradient>
  </defs>
  <rect width="${width}" height="${height}" rx="12" fill="url(#bg)"/>
  <rect width="${width}" height="${height}" rx="12" fill="none" stroke="#30363d" stroke-width="1"/>
  <rect width="${width}" height="${TOPBAR}" rx="12" fill="#161b22"/>
  <rect y="${TOPBAR - 12}" width="${width}" height="12" fill="#161b22"/>
  <line x1="0" y1="${TOPBAR}" x2="${width}" y2="${TOPBAR}" stroke="#30363d" stroke-width="1"/>
  <circle cx="20" cy="${TOPBAR / 2}" r="5.5" fill="#ff5f56"/>
  <circle cx="38" cy="${TOPBAR / 2}" r="5.5" fill="#ffbd2e"/>
  <circle cx="56" cy="${TOPBAR / 2}" r="5.5" fill="#27c93f"/>
  <text x="${width / 2}" y="${TOPBAR / 2 + 4}" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, 'JetBrains Mono', 'Cascadia Code', Consolas, Menlo, monospace" font-size="12" fill="#8b949e">${xml(title)}</text>
  <g font-family="ui-monospace, SFMono-Regular, 'JetBrains Mono', 'Cascadia Code', Consolas, Menlo, monospace" font-size="${FONT}" letter-spacing="0">
${rows.join("\n")}
  </g>
</svg>
`;

writeFileSync("docs/demo.svg", svg, "utf8");
console.log(`docs/demo.svg written (${width}x${height}, ${lines.length} lines)`);

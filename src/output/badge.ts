import { colorFor } from "../scan.js";
import type { Grade } from "../types.js";

export interface BadgeOptions {
  label?: string;
  score: number;
  grade: Grade;
}

function xmlEscape(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Render a self-contained shields-style flat SVG badge. */
export function renderBadge(options: BadgeOptions): string {
  const label = options.label ?? "mcpcheck";
  const message = `${options.grade} ${options.score}/100`;
  const labelWidth = Math.round(label.length * 6.5) + 12;
  const messageWidth = Math.round(message.length * 6.5) + 12;
  const width = labelWidth + messageWidth;
  const color = colorFor(options.score);
  const labelX = labelWidth / 2;
  const messageX = labelWidth + messageWidth / 2;
  const aria = xmlEscape(`${label}: ${message}`);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="20" role="img" aria-label="${aria}">
  <title>${aria}</title>
  <linearGradient id="s" x2="0" y2="100%">
    <stop offset="0" stop-color="#bbb" stop-opacity=".1"/>
    <stop offset="1" stop-opacity=".1"/>
  </linearGradient>
  <clipPath id="r">
    <rect width="${width}" height="20" rx="3" fill="#fff"/>
  </clipPath>
  <g clip-path="url(#r)">
    <rect width="${labelWidth}" height="20" fill="#555"/>
    <rect x="${labelWidth}" width="${messageWidth}" height="20" fill="${color}"/>
    <rect width="${width}" height="20" fill="url(#s)"/>
  </g>
  <g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11" font-weight="bold">
    <text x="${labelX}" y="14" textLength="${labelWidth - 10}">${xmlEscape(label)}</text>
    <text x="${messageX}" y="14" textLength="${messageWidth - 10}">${xmlEscape(message)}</text>
  </g>
</svg>
`;
}

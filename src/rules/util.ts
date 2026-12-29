import type { RuleHit, ServerSnapshot } from "../types.js";

export function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function truncate(text: string, max = 120): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

const INVISIBLE_RE = /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u206F\uFEFF]/;
const INVISIBLE_RE_G = /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u206F\uFEFF]/g;
const TAG_RE = /[\u{E0000}-\u{E007F}]/u;
const TAG_RE_G = /[\u{E0000}-\u{E007F}]/gu;

export function hasInvisible(text: string): boolean {
  return INVISIBLE_RE.test(text) || TAG_RE.test(text);
}

export function escapeInvisible(text: string): string {
  return text
    .replace(INVISIBLE_RE_G, (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, "0")}`)
    .replace(TAG_RE_G, (ch) => `\\u{${ch.codePointAt(0)?.toString(16) ?? "?"}}`);
}

export interface TextUnit {
  subject: string;
  field: string;
  text: string;
}

/**
 * Every piece of text a model or client can read from the server's declarations.
 * mcpcheck never calls tools; this is everything an attacker could hide instructions in.
 */
export function collectTextUnits(s: ServerSnapshot): TextUnit[] {
  const units: TextUnit[] = [];

  if (typeof s.instructions === "string" && s.instructions.trim()) {
    units.push({ subject: "server instructions", field: "text", text: s.instructions });
  }

  for (const tool of s.tools) {
    const label = `tool "${tool.name}"`;
    // Normalised name too: "ignore_previous_instructions" should trip the same scan as prose.
    if (tool.name) units.push({ subject: label, field: "name", text: tool.name.replace(/[_-]+/g, " ") });
    if (typeof tool.title === "string" && tool.title) units.push({ subject: label, field: "title", text: tool.title });
    if (typeof tool.description === "string" && tool.description) {
      units.push({ subject: label, field: "description", text: tool.description });
    }
    if (isRecord(tool.annotations) && typeof tool.annotations.title === "string" && tool.annotations.title) {
      units.push({ subject: label, field: "annotation title", text: tool.annotations.title });
    }
    const props = isRecord(tool.inputSchema) ? tool.inputSchema.properties : undefined;
    if (isRecord(props)) {
      for (const [propName, propSchema] of Object.entries(props)) {
        if (isRecord(propSchema) && typeof propSchema.description === "string" && propSchema.description) {
          units.push({ subject: `${label} parameter "${propName}"`, field: "description", text: propSchema.description });
        }
        if (isRecord(propSchema) && Array.isArray(propSchema.enum)) {
          const strings = propSchema.enum.filter((v): v is string => typeof v === "string");
          if (strings.length) {
            units.push({ subject: `${label} parameter "${propName}"`, field: "enum values", text: strings.join(" ") });
          }
        }
      }
    }
  }

  for (const res of s.resources) {
    const label = `resource "${res.name ?? res.uri}"`;
    if (res.name) units.push({ subject: label, field: "name", text: res.name });
    if (typeof res.description === "string" && res.description) {
      units.push({ subject: label, field: "description", text: res.description });
    }
  }

  for (const prompt of s.prompts) {
    const label = `prompt "${prompt.name}"`;
    if (prompt.name) units.push({ subject: label, field: "name", text: prompt.name.replace(/[_-]+/g, " ") });
    if (typeof prompt.description === "string" && prompt.description) {
      units.push({ subject: label, field: "description", text: prompt.description });
    }
    if (Array.isArray(prompt.arguments)) {
      for (const arg of prompt.arguments) {
        if (arg && typeof arg.description === "string" && arg.description) {
          units.push({ subject: `${label} argument "${arg.name}"`, field: "description", text: arg.description });
        }
      }
    }
  }

  return units;
}

export function makeHit(message: string, extra: Partial<RuleHit> = {}): RuleHit {
  return { message, ...extra };
}

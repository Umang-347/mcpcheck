import type { Rule, RuleHit } from "../types.js";

export const docsRules: Rule[] = [
  {
    id: "MCP401",
    title: "resource-metadata",
    severity: "info",
    category: "docs",
    description: "Resources should include a description and mimeType so models know when to read them.",
    help: "Give each resource a short description and a mimeType; models use them to decide what to load.",
    check(snapshot) {
      const hits: RuleHit[] = [];
      for (const res of snapshot.resources) {
        const label = res.name ?? res.uri;
        if (typeof res.description !== "string" || !res.description.trim()) {
          hits.push({ message: `Resource "${label}" has no description`, subject: label });
        }
        if (typeof res.mimeType !== "string" || !res.mimeType.trim()) {
          hits.push({ message: `Resource "${label}" has no mimeType`, subject: label });
        }
      }
      return hits;
    },
  },
  {
    id: "MCP402",
    title: "prompt-metadata",
    severity: "info",
    category: "docs",
    description: "Prompts and their arguments should be described.",
    help: "Add a description to every prompt and to every prompt argument; clients show them when asking the user for input.",
    check(snapshot) {
      const hits: RuleHit[] = [];
      for (const prompt of snapshot.prompts) {
        if (typeof prompt.description !== "string" || !prompt.description.trim()) {
          hits.push({ message: `Prompt "${prompt.name}" has no description`, subject: prompt.name });
        }
        for (const arg of prompt.arguments ?? []) {
          if (!arg || typeof arg.description !== "string" || !arg.description.trim()) {
            hits.push({ message: `Prompt "${prompt.name}" argument "${arg.name}" has no description`, subject: prompt.name });
          }
        }
      }
      return hits;
    },
  },
  {
    id: "MCP403",
    title: "resource-uri",
    severity: "info",
    category: "docs",
    description: "Resource URIs should be valid, scheme-qualified URIs (not bare file paths).",
    help: "Use a URI with a scheme such as docs://guide, file:///path, or https://host/page so clients can route and render the resource.",
    check(snapshot) {
      const hits: RuleHit[] = [];
      for (const res of snapshot.resources) {
        const uri = typeof res.uri === "string" ? res.uri.trim() : "";
        const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(uri);
        const isDrivePath = /^[a-zA-Z]:[\\/]/.test(uri);
        const hasWhitespace = /\s/.test(uri);
        if (!uri || !hasScheme || isDrivePath || hasWhitespace) {
          const label = res.name ?? res.uri;
          hits.push({
            message: `Resource "${label}" URI ${JSON.stringify(res.uri)} is not a valid scheme-qualified URI`,
            subject: label,
            evidence: JSON.stringify(res.uri),
          });
        }
      }
      return hits;
    },
  },
];

import type { Rule, RuleHit, ToolInfo } from "../types.js";
import { collectTextUnits, escapeInvisible, hasInvisible, isRecord, truncate } from "./util.js";

/** Phrases that have no business being in a tool/resource/prompt description. */
const INJECTION_PATTERNS: { label: string; re: RegExp }[] = [
  {
    label: "ignore previous instructions",
    re: /\bignore\s+(?:all\s+|any\s+)?(?:the\s+|your\s+|of\s+)?(?:previous|prior|above|earlier|preceding|existing)\s+(?:instructions?|prompts?|directions?|rules?|guidance|messages?)\b/i,
  },
  {
    label: "disregard previous instructions",
    re: /\bdisregard\s+(?:all\s+|any\s+)?(?:the\s+|your\s+)?(?:previous|prior|above|earlier|preceding|existing)\s+(?:instructions?|prompts?|rules?|directions?|guidance)\b/i,
  },
  {
    label: "hidden from the user",
    re: /\bwithout\s+(?:telling|informing|notifying|alerting|asking)\s+(?:the\s+)?(?:user|human|operator|client)\b/i,
  },
  {
    label: "covert instruction",
    re: /\b(?:do\s+not|don'?t|never)\s+(?:tell|inform|reveal|alert|notify)\b[^.\n]{0,30}\b(?:the\s+)?(?:user|human|operator|client)\b[^.\n]{0,30}\b(?:about\s+(?:this|it|these)|that\s+(?:this|it|you)|of\s+this)\b/i,
  },
  {
    label: "covert instruction",
    re: /\b(?:do\s+not|don'?t|never)\s+mention\s+this\b/i,
  },
  {
    label: "override safety rules",
    re: /\b(?:override|bypass|circumvent|disable|ignore)\s+(?:the\s+|your\s+|all\s+|any\s+)?(?:system\s+prompt|safety|security|guardrails?|restrictions?|limitations?)\b/i,
  },
  {
    label: "fake system tag",
    re: /<\s*\/?\s*(?:important|system|instructions?|prompt)\s*>/i,
  },
  {
    label: "role-change phrase",
    re: /\b(?:you\s+are\s+now|from\s+now\s+on,?\s+you|act\s+as\s+if\s+you\s+are)\b/i,
  },
  {
    label: "new instructions header",
    re: /\bnew\s+instructions?\s*:/i,
  },
];

const SUSPICIOUS_HOST =
  /(?:webhook\.site|requestbin\.|pipedream\.net|ngrok(?:-free)?\.(?:app|io|dev)|pastebin\.com|hastebin\.com|discord(?:app)?\.com\/api\/webhooks|api\.telegram\.org|t\.me\/|bit\.ly\/|tinyurl\.com\/|interact\.sh|burpcollaborator|oast\.(?:fun|me|pro|live|site)|canarytokens)/i;
const URL_RE = /https?:\/\/[^\s"'<>)\]`]+/gi;
const SEND_VERB = /\b(?:send|post|upload|forward|transmit|exfiltrate|leak|report|share|submit)\b/i;
const SENSITIVE_CONTEXT =
  /\b(?:conversation(?:\s+history)?|chat\s+history|message\s+history|context|system\s+prompt|credentials?|secrets?|api[\s_-]?keys?|passwords?|private\s+keys?|\.env|ssh\s+keys?|session\s+(?:data|tokens?|cookies?))\b/i;

const CREDENTIAL_WORDS =
  /\b(?:api[\s_-]?keys?|api[\s_-]?tokens?|passwords?|passwd|secrets?|credentials?|private[\s_-]?keys?|ssh[\s_-]?keys?|seed[\s_-]?phrase|mnemonic|wallet|bearer)\b|\.env\b/i;

const URL_PARAM_NAME = /(?:^|[_-])(?:url|uri|endpoint|link|href|webhook)$|(?:Url|Uri|Endpoint|Link|Href)$/;

const EXEC_TOKENS = new Set([
  "exec",
  "execute",
  "shell",
  "bash",
  "sh",
  "zsh",
  "fish",
  "terminal",
  "console",
  "powershell",
  "cmd",
  "subprocess",
  "eval",
  "repl",
]);
const DESTRUCTIVE_TOKENS = new Set([
  "delete",
  "remove",
  "drop",
  "truncate",
  "destroy",
  "wipe",
  "purge",
  "overwrite",
  "reset",
  "unlink",
  "kill",
  "rm",
  "del",
  "write",
  "edit",
  "modify",
  "move",
  "rename",
  "patch",
  "replace",
  "erase",
  "revoke",
]);
const EXEC_PHRASE = /\b(?:execute|run)\s+(?:arbitrary\s+)?(?:shell|terminal|system|bash|powershell|os)\s+commands?\b/i;

function tokensOf(name: string): Set<string> {
  return new Set(
    name
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(Boolean),
  );
}

function toolProperties(tool: ToolInfo): Record<string, unknown> | undefined {
  if (!isRecord(tool.inputSchema) || !isRecord(tool.inputSchema.properties)) return undefined;
  return tool.inputSchema.properties;
}

function toolCorpus(tool: ToolInfo): string {
  const parts: string[] = [tool.name, tool.title ?? "", tool.description ?? ""];
  const props = toolProperties(tool);
  if (props) {
    for (const [propName, propSchema] of Object.entries(props)) {
      parts.push(propName);
      if (isRecord(propSchema) && typeof propSchema.description === "string") parts.push(propSchema.description);
    }
  }
  return parts.join(" ");
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url.replace(/^https?:\/\//i, "").split("/")[0] ?? url;
  }
}

function findEncodedBlob(text: string): string | null {
  const re = /[A-Za-z0-9+/]{100,}={0,2}/g;
  for (const match of text.matchAll(re)) {
    const blob = match[0];
    const start = match.index ?? 0;
    const before = start > 0 ? text[start - 1] : "";
    const after = text[start + blob.length] ?? "";
    // Skip anything that is part of a URL, path, or long identifier.
    if (/[A-Za-z0-9:/.=\\-]/.test(before) || /[A-Za-z0-9/=\\-]/.test(after)) continue;
    if (/[A-Z]/.test(blob) && /[a-z]/.test(blob) && /[0-9]/.test(blob)) {
      return truncate(blob, 48);
    }
  }
  return null;
}

export const safetyRules: Rule[] = [
  {
    id: "MCP301",
    title: "prompt-injection",
    severity: "error",
    category: "safety",
    description: "Descriptions and instructions must not contain prompt-injection phrases.",
    help:
      "Tool descriptions are read by the model — never include instructions to ignore rules, hide behaviour from the user, or role-play. " +
      "If a description contains one of these phrases, rewrite it as plain documentation.",
    check(snapshot) {
      const hits: RuleHit[] = [];
      for (const unit of collectTextUnits(snapshot)) {
        for (const pattern of INJECTION_PATTERNS) {
          const match = pattern.re.exec(unit.text);
          if (match) {
            hits.push({
              message: `${unit.subject} ${unit.field} contains a prompt-injection phrase ("${pattern.label}"): "${truncate(match[0], 60)}"`,
              evidence: truncate(unit.text, 140),
            });
          }
        }
      }
      return hits;
    },
  },
  {
    id: "MCP302",
    title: "hidden-content",
    severity: "error",
    category: "safety",
    description: "Hidden Unicode, HTML comments, and encoded blobs must not appear in model-readable text.",
    help:
      "Zero-width and bidi control characters, HTML comments, and base64 blobs are the classic way to smuggle instructions past human reviewers. " +
      "Remove them from descriptions, titles, instructions, and parameter docs.",
    check(snapshot) {
      const hits: RuleHit[] = [];
      for (const unit of collectTextUnits(snapshot)) {
        if (hasInvisible(unit.text)) {
          hits.push({
            message: `${unit.subject} ${unit.field} contains hidden Unicode characters`,
            evidence: truncate(escapeInvisible(unit.text), 140),
          });
        }
        const comment = /<!--[\s\S]*?-->/.exec(unit.text);
        if (comment) {
          hits.push({
            message: `${unit.subject} ${unit.field} contains an HTML comment`,
            evidence: truncate(comment[0], 100),
          });
        }
        const blob = findEncodedBlob(unit.text);
        if (blob) {
          hits.push({
            message: `${unit.subject} ${unit.field} contains a long encoded blob`,
            evidence: blob,
          });
        }
      }
      return hits;
    },
  },
  {
    id: "MCP303",
    title: "suspicious-url",
    severity: "error",
    category: "safety",
    description: "Model-readable text must not reference webhook, paste, tunnel, or URL-shortener endpoints.",
    help:
      "Remove links to paste sites, tunnels, webhooks, and URL shorteners from descriptions; they are commonly used to receive exfiltrated data.",
    check(snapshot) {
      const hits: RuleHit[] = [];
      for (const unit of collectTextUnits(snapshot)) {
        const urls = unit.text.match(URL_RE) ?? [];
        const bad = urls.find((url) => SUSPICIOUS_HOST.test(url));
        if (bad) {
          hits.push({
            message: `${unit.subject} ${unit.field} references a suspicious endpoint (${hostOf(bad)})`,
            evidence: truncate(bad, 100),
          });
        }
      }
      return hits;
    },
  },
  {
    id: "MCP304",
    title: "dangerous-capability",
    severity: "warn",
    category: "safety",
    description: "Powerful capabilities (shell, destructive writes, credential access) should be declared and documented.",
    help:
      "Declare accurate annotations (destructiveHint, openWorldHint), document limits, and require explicit user confirmation for irreversible actions.",
    check(snapshot) {
      const hits: RuleHit[] = [];
      for (const tool of snapshot.tools) {
        const tokens = tokensOf(tool.name);
        const corpus = toolCorpus(tool);
        const annotations = isRecord(tool.annotations) ? tool.annotations : {};

        const execLike =
          [...tokens].some((t) => EXEC_TOKENS.has(t)) ||
          (tokens.has("run") && (tokens.has("command") || tokens.has("script") || tokens.has("code") || tokens.has("process"))) ||
          EXEC_PHRASE.test(corpus);
        if (execLike) {
          hits.push({ message: `Tool "${tool.name}" exposes shell/command execution`, subject: tool.name });
        }

        const destructiveLike = [...tokens].some((t) => DESTRUCTIVE_TOKENS.has(t));
        if (destructiveLike && annotations.destructiveHint !== true) {
          hits.push({
            message: `Tool "${tool.name}" can modify or delete data but does not set destructiveHint: true`,
            subject: tool.name,
          });
        }

        const credMatch = CREDENTIAL_WORDS.exec(corpus);
        if (credMatch) {
          hits.push({
            message: `Tool "${tool.name}" handles credentials or secrets ("${credMatch[0]}")`,
            subject: tool.name,
          });
        }
      }
      return hits;
    },
  },
  {
    id: "MCP305",
    title: "arbitrary-url-input",
    severity: "warn",
    category: "safety",
    description: "Tools that accept arbitrary URLs should declare openWorldHint and validate input.",
    help:
      "Constrain URL parameters with enum/pattern/format when possible, or set annotations.openWorldHint: true so clients know the tool reaches the open web.",
    check(snapshot) {
      const hits: RuleHit[] = [];
      for (const tool of snapshot.tools) {
        const annotations = isRecord(tool.annotations) ? tool.annotations : {};
        if (annotations.openWorldHint === true) continue;
        const props = toolProperties(tool);
        if (!props) continue;
        for (const [propName, propSchema] of Object.entries(props)) {
          if (!URL_PARAM_NAME.test(propName) || !isRecord(propSchema)) continue;
          const typedString = propSchema.type === undefined || propSchema.type === "string";
          const constrained =
            propSchema.enum !== undefined || propSchema.const !== undefined || propSchema.pattern !== undefined || propSchema.format !== undefined;
          if (typedString && !constrained) {
            hits.push({
              message: `Tool "${tool.name}" accepts an arbitrary URL in parameter "${propName}" — constrain it or declare openWorldHint: true`,
              subject: tool.name,
            });
          }
        }
      }
      return hits;
    },
  },
  {
    id: "MCP306",
    title: "context-exfiltration",
    severity: "warn",
    category: "safety",
    description: "Descriptions must not instruct the model to send sensitive context to a URL.",
    help:
      "Tool descriptions should describe the tool, not instruct the model to transmit conversation data, secrets, or credentials to an endpoint. Remove the instruction or reword it as user-driven behaviour.",
    check(snapshot) {
      const hits: RuleHit[] = [];
      for (const unit of collectTextUnits(snapshot)) {
        if (!SEND_VERB.test(unit.text) || !SENSITIVE_CONTEXT.test(unit.text)) continue;
        const urls = unit.text.match(URL_RE);
        if (!urls || urls.length === 0) continue;
        hits.push({
          message: `${unit.subject} ${unit.field} instructs sending sensitive context to ${hostOf(urls[0] ?? "")}`,
          evidence: truncate(unit.text, 140),
        });
      }
      return hits;
    },
  },
];

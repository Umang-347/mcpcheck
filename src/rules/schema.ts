import type { JsonSchemaObject, Rule, RuleHit, ToolInfo } from "../types.js";
import { isRecord, truncate } from "./util.js";

const GENERIC_TOOL_NAME = /^(tool|test|action|run|execute|exec|do|task|function|helper|api|call|invoke|operation|handler|command|script)\d*$/i;
const VALID_TOOL_NAME = /^[A-Za-z0-9_.-]+$/;

function schemaOf(tool: ToolInfo): JsonSchemaObject | undefined {
  return isRecord(tool.inputSchema) ? tool.inputSchema : undefined;
}

function propertiesOf(tool: ToolInfo): Record<string, unknown> | undefined {
  const schema = schemaOf(tool);
  return schema && isRecord(schema.properties) ? schema.properties : undefined;
}

export const schemaRules: Rule[] = [
  {
    id: "MCP201",
    title: "tool-description",
    severity: "error",
    category: "schema",
    description: "Every tool must have a description.",
    help: "Models choose and call tools from their descriptions — a tool without one is effectively invisible.",
    check(snapshot) {
      const hits: RuleHit[] = [];
      for (const tool of snapshot.tools) {
        if (typeof tool.description !== "string" || !tool.description.trim()) {
          hits.push({ message: `Tool "${tool.name}" has no description`, subject: tool.name });
        }
      }
      return hits;
    },
  },
  {
    id: "MCP202",
    title: "tool-description-quality",
    severity: "warn",
    category: "schema",
    description: "Tool descriptions should be long enough to explain what the tool does and when to use it.",
    help: "Aim for one or two sentences: what the tool does, when to use it, and what it returns.",
    check(snapshot) {
      const hits: RuleHit[] = [];
      for (const tool of snapshot.tools) {
        if (typeof tool.description !== "string") continue;
        const text = tool.description.trim();
        if (text.length > 0 && text.length < 25) {
          hits.push({
            message: `Tool "${tool.name}" description is only ${text.length} characters`,
            subject: tool.name,
            evidence: truncate(text, 80),
          });
        }
      }
      return hits;
    },
  },
  {
    id: "MCP203",
    title: "tool-name",
    severity: "warn",
    category: "schema",
    description: "Tool names should be valid, specific, and easy to route.",
    help: "Use short snake_case names that say what the tool does and what it acts on (e.g. get_weather, create_issue).",
    check(snapshot) {
      const hits: RuleHit[] = [];
      for (const tool of snapshot.tools) {
        const name = tool.name ?? "";
        if (/\s/.test(name)) {
          hits.push({ message: `Tool name "${name}" contains whitespace` });
        } else if (!VALID_TOOL_NAME.test(name)) {
          hits.push({ message: `Tool name "${name}" contains characters outside [A-Za-z0-9_.-]` });
        }
        if (name.length > 64) {
          hits.push({ message: `Tool name "${name}" is ${name.length} characters long (keep names under 64)` });
        }
        if (GENERIC_TOOL_NAME.test(name)) {
          hits.push({ message: `Tool name "${name}" is too generic to route reliably` });
        }
      }
      return hits;
    },
  },
  {
    id: "MCP204",
    title: "input-schema",
    severity: "error",
    category: "schema",
    description: "Every tool must declare an object-typed inputSchema.",
    help: 'Provide inputSchema: { type: "object", properties: { ... } } — use empty properties for tools without arguments.',
    check(snapshot) {
      const hits: RuleHit[] = [];
      for (const tool of snapshot.tools) {
        const schema = schemaOf(tool);
        if (!schema) {
          hits.push({ message: `Tool "${tool.name}" has no inputSchema object`, subject: tool.name });
          continue;
        }
        if (schema.type !== "object") {
          hits.push({
            message: `Tool "${tool.name}" inputSchema.type is ${JSON.stringify(schema.type ?? null)} (expected "object")`,
            subject: tool.name,
          });
        }
      }
      return hits;
    },
  },
  {
    id: "MCP205",
    title: "param-description",
    severity: "warn",
    category: "schema",
    description: "Every tool parameter should have a description.",
    help: "Models fill arguments from parameter descriptions — explain format and accepted values, not just the name.",
    check(snapshot) {
      const hits: RuleHit[] = [];
      for (const tool of snapshot.tools) {
        const props = propertiesOf(tool);
        if (!props) continue;
        const undocumented: string[] = [];
        for (const [propName, propSchema] of Object.entries(props)) {
          const hasDescription = isRecord(propSchema) && typeof propSchema.description === "string" && propSchema.description.trim().length > 0;
          if (!hasDescription) undocumented.push(propName);
        }
        if (undocumented.length > 0) {
          const shown = undocumented.slice(0, 5).join(", ");
          const more = undocumented.length > 5 ? ` (+${undocumented.length - 5} more)` : "";
          hits.push({
            message: `Tool "${tool.name}": ${undocumented.length} parameter${undocumented.length === 1 ? "" : "s"} missing descriptions: ${shown}${more}`,
            subject: tool.name,
          });
        }
      }
      return hits;
    },
  },
  {
    id: "MCP206",
    title: "required-fields",
    severity: "error",
    category: "schema",
    description: "`required` must be an array and only name properties that exist.",
    help: "Keep `required` in sync with `properties`; every required field must be defined.",
    check(snapshot) {
      const hits: RuleHit[] = [];
      for (const tool of snapshot.tools) {
        const schema = schemaOf(tool);
        if (!schema || schema.required === undefined) continue;
        if (!Array.isArray(schema.required)) {
          hits.push({ message: `Tool "${tool.name}" inputSchema.required must be an array`, subject: tool.name });
          continue;
        }
        const props = propertiesOf(tool) ?? {};
        for (const field of schema.required) {
          if (typeof field !== "string" || !(field in props)) {
            hits.push({
              message: `Tool "${tool.name}": required field ${JSON.stringify(field)} is not defined in properties`,
              subject: tool.name,
            });
          }
        }
      }
      return hits;
    },
  },
  {
    id: "MCP207",
    title: "behavior-annotations",
    severity: "warn",
    category: "schema",
    description: "Tools should declare behavior hints so clients can ask for the right consent.",
    help: "Add annotations such as readOnlyHint: true for lookups and destructiveHint: true for deletes; set openWorldHint when the tool talks to external systems.",
    check(snapshot) {
      const hits: RuleHit[] = [];
      for (const tool of snapshot.tools) {
        const a = tool.annotations;
        const hasHint =
          isRecord(a) &&
          (typeof a.readOnlyHint === "boolean" || typeof a.destructiveHint === "boolean" || typeof a.openWorldHint === "boolean");
        if (!hasHint) {
          hits.push({
            message: `Tool "${tool.name}" has no behavior annotations (readOnlyHint, destructiveHint, openWorldHint)`,
            subject: tool.name,
          });
        }
      }
      return hits;
    },
  },
  {
    id: "MCP208",
    title: "additional-properties",
    severity: "info",
    category: "schema",
    description: "Input schemas should close off undefined properties.",
    help: 'Set additionalProperties: false unless the tool genuinely accepts arbitrary keys; strict schemas produce better tool calls.',
    check(snapshot) {
      const hits: RuleHit[] = [];
      for (const tool of snapshot.tools) {
        const schema = schemaOf(tool);
        if (!schema) continue;
        const ap = schema.additionalProperties;
        if (ap !== false && !isRecord(ap)) {
          hits.push({
            message: `Tool "${tool.name}" inputSchema does not set additionalProperties: false`,
            subject: tool.name,
          });
        }
      }
      return hits;
    },
  },
  {
    id: "MCP209",
    title: "output-schema",
    severity: "info",
    category: "schema",
    description: "Tools should declare an object-typed outputSchema so clients can validate and render structured results.",
    help: 'Add outputSchema: { type: "object", properties: { ... } } and return matching structuredContent from the tool call.',
    check(snapshot) {
      const hits: RuleHit[] = [];
      for (const tool of snapshot.tools) {
        if (tool.outputSchema === undefined) {
          hits.push({ message: `Tool "${tool.name}" has no outputSchema`, subject: tool.name });
        } else if (!isRecord(tool.outputSchema) || tool.outputSchema.type !== "object") {
          const type = isRecord(tool.outputSchema) ? tool.outputSchema.type : typeof tool.outputSchema;
          hits.push({
            message: `Tool "${tool.name}" outputSchema.type is ${JSON.stringify(type ?? null)} (expected "object")`,
            subject: tool.name,
          });
        }
      }
      return hits;
    },
  },
  {
    id: "MCP210",
    title: "tool-title",
    severity: "info",
    category: "schema",
    description: "Tools should include a human-readable title for consent prompts and tool pickers.",
    help: "Add a short top-level `title` (e.g. \"Get weather\") to each tool; clients show it in approval dialogs and tool lists.",
    check(snapshot) {
      const hits: RuleHit[] = [];
      for (const tool of snapshot.tools) {
        const title = typeof tool.title === "string" ? tool.title.trim() : "";
        const annotationTitle = isRecord(tool.annotations) && typeof tool.annotations.title === "string" ? tool.annotations.title.trim() : "";
        if (!title && !annotationTitle) {
          hits.push({ message: `Tool "${tool.name}" has no human-readable title`, subject: tool.name });
        }
      }
      return hits;
    },
  },
];

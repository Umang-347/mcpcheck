import { scan } from "../src/scan.js";
import type { ServerSnapshot, ToolInfo } from "../src/types.js";

export function baseSnapshot(overrides: Partial<ServerSnapshot> = {}): ServerSnapshot {
  return {
    target: "test-server",
    transport: "stdio",
    connected: true,
    durationMs: 10,
    serverInfo: { name: "test-server", version: "1.0.0" },
    capabilities: { tools: {} },
    instructions: "A test server used by the mcpcheck test suite.",
    pingOk: true,
    tools: [],
    resources: [],
    prompts: [],
    ...overrides,
  };
}

export function goodTool(overrides: Partial<ToolInfo> = {}): ToolInfo {
  return {
    name: "get_weather",
    description: "Get the current weather for a city when the user asks about conditions.",
    inputSchema: {
      type: "object",
      properties: { city: { type: "string", description: "City name, for example Berlin." } },
      required: ["city"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    ...overrides,
  };
}

export function failedIds(snapshot: ServerSnapshot): string[] {
  return scan(snapshot).summary.rulesFailed;
}

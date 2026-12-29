export type Severity = "error" | "warn" | "info";
export type Category = "protocol" | "schema" | "safety" | "docs";
export type Grade = "A+" | "A" | "B" | "C" | "D" | "F";
export type TransportKind = "stdio" | "http" | "sse";

export interface JsonSchemaObject {
  type?: unknown;
  properties?: Record<string, unknown>;
  required?: unknown;
  additionalProperties?: unknown;
  description?: unknown;
  [key: string]: unknown;
}

export interface ToolAnnotations {
  title?: string;
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
  openWorldHint?: boolean;
  [key: string]: unknown;
}

export interface ToolInfo {
  name: string;
  title?: string;
  description?: string;
  inputSchema?: JsonSchemaObject;
  outputSchema?: unknown;
  annotations?: ToolAnnotations;
  [key: string]: unknown;
}

export interface ResourceInfo {
  uri: string;
  name?: string;
  title?: string;
  description?: string;
  mimeType?: string;
  [key: string]: unknown;
}

export interface PromptArgument {
  name: string;
  description?: string;
  required?: boolean;
}

export interface PromptInfo {
  name: string;
  title?: string;
  description?: string;
  arguments?: PromptArgument[];
  [key: string]: unknown;
}

export interface ServerInfo {
  name?: string;
  version?: string;
  title?: string;
}

export interface ServerSnapshot {
  /** The user-supplied target (command line or URL) */
  target: string;
  transport: TransportKind;
  connected: boolean;
  durationMs: number;
  serverInfo?: ServerInfo;
  protocolVersion?: string;
  capabilities: Record<string, unknown>;
  instructions?: string;
  pingOk?: boolean;
  tools: ToolInfo[];
  toolsError?: string;
  resources: ResourceInfo[];
  resourcesError?: string;
  prompts: PromptInfo[];
  promptsError?: string;
}

export interface RuleHit {
  message: string;
  subject?: string;
  evidence?: string;
  help?: string;
}

export interface Rule {
  id: string;
  title: string;
  severity: Severity;
  category: Category;
  description: string;
  help: string;
  check(snapshot: ServerSnapshot): RuleHit[];
}

export interface Finding {
  ruleId: string;
  title: string;
  severity: Severity;
  category: Category;
  penalty: number;
  message: string;
  subject?: string;
  evidence?: string;
  help?: string;
}

export interface ReportSummary {
  score: number;
  grade: Grade;
  counts: Record<Severity, number>;
  rulesFailed: string[];
  totalPenalty: number;
}

export interface Report {
  schemaVersion: 1;
  generator: { name: string; version: string };
  timestamp: string;
  target: string;
  transport: TransportKind;
  server?: {
    name?: string;
    version?: string;
    title?: string;
    protocolVersion?: string;
    capabilities: string[];
    hasInstructions: boolean;
  };
  stats: {
    tools: number;
    resources: number;
    prompts: number;
    durationMs: number;
  };
  summary: ReportSummary;
  findings: Finding[];
}

export interface ScanResult {
  findings: Finding[];
  summary: ReportSummary;
}

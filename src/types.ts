export type Severity = "error" | "warn" | "info";
export type Category = "protocol" | "schema" | "safety" | "docs";
export type Grade = "A+" | "A" | "B" | "C" | "D" | "F";
export type TransportKind = "stdio" | "http" | "sse";

export const CATEGORIES: readonly Category[] = ["protocol", "schema", "safety", "docs"];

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
  description?: string;
  websiteUrl?: string;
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

/** Per-category deduction and remaining score (each category starts at 100). */
export interface CategorySummary {
  score: number;
  penalty: number;
  failed: string[];
}

export interface ReportSummary {
  score: number;
  grade: Grade;
  counts: Record<Severity, number>;
  rulesFailed: string[];
  totalPenalty: number;
  categories: Record<Category, CategorySummary>;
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
  /** Rule IDs skipped via --ignore / config. Only present when non-empty. */
  ignoredRules?: string[];
  findings: Finding[];
}

export interface ScanOptions {
  /** Rule IDs to skip entirely. Matched case-insensitively. */
  ignore?: string[];
}

export interface ScanResult {
  findings: Finding[];
  summary: ReportSummary;
  ignoredRules?: string[];
}

/** One server inside a combined multi-server audit. */
export interface MultiServerResult {
  name: string;
  target: string;
  transport?: TransportKind;
  report?: Report;
  /** Set when the server could not be reached or initialized. */
  error?: string;
  detail?: string;
}

export interface MultiSummary {
  /** Total configured servers. */
  servers: number;
  /** Servers that connected and were audited. */
  audited: number;
  /** Servers that could not be reached. */
  unreachable: number;
  /** Lowest score across audited servers (the conservative headline score). */
  score: number;
  grade: Grade;
  /** Mean score across audited servers, rounded. */
  averageScore: number;
  /** Findings summed across audited servers. */
  counts: Record<Severity, number>;
  /** Union of failed rule IDs across audited servers, in rule order. */
  rulesFailed: string[];
}

/** Combined report produced when auditing several servers from a config file. */
export interface MultiReport {
  schemaVersion: 1;
  generator: { name: string; version: string };
  timestamp: string;
  summary: MultiSummary;
  results: MultiServerResult[];
  ignoredRules?: string[];
}

import { existsSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { getDefaultEnvironment, StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { PromptInfo, ResourceInfo, ServerSnapshot, ToolInfo, TransportKind } from "./types.js";
import { NAME, VERSION } from "./version.js";

export class ConnectionError extends Error {
  readonly detail?: string;

  constructor(message: string, detail?: string) {
    super(message);
    this.name = "ConnectionError";
    this.detail = detail;
  }
}

export interface CollectOptions {
  /** Raw CLI arguments: `["npx", "-y", "pkg"]`, `["./server.js"]`, or `["https://host/mcp"]` */
  args?: string[];
  /** Pre-joined target string (used by the programmatic API and display) */
  target?: string;
  transport?: TransportKind | "auto";
  headers?: string[];
  env?: string[];
  cwd?: string;
  timeoutMs?: number;
}

export const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_PAGES = 50;
const MAX_ITEMS = 2_000;

export function looksLikeUrl(value: string): boolean {
  return /^https?:\/\//i.test(value.trim());
}

/** Split a single string into shell-like tokens without touching backslashes (Windows paths). */
export function splitCommand(input: string): string[] {
  const tokens: string[] = [];
  let current = "";
  let quote: '"' | "'" | null = null;
  let started = false;
  for (const ch of input) {
    if (quote) {
      if (ch === quote) quote = null;
      else current += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      started = true;
    } else if (/\s/.test(ch)) {
      if (started) {
        tokens.push(current);
        current = "";
        started = false;
      }
    } else {
      current += ch;
      started = true;
    }
  }
  if (quote) throw new ConnectionError("Unterminated quote in server command");
  if (started) tokens.push(current);
  return tokens;
}

export function parseHeaders(values: string[] = []): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const raw of values) {
    const idx = raw.indexOf(":");
    if (idx <= 0) throw new ConnectionError(`Invalid --header value ${JSON.stringify(raw)} (expected "Name: Value")`);
    headers[raw.slice(0, idx).trim()] = raw.slice(idx + 1).trim();
  }
  return headers;
}

export function parseEnv(values: string[] = []): Record<string, string> {
  const env: Record<string, string> = {};
  for (const raw of values) {
    const idx = raw.indexOf("=");
    if (idx <= 0) throw new ConnectionError(`Invalid --env value ${JSON.stringify(raw)} (expected "KEY=VALUE")`);
    env[raw.slice(0, idx).trim()] = raw.slice(idx + 1);
  }
  return env;
}

function tokenizeTarget(args: string[], target?: string): string[] {
  let tokens: string[];
  if (args.length > 0) {
    tokens = args;
  } else {
    const raw = (target ?? "").trim();
    if (!raw) throw new ConnectionError("No server command or URL provided");
    tokens = [raw];
  }
  // A command line arrives as one string when it comes from `target` or from a single
  // quoted CLI argument. Split it on whitespace and strip quotes unless it names a real
  // file (paths with spaces are valid as-is).
  if (tokens.length === 1 && !looksLikeUrl(tokens[0]!)) {
    const raw = tokens[0]!;
    if ((/\s/.test(raw) || /["']/.test(raw)) && !existsSync(raw)) {
      tokens = splitCommand(raw);
    }
  }
  if (tokens.length === 0) throw new ConnectionError("No server command or URL provided");
  return tokens;
}

function expandLocalScript(tokens: string[]): string[] {
  const first = tokens[0]!;
  if (!existsSync(first)) return tokens;
  if (/\.(?:c|m)?js$/i.test(first)) return [process.execPath, first, ...tokens.slice(1)];
  if (/\.py$/i.test(first)) return [process.platform === "win32" ? "python" : "python3", first, ...tokens.slice(1)];
  return tokens;
}

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

async function listTools(client: Client, timeoutMs: number): Promise<ToolInfo[]> {
  const out: ToolInfo[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const result = await client.listTools(cursor ? { cursor } : undefined, { timeout: timeoutMs });
    out.push(...((result.tools ?? []) as unknown as ToolInfo[]));
    if (out.length >= MAX_ITEMS) break;
    cursor = result.nextCursor;
    if (!cursor) break;
  }
  return out;
}

async function listResources(client: Client, timeoutMs: number): Promise<ResourceInfo[]> {
  const out: ResourceInfo[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const result = await client.listResources(cursor ? { cursor } : undefined, { timeout: timeoutMs });
    out.push(...((result.resources ?? []) as unknown as ResourceInfo[]));
    if (out.length >= MAX_ITEMS) break;
    cursor = result.nextCursor;
    if (!cursor) break;
  }
  return out;
}

async function listPrompts(client: Client, timeoutMs: number): Promise<PromptInfo[]> {
  const out: PromptInfo[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const result = await client.listPrompts(cursor ? { cursor } : undefined, { timeout: timeoutMs });
    out.push(...((result.prompts ?? []) as unknown as PromptInfo[]));
    if (out.length >= MAX_ITEMS) break;
    cursor = result.nextCursor;
    if (!cursor) break;
  }
  return out;
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

/**
 * Connect to an MCP server, collect what it declares, and disconnect.
 * Only read-only discovery methods are called — mcpcheck never invokes tools.
 */
export async function collectSnapshot(options: CollectOptions): Promise<ServerSnapshot> {
  const started = Date.now();
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw new ConnectionError("--timeout must be a positive number of milliseconds");

  let tokens = tokenizeTarget(options.args ?? [], options.target);
  const first = tokens[0]!;
  const targetText = tokens.join(" ");
  const requested = options.transport ?? "auto";

  let transportKind: TransportKind;
  if (looksLikeUrl(first)) {
    transportKind = requested === "auto" ? "http" : requested;
    if (transportKind === "stdio") {
      throw new ConnectionError(`--transport stdio expects a command, but got a URL: ${first}`);
    }
    if (tokens.length > 1) throw new ConnectionError("A URL target cannot have extra arguments");
  } else {
    transportKind = requested === "auto" ? "stdio" : requested;
    if (transportKind !== "stdio") {
      throw new ConnectionError(`--transport ${transportKind} expects an http(s) URL, but got: ${first}`);
    }
  }

  const headers = parseHeaders(options.headers);
  const extraEnv = parseEnv(options.env);

  let stderrTail = "";
  let transport: StdioClientTransport | StreamableHTTPClientTransport | SSEClientTransport;

  if (transportKind === "stdio") {
    tokens = expandLocalScript(tokens);
    const command = tokens[0]!;
    const args = tokens.slice(1);
    const stdio = new StdioClientTransport({
      command,
      args,
      cwd: options.cwd,
      env: { ...getDefaultEnvironment(), ...extraEnv },
      stderr: "pipe",
    });
    stdio.stderr?.on("data", (chunk: Buffer | string) => {
      stderrTail = `${stderrTail}${chunk.toString()}`.slice(-4_000);
    });
    transport = stdio;
  } else if (transportKind === "http") {
    transport = new StreamableHTTPClientTransport(new URL(first), { requestInit: { headers } });
  } else {
    transport = new SSEClientTransport(new URL(first), { requestInit: { headers } });
  }

  const client = new Client({ name: NAME, version: VERSION }, { capabilities: {} });

  try {
    await withTimeout(client.connect(transport, { timeout: timeoutMs }), timeoutMs, `Timed out after ${timeoutMs}ms waiting for the MCP server to initialize`);
  } catch (err) {
    try {
      await client.close();
    } catch {
      /* ignore */
    }
    const detail = stderrTail.trim();
    throw new ConnectionError(`Could not connect to the MCP server: ${errorMessage(err)}`, detail || undefined);
  }

  try {
    const info = client.getServerVersion() as Record<string, unknown> | undefined;
    const capabilities = (client.getServerCapabilities() ?? {}) as Record<string, unknown>;
    const instructions = client.getInstructions();

    const snapshot: ServerSnapshot = {
      target: targetText,
      transport: transportKind,
      connected: true,
      durationMs: 0,
      serverInfo: info
        ? {
            name: asString(info.name),
            version: asString(info.version),
            title: asString(info.title),
            description: asString(info.description),
            websiteUrl: asString(info.websiteUrl),
          }
        : undefined,
      capabilities,
      instructions: asString(instructions),
      pingOk: false,
      tools: [],
      resources: [],
      prompts: [],
    };

    try {
      await withTimeout(client.ping({ timeout: timeoutMs }), timeoutMs, "ping timed out");
      snapshot.pingOk = true;
    } catch {
      snapshot.pingOk = false;
    }

    if (capabilities.tools !== undefined && capabilities.tools !== null) {
      try {
        snapshot.tools = await listTools(client, timeoutMs);
      } catch (err) {
        snapshot.toolsError = errorMessage(err);
      }
    }
    if (capabilities.resources !== undefined && capabilities.resources !== null) {
      try {
        snapshot.resources = await listResources(client, timeoutMs);
      } catch (err) {
        snapshot.resourcesError = errorMessage(err);
      }
    }
    if (capabilities.prompts !== undefined && capabilities.prompts !== null) {
      try {
        snapshot.prompts = await listPrompts(client, timeoutMs);
      } catch (err) {
        snapshot.promptsError = errorMessage(err);
      }
    }

    snapshot.durationMs = Date.now() - started;
    return snapshot;
  } finally {
    try {
      await client.close();
    } catch {
      /* ignore */
    }
  }
}

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { looksLikeUrl, type CollectOptions } from "./connect.js";
import type { TransportKind } from "./types.js";

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

export type FailOn = "error" | "warn" | "info" | "none";

export interface ServerSpec {
  /** Display name used in multi-server reports. */
  name: string;
  collect: CollectOptions;
}

export interface LoadedConfig {
  /** Path of the file that was read, when any. */
  path?: string;
  servers: ServerSpec[];
  ignore: string[];
  failOn?: FailOn;
  failUnder?: number;
  timeoutMs?: number;
  concurrency?: number;
}

/** Files auto-discovered in the current directory when no target is given. */
export const CONFIG_FILENAMES = [".mcpcheckrc.json", "mcpcheck.json"] as const;

const FAIL_ON_VALUES: readonly FailOn[] = ["error", "warn", "info", "none"];
const TRANSPORT_ALIASES: Record<string, TransportKind | "auto"> = {
  auto: "auto",
  stdio: "stdio",
  http: "http",
  "streamable-http": "http",
  streamablehttp: "http",
  sse: "sse",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function describe(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "an array";
  return typeof value;
}

export function findConfigFile(cwd: string = process.cwd()): string | undefined {
  for (const name of CONFIG_FILENAMES) {
    const candidate = path.join(cwd, name);
    if (existsSync(candidate)) return candidate;
  }
  return undefined;
}

function parseTransport(value: unknown, field: string, serverName: string): TransportKind | "auto" | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string") throw new ConfigError(`Server "${serverName}": ${field} must be a string`);
  const mapped = TRANSPORT_ALIASES[value.trim().toLowerCase()];
  if (!mapped) {
    throw new ConfigError(
      `Server "${serverName}": unsupported ${field} ${JSON.stringify(value)} (use stdio, http, sse, or auto)`,
    );
  }
  return mapped;
}

function parseStringRecord(value: unknown, field: string, serverName: string): Record<string, string> | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value)) throw new ConfigError(`Server "${serverName}": ${field} must be an object of string values`);
  const out: Record<string, string> = {};
  for (const [key, raw] of Object.entries(value)) {
    if (typeof raw === "string") out[key] = raw;
    else if (typeof raw === "number" || typeof raw === "boolean") out[key] = String(raw);
    else throw new ConfigError(`Server "${serverName}": ${field}.${key} must be a string`);
  }
  return out;
}

function parseServerEntry(name: string, raw: unknown, baseDir: string, source: string): ServerSpec {
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) throw new ConfigError(`Server "${name}" in ${source} is an empty command string`);
    return { name, collect: { args: [trimmed], cwd: baseDir } };
  }
  if (!isRecord(raw)) {
    throw new ConfigError(`Server "${name}" in ${source} must be an object or a command string, got ${describe(raw)}`);
  }

  const headerRecord = parseStringRecord(raw.headers, "headers", name);
  const headers = headerRecord ? Object.entries(headerRecord).map(([key, value]) => `${key}: ${value}`) : undefined;
  const transport = parseTransport(raw.transport ?? raw.type, raw.transport !== undefined ? "transport" : "type", name);

  const url = raw.url;
  const command = raw.command;

  if (typeof url === "string" && url.trim()) {
    if (!looksLikeUrl(url)) throw new ConfigError(`Server "${name}": url must start with http:// or https://`);
    if (raw.args !== undefined) throw new ConfigError(`Server "${name}": url servers cannot also have args`);
    if (transport === "stdio") throw new ConfigError(`Server "${name}": url servers cannot use the stdio transport`);
    return { name, collect: { args: [url.trim()], transport: transport ?? "auto", headers } };
  }

  if (typeof command === "string" && command.trim()) {
    if (transport === "http" || transport === "sse") {
      throw new ConfigError(`Server "${name}": a command server cannot use the ${transport} transport; use a url instead`);
    }
    if (raw.args !== undefined && (!Array.isArray(raw.args) || raw.args.some((arg) => typeof arg !== "string"))) {
      throw new ConfigError(`Server "${name}": args must be an array of strings`);
    }
    const args = (raw.args as string[] | undefined) ?? [];
    const envRecord = parseStringRecord(raw.env, "env", name);
    const env = envRecord ? Object.entries(envRecord).map(([key, value]) => `${key}=${value}`) : undefined;
    if (raw.cwd !== undefined && typeof raw.cwd !== "string") {
      throw new ConfigError(`Server "${name}": cwd must be a string`);
    }
    const cwd = raw.cwd !== undefined ? path.resolve(baseDir, raw.cwd) : baseDir;
    const tokens = args.length > 0 ? [command, ...args] : [command];
    return {
      name,
      collect: {
        args: tokens,
        ...(env ? { env } : {}),
        cwd,
      },
    };
  }

  if (url !== undefined && typeof url !== "string") throw new ConfigError(`Server "${name}": url must be a string`);
  if (command !== undefined && typeof command !== "string") throw new ConfigError(`Server "${name}": command must be a string`);
  throw new ConfigError(`Server "${name}" in ${source} needs either "command" (with optional "args") or "url"`);
}

function parseServerMap(map: Record<string, unknown>, baseDir: string, source: string): ServerSpec[] {
  const specs: ServerSpec[] = [];
  for (const [name, raw] of Object.entries(map)) {
    specs.push(parseServerEntry(name, raw, baseDir, source));
  }
  return specs;
}

/**
 * Parse a JSON config object. Accepts:
 *  - mcpcheck config: `{ "servers": { ... }, "ignore": [], "failOn": ..., ... }`
 *  - Claude Desktop / Cursor: `{ "mcpServers": { ... } }`
 *  - VS Code mcp.json: `{ "servers": { ... } }` (with `type`, `url`, `headers`, ...)
 */
export function parseConfig(data: unknown, baseDir: string, source: string): LoadedConfig {
  if (!isRecord(data)) throw new ConfigError(`${source} must contain a JSON object`);

  let servers: ServerSpec[] = [];
  if (isRecord(data.mcpServers)) {
    servers = parseServerMap(data.mcpServers, baseDir, source);
  } else if (isRecord(data.servers)) {
    servers = parseServerMap(data.servers, baseDir, source);
  } else if (Array.isArray(data.servers)) {
    for (const [index, raw] of data.servers.entries()) {
      if (!isRecord(raw) && typeof raw !== "string") {
        throw new ConfigError(`${source}: servers[${index}] must be an object or a command string`);
      }
      const name = isRecord(raw) && typeof raw.name === "string" && raw.name.trim() ? raw.name.trim() : `server-${index + 1}`;
      servers.push(parseServerEntry(name, raw, baseDir, source));
    }
  } else if (data.servers !== undefined) {
    throw new ConfigError(`${source}: "servers" must be an object keyed by server name`);
  } else if (data.mcpServers !== undefined) {
    throw new ConfigError(`${source}: "mcpServers" must be an object keyed by server name`);
  }

  let ignore: string[] = [];
  if (data.ignore !== undefined) {
    if (!Array.isArray(data.ignore) || data.ignore.some((id) => typeof id !== "string")) {
      throw new ConfigError(`${source}: "ignore" must be an array of rule IDs`);
    }
    ignore = data.ignore;
  }

  let failOn: FailOn | undefined;
  if (data.failOn !== undefined) {
    if (typeof data.failOn !== "string" || !FAIL_ON_VALUES.includes(data.failOn as FailOn)) {
      throw new ConfigError(`${source}: "failOn" must be one of ${FAIL_ON_VALUES.join(", ")}`);
    }
    failOn = data.failOn as FailOn;
  }

  let failUnder: number | undefined;
  if (data.failUnder !== undefined) {
    if (typeof data.failUnder !== "number" || !Number.isFinite(data.failUnder) || data.failUnder < 0 || data.failUnder > 100) {
      throw new ConfigError(`${source}: "failUnder" must be a number between 0 and 100`);
    }
    failUnder = data.failUnder;
  }

  let timeoutMs: number | undefined;
  if (data.timeout !== undefined) {
    if (typeof data.timeout !== "number" || !Number.isFinite(data.timeout) || data.timeout <= 0) {
      throw new ConfigError(`${source}: "timeout" must be a positive number of milliseconds`);
    }
    timeoutMs = data.timeout;
  }

  let concurrency: number | undefined;
  if (data.concurrency !== undefined) {
    if (typeof data.concurrency !== "number" || !Number.isInteger(data.concurrency) || data.concurrency < 1 || data.concurrency > 16) {
      throw new ConfigError(`${source}: "concurrency" must be an integer between 1 and 16`);
    }
    concurrency = data.concurrency;
  }

  return { servers, ignore, failOn, failUnder, timeoutMs, concurrency };
}

/** Read and parse a config file. Throws ConfigError with an actionable message. */
export function loadConfigFile(filePath: string, cwd: string = process.cwd()): LoadedConfig {
  const resolved = path.resolve(cwd, filePath);
  let text: string;
  try {
    text = readFileSync(resolved, "utf8");
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") throw new ConfigError(`Config file not found: ${filePath}`);
    throw new ConfigError(`Could not read config ${filePath}: ${err instanceof Error ? err.message : String(err)}`);
  }
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch (err) {
    throw new ConfigError(`Invalid JSON in ${filePath}: ${err instanceof Error ? err.message : String(err)}`);
  }
  const loaded = parseConfig(data, path.dirname(resolved), filePath);
  return { ...loaded, path: resolved };
}

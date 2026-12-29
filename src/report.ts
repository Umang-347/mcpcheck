import type { Report, ScanResult, ServerSnapshot } from "./types.js";
import { NAME, VERSION } from "./version.js";

export function buildReport(snapshot: ServerSnapshot, result: ScanResult, now: Date = new Date()): Report {
  const capabilities = Object.keys(snapshot.capabilities ?? {}).sort();
  const server = snapshot.connected
    ? {
        name: snapshot.serverInfo?.name,
        version: snapshot.serverInfo?.version,
        title: snapshot.serverInfo?.title,
        protocolVersion: snapshot.protocolVersion,
        capabilities,
        hasInstructions: Boolean(snapshot.instructions && snapshot.instructions.trim()),
      }
    : undefined;

  return {
    schemaVersion: 1,
    generator: { name: NAME, version: VERSION },
    timestamp: now.toISOString(),
    target: snapshot.target,
    transport: snapshot.transport,
    server,
    stats: {
      tools: snapshot.tools.length,
      resources: snapshot.resources.length,
      prompts: snapshot.prompts.length,
      durationMs: snapshot.durationMs,
    },
    summary: result.summary,
    ...(result.ignoredRules && result.ignoredRules.length > 0 ? { ignoredRules: result.ignoredRules } : {}),
    findings: result.findings,
  };
}

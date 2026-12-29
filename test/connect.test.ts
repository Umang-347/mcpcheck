import { describe, expect, it } from "vitest";
import { collectSnapshot, ConnectionError, looksLikeUrl, parseEnv, parseHeaders, splitCommand } from "../src/connect.js";
import { scan } from "../src/scan.js";

const TIMEOUT = 20_000;

describe("argument parsing", () => {
  it("splits commands with quotes and preserves Windows backslashes", () => {
    expect(splitCommand('npx -y @modelcontextprotocol/server-everything')).toEqual([
      "npx",
      "-y",
      "@modelcontextprotocol/server-everything",
    ]);
    expect(splitCommand('"C:\\Program Files\\node\\node.exe" server.js --flag "two words"')).toEqual([
      "C:\\Program Files\\node\\node.exe",
      "server.js",
      "--flag",
      "two words",
    ]);
    expect(splitCommand("   ")).toEqual([]);
  });

  it("rejects unterminated quotes", () => {
    expect(() => splitCommand('node "unterminated')).toThrow(ConnectionError);
  });

  it("detects URLs", () => {
    expect(looksLikeUrl("http://localhost:3000/mcp")).toBe(true);
    expect(looksLikeUrl("https://example.com/mcp")).toBe(true);
    expect(looksLikeUrl("npx -y server")).toBe(false);
  });

  it("parses headers and env pairs, rejecting malformed input", () => {
    expect(parseHeaders(["Authorization: Bearer abc:def", "X-Trace: 1"])).toEqual({
      Authorization: "Bearer abc:def",
      "X-Trace": "1",
    });
    expect(() => parseHeaders(["NoColon"])).toThrow(ConnectionError);

    expect(parseEnv(["API_KEY=secret", "EMPTY="])).toEqual({ API_KEY: "secret", EMPTY: "" });
    expect(() => parseEnv(["NO_EQUALS"])).toThrow(ConnectionError);
  });
});

describe("transport validation", () => {
  it("rejects a URL with --transport stdio", async () => {
    await expect(collectSnapshot({ args: ["https://example.com/mcp"], transport: "stdio" })).rejects.toThrow(/expects a command/);
  });

  it("rejects a command with --transport http", async () => {
    await expect(collectSnapshot({ args: ["node", "server.js"], transport: "http" })).rejects.toThrow(/expects an http/);
  });

  it("rejects an empty target", async () => {
    await expect(collectSnapshot({ args: [] })).rejects.toThrow(/No server command or URL/);
  });
});

describe("stdio examples", () => {
  it("audits the clean example server at 100/100", async () => {
    const snapshot = await collectSnapshot({ args: ["examples/clean-server.mjs"], timeoutMs: 15_000 });
    expect(snapshot.connected).toBe(true);
    expect(snapshot.transport).toBe("stdio");
    expect(snapshot.serverInfo?.name).toBe("clean-example");
    expect(snapshot.serverInfo?.version).toBe("1.0.0");
    expect(snapshot.serverInfo?.title).toBe("Clean Example Server");
    expect(snapshot.serverInfo?.description).toContain("Reference MCP server");
    expect(snapshot.serverInfo?.websiteUrl).toBe("https://github.com/Umang-347/mcpcheck");
    expect(snapshot.pingOk).toBe(true);
    expect(snapshot.tools).toHaveLength(3);
    expect(snapshot.resources).toHaveLength(1);
    expect(snapshot.prompts).toHaveLength(1);
    expect(snapshot.instructions).toContain("mcpcheck");

    const result = scan(snapshot);
    expect(result.findings).toEqual([]);
    expect(result.summary.score).toBe(100);
    expect(result.summary.grade).toBe("A+");
  }, TIMEOUT);

  it("audits the flawed example server and flags every planted issue", async () => {
    const snapshot = await collectSnapshot({ args: ["examples/flawed-server.mjs"], timeoutMs: 15_000 });
    expect(snapshot.tools).toHaveLength(8);
    expect(snapshot.resources).toHaveLength(1);
    expect(snapshot.instructions).toBeUndefined();

    const result = scan(snapshot);
    expect(result.summary.rulesFailed).toEqual([
      "MCP104",
      "MCP106",
      "MCP201",
      "MCP202",
      "MCP203",
      "MCP205",
      "MCP206",
      "MCP207",
      "MCP208",
      "MCP209",
      "MCP210",
      "MCP301",
      "MCP302",
      "MCP303",
      "MCP304",
      "MCP305",
      "MCP306",
      "MCP401",
      "MCP403",
    ]);
    expect(result.summary.score).toBe(15);
    expect(result.summary.grade).toBe("F");
    expect(result.summary.categories).toEqual({
      protocol: { score: 99, penalty: 1, failed: ["MCP106"] },
      schema: { score: 61, penalty: 39, failed: ["MCP201", "MCP202", "MCP203", "MCP205", "MCP206", "MCP207", "MCP208", "MCP209", "MCP210"] },
      safety: { score: 58, penalty: 42, failed: ["MCP301", "MCP302", "MCP303", "MCP304", "MCP305", "MCP306"] },
      docs: { score: 97, penalty: 3, failed: ["MCP104", "MCP401", "MCP403"] },
    });
  }, TIMEOUT);

  it("accepts a quoted command string and passes arguments through", async () => {
    const snapshot = await collectSnapshot({ target: '"examples/clean-server.mjs"', timeoutMs: 15_000 });
    expect(scan(snapshot).summary.score).toBe(100);
  }, TIMEOUT);

  it("forwards --env variables and --cwd to stdio servers", async () => {
    const snapshot = await collectSnapshot({
      args: ["examples/clean-server.mjs"],
      env: ["MCPCHECK_TEST_VAR=hello"],
      cwd: process.cwd(),
      timeoutMs: 15_000,
    });
    expect(snapshot.serverInfo?.name).toBe("clean-example");
  }, TIMEOUT);

  it("throws a ConnectionError with stderr detail when the server exits immediately", async () => {
    let caught: unknown;
    try {
      await collectSnapshot({ target: `${JSON.stringify(process.execPath)} -e "console.error('boom from server'); process.exit(1)"`, timeoutMs: 8_000 });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(ConnectionError);
    expect((caught as ConnectionError).message).toMatch(/Could not connect/);
    expect((caught as ConnectionError).detail ?? "").toContain("boom from server");
  }, TIMEOUT);

  it("fails cleanly when the command does not exist", async () => {
    await expect(collectSnapshot({ args: ["mcpcheck-definitely-not-a-real-binary-xyz"], timeoutMs: 8_000 })).rejects.toThrow(ConnectionError);
  }, TIMEOUT);
});

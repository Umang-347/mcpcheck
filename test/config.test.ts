import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { ConfigError, findConfigFile, loadConfigFile, parseConfig } from "../src/config.js";

const tmp = mkdtempSync(path.join(tmpdir(), "mcpcheck-config-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

describe("parseConfig", () => {
  it("parses the mcpcheck format with command and url servers plus lint settings", () => {
    const config = parseConfig(
      {
        servers: {
          local: { command: "node", args: ["server.js", "--flag"], env: { API_KEY: "secret", PORT: 3000 }, cwd: "sub" },
          remote: { url: "https://example.com/mcp", headers: { Authorization: "Bearer x" }, transport: "sse" },
          stringy: "npx -y weather-mcp",
        },
        ignore: ["MCP208"],
        failOn: "warn",
        failUnder: 80,
        timeout: 5000,
        concurrency: 2,
      },
      "/base/dir",
      "test.json",
    );

    expect(config.servers.map((server) => server.name)).toEqual(["local", "remote", "stringy"]);
    expect(config.servers[0]!.collect).toEqual({
      args: ["node", "server.js", "--flag"],
      env: ["API_KEY=secret", "PORT=3000"],
      cwd: path.resolve("/base/dir", "sub"),
    });
    expect(config.servers[1]!.collect).toEqual({
      args: ["https://example.com/mcp"],
      transport: "sse",
      headers: ["Authorization: Bearer x"],
    });
    expect(config.servers[2]!.collect).toEqual({ args: ["npx -y weather-mcp"], cwd: "/base/dir" });
    expect(config.ignore).toEqual(["MCP208"]);
    expect(config.failOn).toBe("warn");
    expect(config.failUnder).toBe(80);
    expect(config.timeoutMs).toBe(5000);
    expect(config.concurrency).toBe(2);
  });

  it("accepts Claude Desktop / Cursor mcpServers format", () => {
    const config = parseConfig(
      {
        mcpServers: {
          filesystem: { command: "npx", args: ["-y", "@modelcontextprotocol/server-filesystem", "/tmp"], env: { DEBUG: "1" } },
        },
      },
      "/configs",
      "claude_desktop_config.json",
    );
    expect(config.servers).toHaveLength(1);
    expect(config.servers[0]!.name).toBe("filesystem");
    expect(config.servers[0]!.collect.args).toEqual(["npx", "-y", "@modelcontextprotocol/server-filesystem", "/tmp"]);
    expect(config.servers[0]!.collect.env).toEqual(["DEBUG=1"]);
    expect(config.servers[0]!.collect.cwd).toBe("/configs");
  });

  it("accepts VS Code mcp.json servers format (stdio, http, sse) and defaults cwd to the config directory", () => {
    const config = parseConfig(
      {
        servers: {
          local: { type: "stdio", command: "node", args: ["dist/server.js"] },
          cloud: { type: "http", url: "https://mcp.example.com/mcp", headers: { "X-Key": "k" } },
          legacy: { type: "sse", url: "http://localhost:3001/sse" },
        },
      },
      tmp,
      ".vscode/mcp.json",
    );
    expect(config.servers[0]!.collect.args).toEqual(["node", "dist/server.js"]);
    expect(config.servers[0]!.collect.cwd).toBe(tmp);
    expect(config.servers[1]!.collect).toEqual({
      args: ["https://mcp.example.com/mcp"],
      transport: "http",
      headers: ["X-Key: k"],
    });
    expect(config.servers[2]!.collect.transport).toBe("sse");
  });

  it("accepts an array of servers with optional names", () => {
    const config = parseConfig(
      {
        servers: [{ name: "one", command: "node", args: ["a.js"] }, "node b.js"],
      },
      "/cfg",
      "list.json",
    );
    expect(config.servers.map((server) => server.name)).toEqual(["one", "server-2"]);
    expect(config.servers[1]!.collect.args).toEqual(["node b.js"]);
  });

  it("defaults to an empty server list when only lint settings are present", () => {
    const config = parseConfig({ ignore: ["MCP104"], failUnder: 90 }, "/cfg", ".mcpcheckrc.json");
    expect(config.servers).toEqual([]);
    expect(config.ignore).toEqual(["MCP104"]);
    expect(config.failUnder).toBe(90);
  });

  it.each([
    ["non-object root", "[]", /must contain a JSON object/],
    ["servers of the wrong type", { servers: 3 }, /"servers" must be an object/],
    ["server without command or url", { servers: { a: {} } }, /Server "a" .* needs either "command"/],
    ["empty command string", { servers: { a: "   " } }, /empty command string/],
    ["non-string args", { servers: { a: { command: "node", args: [1, 2] } } }, /args must be an array of strings/],
    ["non-http url", { servers: { a: { url: "ftp://example.com" } } }, /url must start with http/],
    ["url with args", { servers: { a: { url: "https://x.test/mcp", args: ["x"] } } }, /url servers cannot also have args/],
    ["url with stdio transport", { servers: { a: { url: "https://x.test/mcp", transport: "stdio" } } }, /cannot use the stdio transport/],
    ["command with http type", { servers: { a: { command: "node", type: "http" } } }, /cannot use the http transport/],
    ["unknown transport", { servers: { a: { command: "node", transport: "carrier-pigeon" } } }, /unsupported transport/],
    ["bad header value", { servers: { a: { url: "https://x.test", headers: { X: {} } } } }, /headers\.X must be a string/],
    ["bad env value", { servers: { a: { command: "node", env: { X: [] } } } }, /env\.X must be a string/],
    ["bad ignore", { ignore: "MCP104" }, /"ignore" must be an array/],
    ["bad failOn", { failOn: "sometimes" }, /"failOn" must be one of/],
    ["bad failUnder", { failUnder: 101 }, /"failUnder" must be a number between 0 and 100/],
    ["bad timeout", { timeout: 0 }, /"timeout" must be a positive number/],
    ["bad concurrency", { concurrency: 1.5 }, /"concurrency" must be an integer between 1 and 16/],
  ])("rejects %s", (_label, input, pattern) => {
    expect(() => parseConfig(input, "/cfg", "test.json")).toThrow(ConfigError);
    expect(() => parseConfig(input, "/cfg", "test.json")).toThrow(pattern);
  });
});

describe("loadConfigFile", () => {
  it("reads JSON, strips a BOM, and resolves relative cwd against the config directory", () => {
    const dir = path.join(tmp, "proj");
    const nested = path.join(dir, "nested");
    mkdirSync(nested, { recursive: true });
    const file = path.join(nested, "mcpcheck.json");
    writeFileSync(
      file,
      `\uFEFF${JSON.stringify({ servers: { demo: { command: "node", args: ["server.js"], cwd: ".." } } }, null, 2)}`,
      "utf8",
    );

    const config = loadConfigFile("nested/mcpcheck.json", dir);
    expect(config.path).toBe(file);
    expect(config.servers[0]!.collect.cwd).toBe(dir);
  });

  it("gives actionable errors for missing files and invalid JSON", () => {
    expect(() => loadConfigFile("does-not-exist.json", tmp)).toThrow(/Config file not found: does-not-exist.json/);
    writeFileSync(path.join(tmp, "broken.json"), "{ nope", "utf8");
    expect(() => loadConfigFile("broken.json", tmp)).toThrow(/Invalid JSON in broken\.json/);
  });
});

describe("findConfigFile", () => {
  it("returns undefined when nothing is present and prefers .mcpcheckrc.json", () => {
    const dir = path.join(tmp, "discover");
    mkdirSync(dir, { recursive: true });
    expect(findConfigFile(dir)).toBeUndefined();

    writeFileSync(path.join(dir, "mcpcheck.json"), "{}", "utf8");
    expect(findConfigFile(dir)).toBe(path.join(dir, "mcpcheck.json"));

    writeFileSync(path.join(dir, ".mcpcheckrc.json"), "{}", "utf8");
    expect(findConfigFile(dir)).toBe(path.join(dir, ".mcpcheckrc.json"));
  });
});

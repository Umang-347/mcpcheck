import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { collectSnapshot, ConnectionError } from "../src/connect.js";
import { scan } from "../src/scan.js";

const TOKEN = "secret-token";

const TOOLS = [
  {
    name: "echo_text",
    title: "Echo text",
    description: "Echo the provided text back to the caller as a demo response.",
    inputSchema: {
      type: "object",
      properties: { text: { type: "string", description: "Text to echo back to the caller." } },
      required: ["text"],
      additionalProperties: false,
    },
    outputSchema: {
      type: "object",
      properties: { echoed: { type: "string" } },
      required: ["echoed"],
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  },
];

function buildServer(): Server {
  const server = new Server(
    {
      name: "http-example",
      version: "2.0.0",
      title: "HTTP Example",
      description: "Test server used to verify the streamable HTTP transport.",
    },
    { capabilities: { tools: {} }, instructions: "HTTP test server used to verify the remote transport." },
  );
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));
  return server;
}

let httpServer: ReturnType<typeof createServer>;
let url = "";

beforeAll(async () => {
  httpServer = createServer((req: IncomingMessage, res: ServerResponse) => {
    if (!req.url?.startsWith("/mcp")) {
      res.writeHead(404).end();
      return;
    }
    if (req.headers["x-test-token"] !== TOKEN) {
      res.writeHead(401, { "content-type": "application/json" });
      res.end(JSON.stringify({ jsonrpc: "2.0", error: { code: -32001, message: "Unauthorized" }, id: null }));
      return;
    }
    // Stateless mode: a fresh server + transport per request.
    const server = buildServer();
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on("close", () => {
      void transport.close();
      void server.close();
    });
    void (async () => {
      try {
        await server.connect(transport);
        await transport.handleRequest(req, res);
      } catch (err) {
        if (!res.headersSent) res.writeHead(500);
        res.end(String(err));
      }
    })();
  });
  await new Promise<void>((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
  const port = (httpServer.address() as AddressInfo).port;
  url = `http://127.0.0.1:${port}/mcp`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => httpServer.close(() => resolve()));
});

describe("streamable HTTP transport", () => {
  it("audits a remote server and forwards custom headers", async () => {
    const snapshot = await collectSnapshot({
      args: [url],
      transport: "auto",
      headers: [`x-test-token: ${TOKEN}`],
      timeoutMs: 10_000,
    });
    expect(snapshot.transport).toBe("http");
    expect(snapshot.serverInfo?.name).toBe("http-example");
    expect(snapshot.serverInfo?.version).toBe("2.0.0");
    expect(snapshot.tools).toHaveLength(1);
    expect(snapshot.pingOk).toBe(true);

    const result = scan(snapshot);
    expect(result.summary.rulesFailed).toEqual([]);
    expect(result.summary.score).toBe(100);
  }, 20_000);

  it("fails with a ConnectionError when the server rejects the request", async () => {
    await expect(collectSnapshot({ args: [url], timeoutMs: 10_000 })).rejects.toBeInstanceOf(ConnectionError);
  }, 20_000);

  it("rejects malformed --header values before connecting", async () => {
    await expect(collectSnapshot({ args: [url], headers: ["not-a-header"] })).rejects.toThrow(/Invalid --header/);
  });
});

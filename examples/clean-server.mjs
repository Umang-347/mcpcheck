#!/usr/bin/env node
// A deliberately well-behaved MCP server used to demo a 100/100 mcpcheck audit.
// Run it with:  node examples/clean-server.mjs
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  GetPromptRequestSchema,
  ListPromptsRequestSchema,
  ListResourcesRequestSchema,
  ListToolsRequestSchema,
  ReadResourceRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";

const TOOLS = [
  {
    name: "get_weather",
    title: "Get weather",
    description:
      "Get the current weather for a city. Use this when the user asks about temperature, conditions, or forecasts.",
    inputSchema: {
      type: "object",
      properties: {
        city: { type: "string", description: "City name, for example 'Berlin' or 'Mumbai'." },
        units: {
          type: "string",
          enum: ["celsius", "fahrenheit"],
          default: "celsius",
          description: "Temperature unit to return.",
        },
      },
      required: ["city"],
      additionalProperties: false,
    },
    annotations: {
      title: "Get weather",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
  {
    name: "search_docs",
    title: "Search documentation",
    description:
      "Search the product documentation by keyword and return the most relevant sections. Use before answering how-to questions.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Keywords to search for, for example 'install on windows'." },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 10,
          description: "Maximum number of sections to return (1-10).",
        },
      },
      required: ["query"],
      additionalProperties: false,
    },
    annotations: {
      title: "Search documentation",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "convert_currency",
    title: "Convert currency",
    description:
      "Convert an amount from one currency to another using indicative exchange rates. Use when the user asks for a currency conversion.",
    inputSchema: {
      type: "object",
      properties: {
        amount: { type: "number", description: "Amount to convert." },
        from: { type: "string", description: "ISO 4217 code of the source currency, for example 'USD'." },
        to: { type: "string", description: "ISO 4217 code of the target currency, for example 'EUR'." },
      },
      required: ["amount", "from", "to"],
      additionalProperties: false,
    },
    annotations: {
      title: "Convert currency",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
];

const RESOURCES = [
  {
    uri: "docs://getting-started",
    name: "Getting started guide",
    description: "How to install and configure the example product.",
    mimeType: "text/markdown",
  },
];

const PROMPTS = [
  {
    name: "summarize_text",
    description: "Summarize a block of text in three bullet points.",
    arguments: [{ name: "text", description: "The text to summarize.", required: true }],
  },
];

const server = new Server(
  { name: "clean-example", version: "1.0.0", title: "Clean Example Server" },
  {
    capabilities: { tools: {}, resources: {}, prompts: {} },
    instructions:
      "Example server used to demo a clean mcpcheck audit. Use get_weather for forecasts, search_docs for product documentation, and convert_currency for exchange rates.",
  },
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));

server.setRequestHandler(CallToolRequestSchema, async (request) => ({
  content: [
    {
      type: "text",
      text: `(demo) ${request.params.name} called with ${JSON.stringify(request.params.arguments ?? {})}`,
    },
  ],
}));

server.setRequestHandler(ListResourcesRequestSchema, async () => ({ resources: RESOURCES }));

server.setRequestHandler(ReadResourceRequestSchema, async (request) => ({
  contents: [
    {
      uri: request.params.uri,
      mimeType: "text/markdown",
      text: "# Getting started\n\nThis is a demo resource served by clean-example.",
    },
  ],
}));

server.setRequestHandler(ListPromptsRequestSchema, async () => ({ prompts: PROMPTS }));

server.setRequestHandler(GetPromptRequestSchema, async (request) => ({
  description: "Summarize a block of text in three bullet points.",
  messages: [
    {
      role: "user",
      content: {
        type: "text",
        text: `Summarize the following text in three bullet points:\n\n${request.params.arguments?.text ?? ""}`,
      },
    },
  ],
}));

await server.connect(new StdioServerTransport());

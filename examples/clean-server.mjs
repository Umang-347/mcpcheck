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

const WEATHER_OUTPUT = {
  type: "object",
  properties: {
    city: { type: "string" },
    temperature: { type: "number" },
    units: { type: "string" },
    conditions: { type: "string" },
  },
  required: ["city", "temperature", "units", "conditions"],
};

const SEARCH_OUTPUT = {
  type: "object",
  properties: {
    results: {
      type: "array",
      items: {
        type: "object",
        properties: { title: { type: "string" }, snippet: { type: "string" } },
        required: ["title", "snippet"],
      },
    },
  },
  required: ["results"],
};

const CONVERT_OUTPUT = {
  type: "object",
  properties: {
    amount: { type: "number" },
    from: { type: "string" },
    to: { type: "string" },
    rate: { type: "number" },
    converted: { type: "number" },
  },
  required: ["amount", "from", "to", "rate", "converted"],
};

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
    outputSchema: WEATHER_OUTPUT,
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
    outputSchema: SEARCH_OUTPUT,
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
    outputSchema: CONVERT_OUTPUT,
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
  {
    name: "clean-example",
    version: "1.0.0",
    title: "Clean Example Server",
    description: "Reference MCP server used to demo a 100/100 mcpcheck audit. Weather, docs search, and currency tools.",
    websiteUrl: "https://github.com/Umang-347/mcpcheck",
  },
  {
    capabilities: { tools: {}, resources: {}, prompts: {} },
    instructions:
      "Example server used to demo a clean mcpcheck audit. Use get_weather for forecasts, search_docs for product documentation, and convert_currency for exchange rates.",
  },
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  // Demo stubs only — deterministic values so the example has no network dependencies.
  const args = (request.params.arguments ?? {});
  if (request.params.name === "get_weather") {
    return {
      content: [{ type: "text", text: `Demo forecast: 21° ${args.units ?? "celsius"}, clear skies in ${args.city}.` }],
      structuredContent: { city: args.city, temperature: 21, units: args.units ?? "celsius", conditions: "clear" },
    };
  }
  if (request.params.name === "search_docs") {
    return {
      content: [{ type: "text", text: `Demo result for "${args.query}".` }],
      structuredContent: { results: [{ title: "Getting started", snippet: `How to install the example product (${args.query}).` }] },
    };
  }
  if (request.params.name === "convert_currency") {
    const rate = 0.92;
    return {
      content: [{ type: "text", text: `Demo conversion: ${args.amount} ${args.from} ≈ ${(Number(args.amount) * rate).toFixed(2)} ${args.to}.` }],
      structuredContent: { amount: args.amount, from: args.from, to: args.to, rate, converted: Number((Number(args.amount) * rate).toFixed(2)) },
    };
  }
  return { content: [{ type: "text", text: `Unknown demo tool: ${request.params.name}` }], isError: true };
});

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

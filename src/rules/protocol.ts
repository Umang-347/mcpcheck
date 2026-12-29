import type { Rule } from "../types.js";

export const protocolRules: Rule[] = [
  {
    id: "MCP101",
    title: "server-info",
    severity: "error",
    category: "protocol",
    description: "The initialize response must identify the server with a name and version.",
    help: "Return serverInfo: { name: \"my-server\", version: \"1.0.0\" } from the initialize handler.",
    check(snapshot) {
      const hits = [];
      const info = snapshot.serverInfo;
      if (!info || typeof info.name !== "string" || !info.name.trim()) {
        hits.push({ message: "Server did not report serverInfo.name" });
      }
      if (!info || typeof info.version !== "string" || !info.version.trim()) {
        hits.push({ message: "Server did not report serverInfo.version" });
      }
      return hits;
    },
  },
  {
    id: "MCP102",
    title: "capabilities",
    severity: "warn",
    category: "protocol",
    description: "The server should advertise at least one capability (tools, resources, or prompts).",
    help: "Advertise the capabilities you implement in the initialize result so clients can discover them.",
    check(snapshot) {
      const caps = snapshot.capabilities ?? {};
      const advertised = ["tools", "resources", "prompts"].filter((key) => caps[key] !== undefined && caps[key] !== null);
      if (advertised.length === 0) {
        return [
          {
            message: "Server advertises no tools, resources, or prompts capabilities",
            evidence: `capabilities: ${JSON.stringify(Object.keys(caps))}`,
          },
        ];
      }
      return [];
    },
  },
  {
    id: "MCP103",
    title: "ping",
    severity: "warn",
    category: "protocol",
    description: "The server should answer the MCP ping request used for health checks.",
    help: "Handle the `ping` request (the official SDKs do this automatically).",
    check(snapshot) {
      if (snapshot.pingOk === false) {
        return [{ message: "Server did not answer the MCP ping request in time" }];
      }
      return [];
    },
  },
  {
    id: "MCP104",
    title: "instructions",
    severity: "info",
    category: "docs",
    description: "The server should give clients usage instructions in the initialize result.",
    help: "Add a short `instructions` string describing what the server is for and how to use it well.",
    check(snapshot) {
      if (!snapshot.instructions || !snapshot.instructions.trim()) {
        return [{ message: "Server provides no instructions in the initialize result" }];
      }
      return [];
    },
  },
  {
    id: "MCP105",
    title: "list-complete",
    severity: "warn",
    category: "protocol",
    description: "Advertised capabilities should be listable without errors.",
    help: "Make sure list handlers for the capabilities you advertise respond successfully.",
    check(snapshot) {
      const hits = [];
      if (snapshot.toolsError) {
        hits.push({ message: `Server advertises tools but tools/list failed: ${snapshot.toolsError}` });
      }
      if (snapshot.resourcesError) {
        hits.push({ message: `Server advertises resources but resources/list failed: ${snapshot.resourcesError}` });
      }
      if (snapshot.promptsError) {
        hits.push({ message: `Server advertises prompts but prompts/list failed: ${snapshot.promptsError}` });
      }
      return hits;
    },
  },
  {
    id: "MCP106",
    title: "server-metadata",
    severity: "info",
    category: "protocol",
    description: "The server should describe itself with a title or description in serverInfo.",
    help: "In the initialize result, add `title` and `description` (and optionally `websiteUrl`) to `serverInfo` so clients and directories can present your server.",
    check(snapshot) {
      const info = snapshot.serverInfo;
      if (!info) return [];
      const title = typeof info.title === "string" ? info.title.trim() : "";
      const description = typeof info.description === "string" ? info.description.trim() : "";
      if (!title && !description) {
        return [
          {
            message: "serverInfo has neither a title nor a description",
            help: "Add `title` and `description` to serverInfo (MCP 2025-06-18+), e.g. { name: \"my-server\", version: \"1.0.0\", title: \"My Server\" }.",
          },
        ];
      }
      return [];
    },
  },
];

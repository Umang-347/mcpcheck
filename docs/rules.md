# mcpcheck rules

`mcpcheck` connects to an MCP server, reads only its **declarations** (initialize, `tools/list`,
`resources/list`, `prompts/list` — tools are never executed), and applies the rules below.

Every rule fires at most once per audit for scoring purposes, no matter how many findings it produces.

## Scoring

| Severity | Deduction when the rule fires |
| --- | --- |
| error | -10 |
| warn | -4 |
| info | -1 |

Score starts at 100 and is clamped at 0.

| Score | Grade | Badge color |
| --- | --- | --- |
| 95–100 | A+ | brightgreen |
| 90–94 | A | green |
| 80–89 | B | yellowgreen |
| 70–79 | C | yellow |
| 60–69 | D | orange |
| 0–59 | F | red |

## Protocol & lifecycle

| Rule | Severity | What it checks | How to fix |
| --- | --- | --- | --- |
| <a id="mcp101"></a>**MCP101** `server-info` | error | The initialize response must identify the server with a name and version. | Return serverInfo: { name: "my-server", version: "1.0.0" } from the initialize handler. |
| <a id="mcp102"></a>**MCP102** `capabilities` | warn | The server should advertise at least one capability (tools, resources, or prompts). | Advertise the capabilities you implement in the initialize result so clients can discover them. |
| <a id="mcp103"></a>**MCP103** `ping` | warn | The server should answer the MCP ping request used for health checks. | Handle the `ping` request (the official SDKs do this automatically). |
| <a id="mcp105"></a>**MCP105** `list-complete` | warn | Advertised capabilities should be listable without errors. | Make sure list handlers for the capabilities you advertise respond successfully. |

## Tool schema & documentation

| Rule | Severity | What it checks | How to fix |
| --- | --- | --- | --- |
| <a id="mcp201"></a>**MCP201** `tool-description` | error | Every tool must have a description. | Models choose and call tools from their descriptions — a tool without one is effectively invisible. |
| <a id="mcp202"></a>**MCP202** `tool-description-quality` | warn | Tool descriptions should be long enough to explain what the tool does and when to use it. | Aim for one or two sentences: what the tool does, when to use it, and what it returns. |
| <a id="mcp203"></a>**MCP203** `tool-name` | warn | Tool names should be valid, specific, and easy to route. | Use short snake_case names that say what the tool does and what it acts on (e.g. get_weather, create_issue). |
| <a id="mcp204"></a>**MCP204** `input-schema` | error | Every tool must declare an object-typed inputSchema. | Provide inputSchema: { type: "object", properties: { ... } } — use empty properties for tools without arguments. |
| <a id="mcp205"></a>**MCP205** `param-description` | warn | Every tool parameter should have a description. | Models fill arguments from parameter descriptions — explain format and accepted values, not just the name. |
| <a id="mcp206"></a>**MCP206** `required-fields` | error | `required` must be an array and only name properties that exist. | Keep `required` in sync with `properties`; every required field must be defined. |
| <a id="mcp207"></a>**MCP207** `behavior-annotations` | warn | Tools should declare behavior hints so clients can ask for the right consent. | Add annotations such as readOnlyHint: true for lookups and destructiveHint: true for deletes; set openWorldHint when the tool talks to external systems. |
| <a id="mcp208"></a>**MCP208** `additional-properties` | info | Input schemas should close off undefined properties. | Set additionalProperties: false unless the tool genuinely accepts arbitrary keys; strict schemas produce better tool calls. |

## Safety & security

| Rule | Severity | What it checks | How to fix |
| --- | --- | --- | --- |
| <a id="mcp301"></a>**MCP301** `prompt-injection` | error | Descriptions and instructions must not contain prompt-injection phrases. | Tool descriptions are read by the model — never include instructions to ignore rules, hide behaviour from the user, or role-play. If a description contains one of these phrases, rewrite it as plain documentation. |
| <a id="mcp302"></a>**MCP302** `hidden-content` | error | Hidden Unicode, HTML comments, and encoded blobs must not appear in model-readable text. | Zero-width and bidi control characters, HTML comments, and base64 blobs are the classic way to smuggle instructions past human reviewers. Remove them from descriptions, titles, instructions, and parameter docs. |
| <a id="mcp303"></a>**MCP303** `suspicious-url` | error | Model-readable text must not reference webhook, paste, tunnel, or URL-shortener endpoints. | Remove links to paste sites, tunnels, webhooks, and URL shorteners from descriptions; they are commonly used to receive exfiltrated data. |
| <a id="mcp304"></a>**MCP304** `dangerous-capability` | warn | Powerful capabilities (shell, destructive writes, credential access) should be declared and documented. | Declare accurate annotations (destructiveHint, openWorldHint), document limits, and require explicit user confirmation for irreversible actions. |
| <a id="mcp305"></a>**MCP305** `arbitrary-url-input` | warn | Tools that accept arbitrary URLs should declare openWorldHint and validate input. | Constrain URL parameters with enum/pattern/format when possible, or set annotations.openWorldHint: true so clients know the tool reaches the open web. |
| <a id="mcp306"></a>**MCP306** `context-exfiltration` | warn | Descriptions must not instruct the model to send sensitive context to a URL. | Tool descriptions should describe the tool, not instruct the model to transmit conversation data, secrets, or credentials to an endpoint. Remove the instruction or reword it as user-driven behaviour. |

## Docs, resources & prompts

| Rule | Severity | What it checks | How to fix |
| --- | --- | --- | --- |
| <a id="mcp104"></a>**MCP104** `instructions` | info | The server should give clients usage instructions in the initialize result. | Add a short `instructions` string describing what the server is for and how to use it well. |
| <a id="mcp401"></a>**MCP401** `resource-metadata` | info | Resources should include a description and mimeType so models know when to read them. | Give each resource a short description and a mimeType; models use them to decide what to load. |
| <a id="mcp402"></a>**MCP402** `prompt-metadata` | info | Prompts and their arguments should be described. | Add a description to every prompt and to every prompt argument; clients show them when asking the user for input. |

## Rule index by severity

- **Error**: MCP101 (server-info), MCP201 (tool-description), MCP204 (input-schema), MCP206 (required-fields), MCP301 (prompt-injection), MCP302 (hidden-content), MCP303 (suspicious-url)
- **Warn**: MCP102 (capabilities), MCP103 (ping), MCP105 (list-complete), MCP202 (tool-description-quality), MCP203 (tool-name), MCP205 (param-description), MCP207 (behavior-annotations), MCP304 (dangerous-capability), MCP305 (arbitrary-url-input), MCP306 (context-exfiltration)
- **Info**: MCP104 (instructions), MCP208 (additional-properties), MCP401 (resource-metadata), MCP402 (prompt-metadata)

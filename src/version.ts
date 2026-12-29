import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const pkg = require("../package.json") as { version?: string };

export const VERSION: string = pkg.version ?? "0.0.0";
export const NAME = "mcpcheck";
export const REPO_URL = "https://github.com/Umang-347/mcpcheck";

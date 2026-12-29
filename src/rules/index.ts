import type { Rule } from "../types.js";
import { docsRules } from "./docs.js";
import { protocolRules } from "./protocol.js";
import { safetyRules } from "./safety.js";
import { schemaRules } from "./schema.js";

export const RULES: Rule[] = [...protocolRules, ...schemaRules, ...safetyRules, ...docsRules];

export const RULES_BY_ID: ReadonlyMap<string, Rule> = new Map(RULES.map((rule) => [rule.id, rule]));

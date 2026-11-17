import { createChatModel, responseText } from "../shared/models.js";
export { defaultBayleafPlaytestModel, playtestSettings as modelSettings } from "../shared/models.js";
import { buildMoveInstructions, reflectionInstructions, reflectionFields } from "./prompts.js";
export * from "./prompts.js";


function replyError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

export function parseAgentReply(raw, kind, legalMoves = [], { planning = false } = {}) {
  let value;
  try { value = typeof raw === "string" ? JSON.parse(raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")) : raw; }
  catch { throw replyError("invalid_json", "Response is not valid JSON"); }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw replyError("expected_object", "Expected a JSON object");
  const fields = kind === "move" ? ["feeling", "reason", "moveId"] : reflectionFields;
  for (const key of fields) {
    if (!Object.hasOwn(value, key)) throw replyError("missing_field", `${key} is missing`);
    if (typeof value[key] !== "string") throw replyError("wrong_field_type", `${key} must be a string (received ${value[key] === null ? "null" : Array.isArray(value[key]) ? "array" : typeof value[key]})`);
    if (!value[key].trim()) throw replyError("blank_field", `${key} must not be blank`);
    const limit = kind === "move" ? 1200 : 4000;
    if (value[key].length > limit) throw replyError("field_too_long", `${key} exceeds ${limit} characters (received ${value[key].length})`);
  }
  if (kind === "move" && !legalMoves.some((move) => move.id === value.moveId)) throw replyError("illegal_move_id", "moveId is not in the supplied legalMoves");
  const reply = Object.fromEntries(fields.map((key) => [key, value[key].trim()]));
  if (kind === "move" && planning) {
    if (!Object.hasOwn(value, "plan")) throw replyError("missing_field", "plan is missing (use null to abandon planning)");
    if (value.plan === null) reply.plan = null;
    else {
      const plan = value.plan;
      if (!plan || typeof plan !== "object" || Array.isArray(plan)) throw replyError("wrong_field_type", "plan must be an object or null");
      for (const [key, limit] of Object.entries({ goal: 180, reconsiderIf: 200, horizon: 180 })) {
        if (typeof plan[key] !== "string" || !plan[key].trim() || plan[key].length > limit) throw replyError("invalid_plan", `plan.${key} must be nonblank text up to ${limit} characters`);
      }
      if (!Array.isArray(plan.steps) || plan.steps.length < 1 || plan.steps.length > 3 || plan.steps.some(s => typeof s !== "string" || !s.trim() || s.length > 160)) {
        throw replyError("invalid_plan", "plan.steps must contain 1–3 nonblank strings, each up to 160 characters");
      }
      reply.plan = { goal: plan.goal.trim(), steps: plan.steps.map(s => s.trim()), reconsiderIf: plan.reconsiderIf.trim(), horizon: plan.horizon.trim() };
    }
  }
  return reply;
}

export function createPlayerAgent(settings, { timeoutMs = 60_000, moveTokens = settings.outputTokenLimits?.move ?? 350,
  reflectionTokens = settings.outputTokenLimits?.reflection ?? 1200 } = {}) {
  // Each seat has a separate instance; only the runner supplies its own private history.
  const models = Object.fromEntries([["move", moveTokens], ["reflection", reflectionTokens]].map(([kind, maxTokens]) =>
    [kind, createChatModel(settings, { maxRetries: 0, maxTokens,
      timeout: timeoutMs })]));
  return {
    async respond(kind, input, { signal, correction }) {
      const response = await models[kind].invoke([
        { role: "system", content: kind === "move" ? buildMoveInstructions(input.agentOptions) : reflectionInstructions },
        { role: "user", content: JSON.stringify(input) },
        ...(correction ? [{ role: "user", content: `The previous response failed validation: ${correction}. Return a corrected JSON object.` }] : []),
      ], { signal });
      const raw = responseText(response.content);
      return { raw, usage: response.usage_metadata ?? null,
        finishReason: response.response_metadata?.finish_reason ?? null };
    },
  };
}

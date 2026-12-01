import dotenv from "dotenv";
import path from "node:path";
import { ChatOpenAI } from "@langchain/openai";
import { projectDir } from "./paths.js";

export const defaultBayleafPlaytestModel = "openrouter:moonshotai/kimi-k3.1-pro";
const geminiURL = "https://generativelanguage.googleapis.com/v1beta/openai/";

export function loadEnvironment() {
  dotenv.config({ path: [path.join(projectDir, ".env"), path.join(projectDir, "..", ".env")], quiet: true });
}

function settingsFor(role, env, overrides) {
  const playing = role === "playtest";
  let provider = overrides.provider || (playing && env.PLAYTEST_PROVIDER) || env.PROVIDER || (env.BAYLEAF_API_KEY?.trim() ? "bayleaf" : "gemini");
  if (!playing) provider = provider.toLowerCase();
  if (!["bayleaf", "gemini"].includes(provider)) throw new Error("Provider must be bayleaf or gemini");
  const keyName = provider === "bayleaf" ? "BAYLEAF_API_KEY" : "GEMINI_API_KEY";
  if (!env[keyName]?.trim()) throw new Error(`Set ${keyName} before ${playing ? "playtesting" : "generating or improving a game"}`);
  const model = overrides.model || (playing ? env.PLAYTEST_MODEL : provider === "bayleaf" ? env.MODEL : env.GEMINI_MODEL) ||
    (provider === "bayleaf" ? defaultBayleafPlaytestModel : playing ? "gemini-3.5-flash-lite" : "gemini-3.8-flash");
  const settings = { provider, model, apiKey: env[keyName], baseURL: (playing && env.PLAYTEST_BASE_URL) ||
    (provider === "bayleaf" ? env.BASE_URL || "https://api.bayleaf.dev/v1" : geminiURL) };
  if (playing) {
    const kimi = provider === "bayleaf" && model === defaultBayleafPlaytestModel;
    settings.reasoning = kimi ? { effort: "low" } : null;
    settings.outputTokenLimits = kimi ? { move: 8192, reflection: 8192 } : { move: 350, reflection: 1200 };
  }
  return settings;
}

export const generationSettings = (env = process.env, overrides = {}) => settingsFor("generation", env, overrides);
export const styleSettings = (env = process.env, overrides = {}) =>
  settingsFor("generation", env, { ...(env.STYLE_MODEL ? { model: env.STYLE_MODEL } : {}), ...overrides });
export const playtestSettings = (env = process.env, overrides = {}) => settingsFor("playtest", env, overrides);

export function createChatModel(settings, options = {}) {
  return new ChatOpenAI({ model: settings.model, apiKey: settings.apiKey,
    configuration: { baseURL: settings.baseURL },
    ...(settings.reasoning ? { modelKwargs: { reasoning: settings.reasoning } } : {}), ...options });
}

export const responseText = content => typeof content === "string" ? content
  : content.filter(part => part.type === "text").map(part => part.text).join("");

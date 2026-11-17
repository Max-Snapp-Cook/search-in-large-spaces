import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { generateGame } from "../src/generation/run.js";
import { generationSettings, playtestSettings } from "../src/shared/models.js";
import { createGenerationRequester } from "../src/shared/requests.js";
import { projectDir } from "../src/shared/paths.js";

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "refactor-test-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return root;
}

test("generation is reusable, preserves rules through repairs, and emits progress without a CLI", async t => {
  const root = await fixture(t), events = [], stages = [];
  const result = await generateGame({ idea: "test", outputRoot: root, onEvent: e => events.push(e),
    request: async ({ stage, messages }) => {
      stages.push(stage);
      if (stage !== "rules") assert.match(messages.at(-1).content, /# Refactor Game/);
      return { text: stage === "rules" ? "# Refactor Game\nRules" : stage === "code" ? "broken" : "fixed" };
    }, validate: async file => ({ ok: (await fs.readFile(file, "utf8")) === "fixed", stage: "playout", errors: ["broken"] }) });
  assert.deepEqual(stages, ["rules", "code", "repair"]);
  assert.equal(path.basename(result.outDir), "v001");
  assert.equal(await fs.readFile(path.join(result.outDir, "game.js"), "utf8"), "fixed");
  assert.equal(JSON.parse(await fs.readFile(path.join(result.outDir, "version.json"))).status, "validated");
  assert.ok(events.some(e => e.type === "rules_saved"));
  assert.equal(events.filter(e => e.type === "validation_finished").length, 2);
  assert.equal(events.at(-1).type, "workflow_finished");
});

test("reusing rules skips rules generation; cancellation during validation cannot publish", async t => {
  const root = await fixture(t), rulesFile = path.join(root, "rules.md"), controller = new AbortController();
  await fs.writeFile(rulesFile, "# Cancelled Game\nRules");
  const stages = [];
  await assert.rejects(generateGame({ rulesFile, outputRoot: root, signal: controller.signal,
    request: async ({ stage }) => { stages.push(stage); return "code"; },
    validate: async () => { controller.abort(new Error("cancelled")); return { ok: true, stage: "complete", errors: [] }; }
  }), /cancelled/);
  assert.deepEqual(stages, ["code"]);
  const dir = path.join(root, "cancelled-game", "versions", "v001");
  assert.equal(JSON.parse(await fs.readFile(path.join(dir, "version.json"))).status, "failed");
  await assert.rejects(fs.access(path.join(dir, "game.js")));
});

test("centralized provider settings retain distinct generation and playtest profiles", () => {
  const env = { BAYLEAF_API_KEY: "test", MODEL: "generation", PLAYTEST_MODEL: "player", BASE_URL: "https://generation.invalid", PLAYTEST_BASE_URL: "https://player.invalid" };
  const generation = generationSettings(env), playing = playtestSettings(env);
  assert.equal(generation.model, "generation"); assert.equal(generation.baseURL, env.BASE_URL);
  assert.equal(playing.model, "player"); assert.equal(playing.baseURL, env.PLAYTEST_BASE_URL);
  assert.equal(generation.reasoning, undefined);
  const kimi = playtestSettings({ BAYLEAF_API_KEY: "test" });
  assert.deepEqual(kimi.reasoning, { effort: "low" });
  assert.deepEqual(kimi.outputTokenLimits, { move: 8192, reflection: 8192 });
  assert.equal(generationSettings({ GEMINI_API_KEY: "test" }).model, "gemini-3.8-flash");
  assert.equal(playtestSettings({ GEMINI_API_KEY: "test" }).model, "gemini-3.5-flash-lite");
});

test("streaming requester accepts cancellation and forwards partial text without logging", async t => {
  const controller = new AbortController(), chunks = [], events = [];
  const server = http.createServer(async (req, res) => {
    for await (const chunk of req) { /* drain request */ }
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    res.write(`data: ${JSON.stringify({ id: "mock", object: "chat.completion.chunk", choices: [{ index: 0, delta: { content: "partial" }, finish_reason: null }] })}\n\n`);
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const request = createGenerationRequester({ model: "mock", apiKey: "test", baseURL: `http://127.0.0.1:${server.address().port}/v1` },
    { timeoutMs: 5000, signal: controller.signal, onEvent: e => events.push(e) });
  await assert.rejects(request({ stage: "code", messages: [{ role: "user", content: "test" }],
    onChunk: async text => { chunks.push(text); controller.abort(); } }), /interrupted/);
  assert.deepEqual(chunks, ["partial"]);
  assert.equal(events.at(-1).type, "request_failed");
});

test("source and benchmark modules can be imported without credentials, requests, or console output", async () => {
  const script = `import fs from 'node:fs/promises'; import path from 'node:path'; import {pathToFileURL} from 'node:url';
    globalThis.fetch=()=>{throw Error('Unexpected request during import');};
    async function walk(dir){for(const e of await fs.readdir(dir,{withFileTypes:true})){const f=path.join(dir,e.name); if(e.isDirectory())await walk(f);else if(e.name.endsWith('.js'))await import(pathToFileURL(path.resolve(f)));}}
    await walk('src'); await walk('tools');`;
  const result = await promisify(execFile)(process.execPath, ["--input-type=module", "-e", script], { cwd: projectDir,
    env: { ...process.env, BAYLEAF_API_KEY: "", GEMINI_API_KEY: "" }, timeout: 15_000 });
  assert.equal(result.stdout, ""); assert.equal(result.stderr, "");
});

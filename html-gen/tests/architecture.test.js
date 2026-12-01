import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { generateGame } from "../src/generation/run.js";
import { NOTES_MARKER } from "../src/generation/designNotes.js";
import { generationSettings, playtestSettings, styleSettings } from "../src/shared/models.js";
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
  assert.equal(styleSettings({ GEMINI_API_KEY: "test", STYLE_MODEL: "gemini-vision" }).model, "gemini-vision");
});

test("generation integrates clarify, design notes, style guides, and tutorial+agent validation", async t => {
  const root = await fixture(t);
  const stylesDir = path.join(root, "styles");
  await fs.mkdir(stylesDir);
  await fs.writeFile(path.join(stylesDir, "woodcut.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  const stages = [];
  const result = await generateGame({
    idea: "dice race",
    outputRoot: root,
    style: "woodcut",
    styleDir: stylesDir,
    clarify: async questions => {
      assert.equal(questions.length, 1);
      return [{ question: questions[0].question, answer: "2 players" }];
    },
    request: async ({ stage, messages }) => {
      stages.push(stage);
      const body = typeof messages.at(-1).content === "string" ? messages.at(-1).content : "";
      if (stage === "clarify") return '```json\n[{"question":"How many players?","options":["2","4"]}]\n```';
      if (stage === "rules") {
        assert.match(body, /- How many players\? 2 players/);
        return `# Woodcut Race\n\nRoll to move.\n\n${NOTES_MARKER}\n\n# Design notes: Woodcut Race\n`;
      }
      if (stage === "code") {
        assert.match(body, /Palette: #3b2f2f/);
        assert.doesNotMatch(body, /Design notes/);
        return "```js\ngameCode\n```";
      }
      return "gameCode";
    },
    styleRequest: async ({ stage }) => {
      stages.push(`vision:${stage}`);
      return "- Palette: #3b2f2f";
    },
    validate: async (file, opts) => {
      assert.equal(opts.requireAgents, true);
      assert.equal(opts.requireTutorial, true);
      return { ok: true, stage: "complete", errors: [], name: "Woodcut Race" };
    },
  });
  assert.deepEqual(stages, ["clarify", "rules", "vision:style", "code"]);
  assert.equal(await fs.readFile(path.join(result.outDir, "rules.md"), "utf8"), "# Woodcut Race\n\nRoll to move.\n");
  assert.match(await fs.readFile(path.join(result.outDir, "design-notes.md"), "utf8"), /# Design notes: Woodcut Race/);
  assert.match(await fs.readFile(path.join(result.outDir, "brief.md"), "utf8"), /Art style from: woodcut\.png/);
  assert.equal(await fs.readFile(path.join(result.outDir, "style.md"), "utf8"), "- Palette: #3b2f2f\n");
});

test("streaming requester continues partial replies across transient stream drops", async t => {
  let calls = 0, receivedPartial;
  const partialArrived = new Promise(resolve => { receivedPartial = resolve; });
  const events = [];
  const partialPrefix = "```javascript\n// " + "x".repeat(220) + "\nfunction step() {\n  return 42;";
  const server = http.createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    calls++;
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    if (calls === 1) {
      res.write(`data: ${JSON.stringify({ id: "m1", object: "chat.completion.chunk", choices: [{ index: 0, delta: { content: partialPrefix }, finish_reason: null }] })}\n\n`);
      await partialArrived;
      res.socket.destroy();
      return;
    }
    const parsed = JSON.parse(body);
    assert.ok(parsed.messages.some(m => m.role === "assistant" && m.content === partialPrefix));
    res.write(`data: ${JSON.stringify({ id: "m2", object: "chat.completion.chunk", choices: [{ index: 0, delta: { content: "\n}\n```" }, finish_reason: "stop" }] })}\n\n`);
    res.end("data: [DONE]\n\n");
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const request = createGenerationRequester(
    { model: "mock", apiKey: "test", baseURL: `http://127.0.0.1:${server.address().port}/v1` },
    { timeoutMs: 5000, streamRetries: 1, retryWaitMs: () => 10, onEvent: e => events.push(e) },
  );
  const res = await request({
    stage: "code",
    messages: [{ role: "user", content: "write code" }],
    onChunk: async () => receivedPartial(),
  });
  assert.equal(calls, 2);
  assert.equal(res.text, `${partialPrefix}\n}\n\`\`\``);
  assert.ok(events.some(e => e.type === "request_retrying" && e.keptChars === partialPrefix.length));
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

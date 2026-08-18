import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function createHarness() {
  const storage = {};
  let messageListener;
  const context = vm.createContext({
    console,
    URL,
    Date,
    Math,
    JSON,
    setTimeout,
    clearTimeout,
    chrome: {
      storage: {
        local: {
          async get(key) { return { [key]: storage[key] }; },
          async set(values) { Object.assign(storage, values); },
          async setAccessLevel() {}
        }
      },
      action: {
        async setBadgeBackgroundColor() {},
        async setBadgeTextColor() {},
        async setBadgeText() {},
        async setTitle() {}
      },
      tabs: { async create() {} },
      runtime: {
        getURL(file) { return `chrome-extension://test/${file}`; },
        onInstalled: { addListener() {} },
        onStartup: { addListener() {} },
        onMessage: { addListener(listener) { messageListener = listener; } }
      }
    }
  });
  context.globalThis = context;
  context.importScripts = (...files) => {
    files.forEach((file) => vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), context, { filename: file }));
  };
  vm.runInContext(fs.readFileSync(path.join(root, "background.js"), "utf8"), context, { filename: "background.js" });
  async function send(message, url = "https://chatgpt.com/") {
    return new Promise((resolve) => messageListener(message, { tab: { url } }, resolve));
  }
  return { storage, send };
}

test("background records activity and privacy-safe prompt metadata", async () => {
  const harness = createHarness();
  await harness.send({ type: "ACTIVITY_PULSE", platform: "chatgpt", seconds: 15 });
  await harness.send({
    type: "PROMPT_SUBMITTED",
    platform: "chatgpt",
    text: "Draft a launch brief for TokenTrail.",
    charCount: 36,
    wordCount: 6,
    estimatedTokens: 10
  });
  const response = await harness.send({ type: "GET_STATE" });
  assert.equal(response.ok, true);
  assert.equal(response.state.sessions.length, 1);
  assert.equal(response.state.sessions[0].activeSeconds, 15);
  assert.equal(response.state.sessions[0].promptCount, 1);
  assert.equal(response.state.prompts.length, 1);
  assert.equal(response.state.prompts[0].text, undefined);
  assert.equal(response.state.prompts[0].estimatedTokens, 10);
});

test("prompt text is explicit, local, and removable", async () => {
  const harness = createHarness();
  await harness.send({ type: "UPDATE_SETTINGS", settings: { savePromptText: true } });
  await harness.send({ type: "PROMPT_SUBMITTED", platform: "claude", text: "A locally stored prompt", charCount: 23, wordCount: 4, estimatedTokens: 6 });
  let response = await harness.send({ type: "GET_STATE" });
  assert.equal(response.state.prompts[0].text, "A locally stored prompt");
  await harness.send({ type: "UPDATE_SETTINGS", settings: { savePromptText: false } });
  response = await harness.send({ type: "GET_STATE" });
  assert.equal(response.state.prompts[0].text, undefined);
});

test("projects can be assigned and the latest session can be rated", async () => {
  const harness = createHarness();
  await harness.send({ type: "ACTIVITY_PULSE", platform: "gemini", seconds: 10 });
  const created = await harness.send({ type: "CREATE_PROJECT", name: "Rainflower", color: "#28d6b0" });
  await harness.send({ type: "SET_ACTIVE_PROJECT", platform: "gemini", projectId: created.project.id });
  await harness.send({ type: "RATE_LATEST_SESSION", platform: "gemini", useful: true, rating: 5 });
  const response = await harness.send({ type: "GET_STATE" });
  assert.equal(response.state.sessions[0].projectId, created.project.id);
  assert.equal(response.state.sessions[0].useful, true);
  assert.equal(response.state.sessions[0].rating, 5);
});

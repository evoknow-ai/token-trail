import test from "node:test";
import assert from "node:assert/strict";
import "../core.js";

const Core = globalThis.TokenTrailCore;

test("maps supported AI URLs to stable platform ids", () => {
  assert.equal(Core.platformFromUrl("https://chatgpt.com/c/123"), "chatgpt");
  assert.equal(Core.platformFromUrl("https://gemini.google.com/app/abc"), "gemini");
  assert.equal(Core.platformFromUrl("https://x.com/i/grok"), "grok");
  assert.equal(Core.platformFromUrl("https://example.com"), "");
});

test("estimates prompt tokens without storing an answer", () => {
  assert.equal(Core.estimateTokens(""), 0);
  assert.ok(Core.estimateTokens("Write a concise product brief for a local-first extension.") >= 10);
});

test("normalizes partial state with privacy defaults", () => {
  const state = Core.normalizeState({ settings: { trackingEnabled: false } });
  assert.equal(state.settings.trackingEnabled, false);
  assert.equal(state.settings.savePromptText, false);
  assert.deepEqual(state.sessions, []);
});

test("aggregates daily platform activity and computes ROI", () => {
  const now = Date.now();
  const key = Core.dateKey(now);
  const state = Core.normalizeState({
    daily: {
      [key]: {
        platforms: {
          chatgpt: { activeSeconds: 1800, promptCount: 8, promptChars: 4000, estimatedTokens: 1000, sessions: 2 }
        }
      }
    },
    sessions: [
      { id: "s1", platform: "chatgpt", startedAt: now, useful: true, activeSeconds: 900, promptCount: 4, estimatedTokens: 500 },
      { id: "s2", platform: "chatgpt", startedAt: now, useful: false, activeSeconds: 900, promptCount: 4, estimatedTokens: 500 }
    ]
  });
  const range = Core.rangeForDays(1, now);
  const result = Core.aggregate(state, range.from, range.to);
  assert.equal(result.totals.activeSeconds, 1800);
  assert.equal(result.usefulRate, 0.5);
  assert.equal(result.tokenRoi, 10);
  assert.equal(result.timeRoi, 2);
});

test("productive score ignores sessions that were not useful", () => {
  assert.equal(Core.productiveScore({ useful: false }), -1);
  assert.ok(Core.productiveScore({ useful: true, rating: 5, activeSeconds: 600, promptCount: 6, estimatedTokens: 700 }) > 0);
});

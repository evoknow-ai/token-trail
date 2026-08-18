(function () {
  "use strict";

  const Core = TokenTrailCore;
  const platform = Core.platformFromUrl(location.href);
  if (!platform) return;

  const PLATFORM_INPUTS = {
    chatgpt: ["#prompt-textarea", "textarea[data-id]", "form textarea", "div[contenteditable='true'][data-lexical-editor='true']"],
    claude: ["div[contenteditable='true'].ProseMirror", "fieldset div[contenteditable='true']", "div[contenteditable='true'][data-testid*='input']"],
    gemini: ["rich-textarea div[contenteditable='true']", ".ql-editor[contenteditable='true']", "div[contenteditable='true'][role='textbox']"],
    grok: ["textarea", "div[contenteditable='true'][role='textbox']"],
    perplexity: ["textarea", "div[contenteditable='true'][role='textbox']"],
    copilot: ["#userInput", "textarea", "div[contenteditable='true'][role='textbox']"],
    poe: ["textarea", "div[contenteditable='true'][role='textbox']"],
    deepseek: ["textarea", "div[contenteditable='true'][role='textbox']"],
    mistral: ["textarea", "div[contenteditable='true'][role='textbox']"]
  };

  const selectors = PLATFORM_INPUTS[platform] || ["textarea", "div[contenteditable='true'][role='textbox']"];
  let lastInteractionAt = Date.now();
  let lastPulseAt = Date.now();
  let lastCapture = { signature: "", at: 0 };
  let trackingEnabled = true;
  let idleThresholdMs = 120000;

  function signalInteraction() {
    lastInteractionAt = Date.now();
  }

  ["pointerdown", "keydown", "scroll", "touchstart"].forEach((eventName) => {
    addEventListener(eventName, signalInteraction, { capture: true, passive: true });
  });

  addEventListener("mousemove", () => {
    if (Date.now() - lastInteractionAt > 5000) signalInteraction();
  }, { passive: true });

  function pageIsActive() {
    return trackingEnabled && document.visibilityState === "visible" && document.hasFocus() && Date.now() - lastInteractionAt <= idleThresholdMs;
  }

  function sendPulse() {
    const now = Date.now();
    const elapsedSeconds = Math.max(1, Math.min(20, Math.round((now - lastPulseAt) / 1000)));
    lastPulseAt = now;
    if (!pageIsActive()) return;
    chrome.runtime.sendMessage({ type: "ACTIVITY_PULSE", platform, seconds: elapsedSeconds }).catch(() => undefined);
  }

  function isPromptInput(element) {
    if (!element || !(element instanceof Element)) return false;
    return selectors.some((selector) => element.matches(selector) || Boolean(element.closest(selector)));
  }

  function readInput(element) {
    const input = element && (selectors.find((selector) => element.matches && element.matches(selector)) ? element : element.closest && selectors.map((selector) => element.closest(selector)).find(Boolean));
    if (!input) return "";
    if (input instanceof HTMLTextAreaElement || input instanceof HTMLInputElement) return input.value || "";
    return input.innerText || input.textContent || "";
  }

  function findComposerInput(scope) {
    const root = scope && scope.querySelector ? scope : document;
    for (const selector of selectors) {
      const candidates = [...root.querySelectorAll(selector)];
      const visible = candidates.find((candidate) => {
        const rect = candidate.getBoundingClientRect();
        return rect.width > 20 && rect.height > 10;
      });
      if (visible) return visible;
    }
    if (root !== document) return findComposerInput(document);
    return null;
  }

  function capturePrompt(input) {
    const text = readInput(input).trim();
    if (!text || text.length > 20000) return;
    const now = Date.now();
    const signature = `${text.length}:${text.slice(0, 80)}:${text.slice(-40)}`;
    if (signature === lastCapture.signature && now - lastCapture.at < 2000) return;
    lastCapture = { signature, at: now };
    const wordCount = text.split(/\s+/).filter(Boolean).length;
    chrome.runtime.sendMessage({
      type: "PROMPT_SUBMITTED",
      platform,
      text,
      charCount: text.length,
      wordCount,
      estimatedTokens: Core.estimateTokens(text)
    }).catch(() => undefined);
  }

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
    if (!isPromptInput(event.target)) return;
    capturePrompt(event.target);
  }, true);

  document.addEventListener("submit", (event) => {
    const input = findComposerInput(event.target);
    if (input) capturePrompt(input);
  }, true);

  document.addEventListener("click", (event) => {
    const button = event.target && event.target.closest ? event.target.closest("button, [role='button']") : null;
    if (!button) return;
    const label = `${button.getAttribute("aria-label") || ""} ${button.getAttribute("data-testid") || ""} ${button.title || ""}`.toLowerCase();
    if (!/(send|submit|ask|message|prompt)/.test(label)) return;
    const input = findComposerInput(button.closest("form") || button.parentElement);
    if (input) capturePrompt(input);
  }, true);

  chrome.runtime.sendMessage({ type: "GET_CONTEXT" }).then((response) => {
    if (!response || !response.ok || !response.state) return;
    trackingEnabled = response.state.settings.trackingEnabled !== false;
    idleThresholdMs = Math.max(30000, Number(response.state.settings.idleThresholdSeconds || 120) * 1000);
  }).catch(() => undefined);

  document.addEventListener("visibilitychange", () => {
    lastPulseAt = Date.now();
    if (document.visibilityState === "visible") signalInteraction();
  });

  setInterval(sendPulse, 15000);
  setTimeout(sendPulse, 5000);
})();

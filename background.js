importScripts("core.js");

const Core = TokenTrailCore;
const STATE_KEY = "state";
const SESSION_GAP_MS = 3 * 60 * 1000;
const MAX_SESSIONS = 2000;
const MAX_PROMPTS = 2500;
let writeQueue = Promise.resolve();

async function readState() {
  const result = await chrome.storage.local.get(STATE_KEY);
  return Core.normalizeState(result[STATE_KEY]);
}

function mutateState(mutator) {
  const operation = writeQueue.then(async () => {
    const state = await readState();
    const result = await mutator(state);
    await chrome.storage.local.set({ [STATE_KEY]: state });
    return { state, result };
  });
  writeQueue = operation.catch(() => undefined);
  return operation;
}

function dayPlatform(state, timestamp, platform) {
  const key = Core.dateKey(timestamp);
  if (!state.daily[key]) state.daily[key] = { platforms: {} };
  if (!state.daily[key].platforms[platform]) {
    state.daily[key].platforms[platform] = Core.emptyPlatformMetric();
  }
  return state.daily[key].platforms[platform];
}

function latestSession(state, platform) {
  for (let index = state.sessions.length - 1; index >= 0; index -= 1) {
    if (state.sessions[index].platform === platform) return state.sessions[index];
  }
  return null;
}

function ensureSession(state, platform, now) {
  let session = latestSession(state, platform);
  if (!session || now - Number(session.lastActiveAt || session.startedAt) > SESSION_GAP_MS) {
    session = {
      id: Core.uid("session"),
      platform,
      projectId: state.settings.activeProjectId || "",
      startedAt: now,
      lastActiveAt: now,
      activeSeconds: 0,
      promptCount: 0,
      promptChars: 0,
      estimatedTokens: 0,
      useful: null,
      rating: 0,
      ratedAt: 0
    };
    state.sessions.push(session);
    dayPlatform(state, now, platform).sessions += 1;
    if (state.sessions.length > MAX_SESSIONS) state.sessions.splice(0, state.sessions.length - MAX_SESSIONS);
  }
  return session;
}

function trimDaily(state) {
  const cutoff = Core.addDays(Core.startOfDay(Date.now()), -730);
  Object.keys(state.daily).forEach((key) => {
    if (new Date(`${key}T00:00:00`).getTime() < cutoff) delete state.daily[key];
  });
}

async function updateBadge(state) {
  const today = state.daily[Core.dateKey(Date.now())];
  const prompts = Object.values((today && today.platforms) || {}).reduce(
    (sum, metric) => sum + (Number(metric.promptCount) || 0),
    0
  );
  await chrome.action.setBadgeBackgroundColor({ color: "#28d6b0" });
  if (chrome.action.setBadgeTextColor) {
    await chrome.action.setBadgeTextColor({ color: "#09221d" }).catch(() => undefined);
  }
  await chrome.action.setBadgeText({ text: prompts ? (prompts > 999 ? "999+" : String(prompts)) : "" });
  await chrome.action.setTitle({ title: prompts ? `TokenTrail · ${prompts} prompts today` : "TokenTrail" });
}

async function initialize(openDashboard) {
  if (chrome.storage.local.setAccessLevel) {
    await chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" }).catch(() => undefined);
  }
  const { state } = await mutateState((current) => {
    trimDaily(current);
    return current;
  });
  await updateBadge(state);
  if (openDashboard) await chrome.tabs.create({ url: chrome.runtime.getURL("dashboard.html?welcome=1") });
}

chrome.runtime.onInstalled.addListener((details) => {
  initialize(details.reason === "install").catch(console.error);
});

chrome.runtime.onStartup.addListener(() => {
  initialize(false).catch(console.error);
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message || {}, sender)
    .then((result) => sendResponse({ ok: true, ...result }))
    .catch((error) => sendResponse({ ok: false, error: error.message || "Unknown error" }));
  return true;
});

async function handleMessage(message, sender) {
  if (message.type === "GET_STATE") {
    return { state: await readState() };
  }

  if (message.type === "ACTIVITY_PULSE") {
    const platform = String(message.platform || "");
    if (!Core.PLATFORM_DEFINITIONS[platform]) return {};
    const now = Date.now();
    const seconds = Math.max(0, Math.min(20, Number(message.seconds) || 0));
    if (!seconds) return {};
    const { state } = await mutateState((current) => {
      if (!current.settings.trackingEnabled) return;
      const session = ensureSession(current, platform, now);
      session.activeSeconds += seconds;
      session.lastActiveAt = now;
      const metric = dayPlatform(current, now, platform);
      metric.activeSeconds += seconds;
    });
    return { tracked: state.settings.trackingEnabled };
  }

  if (message.type === "PROMPT_SUBMITTED") {
    const platform = String(message.platform || "");
    if (!Core.PLATFORM_DEFINITIONS[platform]) return {};
    const now = Date.now();
    const text = String(message.text || "").trim().slice(0, 20000);
    const charCount = Math.max(0, Math.min(20000, Number(message.charCount) || text.length));
    if (!charCount) return {};
    const wordCount = Math.max(0, Number(message.wordCount) || text.split(/\s+/).filter(Boolean).length);
    const estimatedTokens = Math.max(1, Number(message.estimatedTokens) || Core.estimateTokens(text));
    const { state, result } = await mutateState((current) => {
      if (!current.settings.trackingEnabled || !current.settings.promptTrackingEnabled) return { ignored: true };
      const duplicate = [...current.prompts].reverse().find((prompt) => prompt.platform === platform);
      if (duplicate && now - duplicate.createdAt < 1800 && duplicate.charCount === charCount) return { duplicate: true };

      const session = ensureSession(current, platform, now);
      session.lastActiveAt = now;
      session.promptCount += 1;
      session.promptChars += charCount;
      session.estimatedTokens += estimatedTokens;

      const prompt = {
        id: Core.uid("prompt"),
        sessionId: session.id,
        platform,
        projectId: session.projectId || "",
        createdAt: now,
        charCount,
        wordCount,
        estimatedTokens
      };
      if (current.settings.savePromptText && text) {
        prompt.text = text.slice(0, 3000);
        if (text.length > 3000) prompt.textTruncated = true;
      }
      current.prompts.push(prompt);
      if (current.prompts.length > MAX_PROMPTS) current.prompts.splice(0, current.prompts.length - MAX_PROMPTS);

      const metric = dayPlatform(current, now, platform);
      metric.promptCount += 1;
      metric.promptChars += charCount;
      metric.estimatedTokens += estimatedTokens;
      return { promptId: prompt.id };
    });
    await updateBadge(state);
    return result || {};
  }

  if (message.type === "SET_ACTIVE_PROJECT") {
    const platform = String(message.platform || "");
    const projectId = String(message.projectId || "");
    const { state } = await mutateState((current) => {
      if (projectId && !Core.projectFor(current, projectId)) throw new Error("Project not found");
      current.settings.activeProjectId = projectId;
      if (platform) {
        const session = latestSession(current, platform);
        if (session && Date.now() - session.lastActiveAt <= SESSION_GAP_MS) {
          session.projectId = projectId;
          current.prompts.forEach((prompt) => {
            if (prompt.sessionId === session.id) prompt.projectId = projectId;
          });
        }
      }
    });
    return { state };
  }

  if (message.type === "CREATE_PROJECT") {
    const name = String(message.name || "").trim().slice(0, 60);
    if (!name) throw new Error("Project name is required");
    const { state, result } = await mutateState((current) => {
      const project = {
        id: Core.uid("project"),
        name,
        color: String(message.color || "#7c5cff"),
        createdAt: Date.now()
      };
      current.projects.push(project);
      return { project };
    });
    return { state, ...result };
  }

  if (message.type === "UPDATE_PROJECT") {
    const { state } = await mutateState((current) => {
      const project = Core.projectFor(current, String(message.projectId || ""));
      if (!project) throw new Error("Project not found");
      if (message.name != null) project.name = String(message.name).trim().slice(0, 60) || project.name;
      if (message.color != null) project.color = String(message.color);
    });
    return { state };
  }

  if (message.type === "DELETE_PROJECT") {
    const projectId = String(message.projectId || "");
    const { state } = await mutateState((current) => {
      current.projects = current.projects.filter((project) => project.id !== projectId);
      current.sessions.forEach((session) => {
        if (session.projectId === projectId) session.projectId = "";
      });
      current.prompts.forEach((prompt) => {
        if (prompt.projectId === projectId) prompt.projectId = "";
      });
      if (current.settings.activeProjectId === projectId) current.settings.activeProjectId = "";
    });
    return { state };
  }

  if (message.type === "RATE_SESSION" || message.type === "RATE_LATEST_SESSION") {
    const { state, result } = await mutateState((current) => {
      let session = null;
      if (message.type === "RATE_SESSION") {
        session = current.sessions.find((item) => item.id === message.sessionId);
      } else {
        session = latestSession(current, String(message.platform || ""));
      }
      if (!session) throw new Error("No session to rate yet");
      session.useful = Boolean(message.useful);
      session.rating = Math.max(1, Math.min(5, Number(message.rating) || (session.useful ? 4 : 2)));
      session.ratedAt = Date.now();
      return { sessionId: session.id };
    });
    return { state, ...result };
  }

  if (message.type === "UPDATE_SETTINGS") {
    const allowed = ["savePromptText", "trackingEnabled", "promptTrackingEnabled", "idleThresholdSeconds", "firstDayOfWeek"];
    const { state } = await mutateState((current) => {
      Object.entries(message.settings || {}).forEach(([key, value]) => {
        if (allowed.includes(key)) current.settings[key] = value;
      });
      current.settings.idleThresholdSeconds = Math.max(30, Math.min(900, Number(current.settings.idleThresholdSeconds) || 120));
      if (!current.settings.savePromptText) {
        current.prompts.forEach((prompt) => {
          delete prompt.text;
          delete prompt.textTruncated;
        });
      }
    });
    return { state };
  }

  if (message.type === "CLEAR_USAGE") {
    const { state } = await mutateState((current) => {
      current.sessions = [];
      current.prompts = [];
      current.daily = {};
    });
    await updateBadge(state);
    return { state };
  }

  if (message.type === "OPEN_DASHBOARD") {
    await chrome.tabs.create({ url: chrome.runtime.getURL("dashboard.html") });
    return {};
  }

  if (message.type === "GET_CONTEXT") {
    const tabUrl = sender.tab && sender.tab.url ? sender.tab.url : "";
    return { platform: Core.platformFromUrl(tabUrl), state: await readState() };
  }

  throw new Error("Unsupported message");
}

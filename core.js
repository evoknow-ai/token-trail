(function (root) {
  "use strict";

  const PLATFORM_DEFINITIONS = {
    chatgpt: { name: "ChatGPT", color: "#10a37f", short: "CG" },
    claude: { name: "Claude", color: "#d97757", short: "CL" },
    gemini: { name: "Gemini", color: "#4f7df3", short: "GE" },
    grok: { name: "Grok", color: "#15181c", short: "GR" },
    perplexity: { name: "Perplexity", color: "#1f9ea5", short: "PX" },
    copilot: { name: "Copilot", color: "#7257d5", short: "CO" },
    poe: { name: "Poe", color: "#5d5fef", short: "PO" },
    deepseek: { name: "DeepSeek", color: "#4d6bfe", short: "DS" },
    mistral: { name: "Mistral", color: "#f2a73b", short: "MI" }
  };

  const DEFAULT_SETTINGS = {
    savePromptText: false,
    trackingEnabled: true,
    promptTrackingEnabled: true,
    idleThresholdSeconds: 120,
    activeProjectId: "",
    firstDayOfWeek: 0
  };

  const DEFAULT_STATE = {
    schemaVersion: 1,
    installedAt: 0,
    settings: DEFAULT_SETTINGS,
    projects: [],
    sessions: [],
    prompts: [],
    daily: {}
  };

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function normalizeState(input) {
    const source = input && typeof input === "object" ? input : {};
    return {
      ...clone(DEFAULT_STATE),
      ...source,
      schemaVersion: 1,
      installedAt: Number(source.installedAt) || Date.now(),
      settings: { ...DEFAULT_SETTINGS, ...(source.settings || {}) },
      projects: Array.isArray(source.projects) ? source.projects : [],
      sessions: Array.isArray(source.sessions) ? source.sessions : [],
      prompts: Array.isArray(source.prompts) ? source.prompts : [],
      daily: source.daily && typeof source.daily === "object" ? source.daily : {}
    };
  }

  function platformFromUrl(url) {
    try {
      const parsed = new URL(url);
      const host = parsed.hostname.replace(/^www\./, "");
      if (host === "chatgpt.com" || host === "chat.openai.com") return "chatgpt";
      if (host === "claude.ai") return "claude";
      if (host === "gemini.google.com") return "gemini";
      if (host === "grok.com" || (host === "x.com" && parsed.pathname.startsWith("/i/grok"))) return "grok";
      if (host === "perplexity.ai") return "perplexity";
      if (host === "copilot.microsoft.com") return "copilot";
      if (host === "poe.com") return "poe";
      if (host === "chat.deepseek.com") return "deepseek";
      if (host === "chat.mistral.ai") return "mistral";
    } catch (_) {
      return "";
    }
    return "";
  }

  function dateKey(timestamp) {
    const date = new Date(timestamp);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function startOfDay(timestamp) {
    const date = new Date(timestamp);
    date.setHours(0, 0, 0, 0);
    return date.getTime();
  }

  function addDays(timestamp, amount) {
    const date = new Date(timestamp);
    date.setDate(date.getDate() + amount);
    return date.getTime();
  }

  function rangeForDays(days, now) {
    const end = (now || Date.now()) + 1;
    return { from: addDays(startOfDay(now || Date.now()), -(days - 1)), to: end };
  }

  function estimateTokens(text) {
    const normalized = String(text || "").trim();
    if (!normalized) return 0;
    const words = normalized.split(/\s+/).filter(Boolean).length;
    return Math.max(1, Math.round(Math.max(normalized.length / 4, words * 1.3)));
  }

  function emptyPlatformMetric() {
    return { activeSeconds: 0, promptCount: 0, promptChars: 0, estimatedTokens: 0, sessions: 0 };
  }

  function aggregate(stateInput, from, to) {
    const state = normalizeState(stateInput);
    const totals = emptyPlatformMetric();
    const platforms = {};
    const days = {};
    Object.entries(state.daily).forEach(([key, daily]) => {
      const timestamp = new Date(`${key}T00:00:00`).getTime();
      if ((from && timestamp < startOfDay(from)) || (to && timestamp >= to)) return;
      const dayMetric = emptyPlatformMetric();
      Object.entries((daily && daily.platforms) || {}).forEach(([platform, metric]) => {
        const target = platforms[platform] || (platforms[platform] = emptyPlatformMetric());
        ["activeSeconds", "promptCount", "promptChars", "estimatedTokens", "sessions"].forEach((field) => {
          const value = Number(metric[field]) || 0;
          target[field] += value;
          totals[field] += value;
          dayMetric[field] += value;
        });
      });
      days[key] = dayMetric;
    });

    const sessions = state.sessions.filter((session) => {
      const started = Number(session.startedAt) || 0;
      return (!from || started >= from) && (!to || started < to);
    });
    const rated = sessions.filter((session) => typeof session.useful === "boolean");
    const useful = rated.filter((session) => session.useful);
    const usefulCount = useful.length;
    const tokenRoi = totals.estimatedTokens > 0 ? (usefulCount * 10000) / totals.estimatedTokens : 0;
    const minutesPerUseful = usefulCount ? totals.activeSeconds / 60 / usefulCount : 0;
    const timeRoi = totals.activeSeconds > 0 ? usefulCount / (totals.activeSeconds / 3600) : 0;

    return {
      totals,
      platforms,
      days,
      sessions,
      ratedCount: rated.length,
      usefulCount,
      usefulRate: rated.length ? usefulCount / rated.length : 0,
      tokenRoi,
      timeRoi,
      minutesPerUseful
    };
  }

  function productiveScore(session) {
    if (!session || session.useful !== true) return -1;
    const rating = Number(session.rating) || 3;
    const minutes = Math.max(1, (Number(session.activeSeconds) || 0) / 60);
    const prompts = Number(session.promptCount) || 0;
    const tokens = Number(session.estimatedTokens) || 0;
    return rating * 20 + Math.min(20, prompts * 2) + Math.min(15, tokens / 200) - Math.min(15, minutes / 6);
  }

  function formatDuration(seconds, compact) {
    const value = Math.max(0, Math.round(Number(seconds) || 0));
    const hours = Math.floor(value / 3600);
    const minutes = Math.floor((value % 3600) / 60);
    if (hours) return compact ? `${hours}h ${minutes}m` : `${hours} hr ${minutes} min`;
    if (minutes) return compact ? `${minutes}m` : `${minutes} min`;
    return compact ? `${value}s` : `${value} sec`;
  }

  function formatNumber(value) {
    const number = Number(value) || 0;
    if (number >= 1000000) return `${(number / 1000000).toFixed(number >= 10000000 ? 0 : 1)}M`;
    if (number >= 1000) return `${(number / 1000).toFixed(number >= 10000 ? 0 : 1)}K`;
    return Math.round(number).toLocaleString();
  }

  function uid(prefix) {
    const random = Math.random().toString(36).slice(2, 9);
    return `${prefix}_${Date.now().toString(36)}_${random}`;
  }

  function projectFor(state, id) {
    return (state.projects || []).find((project) => project.id === id) || null;
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  root.TokenTrailCore = {
    PLATFORM_DEFINITIONS,
    DEFAULT_SETTINGS,
    DEFAULT_STATE,
    normalizeState,
    platformFromUrl,
    dateKey,
    startOfDay,
    addDays,
    rangeForDays,
    estimateTokens,
    emptyPlatformMetric,
    aggregate,
    productiveScore,
    formatDuration,
    formatNumber,
    uid,
    projectFor,
    escapeHtml
  };
})(typeof globalThis !== "undefined" ? globalThis : this);

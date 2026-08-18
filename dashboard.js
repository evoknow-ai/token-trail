(async function () {
  "use strict";

  const Core = TokenTrailCore;
  const pageMeta = {
    overview: ["Overview", "See where your AI time and thinking are going."],
    sessions: ["Sessions", "Review focused blocks of AI work and rate their outcomes."],
    prompts: ["Prompts", "Inspect prompt metadata without collecting AI answers."],
    projects: ["Projects", "Connect AI activity to the work that matters."],
    settings: ["Settings", "Control tracking, local data, and exports."],
    privacy: ["Privacy", "Clear boundaries, plain language, no surprises."],
    credits: ["Credits", "The idea and people behind TokenTrail."]
  };

  const elements = {
    navigation: document.querySelector("#navigation"),
    pageTitle: document.querySelector("#page-title"),
    pageSubtitle: document.querySelector("#page-subtitle"),
    rangeSelect: document.querySelector("#range-select"),
    shareReport: document.querySelector("#share-report"),
    welcomeBanner: document.querySelector("#welcome-banner"),
    dismissWelcome: document.querySelector("#dismiss-welcome"),
    toast: document.querySelector("#toast")
  };

  let state = Core.normalizeState();
  let currentPage = "overview";

  function safeColor(value, fallback) {
    return /^#[0-9a-f]{6}$/i.test(String(value || "")) ? value : (fallback || "#8068ff");
  }

  function toast(message) {
    elements.toast.textContent = message;
    elements.toast.classList.add("show");
    clearTimeout(toast.timeout);
    toast.timeout = setTimeout(() => elements.toast.classList.remove("show"), 1900);
  }

  async function send(message) {
    const response = await chrome.runtime.sendMessage(message);
    if (!response || !response.ok) throw new Error((response && response.error) || "TokenTrail could not complete that action");
    if (response.state) state = Core.normalizeState(response.state);
    return response;
  }

  function selectedRange() {
    const value = elements.rangeSelect.value;
    if (value === "all") return { from: 0, to: Date.now() + 1, days: "all" };
    const days = Number(value) || 7;
    return { ...Core.rangeForDays(days), days };
  }

  function activeStats() {
    const range = selectedRange();
    return { range, stats: Core.aggregate(state, range.from, range.to) };
  }

  function formatDate(timestamp, includeTime) {
    const options = includeTime
      ? { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }
      : { month: "short", day: "numeric" };
    return new Date(timestamp).toLocaleString(undefined, options);
  }

  function platformMarkup(id) {
    const definition = Core.PLATFORM_DEFINITIONS[id] || { name: id, color: "#8068ff", short: "AI" };
    return `<span class="table-platform"><i class="platform-icon" style="background:${safeColor(definition.color)}">${Core.escapeHtml(definition.short)}</i>${Core.escapeHtml(definition.name)}</span>`;
  }

  function projectMarkup(projectId) {
    const project = Core.projectFor(state, projectId);
    if (!project) return '<span class="muted-cell">Unassigned</span>';
    return `<span class="project-pill"><i style="background:${safeColor(project.color)}"></i>${Core.escapeHtml(project.name)}</span>`;
  }

  function comparisonDetail(current, previous) {
    if (!previous && !current) return "No activity yet";
    if (!previous) return "Your first measured period";
    const percent = Math.round((current - previous) / previous * 100);
    if (!percent) return "About the same as the prior period";
    return `${percent > 0 ? "+" : ""}${percent}% from the prior period`;
  }

  function priorStats(range) {
    if (range.days === "all") return null;
    const duration = range.to - range.from;
    return Core.aggregate(state, range.from - duration, range.from);
  }

  function renderOverview() {
    const { range, stats } = activeStats();
    const prior = priorStats(range);
    document.querySelector("#metric-time").textContent = Core.formatDuration(stats.totals.activeSeconds, true);
    document.querySelector("#metric-tokens").textContent = Core.formatNumber(stats.totals.estimatedTokens);
    document.querySelector("#metric-prompts").textContent = Core.formatNumber(stats.totals.promptCount);
    document.querySelector("#metric-time-detail").textContent = prior ? comparisonDetail(stats.totals.activeSeconds, prior.totals.activeSeconds) : "All measured activity";
    document.querySelector("#metric-token-detail").textContent = prior ? comparisonDetail(stats.totals.estimatedTokens, prior.totals.estimatedTokens) : "Prompt-side estimate";
    document.querySelector("#metric-prompt-detail").textContent = `${Object.keys(stats.platforms).length || 0} active platform${Object.keys(stats.platforms).length === 1 ? "" : "s"}`;

    const roiElement = document.querySelector("#metric-roi");
    const roiDetail = document.querySelector("#metric-roi-detail");
    if (stats.ratedCount) {
      roiElement.textContent = stats.tokenRoi.toFixed(stats.tokenRoi >= 10 ? 0 : 1);
      roiDetail.textContent = `Useful outcomes per 10K prompt tokens`;
    } else {
      roiElement.textContent = "Not rated";
      roiDetail.textContent = "Rate a session to begin";
    }

    const usefulPercent = Math.round(stats.usefulRate * 100);
    document.querySelector("#useful-rate").textContent = `${usefulPercent}%`;
    document.querySelector("#roi-gauge").style.setProperty("--value", `${usefulPercent * 3.6}deg`);
    document.querySelector("#rated-sessions").textContent = Core.formatNumber(stats.ratedCount);
    document.querySelector("#useful-sessions").textContent = Core.formatNumber(stats.usefulCount);
    document.querySelector("#time-roi").textContent = `${stats.timeRoi.toFixed(stats.timeRoi >= 10 ? 0 : 1)}/hr`;

    renderActivityChart(range);
    renderPlatformList(stats);
    renderProductiveSessions(stats.sessions);
  }

  function chartRange(range) {
    if (range.days !== "all") return range;
    const days = Math.min(30, Math.max(7, Math.ceil((Date.now() - (state.installedAt || Date.now())) / 86400000) + 1));
    return { ...Core.rangeForDays(days), days };
  }

  function renderActivityChart(rangeInput) {
    const range = chartRange(rangeInput);
    const chart = document.querySelector("#activity-chart");
    const count = Number(range.days) || 7;
    chart.style.setProperty("--day-count", count);
    const dayRecords = [];
    const platformTotals = {};
    for (let index = 0; index < count; index += 1) {
      const timestamp = Core.addDays(range.from, index);
      const key = Core.dateKey(timestamp);
      const platforms = ((state.daily[key] || {}).platforms) || {};
      const total = Object.values(platforms).reduce((sum, metric) => sum + (Number(metric.activeSeconds) || 0), 0);
      Object.entries(platforms).forEach(([id, metric]) => { platformTotals[id] = (platformTotals[id] || 0) + (Number(metric.activeSeconds) || 0); });
      dayRecords.push({ timestamp, key, platforms, total });
    }
    const maxTotal = Math.max(1, ...dayRecords.map((day) => day.total));
    const platformIds = Object.entries(platformTotals).sort((a, b) => b[1] - a[1]).map(([id]) => id);
    const showSparseLabels = count > 14;
    chart.innerHTML = dayRecords.map((day, index) => {
      const segments = platformIds.map((id) => {
        const seconds = Number((day.platforms[id] || {}).activeSeconds) || 0;
        if (!seconds) return "";
        const definition = Core.PLATFORM_DEFINITIONS[id] || { color: "#8068ff" };
        return `<span class="chart-segment" style="height:${Math.max(2, seconds / maxTotal * 198)}px;background:${safeColor(definition.color)}"></span>`;
      }).join("");
      const showLabel = !showSparseLabels || index % Math.ceil(count / 10) === 0 || index === count - 1;
      return `<div class="chart-day"><div class="chart-tooltip">${formatDate(day.timestamp, false)} · ${Core.formatDuration(day.total, true)}</div><div class="chart-stack">${segments}</div>${showLabel ? `<span class="chart-label">${new Date(day.timestamp).toLocaleDateString(undefined, { month: count > 7 ? "numeric" : undefined, day: count > 7 ? "numeric" : undefined, weekday: count <= 7 ? "short" : undefined })}</span>` : ""}</div>`;
    }).join("");

    document.querySelector("#chart-legend").innerHTML = platformIds.slice(0, 5).map((id) => {
      const definition = Core.PLATFORM_DEFINITIONS[id] || { name: id, color: "#8068ff" };
      return `<span class="legend-item"><i class="legend-dot" style="background:${safeColor(definition.color)}"></i>${Core.escapeHtml(definition.name)}</span>`;
    }).join("");
  }

  function renderPlatformList(stats) {
    const container = document.querySelector("#platform-list");
    const rows = Object.entries(stats.platforms).sort((a, b) => b[1].activeSeconds - a[1].activeSeconds);
    const max = Math.max(1, ...rows.map(([, metric]) => metric.activeSeconds));
    container.innerHTML = rows.length ? rows.slice(0, 6).map(([id, metric]) => {
      const definition = Core.PLATFORM_DEFINITIONS[id] || { name: id, color: "#8068ff", short: "AI" };
      return `<div class="platform-row">
        <div class="platform-name"><i class="platform-icon" style="background:${safeColor(definition.color)}">${Core.escapeHtml(definition.short)}</i>${Core.escapeHtml(definition.name)}</div>
        <div class="platform-bar"><span style="width:${Math.max(2, metric.activeSeconds / max * 100)}%;background:${safeColor(definition.color)}"></span></div>
        <div class="platform-value">${Core.formatDuration(metric.activeSeconds, true)}</div>
      </div>`;
    }).join("") : '<div class="empty-state">Your platform mix will appear after you use a supported AI tool.</div>';
  }

  function renderProductiveSessions(sessions) {
    const container = document.querySelector("#productive-sessions");
    const productive = sessions.filter((session) => session.useful === true).sort((a, b) => Core.productiveScore(b) - Core.productiveScore(a)).slice(0, 5);
    container.innerHTML = productive.length ? productive.map((session) => {
      const definition = Core.PLATFORM_DEFINITIONS[session.platform] || { name: session.platform };
      const project = Core.projectFor(state, session.projectId);
      return `<div class="productive-row">
        <div class="productive-main"><strong>${Core.escapeHtml(project ? project.name : definition.name)}</strong><span>${formatDate(session.startedAt, true)}</span></div>
        <div>${Core.escapeHtml(definition.name)} · ${session.promptCount || 0} prompts</div>
        <div>${Core.formatDuration(session.activeSeconds, true)}</div>
        <span class="outcome-pill">Useful</span>
      </div>`;
    }).join("") : '<div class="empty-state">Mark a session as useful to build your productivity ranking.</div>';
  }

  function populateFilters() {
    const platformOptions = Object.entries(Core.PLATFORM_DEFINITIONS).map(([id, item]) => `<option value="${id}">${Core.escapeHtml(item.name)}</option>`).join("");
    [document.querySelector("#session-platform-filter"), document.querySelector("#prompt-platform-filter")].forEach((select) => {
      const current = select.value;
      select.innerHTML = '<option value="">All platforms</option>' + platformOptions;
      select.value = current;
    });
    const projectSelect = document.querySelector("#session-project-filter");
    const projectValue = projectSelect.value;
    projectSelect.innerHTML = '<option value="">All projects</option>' + state.projects.map((project) => `<option value="${Core.escapeHtml(project.id)}">${Core.escapeHtml(project.name)}</option>`).join("");
    projectSelect.value = projectValue;
  }

  function renderSessions() {
    populateFilters();
    const { range } = activeStats();
    const platformFilter = document.querySelector("#session-platform-filter").value;
    const projectFilter = document.querySelector("#session-project-filter").value;
    const sessions = [...state.sessions].filter((session) => {
      return session.startedAt >= range.from && session.startedAt < range.to && (!platformFilter || session.platform === platformFilter) && (!projectFilter || session.projectId === projectFilter);
    }).sort((a, b) => b.startedAt - a.startedAt);

    document.querySelector("#sessions-table").innerHTML = sessions.length ? sessions.map((session) => {
      const outcome = session.useful === true ? "yes" : session.useful === false ? "no" : "";
      return `<tr>
        <td>${formatDate(session.startedAt, true)}</td>
        <td>${platformMarkup(session.platform)}</td>
        <td>${projectMarkup(session.projectId)}</td>
        <td>${Core.formatDuration(session.activeSeconds, true)}</td>
        <td>${Core.formatNumber(session.promptCount)}</td>
        <td>${Core.formatNumber(session.estimatedTokens)}</td>
        <td><select class="outcome-select" data-session-id="${Core.escapeHtml(session.id)}"><option value="" ${outcome === "" ? "selected" : ""}>Unrated</option><option value="yes" ${outcome === "yes" ? "selected" : ""}>Useful</option><option value="no" ${outcome === "no" ? "selected" : ""}>Not useful</option></select></td>
      </tr>`;
    }).join("") : '<tr class="table-empty"><td colspan="7">No sessions match this view yet.</td></tr>';
  }

  function renderPrompts() {
    populateFilters();
    const { range } = activeStats();
    const platformFilter = document.querySelector("#prompt-platform-filter").value;
    const search = document.querySelector("#prompt-search").value.trim().toLowerCase();
    const prompts = [...state.prompts].filter((prompt) => {
      const inRange = prompt.createdAt >= range.from && prompt.createdAt < range.to;
      const platformMatch = !platformFilter || prompt.platform === platformFilter;
      const textMatch = !search || String(prompt.text || "").toLowerCase().includes(search);
      return inRange && platformMatch && textMatch;
    }).sort((a, b) => b.createdAt - a.createdAt);
    const badge = document.querySelector("#prompt-privacy-badge");
    badge.textContent = state.settings.savePromptText ? "Local prompt text is on" : "Text storage is off";
    badge.classList.toggle("on", state.settings.savePromptText);
    document.querySelector("#prompt-search").placeholder = state.settings.savePromptText ? "Search saved prompt text" : "Enable prompt text to search";

    document.querySelector("#prompts-table").innerHTML = prompts.length ? prompts.map((prompt) => `<tr>
      <td>${formatDate(prompt.createdAt, true)}</td>
      <td>${platformMarkup(prompt.platform)}</td>
      <td>${projectMarkup(prompt.projectId)}</td>
      <td>${Core.formatNumber(prompt.charCount)} chars</td>
      <td>${Core.formatNumber(prompt.estimatedTokens)}</td>
      <td><div class="prompt-preview">${prompt.text ? Core.escapeHtml(prompt.text) : '<span class="muted-cell">Text not stored</span>'}</div></td>
    </tr>`).join("") : '<tr class="table-empty"><td colspan="6">No prompts match this view yet.</td></tr>';
  }

  function projectMetrics(projectId) {
    const { range } = activeStats();
    const sessions = state.sessions.filter((session) => session.projectId === projectId && session.startedAt >= range.from && session.startedAt < range.to);
    return sessions.reduce((result, session) => {
      result.time += Number(session.activeSeconds) || 0;
      result.prompts += Number(session.promptCount) || 0;
      result.tokens += Number(session.estimatedTokens) || 0;
      if (typeof session.useful === "boolean") {
        result.rated += 1;
        if (session.useful) result.useful += 1;
      }
      return result;
    }, { time: 0, prompts: 0, tokens: 0, rated: 0, useful: 0 });
  }

  function renderProjects() {
    const container = document.querySelector("#project-grid");
    container.innerHTML = state.projects.length ? state.projects.map((project) => {
      const metrics = projectMetrics(project.id);
      const usefulRate = metrics.rated ? Math.round(metrics.useful / metrics.rated * 100) : 0;
      return `<article class="project-card" style="--project-color:${safeColor(project.color)}">
        <div class="project-head"><i class="project-dot"></i><strong>${Core.escapeHtml(project.name)}</strong><button class="delete-project" type="button" data-project-id="${Core.escapeHtml(project.id)}" aria-label="Delete project">×</button></div>
        <div class="project-stats">
          <div><span>Active time</span><strong>${Core.formatDuration(metrics.time, true)}</strong></div>
          <div><span>Prompts</span><strong>${Core.formatNumber(metrics.prompts)}</strong></div>
          <div><span>Est. tokens</span><strong>${Core.formatNumber(metrics.tokens)}</strong></div>
          <div><span>Useful rate</span><strong>${metrics.rated ? `${usefulRate}%` : "Not rated"}</strong></div>
        </div>
      </article>`;
    }).join("") : '<div class="project-empty">Create your first project to separate product work, research, writing, and experiments.</div>';
  }

  function renderSettings() {
    document.querySelector("#setting-tracking").checked = state.settings.trackingEnabled !== false;
    document.querySelector("#setting-prompts").checked = state.settings.promptTrackingEnabled !== false;
    document.querySelector("#setting-prompt-text").checked = Boolean(state.settings.savePromptText);
    document.querySelector("#setting-idle").value = String(state.settings.idleThresholdSeconds || 120);
    document.querySelector("#supported-platforms").innerHTML = Object.entries(Core.PLATFORM_DEFINITIONS).map(([, item]) => `<div class="supported-chip"><i class="platform-icon" style="background:${safeColor(item.color)}">${Core.escapeHtml(item.short)}</i>${Core.escapeHtml(item.name)}</div>`).join("");
  }

  function renderCurrentPage() {
    if (currentPage === "overview") renderOverview();
    if (currentPage === "sessions") renderSessions();
    if (currentPage === "prompts") renderPrompts();
    if (currentPage === "projects") renderProjects();
    if (currentPage === "settings") renderSettings();
  }

  function navigate(page) {
    if (!pageMeta[page]) page = "overview";
    currentPage = page;
    document.querySelectorAll(".nav-item").forEach((item) => item.classList.toggle("active", item.dataset.page === page));
    document.querySelectorAll("[data-page-panel]").forEach((panel) => panel.classList.toggle("active", panel.dataset.pagePanel === page));
    elements.pageTitle.textContent = pageMeta[page][0];
    elements.pageSubtitle.textContent = pageMeta[page][1];
    const isDataPage = ["overview", "sessions", "prompts", "projects"].includes(page);
    elements.rangeSelect.classList.toggle("hidden", !isDataPage);
    elements.shareReport.classList.toggle("hidden", page !== "overview");
    history.replaceState(null, "", `#${page}`);
    renderCurrentPage();
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function exportJson() {
    const archive = { exportedAt: new Date().toISOString(), product: "TokenTrail", version: "0.1.0", ...state };
    downloadBlob(new Blob([JSON.stringify(archive, null, 2)], { type: "application/json" }), `tokentrail-archive-${Core.dateKey(Date.now())}.json`);
    toast("JSON archive exported");
  }

  function csvCell(value) {
    let text = String(value == null ? "" : value);
    if (/^[=+\-@]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  }

  function exportCsv() {
    const header = ["timestamp", "platform", "project", "characters", "words", "estimated_tokens", "prompt_text"];
    const rows = state.prompts.map((prompt) => {
      const platform = Core.PLATFORM_DEFINITIONS[prompt.platform];
      const project = Core.projectFor(state, prompt.projectId);
      return [new Date(prompt.createdAt).toISOString(), platform ? platform.name : prompt.platform, project ? project.name : "", prompt.charCount, prompt.wordCount, prompt.estimatedTokens, prompt.text || ""].map(csvCell).join(",");
    });
    downloadBlob(new Blob([[header.map(csvCell).join(","), ...rows].join("\n")], { type: "text/csv;charset=utf-8" }), `tokentrail-prompts-${Core.dateKey(Date.now())}.csv`);
    toast("Prompt CSV exported");
  }

  function roundedRect(context, x, y, width, height, radius, fill) {
    context.beginPath();
    context.roundRect(x, y, width, height, radius);
    context.fillStyle = fill;
    context.fill();
  }

  async function generateReport() {
    const canvas = document.querySelector("#report-canvas");
    const ctx = canvas.getContext("2d");
    const range = Core.rangeForDays(7);
    const stats = Core.aggregate(state, range.from, range.to);
    const gradient = ctx.createLinearGradient(0, 0, 1600, 900);
    gradient.addColorStop(0, "#090b10");
    gradient.addColorStop(0.62, "#111224");
    gradient.addColorStop(1, "#10241f");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 1600, 900);

    const glow = ctx.createRadialGradient(1320, 50, 20, 1320, 50, 430);
    glow.addColorStop(0, "rgba(128,104,255,0.34)");
    glow.addColorStop(1, "rgba(128,104,255,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(850, 0, 750, 650);

    ctx.fillStyle = "#28d6b0";
    ctx.font = "700 20px Inter, Arial";
    ctx.fillText("TOKENTRAIL · WEEKLY AI ACTIVITY", 90, 82);
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 58px Inter, Arial";
    ctx.fillText("Your AI usage, measured.", 90, 157);
    ctx.fillStyle = "#919bad";
    ctx.font = "400 20px Inter, Arial";
    ctx.fillText(`${formatDate(range.from, false)} to ${formatDate(Date.now(), false)} · Local-first activity report`, 90, 197);

    const cards = [
      ["ACTIVE TIME", Core.formatDuration(stats.totals.activeSeconds, true), "#8068ff"],
      ["PROMPTS", Core.formatNumber(stats.totals.promptCount), "#57a5ff"],
      ["EST. TOKENS", Core.formatNumber(stats.totals.estimatedTokens), "#28d6b0"],
      ["USEFUL RATE", stats.ratedCount ? `${Math.round(stats.usefulRate * 100)}%` : "Not rated", "#ffc45e"]
    ];
    cards.forEach((card, index) => {
      const x = 90 + index * 355;
      roundedRect(ctx, x, 252, 325, 142, 18, "rgba(255,255,255,0.055)");
      ctx.fillStyle = card[2];
      ctx.fillRect(x + 24, 275, 36, 5);
      ctx.fillStyle = "#7f899a";
      ctx.font = "700 14px Inter, Arial";
      ctx.fillText(card[0], x + 24, 310);
      ctx.fillStyle = "#ffffff";
      ctx.font = "800 39px Inter, Arial";
      ctx.fillText(card[1], x + 24, 365);
    });

    ctx.fillStyle = "#ffffff";
    ctx.font = "700 19px Inter, Arial";
    ctx.fillText("Seven-day trail", 90, 462);
    const days = [];
    for (let index = 0; index < 7; index += 1) {
      const timestamp = Core.addDays(range.from, index);
      const key = Core.dateKey(timestamp);
      const platforms = ((state.daily[key] || {}).platforms) || {};
      const seconds = Object.values(platforms).reduce((sum, metric) => sum + (Number(metric.activeSeconds) || 0), 0);
      days.push({ timestamp, seconds });
    }
    const maxSeconds = Math.max(1, ...days.map((day) => day.seconds));
    days.forEach((day, index) => {
      const x = 100 + index * 112;
      const height = Math.max(4, day.seconds / maxSeconds * 250);
      roundedRect(ctx, x, 760 - height, 65, height, 10, index === 6 ? "#28d6b0" : "#8068ff");
      ctx.fillStyle = "#7f899a";
      ctx.font = "600 13px Inter, Arial";
      ctx.textAlign = "center";
      ctx.fillText(new Date(day.timestamp).toLocaleDateString(undefined, { weekday: "short" }), x + 32, 790);
    });
    ctx.textAlign = "left";

    roundedRect(ctx, 950, 445, 560, 340, 20, "rgba(255,255,255,0.045)");
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 19px Inter, Arial";
    ctx.fillText("Platform mix", 988, 490);
    const rows = Object.entries(stats.platforms).sort((a, b) => b[1].activeSeconds - a[1].activeSeconds).slice(0, 5);
    const platformMax = Math.max(1, ...rows.map(([, metric]) => metric.activeSeconds));
    rows.forEach(([id, metric], index) => {
      const definition = Core.PLATFORM_DEFINITIONS[id] || { name: id, color: "#8068ff" };
      const y = 545 + index * 48;
      ctx.fillStyle = "#cdd3dd";
      ctx.font = "600 15px Inter, Arial";
      ctx.fillText(definition.name, 988, y);
      roundedRect(ctx, 1105, y - 14, 270, 10, 5, "rgba(255,255,255,0.08)");
      roundedRect(ctx, 1105, y - 14, Math.max(8, metric.activeSeconds / platformMax * 270), 10, 5, safeColor(definition.color));
      ctx.fillStyle = "#7f899a";
      ctx.fillText(Core.formatDuration(metric.activeSeconds, true), 1402, y);
    });
    if (!rows.length) {
      ctx.fillStyle = "#7f899a";
      ctx.font = "400 17px Inter, Arial";
      ctx.fillText("No activity recorded yet.", 988, 550);
    }

    ctx.fillStyle = "#697386";
    ctx.font = "500 15px Inter, Arial";
    ctx.fillText("Token estimates cover prompts only. AI answers are never captured.", 90, 855);
    ctx.textAlign = "right";
    ctx.fillStyle = "#a99cff";
    ctx.font = "700 16px Inter, Arial";
    ctx.fillText("TokenTrail", 1510, 855);
    ctx.textAlign = "left";

    canvas.toBlob((blob) => {
      if (blob) {
        downloadBlob(blob, `tokentrail-weekly-${Core.dateKey(Date.now())}.png`);
        toast("Weekly report created");
      }
    }, "image/png");
  }

  elements.navigation.addEventListener("click", (event) => {
    const button = event.target.closest("[data-page]");
    if (button) navigate(button.dataset.page);
  });
  document.addEventListener("click", (event) => {
    const button = event.target.closest("[data-go-page]");
    if (button) navigate(button.dataset.goPage);
  });
  elements.rangeSelect.addEventListener("change", renderCurrentPage);
  elements.shareReport.addEventListener("click", generateReport);
  elements.dismissWelcome.addEventListener("click", () => {
    elements.welcomeBanner.classList.add("hidden");
    localStorage.setItem("tokentrail-welcome-dismissed", "1");
  });

  document.querySelector("#session-platform-filter").addEventListener("change", renderSessions);
  document.querySelector("#session-project-filter").addEventListener("change", renderSessions);
  document.querySelector("#prompt-platform-filter").addEventListener("change", renderPrompts);
  document.querySelector("#prompt-search").addEventListener("input", renderPrompts);

  document.querySelector("#sessions-table").addEventListener("change", async (event) => {
    const select = event.target.closest("[data-session-id]");
    if (!select || !select.value) return;
    try {
      const useful = select.value === "yes";
      await send({ type: "RATE_SESSION", sessionId: select.dataset.sessionId, useful, rating: useful ? 4 : 2 });
      renderSessions();
      toast(useful ? "Session marked useful" : "Session marked not useful");
    } catch (error) { toast(error.message); }
  });

  document.querySelector("#project-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const nameInput = document.querySelector("#project-name");
    const colorInput = document.querySelector("#project-color");
    try {
      await send({ type: "CREATE_PROJECT", name: nameInput.value, color: colorInput.value });
      nameInput.value = "";
      renderProjects();
      toast("Project created");
    } catch (error) { toast(error.message); }
  });

  document.querySelector("#project-grid").addEventListener("click", async (event) => {
    const button = event.target.closest("[data-project-id]");
    if (!button) return;
    const project = Core.projectFor(state, button.dataset.projectId);
    if (!project || !confirm(`Delete “${project.name}”? Existing activity will become unassigned.`)) return;
    try {
      await send({ type: "DELETE_PROJECT", projectId: project.id });
      renderProjects();
      toast("Project deleted");
    } catch (error) { toast(error.message); }
  });

  async function updateSetting(settings, successMessage) {
    try {
      await send({ type: "UPDATE_SETTINGS", settings });
      renderSettings();
      toast(successMessage);
    } catch (error) { toast(error.message); }
  }

  document.querySelector("#setting-tracking").addEventListener("change", (event) => updateSetting({ trackingEnabled: event.target.checked }, event.target.checked ? "Tracking resumed" : "Tracking paused"));
  document.querySelector("#setting-prompts").addEventListener("change", (event) => updateSetting({ promptTrackingEnabled: event.target.checked }, event.target.checked ? "Prompt metadata enabled" : "Prompt metadata paused"));
  document.querySelector("#setting-idle").addEventListener("change", (event) => updateSetting({ idleThresholdSeconds: Number(event.target.value) }, "Idle timeout updated"));
  document.querySelector("#setting-prompt-text").addEventListener("change", async (event) => {
    if (!event.target.checked && state.prompts.some((prompt) => prompt.text) && !confirm("Turn off prompt text storage and remove all previously saved prompt text?")) {
      event.target.checked = true;
      return;
    }
    await updateSetting({ savePromptText: event.target.checked }, event.target.checked ? "Future prompt text will stay local" : "Saved prompt text removed");
  });

  document.querySelector("#export-json").addEventListener("click", exportJson);
  document.querySelector("#export-csv").addEventListener("click", exportCsv);
  document.querySelector("#clear-usage").addEventListener("click", async () => {
    if (!confirm("Erase all TokenTrail usage history from this browser? This cannot be undone.")) return;
    try {
      await send({ type: "CLEAR_USAGE" });
      renderCurrentPage();
      toast("Usage history erased");
    } catch (error) { toast(error.message); }
  });

  let refreshTimer;
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !changes.state || !changes.state.newValue) return;
    state = Core.normalizeState(changes.state.newValue);
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(renderCurrentPage, 350);
  });

  try {
    const response = await send({ type: "GET_STATE" });
    state = Core.normalizeState(response.state);
    const params = new URLSearchParams(location.search);
    if (params.get("welcome") === "1" && !localStorage.getItem("tokentrail-welcome-dismissed")) elements.welcomeBanner.classList.remove("hidden");
    navigate(location.hash.replace("#", "") || "overview");
  } catch (error) {
    toast(error.message);
  }
})();

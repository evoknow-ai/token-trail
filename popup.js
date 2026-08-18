(async function () {
  "use strict";

  const Core = TokenTrailCore;
  const elements = {
    trackingToggle: document.querySelector("#tracking-toggle"),
    siteStatus: document.querySelector("#site-status"),
    platformMark: document.querySelector("#platform-mark"),
    platformName: document.querySelector("#platform-name"),
    platformStatus: document.querySelector("#platform-status"),
    todayTime: document.querySelector("#today-time"),
    todayPrompts: document.querySelector("#today-prompts"),
    todayTokens: document.querySelector("#today-tokens"),
    projectSelect: document.querySelector("#project-select"),
    addProjectButton: document.querySelector("#add-project-button"),
    newProjectForm: document.querySelector("#new-project-form"),
    newProjectName: document.querySelector("#new-project-name"),
    rateSection: document.querySelector("#rate-section"),
    rateHint: document.querySelector("#rate-hint"),
    rateYes: document.querySelector("#rate-yes"),
    rateNo: document.querySelector("#rate-no"),
    platformBars: document.querySelector("#platform-bars"),
    todaySummary: document.querySelector("#today-summary"),
    openDashboard: document.querySelector("#open-dashboard"),
    toast: document.querySelector("#toast")
  };

  let state = Core.normalizeState();
  let platform = "";

  function toast(message) {
    elements.toast.textContent = message;
    elements.toast.classList.add("show");
    setTimeout(() => elements.toast.classList.remove("show"), 1800);
  }

  async function send(message) {
    const response = await chrome.runtime.sendMessage(message);
    if (!response || !response.ok) throw new Error((response && response.error) || "TokenTrail could not complete that action");
    if (response.state) state = Core.normalizeState(response.state);
    return response;
  }

  function renderProjectSelect() {
    elements.projectSelect.innerHTML = '<option value="">Unassigned</option>' + state.projects
      .map((project) => `<option value="${Core.escapeHtml(project.id)}">${Core.escapeHtml(project.name)}</option>`)
      .join("");
    elements.projectSelect.value = state.settings.activeProjectId || "";
  }

  function renderRating() {
    const session = [...state.sessions].reverse().find((item) => item.platform === platform);
    elements.rateYes.classList.toggle("selected", Boolean(session && session.useful === true));
    elements.rateNo.classList.toggle("selected", Boolean(session && session.useful === false));
    elements.rateSection.style.opacity = platform && session ? "1" : "0.55";
    if (!platform) elements.rateHint.textContent = "Open a supported AI site to rate a session.";
    else if (!session) elements.rateHint.textContent = "Your first active session will appear here.";
    else if (typeof session.useful === "boolean") elements.rateHint.textContent = session.useful ? "Marked useful. Nice work." : "Marked not useful. That still helps.";
    else elements.rateHint.textContent = "Help calculate your Token ROI.";
  }

  function render() {
    const definition = Core.PLATFORM_DEFINITIONS[platform];
    elements.trackingToggle.checked = state.settings.trackingEnabled !== false;
    if (definition) {
      elements.siteStatus.classList.remove("unsupported");
      elements.platformMark.textContent = definition.short;
      elements.platformMark.style.background = definition.color;
      elements.platformName.textContent = definition.name;
      elements.platformStatus.textContent = state.settings.trackingEnabled ? "Active session tracking" : "Tracking is paused";
    } else {
      elements.siteStatus.classList.add("unsupported");
      elements.platformMark.textContent = "AI";
      elements.platformMark.style.background = "#3b4250";
      elements.platformName.textContent = "Unsupported tab";
      elements.platformStatus.textContent = "Open a supported AI platform";
    }

    const todayRange = Core.rangeForDays(1);
    const today = Core.aggregate(state, todayRange.from, todayRange.to);
    elements.todayTime.textContent = Core.formatDuration(today.totals.activeSeconds, true);
    elements.todayPrompts.textContent = Core.formatNumber(today.totals.promptCount);
    elements.todayTokens.textContent = Core.formatNumber(today.totals.estimatedTokens);
    elements.todaySummary.textContent = today.totals.activeSeconds ? `${Core.formatDuration(today.totals.activeSeconds, true)} active` : "No activity yet";

    const platformRows = Object.entries(today.platforms).sort((a, b) => b[1].activeSeconds - a[1].activeSeconds);
    const maxSeconds = Math.max(1, ...platformRows.map(([, metric]) => metric.activeSeconds));
    elements.platformBars.innerHTML = platformRows.length ? platformRows.slice(0, 4).map(([id, metric]) => {
      const item = Core.PLATFORM_DEFINITIONS[id] || { name: id, color: "#8068ff" };
      return `<div class="bar-row">
        <span>${Core.escapeHtml(item.name)}</span>
        <div class="bar-track"><div class="bar-fill" style="width:${Math.max(3, metric.activeSeconds / maxSeconds * 100)}%;background:${item.color}"></div></div>
        <span class="bar-value">${Core.formatDuration(metric.activeSeconds, true)}</span>
      </div>`;
    }).join("") : '<div class="empty-trail">Your trail starts when you use an AI platform.</div>';

    renderProjectSelect();
    renderRating();
  }

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    platform = Core.platformFromUrl((tab && tab.url) || "");
    const response = await send({ type: "GET_STATE" });
    state = Core.normalizeState(response.state);
    render();
  } catch (error) {
    toast(error.message);
  }

  elements.trackingToggle.addEventListener("change", async () => {
    try {
      await send({ type: "UPDATE_SETTINGS", settings: { trackingEnabled: elements.trackingToggle.checked } });
      render();
      toast(elements.trackingToggle.checked ? "Tracking resumed" : "Tracking paused");
    } catch (error) { toast(error.message); }
  });

  elements.projectSelect.addEventListener("change", async () => {
    try {
      await send({ type: "SET_ACTIVE_PROJECT", projectId: elements.projectSelect.value, platform });
      render();
      toast("Project updated");
    } catch (error) { toast(error.message); }
  });

  elements.addProjectButton.addEventListener("click", () => {
    elements.newProjectForm.classList.toggle("hidden");
    if (!elements.newProjectForm.classList.contains("hidden")) elements.newProjectName.focus();
  });

  elements.newProjectForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const name = elements.newProjectName.value.trim();
    if (!name) return;
    try {
      const response = await send({ type: "CREATE_PROJECT", name });
      await send({ type: "SET_ACTIVE_PROJECT", projectId: response.project.id, platform });
      elements.newProjectName.value = "";
      elements.newProjectForm.classList.add("hidden");
      render();
      toast("Project created");
    } catch (error) { toast(error.message); }
  });

  async function rate(useful) {
    if (!platform) return toast("Open a supported AI site first");
    try {
      await send({ type: "RATE_LATEST_SESSION", platform, useful, rating: useful ? 4 : 2 });
      renderRating();
      toast(useful ? "Marked useful" : "Marked not useful");
    } catch (error) { toast(error.message); }
  }

  elements.rateYes.addEventListener("click", () => rate(true));
  elements.rateNo.addEventListener("click", () => rate(false));
  elements.openDashboard.addEventListener("click", async () => {
    await send({ type: "OPEN_DASHBOARD" });
    window.close();
  });
})();

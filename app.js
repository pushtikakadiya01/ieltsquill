// IELTS Studio — Doughnut/Polar Dashboard Chart, Mobile Dock, Confetti, Strict Non-Repeating Sets
(function () {
  "use strict";

  const DATA = window.IELTS_DATA;
  const STORAGE_USERS_KEY = "ielts_studio_users_v3";
  const STORAGE_SESSION_KEY = "ielts_studio_active_email_v3";
  const STORAGE_LAST_EMAIL_KEY = "ielts_studio_last_email_v3";

  const state = {
    user: null,
    mode: "auth",
    currentPhase: "listening",
    examMinutes: 30,
    secondsRemaining: 0,
    timerInterval: null,

    pendingOtp: null,
    pendingResetEmail: null,

    activeSet: { listening: 0, reading: 0, writing: 0, speaking: 0 },

    listeningSecIdx: 0,
    listeningAnswers: {},
    isAudioPlaying: false,
    speechUtteranceIdx: 0,

    readingPassIdx: 0,
    readingAnswers: {},

    writingTaskNum: 1,
    writingText: { 1: "", 2: "" },
    writingChartA: null,
    writingChartB: null,

    speakingPartIdx: 0,
    speakingTranscripts: { 0: "", 1: "", 2: "" },
    speakingDurations: { 0: 0, 1: 0, 2: 0 },
    isRecording: false,
    recognition: null,
    recInterval: null,
    prepInterval: null,

    dashChartType: "doughnut", // 'doughnut' | 'polarArea'
    dashChartInstance: null,
    reportTab: "listening",
    reportChartInstance: null,
    lastReport: null
  };

  const $ = (id) => document.getElementById(id);

  function fireConfetti() {
    if (typeof window.confetti === "function") {
      try {
        window.confetti({ particleCount: 70, spread: 65, origin: { y: 0.65 } });
      } catch (e) {}
    }
  }

  function showToast(msg, type = "info") {
    const container = $("toast-container");
    const el = document.createElement("div");
    const colors = {
      info: "bg-stone-800 text-stone-50",
      success: "bg-emerald-600 text-white",
      warn: "bg-amber-600 text-white",
      error: "bg-rose-600 text-white"
    };
    el.className = `pointer-events-auto px-4 py-2.5 rounded-xl text-xs font-semibold shadow-lg transition-all ${colors[type] || colors.info}`;
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => el.remove(), 3500);
  }

  function formatTime(sec) {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    if (h > 0) return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  function countWords(str) {
    return (str || "").trim().split(/\s+/).filter(Boolean).length;
  }

  // Official IELTS Rounding Rule: .25 -> .5, .75 -> next whole band
  function officialIeltsRound(score) {
    const clamped = Math.min(9, Math.max(0, score));
    const whole = Math.floor(clamped);
    const frac = clamped - whole;
    if (frac >= 0.75) return Math.min(9, whole + 1);
    if (frac >= 0.25) return whole + 0.5;
    return whole;
  }

  function roundToHalfBand(score) {
    return officialIeltsRound(score);
  }

  // Official IELTS 40-question Academic Band Conversion
  function rawScoreToIeltsBand(correct, total) {
    if (!total || correct <= 0) return 0;
    const eq40 = Math.round((correct / total) * 40);
    if (eq40 >= 39) return 9.0;
    if (eq40 >= 37) return 8.5;
    if (eq40 >= 35) return 8.0;
    if (eq40 >= 32) return 7.5;
    if (eq40 >= 30) return 7.0;
    if (eq40 >= 27) return 6.5;
    if (eq40 >= 23) return 6.0;
    if (eq40 >= 19) return 5.5;
    if (eq40 >= 15) return 5.0;
    if (eq40 >= 13) return 4.5;
    if (eq40 >= 10) return 4.0;
    if (eq40 >= 6) return 3.5;
    if (eq40 >= 4) return 3.0;
    return 2.5;
  }

  function getPool(moduleKey, modeOverride) {
    const useMock = modeOverride ? modeOverride === "mock" : state.mode === "mock";
    if (useMock) {
      return {
        listening: DATA.listeningMockSets,
        reading: DATA.readingMockSets,
        writing: DATA.writingMockSets,
        speaking: DATA.speakingMockSets
      }[moduleKey];
    }
    return {
      listening: DATA.listeningSets,
      reading: DATA.readingSets,
      writing: DATA.writingSets,
      speaking: DATA.speakingSets
    }[moduleKey];
  }

  function getTotalSets(moduleKey, modeOverride) {
    return getPool(moduleKey, modeOverride).length;
  }

  function ensureUserSeenBuckets() {
    if (!state.user) return;
    if (!state.user.seenPracticeSets) {
      state.user.seenPracticeSets = { listening: [], reading: [], writing: [], speaking: [] };
    }
    if (!state.user.seenMockSets) {
      state.user.seenMockSets = { listening: [], reading: [], writing: [], speaking: [] };
    }
  }

  // ==================== STRICT NON-REPEATING PRACTICE vs MOCK ENGINE ====================
  function pickNextUnseenSet(moduleKey, modeOverride) {
    const isMock = modeOverride ? modeOverride === "mock" : state.mode === "mock";
    const total = getTotalSets(moduleKey, isMock ? "mock" : "practice");
    if (!state.user) return 0;
    ensureUserSeenBuckets();
    const bucket = isMock ? state.user.seenMockSets : state.user.seenPracticeSets;
    const seen = bucket[moduleKey] || [];
    const unseen = [];
    for (let i = 0; i < total; i++) {
      if (!seen.includes(i)) unseen.push(i);
    }
    if (unseen.length === 0) {
      bucket[moduleKey] = [];
      saveCurrentUser();
      showToast(`All ${total} unique ${isMock ? "Mock" : "Practice"} ${moduleKey} sets completed! Starting a fresh cycle.`, "info");
      return 0;
    }
    return unseen[0];
  }

  function markSetSeen(moduleKey, idx, modeOverride) {
    if (!state.user) return;
    ensureUserSeenBuckets();
    const isMock = modeOverride ? modeOverride === "mock" : state.mode === "mock";
    const bucket = isMock ? state.user.seenMockSets : state.user.seenPracticeSets;
    const seen = bucket[moduleKey];
    if (!seen.includes(idx)) seen.push(idx);
    state.activeSet[moduleKey] = pickNextUnseenSet(moduleKey, isMock ? "mock" : "practice");
    saveCurrentUser();
  }

  // ==================== USER STORAGE & AUTH ====================
  function loadUsersMap() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_USERS_KEY) || "{}");
    } catch (e) {
      return {};
    }
  }

  function saveUsersMap(map) {
    try {
      localStorage.setItem(STORAGE_USERS_KEY, JSON.stringify(map));
    } catch (e) {}
  }

  function saveCurrentUser() {
    if (!state.user) return;
    const map = loadUsersMap();
    map[state.user.email] = state.user;
    saveUsersMap(map);
    try {
      localStorage.setItem(STORAGE_SESSION_KEY, state.user.email);
      localStorage.setItem(STORAGE_LAST_EMAIL_KEY, state.user.email);
    } catch (e) {}
  }

  function loginUser(userObj) {
    state.user = userObj;
    if (!state.user.seenSets) {
      state.user.seenSets = { listening: [], reading: [], writing: [], speaking: [] };
    }
    if (!state.user.history) state.user.history = [];
    if (typeof state.user.practiceCount !== "number") state.user.practiceCount = 0;

    ensureUserSeenBuckets();
    ["listening", "reading", "writing", "speaking"].forEach((k) => {
      state.activeSet[k] = pickNextUnseenSet(k, "practice");
    });
    saveCurrentUser();

    state.mode = "home";
    $("header-right-controls").classList.remove("hidden");
    $("header-right-controls").classList.add("flex");
    updateHeaderUI();
    switchView("view-home");
    renderDashboard();
  }

  function logoutUser() {
    clearInterval(state.timerInterval);
    stopAudio();
    stopRecording();
    state.user = null;
    try {
      localStorage.removeItem(STORAGE_SESSION_KEY);
    } catch (e) {}
    state.mode = "auth";
    $("header-right-controls").classList.add("hidden");
    $("header-right-controls").classList.remove("flex");
    $("phase-stepper").classList.add("hidden");
    $("mobile-phase-dock").classList.add("hidden");
    try { const le = localStorage.getItem(STORAGE_LAST_EMAIL_KEY); if (le) $("login-email").value = le; } catch (e) {}
    showLoginMode();
    try { const le = localStorage.getItem(STORAGE_LAST_EMAIL_KEY); if (le) $("login-email").value = le; } catch (e) {}
    showLoginMode();
    switchView("view-auth");
  }

  // ==================== NAVIGATION & VIEWS ====================
  let currentViewId = "view-auth";

  function switchView(viewId, fromPopState = false) {
    currentViewId = viewId;
    ["view-auth", "view-home", "view-listening", "view-reading", "view-writing", "view-speaking", "view-report"].forEach((id) => {
      const el = $(id);
      if (el) el.classList.add("hidden");
    });
    const target = $(viewId);
    if (target) {
      target.classList.remove("hidden");
      target.classList.remove("view-animate");
      void target.offsetWidth;
      target.classList.add("view-animate");
    }
    if (!fromPopState && window.history && window.history.pushState) {
      try {
        const hash = "#" + viewId.replace("view-", "");
        if (viewId === "view-home" || viewId === "view-auth") {
          window.history.replaceState({ view: viewId }, "", hash);
        } else {
          window.history.pushState({ view: viewId }, "", hash);
        }
      } catch (e) {}
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  window.addEventListener("popstate", () => {
    if (!state.user) return;
    if ($("score-modal") && !$("score-modal").classList.contains("hidden")) { $("score-modal").classList.add("hidden"); try { if (window.history && window.history.pushState) window.history.pushState({ view: "view-home" }, "", "#home"); } catch (e) {} return; }
    if ($("score-modal") && !$("score-modal").classList.contains("hidden")) { closeScoreModal(); try { if (window.history && window.history.pushState) window.history.pushState({ view: "view-home" }, "", "#home"); } catch (e) {} return; }
    if (state.mode !== "home" && state.mode !== "auth") {
      clearInterval(state.timerInterval);
      stopAudio();
      stopRecording();
      state.mode = "home";
      updateHeaderUI();
      switchView("view-home", true);
      renderDashboard();
      try { if (window.history && window.history.pushState) window.history.pushState({ view: "view-home" }, "", "#home"); } catch (e) {}
      showToast("Returned to Dashboard", "info");
    } else if (currentViewId === "view-home") {
      try { if (window.history && window.history.pushState) window.history.pushState({ view: "view-home" }, "", "#home"); } catch (e) {}
    }
  });

  function updateHeaderUI() {
    if (!state.user) return;
    const firstName = state.user.name.split(" ")[0] || "Student";
    const initial = firstName.charAt(0).toUpperCase();
    $("header-user-name").textContent = firstName;
    if ($("dash-user-name")) $("dash-user-name").textContent = state.user.name || firstName;
    if ($("header-target-band")) $("header-target-band").textContent = state.user.targetBand || "7.5";
    if ($("header-avatar")) $("header-avatar").textContent = initial;
    if ($("popover-avatar")) $("popover-avatar").textContent = initial;
    if ($("popover-name")) $("popover-name").textContent = state.user.name;
    if ($("popover-email")) $("popover-email").textContent = state.user.email;
    if ($("popover-practices")) $("popover-practices").textContent = String(state.user.practiceCount || 0);
    if ($("popover-mocks")) $("popover-mocks").textContent = String((state.user.history || []).length);
    if ($("profile-target-select")) $("profile-target-select").value = state.user.targetBand || "7.5";

    const inSession = state.mode === "mock" || state.mode === "practice";
    const stepper = $("phase-stepper");
    stepper.classList.add("hidden");
    stepper.classList.toggle("md:flex", inSession);
    if ($("header-brand-sub")) {
      $("header-brand-sub").classList.toggle("hidden", inSession);
      $("header-brand-sub").classList.toggle("sm:block", inSession);
    }
    if ($("btn-logout")) {
      $("btn-logout").classList.toggle("hidden", state.mode !== "home");
      $("btn-logout").classList.toggle("sm:inline-flex", state.mode !== "home");
    }

    // Mobile bottom dock synced with active session!
    $("mobile-phase-dock").classList.toggle("hidden", !inSession);

    $("btn-exit-session").classList.toggle("hidden", state.mode === "home");
    $("timer-badge").classList.toggle("hidden", state.mode !== "mock");
    $("timer-badge").classList.toggle("flex", state.mode === "mock");
    $("btn-top-submit").classList.toggle("hidden", state.mode !== "mock");

    document.querySelectorAll(".phase-tab").forEach((btn) => {
      const active = btn.dataset.phase === state.currentPhase;
      btn.className = `phase-tab px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 ${
        active ? "bg-stone-800 text-stone-50 shadow-sm" : "text-stone-600 hover:text-stone-900"
      }`;
    });

    document.querySelectorAll(".mobile-phase-tab").forEach((btn) => {
      const active = btn.dataset.phase === state.currentPhase;
      btn.className = `mobile-phase-tab flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-bold transition-all ${
        active ? "bg-stone-800 text-stone-50 shadow-sm" : "text-stone-600 hover:bg-rose-100/60"
      }`;
    });

    const isPractice = state.mode === "practice";
    $("btn-check-listening").classList.toggle("hidden", !isPractice);
    $("btn-check-reading").classList.toggle("hidden", !isPractice);
    $("btn-check-writing").classList.toggle("hidden", !isPractice);
    $("btn-check-speaking").classList.toggle("hidden", !isPractice);
    $("btn-toggle-transcript").classList.toggle("hidden", !isPractice);

    $("listening-mode-badge").textContent = isPractice ? "Practice Mode • Listening" : "Phase 1 of 4 • Listening";
    $("reading-mode-badge").textContent = isPractice ? "Practice Mode • Reading" : "Phase 2 of 4 • Reading";
    $("writing-mode-badge").textContent = isPractice ? "Practice Mode • Writing" : "Phase 3 of 4 • Writing";
    $("speaking-mode-badge").textContent = isPractice ? "Practice Mode • Speaking" : "Phase 4 of 4 • Speaking";
  }

  function goToPhase(phase) {
    stopAudio();
    stopRecording();
    state.currentPhase = phase;
    updateHeaderUI();
    switchView(`view-${phase}`);

    if (phase === "listening") renderListening();
    if (phase === "reading") renderReading();
    if (phase === "writing") { state.writingTaskNum = 1; renderWriting(); }
    if (phase === "speaking") renderSpeaking();
  }

  function startTimer() {
    clearInterval(state.timerInterval);
    const mins = Math.max(5, Math.min(240, parseInt($("custom-timer-mins").value, 10) || state.examMinutes || 30));
    state.secondsRemaining = mins * 60;
    $("timer-display").textContent = formatTime(state.secondsRemaining);
    state.timerInterval = setInterval(() => {
      if (state.secondsRemaining <= 0) {
        clearInterval(state.timerInterval);
        showToast("Exam time expired! Auto-submitting and generating your Band Report...", "warn");
        submitFullExam();
        return;
      }
      state.secondsRemaining -= 1;
      $("timer-display").textContent = formatTime(state.secondsRemaining);
    }, 1000);
  }

  function resetSessionData() {
    state.listeningAnswers = {};
    state.readingAnswers = {};
    state.writingText = { 1: "", 2: "" };
    state.speakingTranscripts = { 0: "", 1: "", 2: "" };
    state.speakingDurations = { 0: 0, 1: 0, 2: 0 };
    state.listeningSecIdx = 0;
    state.readingPassIdx = 0;
    state.writingTaskNum = 1;
    state.speakingPartIdx = 0;
  }

  // ==================== DASHBOARD & DOUGHNUT/POLAR CHART ====================
  function renderDashboardChart(avgL, avgR, avgW, avgS, hasData) {
    const targetVal = parseFloat(state.user.targetBand || "7.5");
    const chartDataValues = hasData
      ? [Math.max(0.5, avgL), Math.max(0.5, avgR), Math.max(0.5, avgW), Math.max(0.5, avgS)]
      : [targetVal, targetVal, targetVal, targetVal];

    $("dash-chart-subtitle").textContent = hasData
      ? "Your Average Band Across 4 Modules"
      : `Target Band ${targetVal.toFixed(1)} Blueprint (Take a mock to update!)`;

    $("dash-chart-center").classList.toggle("hidden", state.dashChartType !== "doughnut");
    if (hasData) {
      const overallAvg = roundToHalfBand((avgL + avgR + avgW + avgS) / 4);
      $("center-band-label").textContent = "Avg Band";
      $("center-band-val").textContent = overallAvg.toFixed(1);
    } else {
      $("center-band-label").textContent = "Target";
      $("center-band-val").textContent = targetVal.toFixed(1);
    }

    document.querySelectorAll(".dash-ctype-btn").forEach((btn) => {
      const active = btn.dataset.ctype === state.dashChartType;
      btn.className = `dash-ctype-btn px-2.5 py-1 rounded-lg text-[11px] ${
        active ? "font-bold bg-stone-800 text-stone-50 shadow-sm" : "font-semibold text-stone-600 hover:text-stone-900"
      }`;
    });

    const ctx = $("dash-skill-chart").getContext("2d");
    state._lastChartArgs = [avgL, avgR, avgW, avgS, hasData];
    const modal = $("score-modal");
    if (modal && modal.classList.contains("hidden")) return;
    if (state.dashChartInstance) state.dashChartInstance.destroy();
    state.dashChartInstance = new Chart(ctx, {
      type: state.dashChartType,
      data: {
        labels: ["Listening", "Reading", "Writing", "Speaking"],
        datasets: [
          {
            label: hasData ? "Avg Band" : "Target Band",
            data: chartDataValues,
            backgroundColor: [
              "rgba(168, 85, 247, 0.85)",
              "rgba(16, 185, 129, 0.85)",
              "rgba(245, 158, 11, 0.85)",
              "rgba(244, 63, 94, 0.85)"
            ],
            borderColor: "#fff7ed",
            borderWidth: 3,
            hoverOffset: 8
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: state.dashChartType === "doughnut" ? "66%" : undefined,
        plugins: {
          legend: {
            position: "bottom",
            labels: { boxWidth: 10, padding: 12, font: { size: 11, weight: "600" } }
          }
        },
        scales: state.dashChartType === "polarArea" ? { r: { min: 0, max: 9, ticks: { stepSize: 3, display: false } } } : undefined
      }
    });
  }

  function renderDashboard() {
    if (!state.user) return;
    $("dash-user-name").textContent = state.user.name;
    $("dash-target-band").textContent = state.user.targetBand || "7.5";

    ensureUserSeenBuckets();
    ["listening", "reading", "writing", "speaking"].forEach((k) => {
      const total = getTotalSets(k, "practice");
      const seenCount = (state.user.seenPracticeSets[k] || []).length;
      const left = Math.max(1, total - seenCount);
      const nextIdx = pickNextUnseenSet(k, "practice");
      $(`badge-set-${k}`).textContent = `Practice ${nextIdx + 1} • ${left} unseen`;
    });

    const history = state.user.history || [];
    $("stat-practices").textContent = String(state.user.practiceCount || 0);
    $("stat-mocks").textContent = String(history.length);

    let avgL = 0, avgR = 0, avgW = 0, avgS = 0;
    const hasData = history.length > 0;
    if (hasData) {
      const avgOverall = history.reduce((a, b) => a + b.overall, 0) / history.length;
      $("stat-avg-band").textContent = roundToHalfBand(avgOverall).toFixed(1);

      avgL = history.reduce((a, b) => a + b.scores.L, 0) / history.length;
      avgR = history.reduce((a, b) => a + b.scores.R, 0) / history.length;
      avgW = history.reduce((a, b) => a + b.scores.W, 0) / history.length;
      avgS = history.reduce((a, b) => a + b.scores.S, 0) / history.length;

      const sorted = [
        { label: "Listening", val: avgL },
        { label: "Reading", val: avgR },
        { label: "Writing", val: avgW },
        { label: "Speaking", val: avgS }
      ].sort((a, b) => a.val - b.val);

      $("stat-weak-area").textContent = sorted[0].label;
      $("stat-weak-hint").textContent = `Avg Band ${sorted[0].val.toFixed(1)} — needs focus`;
    } else {
      $("stat-avg-band").textContent = "—";
      $("stat-weak-area").textContent = "—";
      $("stat-weak-hint").textContent = "Take a mock to detect";
    }

    renderDashboardChart(avgL, avgR, avgW, avgS, hasData);

    const container = $("history-list");
    if (!hasData) {
      container.innerHTML = `<p class="text-xs text-stone-500 py-1">No mock exams completed yet. Start a Full Mock Exam to see your detailed Band Report here.</p>`;
      return;
    }
    container.innerHTML = `<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
      ${history
        .map(
          (it) => `
        <div class="p-3.5 rounded-xl border border-stone-200 bg-amber-50/60 space-y-1">
          <div class="flex items-center justify-between">
            <span class="text-xs font-bold text-stone-900">Overall Band ${it.overall.toFixed(1)}</span>
            <span class="text-[10px] text-rose-700 font-semibold bg-rose-100 px-2 py-0.5 rounded-full">Weak: ${it.weakest}</span>
          </div>
          <p class="text-[11px] text-stone-600">L:${it.scores.L} • R:${it.scores.R} • W:${it.scores.W} • S:${it.scores.S}</p>
          <p class="text-[10px] text-stone-500">${it.date}</p>
        </div>`
        )
        .join("")}
    </div>`;
  }

  // ==================== LISTENING ====================
  function renderListening() {
    const lPool = getPool("listening"); const setObj = lPool[state.activeSet.listening] || lPool[0];
    const sec = setObj.sections[state.listeningSecIdx];
    $("listening-set-label").textContent = setObj.setName;
    $("l-sec-label").textContent = sec.durationLabel;
    $("l-sec-title").textContent = sec.title;
    $("l-sec-context").textContent = sec.context;

    const totalSecs = setObj.sections.length;
    if ($("l-sec-progress")) {
      $("l-sec-progress").textContent = `Section ${state.listeningSecIdx + 1} of ${totalSecs}`;
    }
    if ($("btn-next-listening-sec")) {
      const isLast = state.listeningSecIdx >= totalSecs - 1;
      $("btn-next-listening-sec").innerHTML = isLast
        ? `<i data-lucide="arrow-left" class="w-3.5 h-3.5"></i> <span>Previous Section</span>`
        : `<span>Next Section</span> <i data-lucide="arrow-right" class="w-3.5 h-3.5"></i>`;
      if (window.lucide) window.lucide.createIcons();
    }

    $("listening-transcript-box").innerHTML = (sec.scriptLines || sec.audioScript || [])
      .map((l) => `<p><strong class="text-stone-900">${l.speaker}:</strong> ${l.text}</p>`)
      .join("");

    const qWrap = $("listening-questions");
    qWrap.innerHTML = sec.questions
      .map((q, idx) => {
        const saved = state.listeningAnswers[q.id] || "";
        if (q.type === "mcq") {
          return `
            <div class="glass-pastel rounded-2xl border border-purple-200 p-4 sm:p-5 space-y-3 shadow-sm">
              <div class="flex items-start gap-2.5">
                <span class="w-6 h-6 rounded-lg bg-purple-200/80 text-purple-900 text-xs font-bold flex items-center justify-center shrink-0">${idx + 1}</span>
                <p class="text-sm font-semibold text-stone-900">${q.prompt}</p>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:pl-8">
                ${q.options
                  .map(
                    (opt) => `
                  <label class="flex items-center gap-2.5 p-2.5 rounded-xl border cursor-pointer text-xs font-medium transition-colors ${
                    saved === opt ? "border-purple-600 bg-purple-100/90 text-purple-950" : "border-purple-200/80 bg-purple-50/75 hover:bg-purple-100/80 text-stone-700"
                  }">
                    <input type="radio" name="q_${q.id}" value="${opt}" ${saved === opt ? "checked" : ""} class="l-input accent-purple-600" data-qid="${q.id}" />
                    <span>${opt}</span>
                  </label>`
                  )
                  .join("")}
              </div>
              <div id="fb_${q.id}" class="hidden sm:pl-8 text-xs"></div>
            </div>`;
        }
        return `
          <div class="glass-pastel rounded-2xl border border-purple-200 p-4 sm:p-5 space-y-3 shadow-sm">
            <div class="flex items-start gap-2.5">
              <span class="w-6 h-6 rounded-lg bg-purple-200/80 text-purple-900 text-xs font-bold flex items-center justify-center shrink-0">${idx + 1}</span>
              <p class="text-sm font-semibold text-stone-900">${q.prompt}</p>
            </div>
            <div class="sm:pl-8">
              <input type="text" value="${saved}" placeholder="Type your answer..." data-qid="${q.id}" class="l-text-input w-full sm:w-72 px-3.5 py-2 rounded-xl border border-purple-200 bg-purple-50/85 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-purple-500" />
            </div>
            <div id="fb_${q.id}" class="hidden sm:pl-8 text-xs"></div>
          </div>`;
      })
      .join("");

    qWrap.querySelectorAll(".l-input").forEach((el) => {
      el.addEventListener("change", (e) => {
        state.listeningAnswers[e.target.dataset.qid] = e.target.value;
        renderListening();
      });
    });

    qWrap.querySelectorAll(".l-text-input").forEach((el) => {
      el.addEventListener("input", (e) => {
        state.listeningAnswers[e.target.dataset.qid] = e.target.value;
      });
    });
  }

  function playListeningAudio() {
    if (!("speechSynthesis" in window)) {
      showToast("Speech synthesis not supported here. Use Transcript in Practice Mode.", "warn");
      return;
    }
    if (state.isAudioPlaying) {
      stopAudio();
      return;
    }

    const sec = getPool("listening")[state.activeSet.listening].sections[state.listeningSecIdx];
    const lines = sec.scriptLines || sec.audioScript || [];
    state.isAudioPlaying = true;
    state.speechUtteranceIdx = 0;
    $("eq-visualizer").classList.add("eq-playing");
    $("audio-btn-text").textContent = "Pause";

    function speakNext() {
      if (!state.isAudioPlaying || state.speechUtteranceIdx >= lines.length) {
        stopAudio();
        $("audio-progress-bar").style.width = "100%";
        $("audio-status-text").textContent = "Audio finished.";
        return;
      }
      const line = lines[state.speechUtteranceIdx];
      const utt = new SpeechSynthesisUtterance(line.text);
      utt.rate = parseFloat($("audio-speed").value) || 1.0;
      utt.lang = "en-GB";
      const pct = Math.round(((state.speechUtteranceIdx + 1) / lines.length) * 100);
      $("audio-progress-bar").style.width = `${pct}%`;
      $("audio-status-text").textContent = `Speaking: ${line.speaker} (${state.speechUtteranceIdx + 1}/${lines.length})`;
      utt.onend = () => {
        state.speechUtteranceIdx += 1;
        speakNext();
      };
      utt.onerror = () => stopAudio();
      window.speechSynthesis.speak(utt);
    }

    window.speechSynthesis.cancel();
    speakNext();
  }

  function stopAudio() {
    state.isAudioPlaying = false;
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    $("eq-visualizer").classList.remove("eq-playing");
    $("audio-btn-text").textContent = "Play Audio";
  }

  // ==================== READING ====================
  function renderReading() {
    const rPool = getPool("reading"); const setObj = rPool[state.activeSet.reading] || rPool[0];
    const pass = setObj.passages[state.readingPassIdx];
    $("reading-set-label").textContent = setObj.setName;
    $("r-pass-title").textContent = pass.title;
    $("r-pass-subtitle").textContent = pass.subtitle;

    document.querySelectorAll(".rpass-tab").forEach((btn) => {
      const active = Number(btn.dataset.rpass) === state.readingPassIdx;
      btn.className = `rpass-tab px-3.5 py-2 rounded-xl text-xs font-semibold ${
        active ? "bg-stone-800 text-stone-50" : "bg-amber-50/70 text-stone-700 border border-amber-200 hover:bg-amber-100"
      }`;
    });

    $("r-pass-body").innerHTML = pass.paragraphs
      .map((p) => `<p><span class="inline-block font-sans text-xs font-bold px-2 py-0.5 rounded bg-emerald-200/80 text-emerald-900 mr-2">${p.label}</span>${p.text}</p>`)
      .join("");

    const qWrap = $("reading-questions");
    qWrap.innerHTML = pass.questions
      .map((q, idx) => {
        const saved = state.readingAnswers[q.id] || "";
        if (q.type === "tfng" || q.type === "mcq") {
          return `
            <div class="card-mint rounded-2xl border border-emerald-200 p-4 sm:p-5 space-y-3 shadow-sm">
              <div class="flex items-start gap-2.5">
                <span class="w-6 h-6 rounded-lg bg-emerald-200/80 text-emerald-900 text-xs font-bold flex items-center justify-center shrink-0">${idx + 1}</span>
                <p class="text-sm font-semibold text-stone-900">${q.prompt}</p>
              </div>
              <div class="space-y-2 sm:pl-8">
                ${q.options
                  .map(
                    (opt) => `
                  <label class="flex items-center gap-2.5 p-2.5 rounded-xl border cursor-pointer text-xs font-medium transition-colors ${
                    saved === opt ? "border-emerald-600 bg-emerald-100/90 text-emerald-950" : "border-emerald-100 bg-amber-50/70 hover:bg-amber-100/80 text-stone-700"
                  }">
                    <input type="radio" name="rq_${q.id}" value="${opt}" ${saved === opt ? "checked" : ""} class="r-input accent-emerald-600" data-qid="${q.id}" />
                    <span>${opt}</span>
                  </label>`
                  )
                  .join("")}
              </div>
              <div id="rfb_${q.id}" class="hidden sm:pl-8 text-xs"></div>
            </div>`;
        }
        return `
          <div class="card-mint rounded-2xl border border-emerald-200 p-4 sm:p-5 space-y-3 shadow-sm">
            <div class="flex items-start gap-2.5">
              <span class="w-6 h-6 rounded-lg bg-emerald-200/80 text-emerald-900 text-xs font-bold flex items-center justify-center shrink-0">${idx + 1}</span>
              <p class="text-sm font-semibold text-stone-900">${q.prompt}</p>
            </div>
            <div class="sm:pl-8">
              <input type="text" value="${saved}" placeholder="Type exact word(s)..." data-qid="${q.id}" class="r-text-input w-full px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50/90 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <div id="rfb_${q.id}" class="hidden sm:pl-8 text-xs"></div>
          </div>`;
      })
      .join("");

    qWrap.querySelectorAll(".r-input").forEach((el) => {
      el.addEventListener("change", (e) => {
        state.readingAnswers[e.target.dataset.qid] = e.target.value;
        renderReading();
      });
    });

    qWrap.querySelectorAll(".r-text-input").forEach((el) => {
      el.addEventListener("input", (e) => {
        state.readingAnswers[e.target.dataset.qid] = e.target.value;
      });
    });
  }

  function highlightSelectedPassageText() {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.toString().trim()) {
      showToast("Select some text inside the passage first, then click Highlight.", "info");
      return;
    }
    const range = sel.getRangeAt(0);
    if (!$("r-pass-body").contains(range.commonAncestorContainer)) {
      showToast("Please select text inside the reading passage.", "warn");
      return;
    }
    try {
      const span = document.createElement("span");
      span.className = "passage-highlight";
      range.surroundContents(span);
      sel.removeAllRanges();
    } catch (e) {
      showToast("Highlight works best within a single paragraph.", "info");
    }
  }

  // ==================== WRITING (DUAL CHARTS) ====================
  function renderWriting() {
    const wPool = getPool("writing"); const setObj = wPool[state.activeSet.writing] || wPool[0];
    const taskNum = state.writingTaskNum;
    const task = taskNum === 1 ? setObj.task1 : setObj.task2;
    $("writing-set-label").textContent = setObj.setName;

    document.querySelectorAll(".wtask-tab").forEach((btn) => {
      const active = Number(btn.dataset.wtask) === taskNum;
      btn.className = `wtask-tab px-3.5 py-2 rounded-xl text-xs font-semibold ${
        active ? "bg-stone-800 text-stone-50" : "bg-amber-50/70 text-stone-700 border border-amber-200 hover:bg-amber-100"
      }`;
    });

    $("w-task-badge").textContent = `Task ${taskNum} • Recommended ${task.recommendedMinutes} mins`;
    $("w-task-title").textContent = task.title;
    $("w-task-prompt").textContent = task.prompt;
    const isDiagram = taskNum === 1 && task.visualType === "diagram";
    const isCharts = taskNum === 1 && !isDiagram;
    $("w-diagram-wrapper").classList.toggle("hidden", !isDiagram);
    $("w-chart-wrapper").classList.toggle("hidden", !isCharts);

    const tipBox = $("w-model-tip");
    tipBox.textContent = `Structure Tip: ${task.modelTip}`;
    tipBox.classList.toggle("hidden", state.mode !== "practice");

    $("w-editor").value = state.writingText[taskNum] || "";
    updateWritingWordCount();

    if (isDiagram) {
      $("w-diagram-caption").textContent = task.diagramCaption || task.title;
      $("w-diagram-svg").innerHTML = task.diagramSvg || "";
    }

    if (isCharts) {
      $("w-chart-a-title").textContent = task.chartA.title;
      $("w-chart-b-title").textContent = task.chartB.title;
      setTimeout(() => {

      const ctxA = $("writing-task1-chart-a").getContext("2d");
      if (state.writingChartA) state.writingChartA.destroy();
      state.writingChartA = new Chart(ctxA, {
        type: task.chartA.type,
        data: task.chartA.data,
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { position: "bottom", labels: { boxWidth: 10, font: { size: 10 } } } }
        }
      });

      const ctxB = $("writing-task1-chart-b").getContext("2d");
      if (state.writingChartB) state.writingChartB.destroy();
      state.writingChartB = new Chart(ctxB, {
        type: task.chartB.type,
        data: task.chartB.data,
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { position: "bottom", labels: { boxWidth: 10, font: { size: 10 } } } }
        }
      });
      }, 40);
    }
  }

  function updateWritingWordCount() {
    const wPool = getPool("writing"); const setObj = wPool[state.activeSet.writing] || wPool[0];
    const task = state.writingTaskNum === 1 ? setObj.task1 : setObj.task2;
    const wc = countWords($("w-editor").value);
    const badge = $("w-word-count");
    badge.textContent = `${wc} / ${task.targetWords} words`;
    badge.className = `text-xs font-bold px-2.5 py-1 rounded-lg ${
      wc >= task.targetWords ? "bg-emerald-100 text-emerald-900 border border-emerald-200" : "bg-amber-50 border border-amber-200 text-stone-800"
    }`;
  }

  // ==================== SPEAKING ====================
  function renderSpeaking() {
    const sPool = getPool("speaking"); const setObj = sPool[state.activeSet.speaking] || sPool[0];
    const part = setObj.parts[state.speakingPartIdx];
    $("speaking-set-label").textContent = setObj.setName;

    document.querySelectorAll(".spart-tab").forEach((btn) => {
      const active = Number(btn.dataset.spart) === state.speakingPartIdx;
      btn.className = `spart-tab px-3.5 py-2 rounded-xl text-xs font-semibold ${
        active ? "bg-stone-800 text-stone-50" : "bg-amber-50/70 text-stone-700 border border-amber-200 hover:bg-amber-100"
      }`;
    });

    $("s-part-label").textContent = part.partLabel;
    $("s-prompt-text").textContent = part.prompt;
    $("s-followup").textContent = part.followUp;

    const bList = $("s-bullets");
    if (part.bullets && part.bullets.length) {
      bList.innerHTML = part.bullets.map((b) => `<li>${b}</li>`).join("");
      bList.classList.remove("hidden");
    } else {
      bList.classList.add("hidden");
    }

    $("s-prep-box").classList.toggle("hidden", part.prepSeconds === 0);
    $("s-prep-timer").textContent = formatTime(part.prepSeconds);
    $("s-transcript").value = state.speakingTranscripts[state.speakingPartIdx] || "";
    $("s-rec-timer").textContent = formatTime(state.speakingDurations[state.speakingPartIdx] || 0);
  }

  function toggleRecording() {
    if (state.isRecording) {
      stopRecording();
      return;
    }
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    state.isRecording = true;
    $("mic-btn-label").textContent = "Stop Recording";
    $("btn-mic-record").classList.add("animate-pulse");
    $("s-mic-status").textContent = "Recording... speak clearly into your microphone.";

    clearInterval(state.recInterval);
    state.recInterval = setInterval(() => {
      state.speakingDurations[state.speakingPartIdx] = (state.speakingDurations[state.speakingPartIdx] || 0) + 1;
      $("s-rec-timer").textContent = formatTime(state.speakingDurations[state.speakingPartIdx]);
    }, 1000);

    if (SpeechRec) {
      try {
        const rec = new SpeechRec();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = "en-US";
        const baseText = state.speakingTranscripts[state.speakingPartIdx] || "";
        rec.onresult = (event) => {
          let finalPart = "";
          for (let i = 0; i < event.results.length; i++) {
            finalPart += event.results[i][0].transcript + " ";
          }
          const combined = (baseText ? baseText + " " : "") + finalPart.trim();
          $("s-transcript").value = combined;
          state.speakingTranscripts[state.speakingPartIdx] = combined;
        };
        rec.onerror = () => {
          $("s-mic-status").textContent = "Mic unavailable — type your response below.";
        };
        rec.start();
        state.recognition = rec;
      } catch (e) {
        $("s-mic-status").textContent = "Timer running — type your spoken answer below.";
      }
    } else {
      $("s-mic-status").textContent = "Live speech-to-text requires Chrome/Edge. Timer active; type below.";
    }
  }

  function stopRecording() {
    state.isRecording = false;
    clearInterval(state.recInterval);
    if (state.recognition) {
      try {
        state.recognition.stop();
      } catch (e) {}
      state.recognition = null;
    }
    $("mic-btn-label").textContent = "Start Recording";
    $("btn-mic-record").classList.remove("animate-pulse");
    $("s-mic-status").textContent = "Recording stopped.";
  }

  // ==================== SCORING & EVALUATION ENGINE ====================
  function scoreObjectiveSection(sections, answersObj) {
    let correct = 0;
    let total = 0;
    const mistakes = [];

    sections.forEach((sec) => {
      sec.questions.forEach((q) => {
        total += 1;
        const userAns = (answersObj[q.id] || "").trim();
        let isCorrect = false;
        if (q.accepted) {
          isCorrect = q.accepted.some((a) => a.toLowerCase() === userAns.toLowerCase());
        } else {
          isCorrect = userAns.toLowerCase() === q.answer.toLowerCase();
        }
        if (isCorrect) {
          correct += 1;
        } else {
          mistakes.push({
            prompt: q.prompt,
            userAnswer: userAns || "(No answer)",
            correctAnswer: q.answer,
            explanation: q.explanation
          });
        }
      });
    });

    const band = rawScoreToIeltsBand(correct, total);
    return { correct, total, band, mistakes };
  }

  function evaluateWriting() {
    const wPool = getPool("writing"); const setObj = wPool[state.activeSet.writing] || wPool[0];
    const linkers = ["however", "moreover", "furthermore", "consequently", "therefore", "although", "whereas", "in contrast", "on the other hand", "overall", "additionally", "for instance"];
    const tasks = [
      { num: 1, cfg: setObj.task1, text: state.writingText[1] || "" },
      { num: 2, cfg: setObj.task2, text: state.writingText[2] || "" }
    ];

    const feedbackItems = [];
    tasks.forEach(({ num, cfg, text }) => {
      const words = text.trim().split(/\s+/).filter(Boolean);
      const wc = words.length;
      const lower = text.toLowerCase();
      const issues = [];

      if (wc === 0) {
        issues.push(`Task ${num} was left blank.`);
        feedbackItems.push({ task: `Task ${num}`, wc, band: 0, issues });
        return;
      }

      let score = 5.0;
      if (wc >= cfg.targetWords) score += 1.5;
      else if (wc >= cfg.targetWords * 0.7) {
        score += 0.75;
        issues.push(`Under target length (${wc}/${cfg.targetWords} words). Aim for at least ${cfg.targetWords} words.`);
      } else {
        issues.push(`Significantly under word count (${wc}/${cfg.targetWords} words), penalizing Task Achievement.`);
      }

      const usedLinkers = linkers.filter((l) => lower.includes(l));
      if (usedLinkers.length >= 3) score += 1.0;
      else if (usedLinkers.length >= 1) {
        score += 0.5;
        issues.push("Limited cohesive devices. Add transitions like 'however', 'consequently', or 'in contrast'.");
      } else {
        issues.push("No academic linking phrases detected (Coherence & Cohesion penalty).");
      }

      const uniqueRatio = new Set(words.map((w) => w.toLowerCase().replace(/[^a-z]/g, ""))).size / wc;
      if (uniqueRatio >= 0.55) score += 1.0;
      else if (uniqueRatio >= 0.42) score += 0.5;
      else issues.push("High word repetition detected. Vary vocabulary with academic synonyms.");

      const kwHits = cfg.keywords.filter((k) => lower.includes(k)).length;
      if (kwHits >= 4) score += 0.5;
      else issues.push("Include more specific topic vocabulary and key terms from the prompt.");

      feedbackItems.push({ task: `Task ${num}`, wc, band: roundToHalfBand(score), issues });
    });

    const overallWriting = roundToHalfBand((feedbackItems[0].band + feedbackItems[1].band * 2) / 3);
    return { band: overallWriting, details: feedbackItems };
  }

  function evaluateSpeaking() {
    const sPool = getPool("speaking"); const setObj = sPool[state.activeSet.speaking] || sPool[0];
    const fillers = ["um", "uh", "like", "you know", "basically", "actually"];
    const parts = setObj.parts;
    const details = [];
    let sum = 0;

    parts.forEach((p, idx) => {
      const text = (state.speakingTranscripts[idx] || "").trim();
      const wc = countWords(text);
      const dur = state.speakingDurations[idx] || 0;
      const issues = [];

      if (wc === 0) {
        issues.push(`${p.partLabel}: No spoken/typed response recorded.`);
        details.push({ part: p.partLabel, wc, dur, band: 0, issues });
        return;
      }

      let score = 5.0;
      const minTarget = idx === 1 ? 80 : 35;
      if (wc >= minTarget) score += 1.5;
      else {
        score += 0.5;
        issues.push(`Response is too brief (${wc} words). Aim for ${minTarget}+ words with fuller examples.`);
      }

      const lower = text.toLowerCase();
      const fillerHits = fillers.reduce((acc, f) => acc + (lower.match(new RegExp(`\\b${f}\\b`, "g")) || []).length, 0);
      if (fillerHits > 3) {
        issues.push(`Detected ${fillerHits} filler words (e.g., "um", "like"). Pause silently instead.`);
      } else {
        score += 1.0;
      }

      const uniqueRatio = new Set(text.toLowerCase().split(/\s+/)).size / wc;
      if (uniqueRatio >= 0.55) score += 1.0;
      else issues.push("Expand lexical variety instead of repeating common adjectives/verbs.");

      const band = roundToHalfBand(score);
      sum += band;
      details.push({ part: p.partLabel, wc, dur, band, issues });
    });

    const overall = roundToHalfBand(sum / parts.length);
    return { band: overall, details };
  }

  function getCEFR(band) {
    if (band >= 8.5) return "CEFR C2 • Expert User";
    if (band >= 7.0) return "CEFR C1 • Good to Very Good User";
    if (band >= 5.5) return "CEFR B2 • Modest to Competent User";
    if (band >= 4.0) return "CEFR B1 • Limited User";
    return "Needs Foundational Practice";
  }

  function recordPracticeDone(moduleKey) {
    if (state.user) {
      state.user.practiceCount = (state.user.practiceCount || 0) + 1;
      markSetSeen(moduleKey, state.activeSet[moduleKey], "practice");
    }
  }

  function checkListeningPractice() {
    const sec = getPool("listening")[state.activeSet.listening].sections[state.listeningSecIdx];
    let correct = 0;
    sec.questions.forEach((q) => {
      const userAns = (state.listeningAnswers[q.id] || "").trim();
      const ok = q.accepted
        ? q.accepted.some((a) => a.toLowerCase() === userAns.toLowerCase())
        : userAns.toLowerCase() === q.answer.toLowerCase();
      if (ok) correct++;
      const fb = $(`fb_${q.id}`);
      fb.classList.remove("hidden");
      fb.className = `sm:pl-8 text-xs p-2.5 rounded-lg ${ok ? "bg-emerald-100 text-emerald-900" : "bg-rose-100 text-rose-900"}`;
      fb.innerHTML = `<strong>${ok ? "Correct" : `Incorrect (Answer: ${q.answer})`}</strong> — ${q.explanation}`;
    });
    recordPracticeDone("listening");
    if (correct === sec.questions.length) fireConfetti();
    showToast(`Checked: ${correct}/${sec.questions.length} correct. Next visit loads an unseen set!`, correct === sec.questions.length ? "success" : "info");
  }

  function checkReadingPractice() {
    const pass = getPool("reading")[state.activeSet.reading].passages[state.readingPassIdx];
    let correct = 0;
    pass.questions.forEach((q) => {
      const userAns = (state.readingAnswers[q.id] || "").trim();
      const ok = q.accepted
        ? q.accepted.some((a) => a.toLowerCase() === userAns.toLowerCase())
        : userAns.toLowerCase() === q.answer.toLowerCase();
      if (ok) correct++;
      const fb = $(`rfb_${q.id}`);
      fb.classList.remove("hidden");
      fb.className = `sm:pl-8 text-xs p-2.5 rounded-lg ${ok ? "bg-emerald-100 text-emerald-900" : "bg-rose-100 text-rose-900"}`;
      fb.innerHTML = `<strong>${ok ? "Correct" : `Incorrect (Answer: ${q.answer})`}</strong> — ${q.explanation}`;
    });
    recordPracticeDone("reading");
    if (correct === pass.questions.length) fireConfetti();
    showToast(`Checked: ${correct}/${pass.questions.length} correct. Next visit loads an unseen set!`, correct === pass.questions.length ? "success" : "info");
  }

  // ==================== FINAL SUBMISSION & REPORT ====================
  function submitFullExam() {
    clearInterval(state.timerInterval);
    stopAudio();
    stopRecording();

    const listening = scoreObjectiveSection(getPool("listening")[state.activeSet.listening].sections, state.listeningAnswers);
    const reading = scoreObjectiveSection(getPool("reading")[state.activeSet.reading].passages, state.readingAnswers);
    const writing = evaluateWriting();
    const speaking = evaluateSpeaking();

    const overall = roundToHalfBand((listening.band + reading.band + writing.band + speaking.band) / 4);
    const phases = [
      { key: "listening", label: "Listening", band: listening.band },
      { key: "reading", label: "Reading", band: reading.band },
      { key: "writing", label: "Writing", band: writing.band },
      { key: "speaking", label: "Speaking", band: speaking.band }
    ].sort((a, b) => a.band - b.band);
    const weakest = phases[0];

    const report = {
      date: new Date().toLocaleString(),
      overall,
      weakest,
      listening,
      reading,
      writing,
      speaking
    };
    state.lastReport = report;

    if (state.user) {
      state.user.history.unshift({
        date: report.date,
        overall: report.overall,
        weakest: report.weakest.label,
        scores: { L: listening.band, R: reading.band, W: writing.band, S: speaking.band }
      });
      state.user.history = state.user.history.slice(0, 10);
      ["listening", "reading", "writing", "speaking"].forEach((k) => markSetSeen(k, state.activeSet[k], "mock"));
    }

    state.mode = "report";
    updateHeaderUI();
    switchView("view-report");
    renderReport(report);
    fireConfetti();
  }

  function renderReport(rep) {
    $("report-overall-band").textContent = rep.overall.toFixed(1);
    $("report-cefr-label").textContent = `${getCEFR(rep.overall)} • Completed on ${rep.date}`;

    $("rep-band-listening").textContent = rep.listening.band.toFixed(1);
    $("rep-raw-listening").textContent = `${rep.listening.correct}/${rep.listening.total} correct`;

    $("rep-band-reading").textContent = rep.reading.band.toFixed(1);
    $("rep-raw-reading").textContent = `${rep.reading.correct}/${rep.reading.total} correct`;

    $("rep-band-writing").textContent = rep.writing.band.toFixed(1);
    $("rep-raw-writing").textContent = `T1: ${rep.writing.details[0].wc}w • T2: ${rep.writing.details[1].wc}w`;

    $("rep-band-speaking").textContent = rep.speaking.band.toFixed(1);
    $("rep-raw-speaking").textContent = `3 parts evaluated`;

    $("weak-phase-banner").className = "rounded-2xl border border-rose-300 bg-rose-100/80 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4";
    $("weak-phase-title").textContent = `Weakest Phase: ${rep.weakest.label} (Band ${rep.weakest.band.toFixed(1)})`;
    $("weak-phase-desc").textContent = `Your ${rep.weakest.label} score is currently pulling down your overall Band. Review the ${rep.weakest.label} mistakes below and practice an unseen set next.`;
    $("btn-retry-weak").onclick = () => {
      resetSessionData();
      state.mode = "practice";
      goToPhase(rep.weakest.key);
    };

    const ctx = $("report-radar-chart").getContext("2d");
    if (state.reportChartInstance) state.reportChartInstance.destroy();
    state.reportChartInstance = new Chart(ctx, {
      type: "radar",
      data: {
        labels: ["Listening", "Reading", "Writing", "Speaking"],
        datasets: [
          {
            label: "Your Band Score",
            data: [rep.listening.band, rep.reading.band, rep.writing.band, rep.speaking.band],
            backgroundColor: "rgba(99, 102, 241, 0.25)",
            borderColor: "#e11d48",
            borderWidth: 2,
            pointBackgroundColor: "#0f172a"
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: { r: { min: 0, max: 9, ticks: { stepSize: 3 } } },
        plugins: { legend: { display: false } }
      }
    });

    state.reportTab = rep.weakest.key;
    renderReportMistakes();
  }

  function renderReportMistakes() {
    const rep = state.lastReport;
    if (!rep) return;

    document.querySelectorAll(".rep-tab").forEach((btn) => {
      const active = btn.dataset.rtab === state.reportTab;
      btn.className = `rep-tab px-3 py-1.5 rounded-lg text-xs font-semibold ${
        active ? "bg-stone-800 text-stone-50" : "bg-amber-50/70 text-stone-700 hover:bg-rose-100"
      }`;
    });

    const box = $("report-mistake-details");
    const tab = state.reportTab;

    if (tab === "listening" || tab === "reading") {
      const list = rep[tab].mistakes;
      if (list.length === 0) {
        box.innerHTML = `<div class="p-4 rounded-xl bg-emerald-100 text-emerald-900 text-xs font-semibold">Perfect score! Zero mistakes in ${tab}.</div>`;
        return;
      }
      box.innerHTML = list
        .map(
          (m) => `
        <div class="p-4 rounded-xl border border-rose-200 bg-rose-50/80 space-y-1.5">
          <p class="text-xs font-bold text-stone-900">${m.prompt}</p>
          <div class="flex flex-wrap gap-4 text-xs">
            <span class="text-rose-700">Your Answer: <strong>${m.userAnswer}</strong></span>
            <span class="text-emerald-700">Correct Answer: <strong>${m.correctAnswer}</strong></span>
          </div>
          <p class="text-xs text-stone-700">${m.explanation}</p>
        </div>`
        )
        .join("");
    } else if (tab === "writing") {
      box.innerHTML = rep.writing.details
        .map(
          (d) => `
        <div class="p-4 rounded-xl border border-amber-200 bg-amber-50/70 space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-xs font-bold text-stone-900">${d.task} (${d.wc} words)</span>
            <span class="text-xs font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-900">Est. Band ${d.band.toFixed(1)}</span>
          </div>
          ${
            d.issues.length
              ? `<ul class="list-disc pl-5 text-xs text-rose-700 space-y-1">${d.issues.map((i) => `<li>${i}</li>`).join("")}</ul>`
              : `<p class="text-xs text-emerald-700 font-semibold">Strong structure, target word count met, and good academic cohesion.</p>`
          }
        </div>`
        )
        .join("");
    } else {
      box.innerHTML = rep.speaking.details
        .map(
          (d) => `
        <div class="p-4 rounded-xl border border-rose-200 bg-amber-50/70 space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-xs font-bold text-stone-900">${d.part} (${d.wc} words • ${formatTime(d.dur)})</span>
            <span class="text-xs font-bold px-2 py-0.5 rounded bg-rose-100 text-rose-900">Est. Band ${d.band.toFixed(1)}</span>
          </div>
          ${
            d.issues.length
              ? `<ul class="list-disc pl-5 text-xs text-rose-700 space-y-1">${d.issues.map((i) => `<li>${i}</li>`).join("")}</ul>`
              : `<p class="text-xs text-emerald-700 font-semibold">Good fluency, clear pacing, and low filler usage.</p>`
          }
        </div>`
        )
        .join("");
    }
  }

  // ==================== EVENT BINDINGS ====================
  function showLoginMode() {
    $("form-login").classList.remove("hidden");
    $("form-register").classList.add("hidden");
    $("form-forgot").classList.add("hidden");
    $("tab-login").className = "py-2 rounded-lg text-xs font-bold bg-stone-800 text-stone-50 shadow-sm transition-all";
    $("tab-register").className = "py-2 rounded-lg text-xs font-bold text-stone-600 hover:text-stone-900 transition-all";
  }

  function showRegisterMode() {
    $("form-register").classList.remove("hidden");
    $("form-login").classList.add("hidden");
    $("form-forgot").classList.add("hidden");
    $("tab-register").className = "py-2 rounded-lg text-xs font-bold bg-stone-800 text-stone-50 shadow-sm transition-all";
    $("tab-login").className = "py-2 rounded-lg text-xs font-bold text-stone-600 hover:text-stone-900 transition-all";
  }

  function bindEvents() {
    $("tab-login").addEventListener("click", showLoginMode);
    $("tab-register").addEventListener("click", showRegisterMode);

    // Dashboard Chart Type Toggle (Doughnut vs Polar Area)
    document.querySelectorAll(".dash-ctype-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.dashChartType = btn.dataset.ctype;
        renderDashboard();
      });
    });

    $("btn-show-forgot").addEventListener("click", () => {
      $("form-login").classList.add("hidden");
      $("form-register").classList.add("hidden");
      $("form-forgot").classList.remove("hidden");
      $("forgot-step-1").classList.remove("hidden");
      $("forgot-step-2").classList.add("hidden");
      $("otp-mail-preview").classList.add("hidden");
    });

    $("btn-back-to-login").addEventListener("click", showLoginMode);

    $("btn-send-otp").addEventListener("click", () => {
      const email = $("forgot-email").value.trim().toLowerCase();
      if (!email) {
        showToast("Please enter your registered email address.", "warn");
        return;
      }
      const map = loadUsersMap();
      if (!map[email]) {
        showToast("No account found with this email. Please Register first.", "error");
        return;
      }
      const otp = String(Math.floor(100000 + Math.random() * 900000));
      state.pendingOtp = otp;
      state.pendingResetEmail = email;

      $("otp-mail-to").textContent = email;
      $("otp-code-display").textContent = otp;
      $("otp-mail-preview").classList.remove("hidden");
      $("forgot-step-2").classList.remove("hidden");
      showToast(`6-digit OTP sent to ${email} (check Mail Inbox Preview).`, "success");
    });

    $("btn-verify-otp").addEventListener("click", () => {
      const entered = $("forgot-otp-input").value.trim();
      const newPass = $("forgot-new-password").value;
      if (entered !== state.pendingOtp) {
        showToast("Invalid OTP code. Please check the 6-digit code.", "error");
        return;
      }
      if (newPass.length < 4) {
        showToast("New password must be at least 4 characters.", "warn");
        return;
      }
      const map = loadUsersMap();
      if (map[state.pendingResetEmail]) {
        map[state.pendingResetEmail].password = newPass;
        saveUsersMap(map);
        showToast("Password updated! Logging you in...", "success");
        loginUser(map[state.pendingResetEmail]);
      }
    });

    $("form-register").addEventListener("submit", (e) => {
      e.preventDefault();
      const name = $("reg-name").value.trim();
      const email = $("reg-email").value.trim().toLowerCase();
      const targetBand = $("reg-target").value;
      const password = $("reg-password").value;
      if (password.length < 4) {
        showToast("Password must be at least 4 characters.", "warn");
        return;
      }
      const map = loadUsersMap();
      if (map[email]) {
        showToast("Account already exists. Please login or use Forgot Password.", "warn");
        return;
      }
      const newUser = {
        name,
        email,
        targetBand,
        password,
        practiceCount: 0,
        history: [],
        seenSets: { listening: [], reading: [], writing: [], speaking: [] }
      };
      showToast(`Welcome, ${name}! Account created.`, "success");
      loginUser(newUser);
    });

    $("form-login").addEventListener("submit", (e) => {
      e.preventDefault();
      const email = $("login-email").value.trim().toLowerCase();
      const password = $("login-password").value;
      const map = loadUsersMap();
      const found = map[email];
      if (!found || found.password !== password) {
        showToast("Invalid email or password. Use Forgot Password or Register.", "error");
        return;
      }
      showToast(`Welcome back, ${found.name}!`, "success");
      loginUser(found);
    });

    $("btn-demo-login").addEventListener("click", () => {
      const map = loadUsersMap();
      const demoEmail = "demo@ieltsstudio.app";
      const demoUser = map[demoEmail] || {
        name: "Demo Candidate",
        email: demoEmail,
        targetBand: "7.5",
        password: "demo",
        practiceCount: 0,
        history: [],
        seenSets: { listening: [], reading: [], writing: [], speaking: [] }
      };
      loginUser(demoUser);
    });

    $("btn-profile-pill").addEventListener("click", (e) => {
      e.stopPropagation();
      $("profile-popover").classList.toggle("hidden");
    });

    document.addEventListener("click", (e) => {
      const pop = $("profile-popover");
      const pill = $("btn-profile-pill");
      if (pop && !pop.classList.contains("hidden") && !pop.contains(e.target) && !pill.contains(e.target)) {
        pop.classList.add("hidden");
      }
    });

    $("profile-target-select").addEventListener("change", (e) => {
      if (!state.user) return;
      state.user.targetBand = e.target.value;
      persistCurrentUser();
      updateHeaderUI();
      renderDashboard();
      showToast(`Target Band updated to ${state.user.targetBand}!`, "success");
    });

    $("btn-logout").addEventListener("click", () => {
      $("profile-popover").classList.add("hidden");
      logoutUser();
    });

    $("btn-home-logo").addEventListener("click", () => {
      if (!state.user) return;
      clearInterval(state.timerInterval);
      stopAudio();
      stopRecording();
      state.mode = "home";
      updateHeaderUI();
      switchView("view-home");
      renderDashboard();
    });

    $("btn-exit-session").addEventListener("click", () => {
      clearInterval(state.timerInterval);
      stopAudio();
      stopRecording();
      state.mode = "home";
      updateHeaderUI();
      switchView("view-home");
      renderDashboard();
    });

    document.querySelectorAll(".timer-preset-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const mins = Number(btn.dataset.mins);
        state.examMinutes = mins;
        $("custom-timer-mins").value = mins;
        document.querySelectorAll(".timer-preset-btn").forEach((b) => {
          const active = Number(b.dataset.mins) === mins;
          b.className = `timer-preset-btn py-2 px-1 sm:px-2 rounded-xl text-[11px] sm:text-xs ${
            active ? "font-bold bg-stone-800 text-stone-50 shadow-sm" : "font-semibold bg-amber-50/70 border border-amber-200 text-stone-700 hover:bg-amber-100"
          } transition-all`;
        });
      });
    });

    $("btn-start-mock").addEventListener("click", () => {
      resetSessionData();
      state.mode = "mock";
      ["listening", "reading", "writing", "speaking"].forEach((k) => {
        state.activeSet[k] = pickNextUnseenSet(k, "mock");
      });
      startTimer();
      goToPhase("listening");
    });

    document.querySelectorAll(".btn-practice").forEach((btn) => {
      btn.addEventListener("click", () => {
        const phase = btn.dataset.practice;
        resetSessionData();
        state.mode = "practice";
        state.activeSet[phase] = pickNextUnseenSet(phase, "practice");
        goToPhase(phase);
      });
    });

    document.querySelectorAll(".phase-tab, .mobile-phase-tab").forEach((btn) => {
      btn.addEventListener("click", () => goToPhase(btn.dataset.phase));
    });

    $("btn-switch-listening-set").addEventListener("click", () => {
      stopAudio();
      state.listeningAnswers = {};
      state.listeningSecIdx = 0;
      markSetSeen("listening", state.activeSet.listening);
      renderListening();
      showToast(`Loaded unseen: ${getPool("listening")[state.activeSet.listening].setName}`, "info");
    });
    $("btn-switch-reading-set").addEventListener("click", () => {
      state.readingAnswers = {};
      state.readingPassIdx = 0;
      markSetSeen("reading", state.activeSet.reading);
      renderReading();
      showToast(`Loaded unseen: ${getPool("reading")[state.activeSet.reading].setName}`, "info");
    });
    $("btn-switch-writing-set").addEventListener("click", () => {
      state.writingText = { 1: "", 2: "" };
      state.writingTaskNum = 1;
      markSetSeen("writing", state.activeSet.writing);
      renderWriting();
      showToast(`Loaded unseen: ${getPool("writing")[state.activeSet.writing].setName}`, "info");
    });
    $("btn-switch-speaking-set").addEventListener("click", () => {
      stopRecording();
      state.speakingTranscripts = { 0: "", 1: "", 2: "" };
      state.speakingDurations = { 0: 0, 1: 0, 2: 0 };
      markSetSeen("speaking", state.activeSet.speaking);
      renderSpeaking();
      showToast(`Loaded unseen: ${getPool("speaking")[state.activeSet.speaking].setName}`, "info");
    });

    if ($("btn-next-listening-sec")) {
      $("btn-next-listening-sec").addEventListener("click", () => {
        stopAudio();
        const totalSecs = getPool("listening")[state.activeSet.listening].sections.length;
        state.listeningSecIdx = (state.listeningSecIdx + 1) % totalSecs;
        renderListening();
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    }
    $("btn-audio-play").addEventListener("click", playListeningAudio);
    $("btn-audio-stop").addEventListener("click", stopAudio);
    $("btn-toggle-transcript").addEventListener("click", () => {
      $("listening-transcript-box").classList.toggle("hidden");
    });
    $("btn-check-listening").addEventListener("click", checkListeningPractice);
    $("btn-next-from-listening").addEventListener("click", () => goToPhase("reading"));

    document.querySelectorAll(".rpass-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.readingPassIdx = Number(btn.dataset.rpass);
        renderReading();
      });
    });
    $("btn-highlight-selection").addEventListener("click", highlightSelectedPassageText);
    $("btn-check-reading").addEventListener("click", checkReadingPractice);
    $("btn-next-from-reading").addEventListener("click", () => goToPhase("writing"));

    document.querySelectorAll(".wtask-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.writingTaskNum = Number(btn.dataset.wtask);
        renderWriting();
      });
    });
    $("w-editor").addEventListener("input", () => {
      state.writingText[state.writingTaskNum] = $("w-editor").value;
      updateWritingWordCount();
    });
    $("btn-check-writing").addEventListener("click", () => {
      const ev = evaluateWriting();
      recordPracticeDone("writing");
      const box = $("writing-practice-feedback");
      box.classList.remove("hidden");
      box.innerHTML = ev.details
        .map(
          (d) => `<div class="p-3 rounded-xl bg-amber-50/70 border border-amber-200 text-xs space-y-1">
            <strong>${d.task} (${d.wc} words) — Est. Band ${d.band.toFixed(1)}</strong>
            ${d.issues.length ? `<ul class="list-disc pl-4 text-rose-700">${d.issues.map((i) => `<li>${i}</li>`).join("")}</ul>` : `<p class="text-emerald-700">Great structure and cohesion!</p>`}
          </div>`
        )
        .join("");
      fireConfetti();
      showToast("Writing evaluated! Next visit loads an unseen dual-chart set.", "success");
    });
    $("btn-next-from-writing").addEventListener("click", () => goToPhase("speaking"));

    document.querySelectorAll(".spart-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        stopRecording();
        state.speakingPartIdx = Number(btn.dataset.spart);
        renderSpeaking();
      });
    });
    $("btn-examiner-speak").addEventListener("click", () => {
      if (!("speechSynthesis" in window)) return;
      window.speechSynthesis.cancel();
      const part = getPool("speaking")[state.activeSet.speaking].parts[state.speakingPartIdx];
      const utt = new SpeechSynthesisUtterance(part.prompt);
      utt.lang = "en-GB";
      window.speechSynthesis.speak(utt);
    });
    $("btn-start-prep").addEventListener("click", () => {
      clearInterval(state.prepInterval);
      let secs = 60;
      $("s-prep-timer").textContent = formatTime(secs);
      state.prepInterval = setInterval(() => {
        secs -= 1;
        $("s-prep-timer").textContent = formatTime(Math.max(0, secs));
        if (secs <= 0) {
          clearInterval(state.prepInterval);
          showToast("1-minute prep finished! Start speaking now.", "info");
        }
      }, 1000);
    });
    $("btn-mic-record").addEventListener("click", toggleRecording);
    $("s-transcript").addEventListener("input", () => {
      state.speakingTranscripts[state.speakingPartIdx] = $("s-transcript").value;
    });
    $("btn-check-speaking").addEventListener("click", () => {
      const ev = evaluateSpeaking();
      recordPracticeDone("speaking");
      const box = $("speaking-practice-feedback");
      box.classList.remove("hidden");
      box.innerHTML = ev.details
        .map(
          (d) => `<div class="p-3 rounded-xl bg-amber-50/70 border border-rose-200 text-xs space-y-1">
            <strong>${d.part} — Est. Band ${d.band.toFixed(1)}</strong>
            ${d.issues.length ? `<ul class="list-disc pl-4 text-rose-700">${d.issues.map((i) => `<li>${i}</li>`).join("")}</ul>` : `<p class="text-emerald-700">Clear fluency and good vocabulary range!</p>`}
          </div>`
        )
        .join("");
      fireConfetti();
      showToast("Speaking evaluated! Next visit loads an unseen topic set.", "success");
    });

    $("btn-finish-exam").addEventListener("click", submitFullExam);
    $("btn-top-submit").addEventListener("click", submitFullExam);
    $("btn-print-report").addEventListener("click", () => window.print());
    document.querySelectorAll(".rep-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.reportTab = btn.dataset.rtab;
        renderReportMistakes();
      });
    });


    function openScoreModal(scrollToHistory = false) {
      const modal = $("score-modal");
      if (!modal) return;
      if (!state.dashChartType) state.dashChartType = "doughnut";
      modal.classList.remove("hidden");
      renderDashboard();
      setTimeout(() => {
        if (state._lastChartArgs) {
          renderDashboardChart(...state._lastChartArgs);
          if (state.dashChartInstance) state.dashChartInstance.resize();
        }
        if (scrollToHistory && $("history-card")) {
          $("history-card").scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }, 60);
    }

    function closeScoreModal() {
      const modal = $("score-modal");
      if (modal) modal.classList.add("hidden");
    }

    if ($("btn-open-score-modal")) $("btn-open-score-modal").addEventListener("click", () => openScoreModal(false));
    if ($("btn-open-reports-modal")) $("btn-open-reports-modal").addEventListener("click", () => openScoreModal(true));
    if ($("btn-close-score-modal")) $("btn-close-score-modal").addEventListener("click", closeScoreModal);
    if ($("score-modal")) {
      $("score-modal").addEventListener("click", (e) => {
        if (e.target === $("score-modal")) closeScoreModal();
      });
    }

    function setMobileReadingTab(tab) {
      const pPane = $("r-passage-pane");
      const qPane = $("r-questions-pane");
      const pBtn = $("r-mob-tab-passage");
      const qBtn = $("r-mob-tab-questions");
      if (!pPane || !qPane || !pBtn || !qBtn) return;
      pPane.classList.remove("hidden");
      qPane.classList.remove("hidden");
      if (tab === "questions") {
        qBtn.className = "py-2 rounded-xl text-xs font-bold bg-stone-800 text-stone-50 shadow-sm transition-all";
        pBtn.className = "py-2 rounded-xl text-xs font-bold text-emerald-950 hover:bg-emerald-200/60 transition-all";
        qPane.scrollIntoView({ behavior: "smooth", block: "start" });
      } else {
        pBtn.className = "py-2 rounded-xl text-xs font-bold bg-stone-800 text-stone-50 shadow-sm transition-all";
        qBtn.className = "py-2 rounded-xl text-xs font-bold text-emerald-950 hover:bg-emerald-200/60 transition-all";
        pPane.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }
    if ($("r-mob-tab-passage")) $("r-mob-tab-passage").addEventListener("click", () => setMobileReadingTab("passage"));
    if ($("r-mob-tab-questions")) $("r-mob-tab-questions").addEventListener("click", () => setMobileReadingTab("questions"));

    $("btn-clear-history").addEventListener("click", () => {
      if (state.user) {
        state.user.history = [];
        saveCurrentUser();
        renderDashboard();
      }
      showToast("History cleared.", "info");
    });
  }

  window.addEventListener("DOMContentLoaded", () => {
    bindEvents();
    if (window.lucide) window.lucide.createIcons();

    const splash = $("splash-overlay");
    if (splash) {
      setTimeout(() => {
        splash.classList.add("splash-exit");
        setTimeout(() => splash.remove(), 460);
      }, 1150);
    }

    try {
      const activeEmail = localStorage.getItem(STORAGE_SESSION_KEY);
      if (activeEmail) {
        const map = loadUsersMap();
        if (map[activeEmail]) {
          loginUser(map[activeEmail]);
          return;
        }
      }
    } catch (e) {}
    try { const le = localStorage.getItem(STORAGE_LAST_EMAIL_KEY); if (le) $("login-email").value = le; } catch (e) {}
    showLoginMode();
    try { const le = localStorage.getItem(STORAGE_LAST_EMAIL_KEY); if (le) $("login-email").value = le; } catch (e) {}
    showLoginMode();
    switchView("view-auth");
  });
})();

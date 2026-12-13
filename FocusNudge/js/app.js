(function () {
  const APPS = SAMPLE.apps;
  const DURATIONS = [
    { id: "demo", sec: 15 },
    { id: "25", sec: 25 * 60 },
    { id: "45", sec: 45 * 60 },
    { id: "60", sec: 60 * 60 }
  ];

  function defaultState() {
    return {
      lang: "vi",
      onboarded: false,
      step: 0,
      name: "",
      intention: "study",
      watched: ["instagram", "tiktok", "youtube"],
      dailyGoal: 240,
      customWeekdays: false,
      weekdayGoals: [240, 240, 240, 240, 240, 240, 240],
      limits: { instagram: 45, tiktok: 45, youtube: 60 },
      nudgeEvery: 25,
      notifications: {
        nudge: true,
        goal: true,
        recap: true,
        quiet: false,
        quietFrom: "22:30",
        quietTo: "07:00"
      },
      usageAccess: true,
      dataCleared: false,
      bedtime: {
        enabled: false,
        start: "22:30",
        sleep: "23:00",
        lead: 30,
        completedDays: 2,
        markedOn: ""
      },
      focusSessions: 4,
      pauseGate: { enabled: false, apps: ["instagram", "tiktok"], cooldown: 0, lastAt: 0 },
      dataSource: "live",
      log: {},
      sessCount: {},
      tracker: null,
      nudgeApp: {},
      essential: [],
      catOverride: {},
      morning: { date: "", goal: "study", apps: [], small: "m1", done: false, doneCount: 0 },
      lastSession: null,
      shareHide: false,
      sheetApp: null,
      sheetReason: "",
      focus: {
        status: "idle",
        phase: "focus",
        mode: "study",
        durationSec: 25 * 60,
        allowed: ["notion", "canvas", "zalo"],
        favCalls: true,
        endsAt: null,
        remainingMs: null
      },
      session: { appId: "instagram", minutes: 28, snoozeUntil: 0 },
      view: "home",
      detailId: "instagram",
      statsRange: "week",
      statsCat: "all",
      confirmDelete: false,
      sheet: null,
      toast: ""
    };
  }

  let state = load();
  let toastTimer = 0;
  let pendingStart = null;
  let lastTrackUi = 0;

  function load() {
    const base = defaultState();
    try {
      const raw = JSON.parse(localStorage.getItem("focusnudge.v1") || "null");
      if (!raw || typeof raw !== "object") return base;
      return {
        ...base,
        ...raw,
        notifications: { ...base.notifications, ...(raw.notifications || {}) },
        bedtime: { ...base.bedtime, ...(raw.bedtime || {}) },
        focus: { ...base.focus, ...(raw.focus || {}) },
        session: { ...base.session, ...(raw.session || {}) },
        limits: { ...base.limits, ...(raw.limits || {}) },
        pauseGate: { ...base.pauseGate, ...(raw.pauseGate || {}) },
        morning: { ...base.morning, ...(raw.morning || {}) },
        nudgeApp: { ...base.nudgeApp, ...(raw.nudgeApp || {}) },
        catOverride: { ...base.catOverride, ...(raw.catOverride || {}) },
        essential: Array.isArray(raw.essential) ? raw.essential : base.essential,
        log: raw.log && typeof raw.log === "object" ? raw.log : base.log,
        sessCount: raw.sessCount && typeof raw.sessCount === "object" ? raw.sessCount : base.sessCount,
        sheetApp: null,
        sheetReason: "",
        weekdayGoals: Array.isArray(raw.weekdayGoals) && raw.weekdayGoals.length === 7 ? raw.weekdayGoals : base.weekdayGoals,
        watched: Array.isArray(raw.watched) ? raw.watched : base.watched,
        sheet: null,
        toast: "",
        confirmDelete: false
      };
    } catch (err) {
      return base;
    }
  }

  function save() {
    const skip = { sheet: 1, toast: 1, confirmDelete: 1, sheetApp: 1, sheetReason: 1 };
    const copy = {};
    Object.keys(defaultState()).forEach(function (key) {
      if (!skip[key]) copy[key] = state[key];
    });
    try {
      localStorage.setItem("focusnudge.v1", JSON.stringify(copy));
    } catch (err) { /* private mode */ }
  }

  function t(key, vars) {
    const pack = STRINGS[state.lang] || STRINGS.vi;
    let text = pack[key] || STRINGS.vi[key] || key;
    if (vars) {
      Object.keys(vars).forEach(function (name) {
        text = text.split("{" + name + "}").join(String(vars[name]));
      });
    }
    return text;
  }

  function esc(value) {
    return String(value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function appById(id) {
    return APPS.find(function (app) { return app.id === id; }) || APPS[0];
  }

  function catOf(app) {
    return state.catOverride[app.id] || app.cat;
  }

  function nudgeFor(id) {
    return Number(state.nudgeApp[id]) || state.nudgeEvery;
  }

  function isEssential(id) {
    return state.essential.indexOf(id) !== -1;
  }

  function live() {
    return state.dataSource === "live";
  }

  function dateKey(offset) {
    return iso(dayStart(offset));
  }

  function dayLog(offset) {
    return state.log[dateKey(offset)] || null;
  }

  /* Minutes for one app on a day: offset 0 is today, -1 yesterday... */
  function appMin(id, offset) {
    if (!live()) return offset >= -6 ? SAMPLE.minutes[id][offset + 6] : 0;
    const d = dayLog(offset);
    if (!d || !d[id]) return 0;
    return Math.round(d[id].reduce(function (s, n) { return s + n; }, 0) / 60);
  }

  function hourlyData() {
    if (!live()) return SAMPLE.hourly;
    const arr = [];
    for (let h = 0; h < 24; h += 1) arr.push(0);
    const d = dayLog(0);
    if (d) APPS.forEach(function (a) { if (d[a.id]) d[a.id].forEach(function (s, h) { arr[h] += s / 60; }); });
    return arr.map(function (n) { return Math.round(n); });
  }

  function prevWeekTotal() {
    if (!live()) return SAMPLE.prevWeekMinutes;
    let sum = 0;
    for (let off = -13; off <= -7; off += 1) APPS.forEach(function (a) { sum += appMin(a.id, off); });
    return sum;
  }

  function sessionNow() {
    if (!live()) return state.session;
    const tr = state.tracker;
    return tr ? { appId: tr.appId, minutes: Math.floor((Date.now() - tr.sessStart) / 60000) } : { appId: state.session.appId, minutes: 0 };
  }

  function addSeconds(id, sec, when) {
    const key = iso(when);
    const day = state.log[key] || (state.log[key] = {});
    if (!day[id]) { day[id] = []; for (let h = 0; h < 24; h += 1) day[id].push(0); }
    day[id][when.getHours()] += sec;
  }

  function startTracker(id) {
    if (state.tracker) stopTracker();
    const now = Date.now();
    state.tracker = { appId: id, startedAt: now, sessStart: now, lastTick: now, nudged: false };
    state.session.appId = id;
    state.session.snoozeUntil = 0;
    const key = dateKey(0);
    state.sessCount[key] = (state.sessCount[key] || 0) + 1;
    const day = state.log[key] || (state.log[key] = {});
    if (!day[id]) { day[id] = []; for (let h = 0; h < 24; h += 1) day[id].push(0); }
    save();
  }

  function stopTracker() {
    state.tracker = null;
    save();
    document.title = "FocusNudge";
  }

  function softRender() {
    const c = document.querySelector(".content");
    const top = c ? c.scrollTop : 0;
    render();
    const n = document.querySelector(".content");
    if (n) n.scrollTop = top;
  }

  function tickTracker() {
    const tr = state.tracker;
    if (!tr || !live()) return;
    const now = Date.now();
    document.querySelectorAll("[data-track]").forEach(function (node) { node.textContent = clock(now - tr.startedAt); });
    document.title = "● " + clock(now - tr.startedAt) + " · " + appById(tr.appId).name;
    if (now - tr.lastTick < 1000) return;
    const gap = now - tr.lastTick;
    tr.lastTick = now;
    if (gap > 120000) {
      /* page was closed or the device slept: that time is not recorded */
      tr.sessStart = now;
      save();
      return;
    }
    addSeconds(tr.appId, gap / 1000, new Date(now));
    save();
    const typing = document.activeElement && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName);
    if (!tr.nudged && !state.sheet && nudgeVisible()) {
      tr.nudged = true;
      state.sheet = "nudge";
      save();
      softRender();
      return;
    }
    if (now - lastTrackUi > 30000 && !state.sheet && !typing && state.onboarded) {
      lastTrackUi = now;
      softRender();
    }
  }

  function trackerCard() {
    if (!live() || !hasUsage()) return "";
    const tr = state.tracker;
    if (tr) {
      const app = appById(tr.appId);
      return '<article class="card timer-card"><p class="kicker">' + esc(t("trkRunning")) + "</p>" +
        '<div style="display:flex;gap:8px;align-items:center;justify-content:center">' + appMark(app) + "<strong>" + esc(app.name) + "</strong></div>" +
        '<div class="track-clock" data-track>' + clock(Date.now() - tr.startedAt) + "</div>" +
        '<button class="btn" type="button" data-action="track-stop" style="width:100%">' + esc(t("trkStop")) + "</button>" +
        '<p class="note-inline">' + esc(t("trkNote")) + "</p></article>";
    }
    const list = APPS.filter(function (a) { return state.watched.indexOf(a.id) !== -1; });
    const picks = list.length ? list : APPS.slice(0, 3);
    const cur = picks.some(function (a) { return a.id === state.session.appId; }) ? state.session.appId : picks[0].id;
    return '<article class="card"><h3>' + esc(t("trkTitle")) + '</h3><p class="sub">' + esc(t("trkHint")) + "</p>" +
      '<div class="allow-edit" style="margin:8px 0">' + picks.map(function (a) {
        return '<button type="button" class="chip ' + (a.id === cur ? "is-on" : "") + '" data-action="track-pick" data-id="' + a.id + '">' + esc(a.name) + "</button>";
      }).join("") + "</div>" +
      '<button class="btn" type="button" data-action="track-start" data-id="' + cur + '" style="width:100%">' + esc(t("trkStart")) + "</button>" +
      '<p class="note-inline">' + esc(t("trkNote")) + "</p></article>";
  }

  function sourceCard() {
    return '<article class="card"><h3>' + esc(t("srcTitle")) + '</h3><p class="sub">' + esc(t("srcHint")) + "</p>" +
      '<div class="seg">' + seg("source", "live", t("srcLive"), live()) + seg("source", "sample", t("srcSample"), !live()) + "</div></article>";
  }

  function dayStart(offset) {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() + offset);
    return date;
  }

  function iso(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + d;
  }

  function mondayIndex(date) {
    return (date.getDay() + 6) % 7;
  }

  function goalFor(date) {
    if (!state.customWeekdays) return state.dailyGoal;
    return state.weekdayGoals[mondayIndex(date)];
  }

  function hasUsage() {
    return state.usageAccess && !state.dataCleared;
  }

  function dayTotals() {
    return [0, 1, 2, 3, 4, 5, 6].map(function (index) {
      const date = dayStart(index - 6);
      const byApp = {};
      let total = 0;
      APPS.forEach(function (app) {
        const minutes = hasUsage() ? appMin(app.id, index - 6) : 0;
        byApp[app.id] = minutes;
        total += minutes;
      });
      const goal = goalFor(date);
      const tracked = !live() || !!dayLog(index - 6);
      return {
        date: date,
        label: t("wd" + mondayIndex(date)),
        byApp: byApp,
        total: total,
        goal: goal,
        tracked: tracked,
        met: tracked && total <= goal
      };
    });
  }

  function sumApp(id) {
    if (!hasUsage()) return 0;
    let sum = 0;
    for (let off = -6; off <= 0; off += 1) sum += appMin(id, off);
    return sum;
  }

  function compact(mins) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (state.lang === "vi") {
      if (h && m) return h + "g " + m + "p";
      if (h) return h + "g";
      return m + "p";
    }
    if (h && m) return h + "h " + m + "m";
    if (h) return h + "h";
    return m + "m";
  }

  function longTime(mins) {
    const h = Math.floor(Math.abs(mins) / 60);
    const m = Math.abs(mins) % 60;
    if (state.lang === "vi") {
      if (h && m) return h + " giờ " + m + " phút";
      if (h) return h + " giờ";
      return m + " phút";
    }
    if (h && m) return h + " h " + m + " min";
    if (h) return h + (h === 1 ? " hour" : " hours");
    return m + " min";
  }

  function clock(ms) {
    const total = Math.max(0, Math.ceil(ms / 1000));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const mm = String(m).padStart(2, "0");
    const ss = String(s).padStart(2, "0");
    return h ? h + ":" + mm + ":" + ss : mm + ":" + ss;
  }

  function hourLabel(hour) {
    return String(hour).padStart(2, "0") + ":00";
  }

  function inQuietHours(now) {
    if (!state.notifications.quiet) return false;
    const cur = now.getHours() * 60 + now.getMinutes();
    const from = parseHM(state.notifications.quietFrom);
    const to = parseHM(state.notifications.quietTo);
    if (from === to) return false;
    if (from < to) return cur >= from && cur < to;
    return cur >= from || cur < to;
  }

  function parseHM(value) {
    const parts = String(value || "0:0").split(":");
    return Number(parts[0]) * 60 + Number(parts[1]);
  }

  function partOfDay(hour) {
    if (hour < 11) return "morning";
    if (hour < 18) return "afternoon";
    return "evening";
  }

  function peakHour() {
    let best = 0;
    let hour = 0;
    hourlyData().forEach(function (mins, index) {
      if (mins > best) {
        best = mins;
        hour = index;
      }
    });
    return hour;
  }

  function model() {
    const days = dayTotals();
    const today = days[6];
    const yesterday = days[5];
    const weekTotal = days.reduce(function (sum, day) { return sum + day.total; }, 0);
    const daysMet = days.filter(function (day) { return day.met; }).length;
    const rankedToday = APPS.map(function (app) {
      return { app: app, minutes: today.byApp[app.id] };
    }).sort(function (a, b) { return b.minutes - a.minutes; });
    const rankedWeek = APPS.map(function (app) {
      return { app: app, minutes: sumApp(app.id) };
    }).sort(function (a, b) { return b.minutes - a.minutes; });
    let streak = 0;
    if (today.met) {
      for (let i = 6; i >= 0; i -= 1) {
        if (!days[i].met) break;
        streak += 1;
      }
    } else {
      for (let i = 5; i >= 0; i -= 1) {
        if (!days[i].met) break;
        streak += 1;
      }
    }
    const socialTonight = ["instagram", "tiktok", "youtube"].reduce(function (sum, id) {
      return sum + (SAMPLE.hourly[20] ? 0 : 0) + today.byApp[id];
    }, 0);
    return {
      days: days,
      today: today,
      yesterday: yesterday,
      weekTotal: weekTotal,
      daysMet: daysMet,
      rankedToday: rankedToday,
      rankedWeek: rankedWeek,
      streak: streak,
      todayMet: today.met,
      socialShare: today.total ? socialTonight / today.total : 0,
      studyShare: today.total ? (today.byApp.notion + today.byApp.canvas) / today.total : 0,
      peak: peakHour()
    };
  }

  function insight(data) {
    const hour = hourLabel(data.peak);
    const top = data.rankedToday[0];
    if (!hasUsage()) return "";
    if (!data.today.total) return t("insightNone");
    if (data.socialShare >= 0.45 && data.peak >= 20) return t("insightEve", { hour: hour });
    if (top && catOf(top.app) === "social") return t("insightSocial", { app: top.app.name });
    if (data.studyShare >= 0.25) return t("insightStudy");
    return t("insightGeneric", { hour: hour });
  }

  function insightAction(data) {
    if (!hasUsage() || !data.today.total) return null;
    const top = data.rankedToday[0];
    if (data.socialShare >= 0.45 && data.peak >= 20) return { act: "bed-open", label: t("actBed") };
    if (top && catOf(top.app) === "social") return { act: "go", view: "goals", label: t("actLimit") };
    if (data.studyShare >= 0.25) return { act: "open-mode", mode: "study", label: t("actStudy") };
    return null;
  }

  function insightCard(data) {
    const a = insightAction(data);
    return '<article class="insight"><h3>Smart Insight</h3><p>' + esc(insight(data)) + "</p>" +
      (a ? '<button class="btn-ghost insight-act" type="button" data-action="' + a.act + '"' + (a.view ? ' data-view="' + a.view + '"' : "") + (a.mode ? ' data-mode="' + a.mode + '"' : "") + ">" + esc(a.label) + "</button>" : "") +
      "</article>";
  }

  function suggestion(data) {
    const hour = hourLabel(data.peak);
    const top = data.rankedWeek[0];
    if (state.intention === "study") return t("sugStudy", { hour: hour });
    if (state.intention === "social") return t("sugSocial", { app: top ? top.app.name : "" });
    if (state.intention === "sleep") return t("sugSleep", { lead: state.bedtime.lead });
    return t("sugAware", { hour: hour });
  }

  function limitCopy(appId, minutes) {
    if (isEssential(appId)) return t("essentialNote");
    const limit = Number(state.limits[appId] || 0);
    if (!limit) return t("noLimit");
    const label = compact(limit);
    if (minutes >= limit) return t("limitOver", { limit: label });
    if (minutes >= limit * 0.85) return t("limitNear", { limit: label });
    return t("limitOk", { limit: label });
  }

  function showToast(message) {
    state.toast = message;
    render();
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      state.toast = "";
      const node = document.querySelector(".toast");
      if (node) node.remove();
    }, 2800);
  }

  function go(view) {
    state.view = view;
    state.sheet = null;
    save();
    render();
  }

  function nudgeVisible() {
    if (!hasUsage() || !state.notifications.nudge) return false;
    if (inQuietHours(new Date())) return false;
    if (Date.now() < state.session.snoozeUntil) return false;
    return sessionNow().minutes >= nudgeFor(sessionNow().appId);
  }

  function mark(html) {
    return '<span class="mark" style="background:' + html.color + '">' + esc(html.mark) + "</span>";
  }

  function appMark(app) {
    return '<span class="mark" style="background:' + app.color + '">' + esc(app.mark) + "</span>";
  }

  function emptyState() {
    const deleted = state.dataCleared;
    return (
      '<section class="empty">' +
      "<h3>" + esc(t(deleted ? "emptyDeletedTitle" : "emptyPermTitle")) + "</h3>" +
      "<p>" + esc(t(deleted ? "emptyDeleted" : "emptyPerm")) + "</p>" +
      '<button class="btn" data-action="go" data-view="profile">' + esc(t("openPrivacy")) + "</button>" +
      "</section>"
    );
  }

  function icon(name) {
    const paths = {
      home: '<path d="M4 11.5 12 4l8 7.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1v-8.5Z"/>',
      stats: '<path d="M5 19V10M12 19V5M19 19v-7"/>',
      goals: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="3"/>',
      focus: '<circle cx="12" cy="12" r="7"/><path d="M12 8v5l3 2"/>',
      profile: '<circle cx="12" cy="9" r="3"/><path d="M6 19c1.2-2.5 3-3.8 6-3.8S16.8 16.5 18 19"/>'
    };
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + paths[name] + "</svg>";
  }

  function tabbar() {
    const tabs = [
      ["home", "navHome", "home"],
      ["stats", "navStats", "stats"],
      ["goals", "navGoals", "goals"],
      ["focus", "navFocus", "focus"],
      ["profile", "navProfile", "profile"]
    ];
    return (
      '<nav class="tabbar" aria-label="FocusNudge">' +
      tabs.map(function (tab) {
        const on = state.view === tab[0] || (tab[0] === "stats" && (state.view === "detail" || state.view === "recap"));
        return '<button type="button" data-action="go" data-view="' + tab[0] + '" class="' + (on ? "is-on" : "") + '" aria-current="' + (on ? "page" : "false") + '">' + icon(tab[2]) + esc(t(tab[1])) + "</button>";
      }).join("") +
      "</nav>"
    );
  }

  function runbar() {
    const focus = state.focus;
    if (focus.status === "idle" || state.view === "focus") return "";
    const left = focus.status === "paused" ? focus.remainingMs : focus.endsAt - Date.now();
    const label = focus.phase === "break" ? t("breakLeft") : (focus.mode === "study" ? t("study") : t("pomo"));
    return '<button class="runbar" type="button" data-action="go" data-view="focus"><span>' + esc(label) + '</span><span data-tick>' + clock(left) + "</span></button>";
  }

  function shell(body) {
    return '<div class="screen"><main class="content">' + body + "</main>" + runbar() + tabbar() + "</div>";
  }

  function onboarding() {
    const step = state.step;
    const body = [welcome(), intention(), watch(), goalStep(), permission()][step];
    const nextLabel = step === 4 ? "" : '<button class="btn" type="button" data-action="next">' + esc(t("continue")) + "</button>";
    const back = step === 0 ? "" : '<button class="btn-ghost" type="button" data-action="prev">' + esc(t("back")) + "</button>";
    return (
      '<div class="screen"><main class="content">' +
      '<p class="progress-label">' + esc(t("step", { n: step + 1 })) + "</p>" +
      '<div class="track"><span style="width:' + ((step + 1) * 20) + '%"></span></div>' +
      body +
      "</main>" +
      (step === 4 ? "" : '<footer class="dock">' + back + nextLabel + "</footer>") +
      "</div>"
    );
  }

  function welcome() {
    return (
      "<h2>" + esc(t("welcomeTitle")) + "</h2>" +
      '<p class="sub">' + esc(t("welcomeLead")) + "</p>" +
      langSwitch() +
      '<label class="field">' + esc(t("nameLabel")) +
      '<input id="nameInput" type="text" maxlength="32" placeholder="' + esc(t("namePh")) + '" value="' + esc(state.name) + '">' +
      "</label>"
    );
  }

  function langSwitch() {
    return (
      '<div class="lang-row" style="margin:12px 0">' +
      "<span>" + esc(t("langLabel")) + "</span>" +
      '<button type="button" class="chip ' + (state.lang === "vi" ? "is-on" : "") + '" data-action="lang" data-lang="vi">' + esc(t("langVi")) + "</button>" +
      '<button type="button" class="chip ' + (state.lang === "en" ? "is-on" : "") + '" data-action="lang" data-lang="en">' + esc(t("langEn")) + "</button>" +
      "</div>"
    );
  }

  function intention() {
    const ids = ["study", "social", "sleep", "aware"];
    return (
      "<h2>" + esc(t("intentionTitle")) + "</h2>" +
      '<p class="sub">' + esc(t("intentionHint")) + "</p>" +
      '<div class="choices">' +
      ids.map(function (id) {
        return '<button type="button" class="choice ' + (state.intention === id ? "is-on" : "") + '" data-action="intention" data-id="' + id + '"><strong>' + esc(t("intent_" + id)) + "</strong><span>" + esc(t("intent_" + id + "_d")) + "</span></button>";
      }).join("") +
      "</div>"
    );
  }

  function watch() {
    return (
      "<h2>" + esc(t("watchTitle")) + "</h2>" +
      '<p class="sub">' + esc(t("watchHint")) + "</p>" +
      '<div class="app-grid">' +
      APPS.map(function (app) {
        const on = state.watched.indexOf(app.id) !== -1;
        return '<button type="button" class="app-pick ' + (on ? "is-on" : "") + '" data-action="watch" data-id="' + app.id + '">' + appMark(app) + "<strong>" + esc(app.name) + "</strong></button>";
      }).join("") +
      "</div>"
    );
  }

  function goalStep() {
    return (
      "<h2>" + esc(t("goalTitle")) + "</h2>" +
      '<p class="sub">' + esc(t("goalHint")) + "</p>" +
      presetRow() +
      '<p class="goal-readout">' + esc(longTime(state.dailyGoal)) + "</p>" +
      stepper("goal", state.dailyGoal, 60) +
      '<p class="note-inline">' + esc(t("goalNote")) + "</p>"
    );
  }

  function presetRow() {
    return '<div class="presets">' + [120, 180, 240, 300].map(function (mins) {
      const hours = mins / 60;
      return '<button type="button" class="chip ' + (state.dailyGoal === mins && !state.customWeekdays ? "is-on" : "") + '" data-action="preset" data-min="' + mins + '">' + esc(t("hoursShort", { n: hours })) + "</button>";
    }).join("") + "</div>";
  }

  function stepper(action, value, step, id) {
    const idAttr = id ? ' data-id="' + id + '"' : "";
    const label = action === "limit" && !value ? t("noLimitShort") : compact(value);
    return (
      '<div class="stepper">' +
      '<button type="button" data-action="' + action + '"' + idAttr + ' data-delta="-' + step + '" aria-label="-">−</button>' +
      "<strong>" + esc(label) + "</strong>" +
      '<button type="button" data-action="' + action + '"' + idAttr + ' data-delta="' + step + '" aria-label="+">+</button>' +
      "</div>"
    );
  }

  function permission() {
    return (
      "<h2>" + esc(t("permTitle")) + "</h2>" +
      '<p class="sub">' + esc(t("permBody")) + "</p>" +
      '<p class="sub">' + esc(t("permNote")) + "</p>" +
      '<div class="stack" style="display:grid;gap:8px">' +
      '<button class="btn" type="button" data-action="allow">' + esc(t("permLive")) + "</button>" +
      '<button class="btn-ghost" type="button" data-action="allow-sample">' + esc(t("permAllow")) + "</button>" +
      '<button class="btn-ghost" type="button" data-action="skip-perm">' + esc(t("permSkip")) + "</button>" +
      "</div>"
    );
  }

  function home() {
    const now = new Date();
    const data = model();
    const greet = t("greet_" + partOfDay(now.getHours())) + (state.name ? ", " + state.name : "");
    const date = now.toLocaleDateString(state.lang === "vi" ? "vi-VN" : "en-US", { weekday: "long", day: "numeric", month: "long" });
    let main = "";
    if (!hasUsage()) {
      main = emptyState();
    } else {
      const goal = data.today.goal;
      const total = data.today.total;
      const ratio = goal ? Math.min(total / goal, 1) : 0;
      const C = 2 * Math.PI * 52;
      const delta = total - data.yesterday.total;
      const cmp = delta === 0 ? t("vsSame") : delta < 0 ? t("vsLess", { time: longTime(-delta) }) : t("vsMore", { time: longTime(delta) });
      const status = total < goal ? t("under", { time: longTime(goal - total) }) : total === goal ? t("same") : t("over", { time: longTime(total - goal) });
      const maxBar = Math.max.apply(null, data.rankedToday.map(function (row) { return row.minutes; }).concat([1]));
      main =
        '<article class="ring-card ' + (total > goal ? "is-over" : "") + '">' +
        '<div class="ring-wrap"><div class="ring"><svg viewBox="0 0 120 120" aria-hidden="true"><circle class="ring-track" cx="60" cy="60" r="52"></circle><circle class="ring-val" cx="60" cy="60" r="52" stroke-dasharray="' + C.toFixed(2) + '" stroke-dashoffset="' + (C * (1 - ratio)).toFixed(2) + '"></circle></svg><div class="ring-label"><strong>' + esc(compact(total)) + "</strong><span>" + esc(t("ofGoal", { goal: compact(goal) })) + "</span></div></div>" +
        "<div><p class=\"status\">" + esc(status) + "</p><p class=\"status\">" + esc(cmp) + "</p></div></div>" +
        '<div class="metrics"><div><strong>' + (live() ? "—" : SAMPLE.unlocks) + '</strong><span>' + esc(t("unlocks")) + '</span></div><div><strong>' + (live() ? (state.sessCount[dateKey(0)] || 0) : SAMPLE.sessions) + '</strong><span>' + esc(t("sessions")) + '</span></div><div><strong>' + state.focusSessions + '</strong><span>' + esc(t("focusCount")) + "</span></div></div></article>" +
        '<div class="section-head"><h3>' + esc(t("mostUsed")) + '</h3><button class="linkish" type="button" data-action="go" data-view="stats">' + esc(t("seeAll")) + "</button></div>" +
        data.rankedToday.filter(function (row) { return row.minutes > 0; }).slice(0, 3).map(function (row) {
          return appButton(row.app, row.minutes, maxBar);
        }).join("") +
        insightCard(data);
    }
    const sitting = sittingCard();
    const goalLine = hasUsage() && state.notifications.goal && data.today.total >= data.today.goal * 0.9 && data.today.total < data.today.goal
      ? '<p class="quiet-note">' + esc(t("goalNear", { pct: Math.round(data.today.total / data.today.goal * 100) })) + "</p>"
      : "";
    const recap = hasUsage() && state.notifications.recap
      ? '<button class="linkish" type="button" data-action="go" data-view="recap">' + esc(t("recapLink")) + "</button>"
      : "";
    const bed = state.bedtime.enabled
      ? '<p class="quiet-note">' + esc(t("bedHome", { start: state.bedtime.start, sleep: state.bedtime.sleep })) + "</p>"
      : "";
    return (
      '<div class="top-row"><div><h2>' + esc(greet) + '</h2><p class="date">' + esc(date) + "</p></div></div>" +
      trackerCard() + main + sitting + goalLine + bed + morningNote() + quickActions() + recap
    );
  }

  function morningNote() {
    const m = state.morning;
    if (m.date !== iso(new Date())) return "";
    return '<p class="quiet-note">' + esc(t("miHome", { goal: t("mi_" + m.goal), small: t("miSmall_" + m.small) })) + (m.done ? " ✓" : "") + "</p>";
  }

  function sittingCard() {
    if (!hasUsage()) return "";
    if (inQuietHours(new Date())) return '<p class="quiet-note">' + esc(t("quietNote")) + "</p>";
    if (!state.notifications.nudge) return "";
    if (Date.now() < state.session.snoozeUntil) return "";
    const app = appById(state.session.appId);
    if (sessionNow().minutes < nudgeFor(sessionNow().appId)) return "";
    return '<button class="sitting" type="button" data-action="open-nudge"><span><strong>' + esc(t("sitting", { app: app.name, time: longTime(sessionNow().minutes) })) + '</strong></span><span>' + esc(t("sittingCta")) + "</span></button>";
  }

  function quickActions() {
    const live = state.focus.status !== "idle";
    return (
      '<div class="section-head"><h3>' + esc(t("qaTitle")) + "</h3></div>" +
      '<div class="qa">' +
      qaButton("study", t("qaStudy"), live && state.focus.mode === "study") +
      qaButton("pomo", t("qaTimer"), live && state.focus.mode === "pomodoro") +
      '<button type="button" class="' + (state.bedtime.enabled ? "is-live" : "") + '" data-action="bed-open"><strong>' + esc(t("qaBed")) + "</strong><small>" + esc(state.bedtime.enabled ? t("on") : t("off")) + "</small></button>" +
      "</div>"
    );
  }

  function qaButton(mode, label, live) {
    return '<button type="button" class="' + (live ? "is-live" : "") + '" data-action="open-mode" data-mode="' + mode + '"><strong>' + esc(label) + "</strong><small>" + esc(live ? t("running") : t("off")) + "</small></button>";
  }

  function appButton(app, minutes, max) {
    const width = Math.max(6, Math.round(minutes / max * 100));
    const limit = Number(state.limits[app.id] || 0);
    const over = limit && minutes >= limit && !isEssential(app.id);
    return (
      '<button class="app-row" type="button" data-action="open-app" data-id="' + app.id + '">' +
      appMark(app) +
      '<span class="grow"><span class="name">' + esc(app.name) + '</span><span class="barline"><span class="' + (over ? "is-over" : "") + '" style="width:' + width + '%"></span></span></span>' +
      '<span class="time">' + esc(compact(minutes)) + "</span></button>"
    );
  }

  function stats() {
    if (!hasUsage()) return "<h2>" + esc(t("statsTitle")) + "</h2>" + emptyState();
    const data = model();
    const rangeWeek = state.statsRange === "week";
    const rows = (rangeWeek ? data.rankedWeek : data.rankedToday).filter(function (row) {
      return state.statsCat === "all" || catOf(row.app) === state.statsCat;
    });
    const max = Math.max.apply(null, data.days.map(function (day) { return Math.max(day.total, day.goal); }).concat([1]));
    const chart = rangeWeek ? weekChart(data, max) : hourChart(data);
    const cats = ["all", "social", "entertainment", "communication", "study", "other"];
    return (
      "<h2>" + esc(t("statsTitle")) + "</h2>" +
      '<div class="seg" role="tablist">' +
      seg("range", "day", t("statsToday"), state.statsRange === "day") +
      seg("range", "week", t("statsWeek"), rangeWeek) +
      "</div>" +
      '<article class="card">' + chart + '<p class="legend">' + esc(rangeWeek ? t("goalLine") : t("peak", { hour: hourLabel(data.peak) })) + "</p></article>" +
      (rangeWeek ? weekCompare(data) : "") +
      '<div class="filters">' + cats.map(function (cat) {
        return '<button type="button" class="chip ' + (state.statsCat === cat ? "is-on" : "") + '" data-action="cat" data-cat="' + cat + '">' + esc(t(cat === "all" ? "all" : "cat_" + cat)) + "</button>";
      }).join("") + "</div>" +
      "<h3>" + esc(t("byApp")) + "</h3>" +
      (rows.length ? rows.map(function (row) {
        const maxRow = rows[0].minutes || 1;
        return appButton(row.app, row.minutes, maxRow);
      }).join("") : '<p class="sub">' + esc(t("emptyFilter")) + "</p>") +
      '<button class="btn" type="button" data-action="go" data-view="recap">' + esc(t("weeklyRecap")) + "</button>"
    );
  }

  function weekCompare(data) {
    const delta = data.weekTotal - prevWeekTotal();
    const cmp = delta === 0 ? t("vsLastSame") : delta < 0 ? t("vsLastLess", { time: longTime(-delta) }) : t("vsLastMore", { time: longTime(delta) });
    return '<p class="quiet-note">' + esc(cmp) + "</p>";
  }

  function seg(action, id, label, on) {
    return '<button type="button" data-action="' + action + '" data-id="' + id + '" class="' + (on ? "is-on" : "") + '">' + esc(label) + "</button>";
  }

  function weekChart(data, max) {
    const line = Math.min(100, (data.today.goal / max) * 100);
    return '<div class="plot"><i class="goal-line" style="bottom:' + line + '%"></i>' + data.days.map(function (day) {
      const height = Math.max(4, Math.round(day.total / max * 100));
      return '<div class="bar-col"><span class="bar-slot"><i class="' + (day.total > day.goal ? "is-over" : "") + '" style="height:' + height + '%"></i></span><span>' + esc(day.label) + "</span></div>";
    }).join("") + "</div>";
  }

  function hourChart(data) {
    const hours = hourlyData().map(function (mins, hour) { return { hour: hour, mins: mins }; }).filter(function (item) { return live() || item.hour >= 7; });
    const max = Math.max.apply(null, hours.map(function (item) { return item.mins; }).concat([1]));
    return '<div class="plot hours">' + hours.map(function (item) {
      const height = Math.max(4, Math.round(item.mins / max * 100));
      const label = item.hour % 3 === 0 ? String(item.hour) : "";
      return '<div class="bar-col"><span class="bar-slot"><i class="' + (item.hour === data.peak ? "is-peak" : "") + '" style="height:' + height + '%"></i></span><span>' + label + "</span></div>";
    }).join("") + "</div>";
  }

  function detail() {
    const app = appById(state.detailId);
    const data = model();
    if (!hasUsage()) return '<button class="linkish" type="button" data-action="go" data-view="stats">' + esc(t("back")) + "</button>" + emptyState();
    const todayMin = data.today.byApp[app.id];
    const weekMin = sumApp(app.id);
    const series = data.days.map(function (day) { return day.byApp[app.id]; });
    const max = Math.max.apply(null, series.concat([1]));
    const limit = Number(state.limits[app.id] || 0);
    return (
      '<button class="linkish" type="button" data-action="go" data-view="stats">' + esc(t("back")) + "</button>" +
      '<div class="top-row" style="margin:12px 0"><div style="display:flex;gap:10px;align-items:center">' + appMark(app) + "<div><h2 style=\"margin:0\">" + esc(app.name) + "</h2><p class=\"date\">" + esc(t("cat_" + catOf(app))) + "</p></div></div></div>" +
      '<div class="stat-grid"><article><span>' + esc(t("todayLabel")) + "</span><strong>" + esc(compact(todayMin)) + '</strong></article><article><span>' + esc(t("weekLabel")) + "</span><strong>" + esc(compact(weekMin)) + "</strong></article></div>" +
      '<article class="card" style="margin-top:12px"><div class="plot">' + series.map(function (mins, index) {
        return '<div class="bar-col"><span class="bar-slot"><i style="height:' + Math.max(4, Math.round(mins / max * 100)) + '%"></i></span><span>' + esc(data.days[index].label) + "</span></div>";
      }).join("") + "</div></article>" +
      '<article class="card"><div class="row-between"><div><h3>' + esc(t("appLimits")) + "</h3><p class=\"sub\" style=\"margin:4px 0 0\">" + esc(limitCopy(app.id, todayMin)) + "</p></div>" +
      stepper("limit", limit, 15) + "</div><p class=\"note-inline\">" + esc(t("detailHint")) + "</p>" +
      "</article>" + detailExtras(app, todayMin, limit)
    );
  }

  function switchId(action, id, on) {
    return '<button type="button" class="switch ' + (on ? "is-on" : "") + '" data-action="' + action + '" data-id="' + id + '" aria-pressed="' + (on ? "true" : "false") + '"><i></i></button>';
  }

  function detailExtras(app, todayMin, limit) {
    const ess = isEssential(app.id);
    const cats = ["social", "entertainment", "communication", "study", "other"];
    const hit = limit && todayMin >= limit && !ess
      ? '<button class="sitting" type="button" data-action="open-limit" data-id="' + app.id + '"><span><strong>' + esc(t("limitHit", { app: app.name })) + "</strong></span><span>" + esc(t("limitHitCta")) + "</span></button>"
      : "";
    const gate = state.pauseGate.enabled && state.pauseGate.apps.indexOf(app.id) !== -1
      ? '<button class="btn-ghost" type="button" data-action="gate-try" data-id="' + app.id + '" style="width:100%;margin-bottom:12px">' + esc(t("gateTry")) + "</button>"
      : "";
    return hit +
      '<article class="card"><div class="row-between"><div><h3>' + esc(t("nudgeThr")) + '</h3><p class="sub" style="margin:4px 0 0">' + esc(t("nudgeThrHint")) + "</p></div>" +
      stepper("nthr", nudgeFor(app.id), 5, app.id) + "</div>" +
      '<div class="row-between" style="margin-top:12px"><div><h3>' + esc(t("essentialTitle")) + '</h3><p class="sub" style="margin:4px 0 0">' + esc(t("essentialHint")) + "</p></div>" +
      switchId("toggle-essential", app.id, ess) + "</div></article>" +
      '<article class="card"><h3>' + esc(t("catEdit")) + '</h3><div class="allow-edit" style="margin-top:8px">' +
      cats.map(function (cat) {
        return '<button type="button" class="chip ' + (catOf(app) === cat ? "is-on" : "") + '" data-action="set-cat" data-id="' + app.id + '" data-cat="' + cat + '">' + esc(t("cat_" + cat)) + "</button>";
      }).join("") + "</div></article>" + gate;
  }

  function recap() {
    if (!hasUsage()) return "<h2>" + esc(t("recapTitle")) + "</h2>" + emptyState();
    const data = model();
    const delta = data.weekTotal - prevWeekTotal();
    const cmp = delta === 0 ? t("vsLastSame") : delta < 0 ? t("vsLastLess", { time: longTime(-delta) }) : t("vsLastMore", { time: longTime(delta) });
    const top = data.rankedWeek[0];
    return (
      '<p class="kicker">' + esc(t("recapKicker")) + "</p>" +
      "<h2>" + esc(t("recapTitle")) + "</h2>" +
      '<article class="card"><span class="meta">' + esc(t("recapTotal")) + '</span><p class="goal-readout" style="margin:4px 0">' + esc(longTime(data.weekTotal)) + "</p><p>" + esc(cmp) + "</p></article>" +
      '<div class="stat-grid">' +
      "<article><span>" + esc(t("topApp")) + "</span><strong>" + esc(top.minutes ? top.app.name : "—") + "</strong><span>" + esc(compact(top.minutes)) + "</span></article>" +
      "<article><span>" + esc(t("daysMet")) + "</span><strong>" + data.daysMet + " / 7</strong></article>" +
      "<article><span>" + esc(t("focusDone")) + "</span><strong>" + state.focusSessions + "</strong></article>" +
      "</div>" +
      '<article class="suggest" style="margin-top:12px"><h3>' + esc(t("nextStep")) + "</h3><p>" + esc(suggestion(data)) + "</p></article>" +
      '<button class="btn" type="button" data-action="open-share" style="margin-top:12px;width:100%">' + esc(t("shareOpen")) + "</button>"
    );
  }

  function goals() {
    const data = hasUsage() ? model() : null;
    const watched = APPS.filter(function (app) { return state.watched.indexOf(app.id) !== -1; });
    const list = watched.length ? watched : APPS.slice(0, 3);
    let streakText = t("streakZero");
    if (data && data.streak > 0 && data.todayMet) streakText = t("streakToday", { n: data.streak });
    else if (data && data.streak > 0) streakText = t("streakRun", { n: data.streak });
    const badges = [];
    if (state.focusSessions > 0) badges.push(t("badgeFocus"));
    if (data && data.daysMet > 0) badges.push(t("badgeWeek"));
    if (data && data.streak >= 3) badges.push(t("badgeStreak3"));
    if (state.morning.doneCount > 0) badges.push(t("badgeMorning"));
    if (state.bedtime.completedDays >= 3) badges.push(t("badgeBed"));
    if (state.focusSessions >= 5) badges.push(t("badgeFocus5"));
    return (
      "<h2>" + esc(t("goalsTitle")) + "</h2>" +
      morningCard() +
      '<article class="card"><div class="row-between"><div><h3>' + esc(t("dailyGoal")) + "</h3><p class=\"goal-readout\" style=\"font-size:28px\">" + esc(longTime(state.dailyGoal)) + "</p></div>" + stepper("goal", state.dailyGoal, 15) + "</div>" +
      presetRow() +
      '<div class="row-between" style="margin-top:8px"><div><h3>' + esc(t("byWeekday")) + '</h3><p class="sub">' + esc(t("byWeekdayHint")) + "</p></div>" +
      switchBtn("toggle-weekday", state.customWeekdays) + "</div>" +
      (state.customWeekdays ? weekEditors() : "") +
      "</article>" +
      '<article class="card"><h3>' + esc(t("appLimits")) + '</h3><p class="sub">' + esc(t("limitHint")) + "</p>" +
      list.map(function (app) {
        const limit = Number(state.limits[app.id] || 0);
        return '<div class="limit-row row-between"><div style="display:flex;gap:8px;align-items:center">' + appMark(app) + "<div><strong>" + esc(app.name) + "</strong><div class=\"meta\">" + esc(limit ? compact(limit) : t("noLimitShort")) + "</div></div></div>" + stepper("limit", limit, 15, app.id) + "</div>";
      }).join("") +
      "</article>" +
      '<article class="card"><h3>' + esc(t("streakTitle")) + "</h3><p>" + esc(data ? streakText : t("emptyPerm")) + "</p>" +
      '<p class="note-inline">' + esc(t("streakFocusLine", { n: state.focusSessions })) + "</p>" +
      (badges.length ? '<div class="badges">' + badges.map(function (badge) { return "<span>" + esc(badge) + "</span>"; }).join("") + "</div>" : "") +
      "</article>"
    );
  }

  function morningCard() {
    const m = state.morning;
    const set = m.date === iso(new Date());
    const watched = APPS.filter(function (a) { return state.watched.indexOf(a.id) !== -1; });
    function chips(action, ids, current, label, multi) {
      return '<div class="allow-edit" style="margin:6px 0 10px">' + ids.map(function (id) {
        const on = multi ? current.indexOf(id) !== -1 : current === id;
        return '<button type="button" class="chip ' + (on ? "is-on" : "") + '" data-action="' + action + '" data-id="' + id + '">' + esc(label(id)) + "</button>";
      }).join("") + "</div>";
    }
    return (
      '<article class="card"><h3>' + esc(t("miTitle")) + '</h3><p class="sub">' + esc(t("miHint")) + "</p>" +
      '<p class="meta">' + esc(t("miMain")) + "</p>" +
      chips("mi-goal", ["study", "social", "sleep"], m.goal, function (id) { return t("mi_" + id); }) +
      '<p class="meta">' + esc(t("miApps")) + "</p>" +
      chips("mi-app", watched.map(function (a) { return a.id; }), m.apps, function (id) { return appById(id).name; }, true) +
      '<p class="meta">' + esc(t("miSmallLbl")) + "</p>" +
      chips("mi-small", ["m1", "m2", "m3"], m.small, function (id) { return t("miSmall_" + id); }) +
      '<div class="dock" style="padding:0;margin-top:4px"><button class="btn" type="button" data-action="mi-set">' + esc(t(set ? "miUpdate" : "miSet")) + "</button>" +
      (set ? '<button class="btn-ghost" type="button" data-action="mi-done" ' + (m.done ? "disabled" : "") + ">" + esc(t(m.done ? "miDone" : "miMarkDone")) + "</button>" : "") +
      "</div>" + (set ? "" : '<p class="note-inline">' + esc(t("miNotSet")) + "</p>") + "</article>"
    );
  }

  function weekEditors() {
    return '<div class="week-grid">' + state.weekdayGoals.map(function (mins, index) {
      return "<label>" + esc(t("wd" + index)) +
        '<button type="button" data-action="wgoal" data-index="' + index + '" data-delta="-15">−</button>' +
        "<strong>" + esc(compact(mins)) + "</strong>" +
        '<button type="button" data-action="wgoal" data-index="' + index + '" data-delta="15">+</button></label>';
    }).join("") + "</div>";
  }

  function switchBtn(action, on) {
    return '<button type="button" class="switch ' + (on ? "is-on" : "") + '" data-action="' + action + '" aria-pressed="' + (on ? "true" : "false") + '"><i></i></button>';
  }

  function focusScreen() {
    const focus = state.focus;
    if (focus.status !== "idle") return liveSession();
    return (
      "<h2>" + esc(t("focusTitle")) + "</h2>" +
      '<div class="seg">' +
      seg("mode", "study", t("study"), focus.mode === "study") +
      seg("mode", "pomodoro", t("pomo"), focus.mode === "pomodoro") +
      "</div>" +
      "<h3>" + esc(t("duration")) + "</h3>" +
      '<div class="presets">' + DURATIONS.map(function (item) {
        const on = focus.durationSec === item.sec;
        const label = item.id === "demo" ? t("durDemo") : item.id;
        return '<button type="button" class="chip ' + (on ? "is-on" : "") + '" data-action="duration" data-sec="' + item.sec + '">' + esc(label) + (item.id === "demo" ? "<small>" + esc(t("demoTag")) + "</small>" : "") + "</button>";
      }).join("") + "</div>" +
      (focus.mode === "study" ? allowList() : '<p class="sub">' + esc(t("pomoHint")) + "</p>") +
      '<button class="btn" type="button" data-action="start-focus">' + esc(t("start")) + "</button>" + lastCard() +
      bedtimeCard()
    );
  }

  function allowList() {
    return (
      '<h3>' + esc(t("allow")) + '</h3><p class="sub">' + esc(t("allowHint")) + "</p>" +
      '<div class="allow-edit">' + APPS.map(function (app) {
        const on = state.focus.allowed.indexOf(app.id) !== -1;
        return '<button type="button" class="chip ' + (on ? "is-on" : "") + '" data-action="allow" data-id="' + app.id + '">' + esc(app.name) + "</button>";
      }).join("") + "</div>" +
      toggleRow("toggle-fav", t("favCalls"), state.focus.favCalls)
    );
  }

  function lastCard() {
    const s = state.lastSession;
    if (!s) return "";
    const mins = Math.max(1, Math.round(s.sec / 60));
    return '<p class="quiet-note" style="margin-top:12px">' + esc(t("lastSess", { mode: s.mode === "study" ? t("study") : t("pomo"), time: longTime(mins), res: t(s.done ? "lastDone" : "lastEarly") })) + "</p>";
  }

  function liveSession() {
    const focus = state.focus;
    const left = focus.status === "paused" ? focus.remainingMs : focus.endsAt - Date.now();
    const onBreak = focus.phase === "break";
    const title = onBreak ? t("breakLeft") : (focus.mode === "study" ? t("study") : t("pomo"));
    const banner = onBreak ? t("breakBanner") : t("quietBanner");
    const allowed = focus.allowed.map(appById);
    return (
      '<article class="timer-card card"><p class="kicker">' + esc(title) + '</p><div class="clock" data-tick>' + clock(left) + '</div><p class="sub">' + esc(onBreak ? t("breakLeft") : t("focusLeft")) + "</p></article>" +
      '<p class="banner">' + esc(banner) + "</p>" +
      (focus.mode === "study" && !onBreak ? '<div class="allow-edit" style="margin-bottom:12px">' + allowed.map(function (app) {
        return '<span class="chip is-on">' + esc(app.name) + "</span>";
      }).join("") + "</div>" : "") +
      '<div class="dock" style="padding:0">' +
      (onBreak
        ? '<button class="btn" type="button" data-action="skip-break">' + esc(t("skipBreak")) + "</button>"
        : '<button class="btn-ghost" type="button" data-action="pause">' + esc(focus.status === "paused" ? t("resume") : t("pause")) + '</button><button class="btn" type="button" data-action="end-focus">' + esc(t("end")) + "</button>") +
      "</div>" +
      bedtimeCard()
    );
  }

  function bedtimeCard() {
    return gateCard() + bedtimeOnly();
  }

  function gateCard() {
    const g = state.pauseGate;
    let html = '<article class="card"><div class="row-between"><div><h3>' + esc(t("gateTitle")) + '</h3><p class="sub">' + esc(t("gateHint")) + "</p></div>" + switchBtn("toggle-gate", g.enabled) + "</div>";
    if (g.enabled) {
      html += '<div class="allow-edit" style="margin:8px 0">' + APPS.map(function (app) {
        return '<button type="button" class="chip ' + (g.apps.indexOf(app.id) !== -1 ? "is-on" : "") + '" data-action="gate-app" data-id="' + app.id + '">' + esc(app.name) + "</button>";
      }).join("") + "</div>" +
      '<p class="meta">' + esc(t("gateCool")) + "</p>" +
      '<div class="allow-edit" style="margin:6px 0 10px">' +
      '<button type="button" class="chip ' + (g.cooldown === 0 ? "is-on" : "") + '" data-action="gate-cool" data-min="0">' + esc(t("gateEvery0")) + "</button>" +
      '<button type="button" class="chip ' + (g.cooldown === 30 ? "is-on" : "") + '" data-action="gate-cool" data-min="30">' + esc(t("gateEvery30")) + "</button></div>" +
      '<button class="btn-ghost" type="button" data-action="gate-try" style="width:100%">' + esc(t("gateTry")) + "</button>";
    }
    return html + "</article>";
  }

  function bedtimeOnly() {
    const bed = state.bedtime;
    const marked = bed.markedOn === iso(new Date());
    return (
      '<article class="card" id="bedtime"><div class="row-between"><div><h3>' + esc(t("bedTitle")) + "</h3><p class=\"sub\">" + esc(t("bedHint")) + "</p></div>" +
      switchBtn("toggle-bed", bed.enabled) + "</div>" +
      (bed.enabled ? (
        '<div class="times"><label class="field">' + esc(t("bedStart")) + '<input class="inline-time" type="time" data-action="bed-time" data-key="start" value="' + esc(bed.start) + '"></label>' +
        '<label class="field">' + esc(t("bedSleep")) + '<input class="inline-time" type="time" data-action="bed-time" data-key="sleep" value="' + esc(bed.sleep) + '"></label></div>' +
        '<div class="presets"><button type="button" class="chip ' + (bed.lead === 15 ? "is-on" : "") + '" data-action="lead" data-min="15">' + esc(t("lead15")) + '</button><button type="button" class="chip ' + (bed.lead === 30 ? "is-on" : "") + '" data-action="lead" data-min="30">' + esc(t("lead30")) + "</button></div>" +
        '<button class="btn-ghost" type="button" data-action="bed-mark" ' + (marked ? "disabled" : "") + ">" + esc(marked ? t("bedMarked") : t("bedMark")) + "</button>" +
        '<p class="note-inline">' + esc(t("bedDays", { n: bed.completedDays })) + "</p>" +
        '<p class="note-inline">' + esc(t("bedSuggest")) + "</p>"
      ) : "") +
      "</article>"
    );
  }

  function profile() {
    const note = state.notifications;
    return (
      "<h2>" + esc(t("profileTitle")) + "</h2>" +
      '<label class="field">' + esc(t("name")) + '<input id="nameInput" type="text" maxlength="32" value="' + esc(state.name) + '"></label>' +
      langSwitch() +
      sourceCard() +
      '<article class="card"><h3>' + esc(t("notif")) + "</h3>" +
      toggleRow("toggle-nudge", t("nudgeToggle"), note.nudge) +
      toggleRow("toggle-goal", t("goalToggle"), note.goal) +
      toggleRow("toggle-recap", t("recapToggle"), note.recap) +
      toggleRow("toggle-quiet", t("quietToggle"), note.quiet) +
      (note.quiet ? '<div class="times"><label class="field">' + esc(t("quietFrom")) + '<input class="inline-time" type="time" data-action="quiet-time" data-key="quietFrom" value="' + esc(note.quietFrom) + '"></label><label class="field">' + esc(t("quietTo")) + '<input class="inline-time" type="time" data-action="quiet-time" data-key="quietTo" value="' + esc(note.quietTo) + '"></label></div>' : "") +
      "<h3 style=\"margin-top:12px\">" + esc(t("freq")) + "</h3>" +
      '<div class="choices" style="margin-top:8px">' +
      freqBtn(25, "freqNormal") + freqBtn(40, "freqFewer") +
      "</div></article>" +
      '<article class="card"><h3>' + esc(t("privacy")) + "</h3>" +
      help("priv1t", "priv1") + help("priv2t", "priv2") + help("priv3t", "priv3") +
      '<div class="row-between" style="margin-top:12px"><div><h3>' + esc(t("usage")) + "</h3><p class=\"sub\">" + esc(t(state.usageAccess ? "usageOn" : "usageOff")) + "</p></div>" +
      switchBtn("toggle-usage", state.usageAccess) + "</div>" +
      '<p class="note-inline">' + esc(t("usageGuide")) + "</p>" +
      '<button class="btn-warn" type="button" data-action="delete-data" style="margin-top:12px">' + esc(t(state.confirmDelete ? "deleteConfirm" : "delete")) + "</button>" +
      (state.dataCleared ? '<button class="btn" type="button" data-action="restore" style="margin-top:8px">' + esc(t("restore")) + "</button>" : "") +
      "</article>" +
      '<article class="card">' + help("about", "aboutBody") + help("help", "helpBody") +
      '<button class="btn-ghost" type="button" data-action="replay" style="margin-top:12px">' + esc(t("replay")) + "</button></article>"
    );
  }

  function freqBtn(mins, key) {
    return '<button type="button" class="choice ' + (state.nudgeEvery === mins ? "is-on" : "") + '" data-action="freq" data-min="' + mins + '"><strong>' + esc(t(key)) + "</strong></button>";
  }

  function toggleRow(action, label, on) {
    return '<div class="row-between limit-row"><span>' + esc(label) + "</span>" + switchBtn(action, on) + "</div>";
  }

  function help(titleKey, bodyKey) {
    return '<div class="help-block"><h3>' + esc(t(titleKey)) + "</h3><p>" + esc(t(bodyKey)) + "</p></div>";
  }

  function screen() {
    if (state.view === "stats") return stats();
    if (state.view === "detail") return detail();
    if (state.view === "recap") return recap();
    if (state.view === "goals") return goals();
    if (state.view === "focus") return focusScreen();
    if (state.view === "profile") return profile();
    return home();
  }

  function nudgeSheet() {
    const app = appById(state.session.appId);
    const off = !state.notifications.nudge;
    return (
      '<div class="sheet-back" data-action="close-sheet"><div class="sheet" role="dialog" aria-modal="true" aria-labelledby="nudgeTitle">' +
      '<div class="handle"></div><p class="kicker">' + esc(t("nudgeKicker")) + "</p>" +
      "<h2 id=\"nudgeTitle\">" + esc(t("nudgeTitle")) + "</h2>" +
      "<p>" + esc(t("nudgeBody", { app: app.name, time: longTime(sessionNow().minutes), threshold: longTime(nudgeFor(state.session.appId)) })) + "</p>" +
      "<p class=\"sub\">" + esc(off ? t("nudgeOff") : t("nudgeChoice")) + "</p>" +
      '<div class="stack">' +
      '<button class="btn" type="button" data-action="nudge-more">' + esc(t("more5")) + "</button>" +
      '<button class="btn-ghost" type="button" data-action="nudge-break">' + esc(t("break5")) + "</button>" +
      '<button class="btn-ghost" type="button" data-action="nudge-done">' + esc(t("imDone")) + "</button>" +
      "</div></div></div>"
    );
  }

  function reasonChips(action, ids, prefix) {
    return '<div class="allow-edit" style="margin:8px 0">' + ids.map(function (id) {
      return '<button type="button" class="chip ' + (state.sheetReason === id ? "is-on" : "") + '" data-action="' + action + '" data-id="' + id + '">' + esc(t(prefix + id)) + "</button>";
    }).join("") + "</div>";
  }

  function gateSheet() {
    const app = appById(state.sheetApp);
    return (
      '<div class="sheet-back" data-action="close-sheet"><div class="sheet" role="dialog" aria-modal="true">' +
      '<div class="handle"></div><p class="kicker">' + esc(t("gateKicker")) + "</p>" +
      "<h2>" + esc(t("gateSheetTitle", { app: app.name })) + "</h2>" +
      '<p class="sub">' + esc(t("gateSheetBody")) + "</p>" +
      reasonChips("gate-why", ["1", "2", "3"], "gateWhy") +
      '<div class="stack">' +
      '<button class="btn" type="button" data-action="gate-go">' + esc(t("gateGo")) + "</button>" +
      '<button class="btn-ghost" type="button" data-action="gate-timer">' + esc(t("gateTimer")) + "</button>" +
      '<button class="btn-ghost" type="button" data-action="gate-back">' + esc(t("gateBack")) + "</button>" +
      "</div></div></div>"
    );
  }

  function limitSheet() {
    const app = appById(state.sheetApp);
    return (
      '<div class="sheet-back" data-action="close-sheet"><div class="sheet" role="dialog" aria-modal="true">' +
      '<div class="handle"></div><p class="kicker">' + esc(t("nudgeKicker")) + "</p>" +
      "<h2>" + esc(t("limitSheetTitle", { app: app.name })) + "</h2>" +
      '<p class="sub">' + esc(t("limitSheetBody")) + "</p>" +
      '<p class="meta">' + esc(t("limitReasonQ")) + "</p>" +
      reasonChips("limit-why", ["1", "2", "3"], "limitR") +
      '<div class="stack">' +
      '<button class="btn" type="button" data-action="limit-stop">' + esc(t("limitStop")) + "</button>" +
      '<button class="btn-ghost" type="button" data-action="limit-break">' + esc(t("limitBreak")) + "</button>" +
      '<button class="btn-ghost" type="button" data-action="limit-extend">' + esc(t("limitExtend")) + "</button>" +
      "</div></div></div>"
    );
  }

  function shareText(data) {
    return state.shareHide
      ? t("shareTextHidden", { days: data.daysMet, focus: state.focusSessions })
      : t("shareText", { time: longTime(data.weekTotal), days: data.daysMet, focus: state.focusSessions });
  }

  function shareSheet() {
    const data = model();
    return (
      '<div class="sheet-back" data-action="close-sheet"><div class="sheet" role="dialog" aria-modal="true">' +
      '<div class="handle"></div><h2>' + esc(t("shareTitle")) + "</h2>" +
      '<div class="share-card"><span>FocusNudge · ' + esc(t("recapKicker")) + "</span><strong>" + esc(state.shareHide ? t("shareHidden") : longTime(data.weekTotal)) + "</strong>" +
      "<span>" + esc(t("shareDays", { n: data.daysMet })) + "</span><span>" + esc(t("shareFocus", { n: state.focusSessions })) + "</span></div>" +
      '<div class="row-between limit-row"><span>' + esc(t("shareHideLbl")) + "</span>" + switchBtn("toggle-share-hide", state.shareHide) + "</div>" +
      '<p class="note-inline">' + esc(t("shareNote")) + "</p>" +
      '<div class="stack">' +
      '<button class="btn" type="button" data-action="share-copy">' + esc(t("shareCopy")) + "</button>" +
      '<button class="btn-ghost" type="button" data-action="close-sheet">' + esc(t("back")) + "</button>" +
      "</div></div></div>"
    );
  }

  function renderStage() {
    const node = document.getElementById("stageCopy");
    if (!node) return;
    const screens = ["Onboarding", "Home", "Stats", "Goals", "Morning Intention", "Live Nudge", "Flexible Limits", "Pause Gate", "Study Mode", "Weekly Recap", "Share Card", "Privacy"];
    node.innerHTML =
      '<p class="kicker">' + esc(t("stageKicker")) + "</p>" +
      "<h1>FocusNudge</h1>" +
      '<p class="words">Awareness · Gentle Control · Progress</p>' +
      '<p class="lead">' + esc(t("stageLead")) + "</p>" +
      '<div class="principles"><article><strong>' + esc(t("p1t")) + "</strong><p>" + esc(t("p1")) + "</p></article>" +
      "<article><strong>" + esc(t("p2t")) + "</strong><p>" + esc(t("p2")) + "</p></article>" +
      "<article><strong>" + esc(t("p3t")) + "</strong><p>" + esc(t("p3")) + "</p></article></div>" +
      '<p class="kicker">' + esc(t("stageList")) + "</p>" +
      "<ul class=\"screen-pills\">" + screens.map(function (name) { return "<li>" + esc(name) + "</li>"; }).join("") + "</ul>" +
      '<p class="note">' + esc(t("stageNote")) + "</p>" +
      langSwitch();
  }

  function render() {
    const root = document.getElementById("app");
    const page = state.onboarded ? shell(screen()) : onboarding();
    root.innerHTML = page;
    if (state.sheet === "nudge") root.insertAdjacentHTML("beforeend", nudgeSheet());
    if (state.sheet === "gate") root.insertAdjacentHTML("beforeend", gateSheet());
    if (state.sheet === "limit") root.insertAdjacentHTML("beforeend", limitSheet());
    if (state.sheet === "share") root.insertAdjacentHTML("beforeend", shareSheet());
    if (state.toast) root.insertAdjacentHTML("beforeend", '<div class="toast" role="status">' + esc(state.toast) + "</div>");
    renderStage();
    document.documentElement.lang = state.lang === "vi" ? "vi" : "en";
    document.title = "FocusNudge";
  }

  function clamp(n, min, max) {
    return Math.min(max, Math.max(min, n));
  }

  function finishOnboarding(allow, source) {
    const input = document.getElementById("nameInput");
    if (input) state.name = input.value.trim();
    state.usageAccess = allow;
    if (source) state.dataSource = source;
    state.dataCleared = false;
    state.onboarded = true;
    state.view = "home";
    save();
    render();
  }

  function startFocus(sec, mode) {
    state.focus.mode = mode || state.focus.mode;
    state.focus.durationSec = sec || state.focus.durationSec;
    state.focus.phase = "focus";
    state.focus.status = "running";
    state.focus.endsAt = Date.now() + state.focus.durationSec * 1000;
    state.focus.remainingMs = null;
    state.view = "focus";
    save();
    render();
  }

  function finishPhase(completed) {
    const focus = state.focus;
    if (focus.phase === "focus") state.lastSession = { mode: focus.mode, sec: focus.durationSec, done: !!completed };
    if (focus.phase === "focus" && completed && focus.mode === "pomodoro") {
      state.focusSessions += 1;
      const breakSec = focus.durationSec <= 20 ? 10 : 5 * 60;
      focus.phase = "break";
      focus.status = "running";
      focus.endsAt = Date.now() + breakSec * 1000;
      save();
      showToast(t("doneToast"));
      return;
    }
    if (focus.phase === "focus" && completed) {
      state.focusSessions += 1;
      focus.status = "idle";
      focus.phase = "focus";
      focus.endsAt = null;
      save();
      showToast(t("doneToast"));
      return;
    }
    if (focus.phase === "break") {
      focus.status = "idle";
      focus.phase = "focus";
      focus.endsAt = null;
      save();
      showToast(t("breakToast"));
      return;
    }
    focus.status = "idle";
    focus.phase = "focus";
    focus.endsAt = null;
    save();
    showToast(t("earlyToast"));
  }

  function onClick(event) {
    const target = event.target.closest("[data-action]");
    if (!target) return;
    if (target.dataset.action === "close-sheet" && event.target !== target) return;
    const action = target.dataset.action;
    if (action === "lang") {
      state.lang = target.dataset.lang === "en" ? "en" : "vi";
      save();
      render();
      return;
    }
    if (action === "next") {
      const input = document.getElementById("nameInput");
      if (input) state.name = input.value.trim();
      state.step = Math.min(4, state.step + 1);
      save();
      render();
      return;
    }
    if (action === "prev") {
      state.step = Math.max(0, state.step - 1);
      save();
      render();
      return;
    }
    if (action === "intention") {
      state.intention = target.dataset.id;
      save();
      render();
      return;
    }
    if (action === "watch") {
      const id = target.dataset.id;
      const index = state.watched.indexOf(id);
      if (index === -1) state.watched.push(id);
      else state.watched.splice(index, 1);
      save();
      render();
      return;
    }
    if (action === "preset") {
      state.dailyGoal = Number(target.dataset.min);
      state.customWeekdays = false;
      save();
      render();
      return;
    }
    if (action === "goal") {
      state.dailyGoal = clamp(state.dailyGoal + Number(target.dataset.delta), 60, 480);
      save();
      render();
      return;
    }
    if (action === "allow" && !state.onboarded) {
      finishOnboarding(true, "live");
      return;
    }
    if (action === "allow-sample") {
      finishOnboarding(true, "sample");
      return;
    }
    if (action === "skip-perm") {
      finishOnboarding(false);
      return;
    }
    if (action === "go") {
      go(target.dataset.view);
      return;
    }
    if (action === "open-app") {
      state.detailId = target.dataset.id;
      go("detail");
      return;
    }
    if (action === "range") {
      state.statsRange = target.dataset.id === "day" ? "day" : "week";
      save();
      render();
      return;
    }
    if (action === "cat") {
      state.statsCat = target.dataset.cat;
      save();
      render();
      return;
    }
    if (action === "limit") {
      const id = target.dataset.id || state.detailId;
      const next = clamp(Number(state.limits[id] || 0) + Number(target.dataset.delta), 0, 180);
      if (next === 0) delete state.limits[id];
      else state.limits[id] = next;
      save();
      render();
      return;
    }
    if (action === "wgoal") {
      const index = Number(target.dataset.index);
      state.weekdayGoals[index] = clamp(state.weekdayGoals[index] + Number(target.dataset.delta), 60, 480);
      save();
      render();
      return;
    }
    if (action === "toggle-weekday") {
      state.customWeekdays = !state.customWeekdays;
      if (state.customWeekdays) state.weekdayGoals = state.weekdayGoals.map(function () { return state.dailyGoal; });
      save();
      render();
      return;
    }
    if (action === "open-nudge") {
      state.sheet = "nudge";
      render();
      return;
    }
    if (action === "close-sheet") {
      pendingStart = null;
      state.sheet = null;
      state.sheetReason = "";
      render();
      return;
    }
    if (action === "nudge-more") {
      state.session.snoozeUntil = Date.now() + 5 * 60 * 1000;
      if (state.tracker) state.tracker.nudged = false;
      state.sheet = null;
      save();
      showToast(t("snoozeToast"));
      return;
    }
    if (action === "nudge-break") {
      state.session.minutes = 0;
      stopTracker();
      state.sheet = null;
      state.focus.phase = "break";
      state.focus.status = "running";
      state.focus.endsAt = Date.now() + 5 * 60 * 1000;
      state.view = "focus";
      save();
      render();
      return;
    }
    if (action === "nudge-done") {
      state.session.minutes = 0;
      stopTracker();
      state.session.snoozeUntil = 0;
      state.sheet = null;
      save();
      showToast(t("doneNudgeToast"));
      return;
    }
    if (action === "open-mode") {
      state.focus.mode = target.dataset.mode === "pomo" ? "pomodoro" : "study";
      if (state.focus.status === "idle") state.view = "focus";
      save();
      render();
      return;
    }
    if (action === "bed-open") {
      state.bedtime.enabled = true;
      state.view = "focus";
      save();
      render();
      const card = document.getElementById("bedtime");
      if (card) card.scrollIntoView({ block: "start" });
      return;
    }
    if (action === "mode") {
      if (state.focus.status !== "idle") return;
      state.focus.mode = target.dataset.id === "pomodoro" ? "pomodoro" : "study";
      save();
      render();
      return;
    }
    if (action === "duration") {
      state.focus.durationSec = Number(target.dataset.sec);
      save();
      render();
      return;
    }
    if (action === "allow") {
      const id = target.dataset.id;
      const index = state.focus.allowed.indexOf(id);
      if (index === -1) state.focus.allowed.push(id);
      else state.focus.allowed.splice(index, 1);
      save();
      render();
      return;
    }
    if (action === "start-focus") {
      startFocus(state.focus.durationSec, state.focus.mode);
      return;
    }
    if (action === "pause") {
      if (state.focus.status === "paused") {
        state.focus.status = "running";
        state.focus.endsAt = Date.now() + state.focus.remainingMs;
      } else {
        state.focus.remainingMs = Math.max(0, state.focus.endsAt - Date.now());
        state.focus.status = "paused";
        state.focus.endsAt = null;
      }
      save();
      render();
      return;
    }
    if (action === "end-focus") {
      const left = state.focus.status === "paused" ? state.focus.remainingMs : state.focus.endsAt - Date.now();
      finishPhase(left <= 1000);
      return;
    }
    if (action === "skip-break") {
      finishPhase(false);
      return;
    }
    if (action === "toggle-bed") {
      state.bedtime.enabled = !state.bedtime.enabled;
      save();
      render();
      return;
    }
    if (action === "lead") {
      state.bedtime.lead = Number(target.dataset.min) === 15 ? 15 : 30;
      save();
      render();
      return;
    }
    if (action === "bed-mark") {
      const today = iso(new Date());
      if (state.bedtime.markedOn !== today) {
        state.bedtime.markedOn = today;
        state.bedtime.completedDays += 1;
        save();
        render();
      }
      return;
    }
    if (action === "source") {
      const next = target.dataset.id === "sample" ? "sample" : "live";
      if (next === "sample" && state.tracker) stopTracker();
      state.dataSource = next;
      save();
      render();
      return;
    }
    if (action === "track-pick") {
      state.session.appId = target.dataset.id;
      save();
      render();
      return;
    }
    if (action === "track-start") {
      const id = target.dataset.id;
      const g = state.pauseGate;
      const cooling = g.cooldown && Date.now() - g.lastAt < g.cooldown * 60 * 1000;
      if (g.enabled && g.apps.indexOf(id) !== -1 && !cooling) {
        g.lastAt = Date.now();
        pendingStart = id;
        state.sheet = "gate";
        state.sheetApp = id;
        state.sheetReason = "";
        save();
        render();
        return;
      }
      startTracker(id);
      render();
      return;
    }
    if (action === "track-stop") {
      const tr = state.tracker;
      const mins = tr ? Math.max(1, Math.round((Date.now() - tr.startedAt) / 60000)) : 0;
      stopTracker();
      showToast(t("trkStopped", { time: longTime(mins) }));
      return;
    }
    if (action === "nthr") {
      const id = target.dataset.id || state.detailId;
      state.nudgeApp[id] = clamp(nudgeFor(id) + Number(target.dataset.delta), 10, 90);
      save();
      render();
      return;
    }
    if (action === "toggle-essential") {
      const id = target.dataset.id;
      const index = state.essential.indexOf(id);
      if (index === -1) state.essential.push(id);
      else state.essential.splice(index, 1);
      save();
      render();
      return;
    }
    if (action === "set-cat") {
      state.catOverride[target.dataset.id] = target.dataset.cat;
      save();
      render();
      return;
    }
    if (action === "open-limit") {
      state.sheet = "limit";
      state.sheetApp = target.dataset.id;
      state.sheetReason = "";
      render();
      return;
    }
    if (action === "limit-why" || action === "gate-why") {
      state.sheetReason = target.dataset.id;
      render();
      return;
    }
    if (action === "limit-extend") {
      const id = state.sheetApp;
      state.limits[id] = Math.min(180, Number(state.limits[id] || 0) + 10);
      state.sheet = null;
      state.sheetReason = "";
      save();
      showToast(t("limitExtToast", { time: longTime(state.limits[id]) }));
      return;
    }
    if (action === "limit-break") {
      state.sheet = null;
      state.sheetReason = "";
      state.focus.phase = "break";
      state.focus.status = "running";
      state.focus.endsAt = Date.now() + 5 * 60 * 1000;
      state.view = "focus";
      save();
      render();
      return;
    }
    if (action === "limit-stop") {
      state.sheet = null;
      state.sheetReason = "";
      save();
      showToast(t("limitStopToast"));
      return;
    }
    if (action === "toggle-gate") {
      state.pauseGate.enabled = !state.pauseGate.enabled;
      save();
      render();
      return;
    }
    if (action === "gate-app") {
      const apps = state.pauseGate.apps;
      const index = apps.indexOf(target.dataset.id);
      if (index === -1) apps.push(target.dataset.id);
      else apps.splice(index, 1);
      save();
      render();
      return;
    }
    if (action === "gate-cool") {
      state.pauseGate.cooldown = Number(target.dataset.min) === 30 ? 30 : 0;
      save();
      render();
      return;
    }
    if (action === "gate-try") {
      const g = state.pauseGate;
      const id = target.dataset.id || g.apps[0];
      if (!id) { showToast(t("gateNone")); return; }
      if (g.cooldown && Date.now() - g.lastAt < g.cooldown * 60 * 1000) { showToast(t("gateCoolToast", { n: g.cooldown })); return; }
      g.lastAt = Date.now();
      state.sheet = "gate";
      state.sheetApp = id;
      state.sheetReason = "";
      save();
      render();
      return;
    }
    if (action === "gate-go" || action === "gate-timer" || action === "gate-back") {
      if (action !== "gate-back" && pendingStart && pendingStart === state.sheetApp) startTracker(pendingStart);
      pendingStart = null;
      state.sheet = null;
      state.sheetReason = "";
      save();
      showToast(t(action === "gate-go" ? "gateGoToast" : action === "gate-timer" ? "gateTimerToast" : "gateBackToast"));
      return;
    }
    if (action === "toggle-fav") {
      state.focus.favCalls = !state.focus.favCalls;
      save();
      render();
      return;
    }
    if (action === "mi-goal") { state.morning.goal = target.dataset.id; save(); render(); return; }
    if (action === "mi-small") { state.morning.small = target.dataset.id; save(); render(); return; }
    if (action === "mi-app") {
      const apps = state.morning.apps;
      const index = apps.indexOf(target.dataset.id);
      if (index === -1) { if (apps.length < 3) apps.push(target.dataset.id); }
      else apps.splice(index, 1);
      save();
      render();
      return;
    }
    if (action === "mi-set") {
      state.morning.date = iso(new Date());
      state.morning.done = false;
      save();
      showToast(t("miToast"));
      return;
    }
    if (action === "mi-done") {
      if (state.morning.date === iso(new Date()) && !state.morning.done) {
        state.morning.done = true;
        state.morning.doneCount += 1;
        save();
        showToast(t("miDoneToast"));
      }
      return;
    }
    if (action === "open-share") {
      state.sheet = "share";
      render();
      return;
    }
    if (action === "toggle-share-hide") {
      state.shareHide = !state.shareHide;
      save();
      render();
      return;
    }
    if (action === "share-copy") {
      const text = shareText(model());
      state.sheet = null;
      try { navigator.clipboard.writeText(text); } catch (err) { /* clipboard unavailable */ }
      showToast(t("shareCopied"));
      return;
    }
    if (action === "toggle-nudge") { state.notifications.nudge = !state.notifications.nudge; save(); render(); return; }
    if (action === "toggle-goal") { state.notifications.goal = !state.notifications.goal; save(); render(); return; }
    if (action === "toggle-recap") { state.notifications.recap = !state.notifications.recap; save(); render(); return; }
    if (action === "toggle-quiet") { state.notifications.quiet = !state.notifications.quiet; save(); render(); return; }
    if (action === "toggle-usage") {
      state.usageAccess = !state.usageAccess;
      save();
      render();
      return;
    }
    if (action === "freq") {
      state.nudgeEvery = Number(target.dataset.min) === 40 ? 40 : 25;
      save();
      render();
      return;
    }
    if (action === "delete-data") {
      if (!state.confirmDelete) {
        state.confirmDelete = true;
        render();
        return;
      }
      state.dataCleared = true;
      state.log = {};
      state.sessCount = {};
      state.tracker = null;
      state.confirmDelete = false;
      state.session.minutes = 0;
      save();
      showToast(t("deletedToast"));
      return;
    }
    if (action === "restore") {
      state.dataCleared = false;
      state.usageAccess = true;
      state.session = { appId: "instagram", minutes: 28, snoozeUntil: 0 };
      save();
      showToast(t("restoreToast"));
      return;
    }
    if (action === "replay") {
      state.onboarded = false;
      state.step = 0;
      save();
      render();
    }
  }

  function onChange(event) {
    const target = event.target;
    if (target.id === "nameInput") {
      state.name = target.value.trim();
      save();
    }
    if (target.dataset.action === "bed-time") {
      state.bedtime[target.dataset.key] = target.value;
      save();
    }
    if (target.dataset.action === "quiet-time") {
      state.notifications[target.dataset.key] = target.value;
      save();
    }
  }

  document.body.addEventListener("click", onClick);
  document.body.addEventListener("change", onChange);
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && state.sheet) {
      state.sheet = null;
      render();
    }
  });

  setInterval(function () {
    tickTracker();
    const focus = state.focus;
    if (focus.status !== "running") return;
    const left = focus.endsAt - Date.now();
    if (left <= 0) {
      finishPhase(true);
      return;
    }
    document.querySelectorAll("[data-tick]").forEach(function (node) {
      node.textContent = clock(left);
    });
  }, 250);

  const hourSum = SAMPLE.hourly.reduce(function (sum, n) { return sum + n; }, 0);
  const todaySum = APPS.reduce(function (sum, app) { return sum + SAMPLE.minutes[app.id][6]; }, 0);
  if (hourSum !== todaySum) console.warn("Sample hourly sum", hourSum, "!= today", todaySum);

  render();
})();

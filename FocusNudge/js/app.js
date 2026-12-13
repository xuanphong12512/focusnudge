(function () {
  const APPS = SAMPLE.apps;
  const KEY = "focusnudge.v2";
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
      dailyGoal: 240,
      limits: { instagram: 45, tiktok: 45, youtube: 60 },
      limitApp: "instagram",
      nudgeEvery: 25,
      nudgeOn: true,
      usageAccess: true,
      dataCleared: false,
      dataSource: "live",
      log: {},
      tracker: null,
      session: { appId: "instagram", minutes: 28, snoozeUntil: 0 },
      focusSessions: 0,
      focus: { status: "idle", durationSec: 25 * 60, endsAt: null, remainingMs: null },
      view: "home",
      detailId: "instagram",
      sheet: null,
      toast: "",
      confirmDelete: false
    };
  }

  const TRANSIENT = { sheet: 1, toast: 1, confirmDelete: 1 };
  let state = load();
  let toastTimer = 0;
  let lastUi = 0;

  function load() {
    const base = defaultState();
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || "null");
      if (!raw || typeof raw !== "object") return base;
      return {
        ...base,
        ...raw,
        limits: { ...base.limits, ...(raw.limits || {}) },
        session: { ...base.session, ...(raw.session || {}) },
        focus: { ...base.focus, ...(raw.focus || {}) },
        log: raw.log && typeof raw.log === "object" ? raw.log : {},
        sheet: null,
        toast: "",
        confirmDelete: false
      };
    } catch (err) {
      return base;
    }
  }

  function save() {
    const copy = {};
    Object.keys(defaultState()).forEach(function (key) {
      if (!TRANSIENT[key]) copy[key] = state[key];
    });
    try { localStorage.setItem(KEY, JSON.stringify(copy)); } catch (err) { /* private mode */ }
  }

  function t(key, vars) {
    const pack = STRINGS[state.lang] || STRINGS.vi;
    let text = pack[key] || STRINGS.vi[key] || key;
    if (vars) Object.keys(vars).forEach(function (name) { text = text.split("{" + name + "}").join(String(vars[name])); });
    return text;
  }

  function esc(value) {
    return String(value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  /* ---------- time + data ---------- */

  function appById(id) { return APPS.find(function (a) { return a.id === id; }) || APPS[0]; }
  function live() { return state.dataSource === "live"; }
  function hasUsage() { return state.usageAccess && !state.dataCleared; }

  function dayStart(offset) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + offset);
    return d;
  }

  function iso(d) {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  function dayLog(offset) { return state.log[iso(dayStart(offset))] || null; }

  /* Minutes for one app on a day: offset 0 = today, -1 = yesterday. */
  function appMin(id, offset) {
    if (!live()) return offset >= -6 ? SAMPLE.minutes[id][offset + 6] : 0;
    const d = dayLog(offset);
    if (!d || !d[id]) return 0;
    return Math.round(d[id].reduce(function (s, n) { return s + n; }, 0) / 60);
  }

  function prevWeekTotal() {
    if (!live()) return SAMPLE.prevWeekMinutes;
    let sum = 0;
    for (let off = -13; off <= -7; off += 1) APPS.forEach(function (a) { sum += appMin(a.id, off); });
    return sum;
  }

  function model() {
    const days = [0, 1, 2, 3, 4, 5, 6].map(function (i) {
      const off = i - 6;
      const date = dayStart(off);
      const byApp = {};
      let total = 0;
      APPS.forEach(function (a) {
        const m = hasUsage() ? appMin(a.id, off) : 0;
        byApp[a.id] = m;
        total += m;
      });
      const tracked = !live() || !!dayLog(off);
      return { label: t("wd" + ((date.getDay() + 6) % 7)), byApp: byApp, total: total, tracked: tracked, met: tracked && total <= state.dailyGoal };
    });
    const rank = function (get) {
      return APPS.map(function (a) { return { app: a, minutes: get(a) }; }).sort(function (x, y) { return y.minutes - x.minutes; });
    };
    return {
      days: days,
      today: days[6],
      yesterday: days[5],
      weekTotal: days.reduce(function (s, d) { return s + d.total; }, 0),
      daysMet: days.filter(function (d) { return d.met; }).length,
      rankedToday: rank(function (a) { return days[6].byApp[a.id]; }),
      rankedWeek: rank(function (a) { return days.reduce(function (s, d) { return s + d.byApp[a.id]; }, 0); })
    };
  }

  function compact(mins) {
    const h = Math.floor(mins / 60), m = mins % 60;
    if (state.lang === "vi") return h && m ? h + "g " + m + "p" : h ? h + "g" : m + "p";
    return h && m ? h + "h " + m + "m" : h ? h + "h" : m + "m";
  }

  function longTime(mins) {
    const h = Math.floor(Math.abs(mins) / 60), m = Math.abs(mins) % 60;
    if (state.lang === "vi") return h && m ? h + " giờ " + m + " phút" : h ? h + " giờ" : m + " phút";
    return h && m ? h + " h " + m + " min" : h ? h + (h === 1 ? " hour" : " hours") : m + " min";
  }

  function clock(ms) {
    const total = Math.max(0, Math.ceil(ms / 1000));
    const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
    const mm = String(m).padStart(2, "0"), ss = String(s).padStart(2, "0");
    return h ? h + ":" + mm + ":" + ss : mm + ":" + ss;
  }

  function clamp(n, min, max) { return Math.min(max, Math.max(min, n)); }

  /* ---------- real-time recording ---------- */

  function sessionNow() {
    if (!live()) return state.session;
    const tr = state.tracker;
    return tr
      ? { appId: tr.appId, minutes: Math.floor((Date.now() - tr.sessStart) / 60000) }
      : { appId: state.session.appId, minutes: 0 };
  }

  function addSeconds(id, sec, when) {
    const key = iso(when);
    const day = state.log[key] || (state.log[key] = {});
    if (!day[id]) { day[id] = []; for (let h = 0; h < 24; h += 1) day[id].push(0); }
    day[id][when.getHours()] += sec;
  }

  function startTracker(id) {
    const now = Date.now();
    state.tracker = { appId: id, startedAt: now, sessStart: now, lastTick: now, nudged: false };
    state.session.appId = id;
    state.session.snoozeUntil = 0;
    const day = state.log[iso(new Date())] || (state.log[iso(new Date())] = {});
    if (!day[id]) { day[id] = []; for (let h = 0; h < 24; h += 1) day[id].push(0); }
    save();
  }

  function stopTracker() {
    state.tracker = null;
    save();
    document.title = "FocusNudge";
  }

  function nudgeVisible() {
    if (!hasUsage() || !state.nudgeOn) return false;
    if (Date.now() < state.session.snoozeUntil) return false;
    return sessionNow().minutes >= state.nudgeEvery;
  }

  function tickTracker() {
    const tr = state.tracker;
    if (!tr || !live()) return;
    const now = Date.now();
    document.querySelectorAll("[data-track]").forEach(function (n) { n.textContent = clock(now - tr.startedAt); });
    document.title = "● " + clock(now - tr.startedAt) + " · " + appById(tr.appId).name;
    if (now - tr.lastTick < 1000) return;
    const gap = now - tr.lastTick;
    tr.lastTick = now;
    if (gap > 120000) { tr.sessStart = now; save(); return; } /* tab closed or device asleep: not recorded */
    addSeconds(tr.appId, gap / 1000, new Date(now));
    save();
    if (!tr.nudged && !state.sheet && nudgeVisible()) {
      tr.nudged = true;
      state.sheet = "nudge";
      save();
      softRender();
      return;
    }
    const typing = document.activeElement && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName);
    if (now - lastUi > 30000 && !state.sheet && !typing && state.onboarded) {
      lastUi = now;
      softRender();
    }
  }

  /* ---------- small UI helpers ---------- */

  function showToast(message) {
    state.toast = message;
    render();
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      state.toast = "";
      const n = document.querySelector(".toast");
      if (n) n.remove();
    }, 2800);
  }

  function go(view) {
    state.view = view;
    state.sheet = null;
    save();
    render();
  }

  function appMark(app) {
    return '<span class="mark" style="background:' + app.color + '">' + esc(app.mark) + "</span>";
  }

  function seg(action, id, label, on) {
    return '<button type="button" data-action="' + action + '" data-id="' + id + '" class="' + (on ? "is-on" : "") + '">' + esc(label) + "</button>";
  }

  function switchBtn(action, on) {
    return '<button type="button" class="switch ' + (on ? "is-on" : "") + '" data-action="' + action + '" aria-pressed="' + (on ? "true" : "false") + '"><i></i></button>';
  }

  function toggleRow(action, label, on) {
    return '<div class="row-between limit-row"><span>' + esc(label) + "</span>" + switchBtn(action, on) + "</div>";
  }

  function stepper(action, value, step, label) {
    return '<div class="stepper"><button type="button" data-action="' + action + '" data-delta="-' + step + '" aria-label="-">−</button><strong>' + esc(label || compact(value)) + '</strong><button type="button" data-action="' + action + '" data-delta="' + step + '" aria-label="+">+</button></div>';
  }

  function icon(name) {
    const p = {
      home: '<path d="M4 11.5 12 4l8 7.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1v-8.5Z"/>',
      stats: '<path d="M5 19V10M12 19V5M19 19v-7"/>',
      goals: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="3"/>',
      focus: '<circle cx="12" cy="12" r="7"/><path d="M12 8v5l3 2"/>',
      profile: '<circle cx="12" cy="9" r="3"/><path d="M6 19c1.2-2.5 3-3.8 6-3.8S16.8 16.5 18 19"/>'
    };
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + p[name] + "</svg>";
  }

  function tabbar() {
    const tabs = [["home", "navHome"], ["stats", "navStats"], ["goals", "navGoals"], ["focus", "navFocus"], ["profile", "navProfile"]];
    return '<nav class="tabbar" aria-label="FocusNudge">' + tabs.map(function (tab) {
      const on = state.view === tab[0] || (tab[0] === "stats" && (state.view === "detail" || state.view === "recap"));
      return '<button type="button" data-action="go" data-view="' + tab[0] + '" class="' + (on ? "is-on" : "") + '" aria-current="' + (on ? "page" : "false") + '">' + icon(tab[0]) + esc(t(tab[1])) + "</button>";
    }).join("") + "</nav>";
  }

  function runbar() {
    const f = state.focus;
    if (f.status === "idle" || state.view === "focus") return "";
    const left = f.status === "paused" ? f.remainingMs : f.endsAt - Date.now();
    return '<button class="runbar" type="button" data-action="go" data-view="focus"><span>' + esc(t("study")) + '</span><span data-tick>' + clock(left) + "</span></button>";
  }

  function shell(body) {
    return '<div class="screen"><main class="content">' + body + "</main>" + runbar() + tabbar() + "</div>";
  }

  function emptyState() {
    const d = state.dataCleared;
    return '<section class="empty"><h3>' + esc(t(d ? "emptyDeletedTitle" : "emptyPermTitle")) + "</h3><p>" + esc(t(d ? "emptyDeleted" : "emptyPerm")) + '</p><button class="btn" data-action="go" data-view="profile">' + esc(t("openPrivacy")) + "</button></section>";
  }

  function langSwitch() {
    return '<div class="lang-row" style="margin:12px 0"><span>' + esc(t("langLabel")) + "</span>" +
      '<button type="button" class="chip ' + (state.lang === "vi" ? "is-on" : "") + '" data-action="lang" data-lang="vi">' + esc(t("langVi")) + "</button>" +
      '<button type="button" class="chip ' + (state.lang === "en" ? "is-on" : "") + '" data-action="lang" data-lang="en">' + esc(t("langEn")) + "</button></div>";
  }

  function appRow(app, minutes, max) {
    const width = Math.max(6, Math.round(minutes / max * 100));
    const limit = Number(state.limits[app.id] || 0);
    const over = limit && minutes >= limit;
    return '<button class="app-row" type="button" data-action="open-app" data-id="' + app.id + '">' + appMark(app) +
      '<span class="grow"><span class="name">' + esc(app.name) + '</span><span class="barline"><span class="' + (over ? "is-over" : "") + '" style="width:' + width + '%"></span></span></span>' +
      '<span class="time">' + esc(compact(minutes)) + "</span></button>";
  }

  function weekChart(days, goal, pick) {
    const vals = days.map(pick);
    const max = Math.max.apply(null, vals.concat(goal ? [goal] : []).concat([1]));
    const line = goal ? '<i class="goal-line" style="bottom:' + Math.min(100, goal / max * 100) + '%"></i>' : "";
    return '<div class="plot">' + line + days.map(function (d, i) {
      const over = goal && vals[i] > goal;
      return '<div class="bar-col"><span class="bar-slot"><i class="' + (over ? "is-over" : "") + '" style="height:' + Math.max(4, Math.round(vals[i] / max * 100)) + '%"></i></span><span>' + esc(d.label) + "</span></div>";
    }).join("") + "</div>";
  }

  /* ---------- onboarding ---------- */

  function onboarding() {
    const step = state.step;
    const body = step === 0 ? goalStep() : permission();
    const nav = step === 0
      ? '<footer class="dock"><button class="btn" type="button" data-action="next">' + esc(t("continue")) + "</button></footer>"
      : "";
    return '<div class="screen"><main class="content"><p class="progress-label">' + esc(t("step", { n: step + 1 })) + '</p><div class="track"><span style="width:' + ((step + 1) * 50) + '%"></span></div>' + body + "</main>" + nav + "</div>";
  }

  function presets() {
    return '<div class="presets">' + [120, 180, 240, 300].map(function (m) {
      return '<button type="button" class="chip ' + (state.dailyGoal === m ? "is-on" : "") + '" data-action="preset" data-min="' + m + '">' + esc(t("hoursShort", { n: m / 60 })) + "</button>";
    }).join("") + "</div>";
  }

  function goalStep() {
    return "<h2>" + esc(t("goalTitle")) + '</h2><p class="sub">' + esc(t("goalHint")) + "</p>" + langSwitch() + presets() +
      '<p class="goal-readout">' + esc(longTime(state.dailyGoal)) + "</p>" + stepper("goal", state.dailyGoal, 60) +
      '<p class="note-inline">' + esc(t("goalNote")) + "</p>";
  }

  function permission() {
    return "<h2>" + esc(t("permTitle")) + '</h2><p class="sub">' + esc(t("permBody")) + '</p><p class="sub">' + esc(t("trkNote")) + "</p>" +
      '<div style="display:grid;gap:8px">' +
      '<button class="btn" type="button" data-action="allow" data-source="live">' + esc(t("permLive")) + "</button>" +
      '<button class="btn-ghost" type="button" data-action="allow" data-source="sample">' + esc(t("permAllow")) + "</button>" +
      '<button class="btn-ghost" type="button" data-action="skip-perm">' + esc(t("permSkip")) + "</button></div>";
  }

  /* ---------- home ---------- */

  function trackerCard() {
    if (!live() || !hasUsage()) return "";
    const tr = state.tracker;
    if (tr) {
      const app = appById(tr.appId);
      return '<article class="card timer-card"><p class="kicker">' + esc(t("trkRunning")) + '</p><div style="display:flex;gap:8px;align-items:center;justify-content:center">' + appMark(app) + "<strong>" + esc(app.name) + "</strong></div>" +
        '<div class="track-clock" data-track>' + clock(Date.now() - tr.startedAt) + '</div><button class="btn" type="button" data-action="track-stop" style="width:100%">' + esc(t("trkStop")) + "</button></article>";
    }
    return '<article class="card"><h3>' + esc(t("trkTitle")) + '</h3><p class="sub">' + esc(t("trkHint")) + "</p>" +
      '<div class="allow-edit" style="margin:8px 0">' + APPS.map(function (a) {
        return '<button type="button" class="chip ' + (a.id === state.session.appId ? "is-on" : "") + '" data-action="track-pick" data-id="' + a.id + '">' + esc(a.name) + "</button>";
      }).join("") + '</div><button class="btn" type="button" data-action="track-start" style="width:100%">' + esc(t("trkStart")) + '</button><p class="note-inline">' + esc(t("trkNote")) + "</p></article>";
  }

  function nudgeBanner() {
    if (!nudgeVisible()) return "";
    const s = sessionNow();
    return '<button class="sitting" type="button" data-action="open-nudge"><span><strong>' + esc(t("sitting", { app: appById(s.appId).name, time: longTime(s.minutes) })) + "</strong></span><span>" + esc(t("sittingCta")) + "</span></button>";
  }

  function home() {
    const data = model();
    const date = new Date().toLocaleDateString(state.lang === "vi" ? "vi-VN" : "en-US", { weekday: "long", day: "numeric", month: "long" });
    let main = "";
    if (!hasUsage()) {
      main = emptyState();
    } else {
      const goal = state.dailyGoal, total = data.today.total;
      const C = 2 * Math.PI * 52;
      const ratio = goal ? Math.min(total / goal, 1) : 0;
      const delta = total - data.yesterday.total;
      const cmp = delta === 0 ? t("vsSame") : delta < 0 ? t("vsLess", { time: longTime(-delta) }) : t("vsMore", { time: longTime(delta) });
      const status = total < goal ? t("under", { time: longTime(goal - total) }) : total === goal ? t("same") : t("over", { time: longTime(total - goal) });
      const top = data.rankedToday.filter(function (r) { return r.minutes > 0; }).slice(0, 3);
      const max = Math.max.apply(null, top.map(function (r) { return r.minutes; }).concat([1]));
      main =
        '<article class="ring-card ' + (total > goal ? "is-over" : "") + '"><div class="ring-wrap"><div class="ring"><svg viewBox="0 0 120 120" aria-hidden="true"><circle class="ring-track" cx="60" cy="60" r="52"></circle><circle class="ring-val" cx="60" cy="60" r="52" stroke-dasharray="' + C.toFixed(2) + '" stroke-dashoffset="' + (C * (1 - ratio)).toFixed(2) + '"></circle></svg><div class="ring-label"><strong>' + esc(compact(total)) + "</strong><span>" + esc(t("ofGoal", { goal: compact(goal) })) + '</span></div></div><div><p class="status">' + esc(status) + '</p><p class="status">' + esc(cmp) + "</p></div></div></article>" +
        '<div class="section-head"><h3>' + esc(t("mostUsed")) + '</h3><button class="linkish" type="button" data-action="go" data-view="stats">' + esc(t("seeAll")) + "</button></div>" +
        (top.length ? top.map(function (r) { return appRow(r.app, r.minutes, max); }).join("") : '<p class="sub">' + esc(t("insightNone")) + "</p>");
    }
    return '<div class="top-row"><div><h2>' + esc(t("homeTitle")) + '</h2><p class="date">' + esc(date) + "</p></div></div>" + trackerCard() + main + nudgeBanner();
  }

  /* ---------- stats / detail / recap ---------- */

  function stats() {
    if (!hasUsage()) return "<h2>" + esc(t("statsTitle")) + "</h2>" + emptyState();
    const data = model();
    const delta = data.weekTotal - prevWeekTotal();
    const cmp = delta === 0 ? t("vsLastSame") : delta < 0 ? t("vsLastLess", { time: longTime(-delta) }) : t("vsLastMore", { time: longTime(delta) });
    const rows = data.rankedWeek.filter(function (r) { return r.minutes > 0; });
    const max = rows.length ? rows[0].minutes : 1;
    return "<h2>" + esc(t("statsTitle")) + '</h2><article class="card">' + weekChart(data.days, state.dailyGoal, function (d) { return d.total; }) +
      '<p class="legend">' + esc(t("goalLine")) + '</p></article><p class="quiet-note">' + esc(cmp) + "</p><h3>" + esc(t("byApp")) + "</h3>" +
      (rows.length ? rows.map(function (r) { return appRow(r.app, r.minutes, max); }).join("") : '<p class="sub">' + esc(t("insightNone")) + "</p>") +
      '<button class="btn" type="button" data-action="go" data-view="recap" style="margin-top:12px">' + esc(t("weeklyRecap")) + "</button>";
  }

  function detail() {
    const back = '<button class="linkish" type="button" data-action="go" data-view="stats">' + esc(t("back")) + "</button>";
    if (!hasUsage()) return back + emptyState();
    const app = appById(state.detailId);
    const data = model();
    const todayMin = data.today.byApp[app.id];
    const weekMin = data.days.reduce(function (s, d) { return s + d.byApp[app.id]; }, 0);
    const limit = Number(state.limits[app.id] || 0);
    return back + '<div style="display:flex;gap:10px;align-items:center;margin:12px 0">' + appMark(app) + '<h2 style="margin:0">' + esc(app.name) + "</h2></div>" +
      '<div class="stat-grid"><article><span>' + esc(t("todayLabel")) + "</span><strong>" + esc(compact(todayMin)) + '</strong></article><article><span>' + esc(t("weekLabel")) + "</span><strong>" + esc(compact(weekMin)) + "</strong></article></div>" +
      '<article class="card" style="margin-top:12px">' + weekChart(data.days, limit, function (d) { return d.byApp[app.id]; }) + "</article>" +
      '<article class="card"><div class="row-between"><div><h3>' + esc(t("appLimits")) + '</h3><p class="sub" style="margin:4px 0 0">' + esc(limitCopy(app.id, todayMin)) + "</p></div>" +
      stepper("limit", limit, 15, limit ? null : t("noLimitShort")) + '</div><p class="note-inline">' + esc(t("detailHint")) + "</p></article>";
  }

  function limitCopy(id, minutes) {
    const limit = Number(state.limits[id] || 0);
    if (!limit) return t("noLimit");
    if (minutes >= limit) return t("limitOver", { limit: compact(limit) });
    if (minutes >= limit * 0.85) return t("limitNear", { limit: compact(limit) });
    return t("limitOk", { limit: compact(limit) });
  }

  function recap() {
    if (!hasUsage()) return "<h2>" + esc(t("recapTitle")) + "</h2>" + emptyState();
    const data = model();
    const delta = data.weekTotal - prevWeekTotal();
    const cmp = delta === 0 ? t("vsLastSame") : delta < 0 ? t("vsLastLess", { time: longTime(-delta) }) : t("vsLastMore", { time: longTime(delta) });
    const top = data.rankedWeek[0];
    const hasTop = top.minutes > 0;
    return '<p class="kicker">' + esc(t("recapKicker")) + "</p><h2>" + esc(t("recapTitle")) + '</h2><article class="card"><span class="meta">' + esc(t("recapTotal")) + '</span><p class="goal-readout" style="margin:4px 0">' + esc(longTime(data.weekTotal)) + "</p><p>" + esc(cmp) + "</p></article>" +
      '<div class="stat-grid"><article><span>' + esc(t("topApp")) + "</span><strong>" + esc(hasTop ? top.app.name : "—") + "</strong><span>" + esc(compact(top.minutes)) + "</span></article>" +
      "<article><span>" + esc(t("daysMet")) + "</span><strong>" + data.daysMet + " / 7</strong></article><article><span>" + esc(t("focusDone")) + "</span><strong>" + state.focusSessions + "</strong></article></div>" +
      '<article class="suggest" style="margin-top:12px"><h3>' + esc(t("nextStep")) + "</h3><p>" + esc(hasTop ? t("sugTop", { app: top.app.name }) : t("insightNone")) + "</p></article>";
  }

  /* ---------- goals / focus / settings ---------- */

  function goals() {
    const app = appById(state.limitApp);
    const limit = Number(state.limits[app.id] || 0);
    return "<h2>" + esc(t("goalsTitle")) + '</h2><article class="card"><h3>' + esc(t("dailyGoal")) + '</h3><p class="goal-readout" style="font-size:28px">' + esc(longTime(state.dailyGoal)) + "</p>" + stepper("goal", state.dailyGoal, 15) + presets() + "</article>" +
      '<article class="card"><h3>' + esc(t("appLimits")) + '</h3><p class="sub">' + esc(t("limitHint")) + '</p><div class="allow-edit" style="margin:8px 0">' + APPS.map(function (a) {
        return '<button type="button" class="chip ' + (a.id === app.id ? "is-on" : "") + '" data-action="limit-app" data-id="' + a.id + '">' + esc(a.name) + "</button>";
      }).join("") + '</div><div class="row-between">' + '<div style="display:flex;gap:8px;align-items:center">' + appMark(app) + "<strong>" + esc(app.name) + "</strong></div>" + stepper("limit", limit, 15, limit ? null : t("noLimitShort")) + "</div></article>";
  }

  function focusScreen() {
    const f = state.focus;
    if (f.status !== "idle") {
      const left = f.status === "paused" ? f.remainingMs : f.endsAt - Date.now();
      return '<article class="timer-card card"><p class="kicker">' + esc(t("study")) + '</p><div class="clock" data-tick>' + clock(left) + '</div><p class="sub">' + esc(t("focusLeft")) + '</p></article><p class="banner">' + esc(t("quietBanner")) + "</p>" +
        '<div class="dock" style="padding:0"><button class="btn-ghost" type="button" data-action="pause">' + esc(f.status === "paused" ? t("resume") : t("pause")) + '</button><button class="btn" type="button" data-action="end-focus">' + esc(t("end")) + "</button></div>";
    }
    return "<h2>" + esc(t("focusTitle")) + '</h2><p class="sub">' + esc(t("focusHint")) + "</p><h3>" + esc(t("duration")) + '</h3><div class="presets">' + DURATIONS.map(function (d) {
      const label = d.id === "demo" ? t("durDemo") : d.id;
      return '<button type="button" class="chip ' + (f.durationSec === d.sec ? "is-on" : "") + '" data-action="duration" data-sec="' + d.sec + '">' + esc(label) + (d.id === "demo" ? "<small>" + esc(t("demoTag")) + "</small>" : "") + "</button>";
    }).join("") + '</div><button class="btn" type="button" data-action="start-focus">' + esc(t("start")) + '</button><p class="note-inline">' + esc(t("focusDone")) + ": " + state.focusSessions + "</p>";
  }

  function help(titleKey, bodyKey) {
    return '<div class="help-block"><h3>' + esc(t(titleKey)) + "</h3><p>" + esc(t(bodyKey)) + "</p></div>";
  }

  function profile() {
    return "<h2>" + esc(t("profileTitle")) + "</h2>" + langSwitch() +
      '<article class="card"><h3>' + esc(t("srcTitle")) + '</h3><p class="sub">' + esc(t("srcHint")) + '</p><div class="seg">' + seg("source", "live", t("srcLive"), live()) + seg("source", "sample", t("srcSample"), !live()) + "</div></article>" +
      '<article class="card"><h3>' + esc(t("notif")) + "</h3>" + toggleRow("toggle-nudge", t("nudgeToggle"), state.nudgeOn) +
      '<h3 style="margin-top:12px">' + esc(t("freq")) + '</h3><div class="choices" style="margin-top:8px">' +
      [[25, "freqNormal"], [40, "freqFewer"]].map(function (f) {
        return '<button type="button" class="choice ' + (state.nudgeEvery === f[0] ? "is-on" : "") + '" data-action="freq" data-min="' + f[0] + '"><strong>' + esc(t(f[1])) + "</strong></button>";
      }).join("") + "</div></article>" +
      '<article class="card"><h3>' + esc(t("privacy")) + "</h3>" + help("priv1t", "priv1") + help("priv2t", "priv2") + help("priv3t", "priv3") +
      '<div class="row-between" style="margin-top:12px"><div><h3>' + esc(t("usage")) + '</h3><p class="sub">' + esc(t(state.usageAccess ? "usageOn" : "usageOff")) + "</p></div>" + switchBtn("toggle-usage", state.usageAccess) + "</div>" +
      '<p class="note-inline">' + esc(t("usageGuide")) + '</p><button class="btn-warn" type="button" data-action="delete-data" style="margin-top:12px">' + esc(t(state.confirmDelete ? "deleteConfirm" : "delete")) + "</button>" +
      (state.dataCleared ? '<button class="btn" type="button" data-action="restore" style="margin-top:8px">' + esc(t("restore")) + "</button>" : "") + "</article>" +
      '<button class="btn-ghost" type="button" data-action="replay" style="width:100%">' + esc(t("replay")) + "</button>";
  }

  function screen() {
    const v = { stats: stats, detail: detail, recap: recap, goals: goals, focus: focusScreen, profile: profile }[state.view];
    return v ? v() : home();
  }

  function nudgeSheet() {
    const s = sessionNow();
    return '<div class="sheet-back" data-action="close-sheet"><div class="sheet" role="dialog" aria-modal="true"><div class="handle"></div><p class="kicker">' + esc(t("nudgeKicker")) + "</p><h2>" + esc(t("nudgeTitle")) + "</h2>" +
      "<p>" + esc(t("nudgeBody", { app: appById(s.appId).name, time: longTime(s.minutes), threshold: longTime(state.nudgeEvery) })) + '</p><p class="sub">' + esc(t("nudgeChoice")) + '</p><div class="stack">' +
      '<button class="btn" type="button" data-action="nudge-more">' + esc(t("more5")) + "</button>" +
      '<button class="btn-ghost" type="button" data-action="nudge-break">' + esc(t("break5")) + "</button>" +
      '<button class="btn-ghost" type="button" data-action="nudge-done">' + esc(t("imDone")) + "</button></div></div></div>";
  }

  /* ---------- render ---------- */

  function render() {
    const root = document.getElementById("app");
    root.innerHTML = state.onboarded ? shell(screen()) : onboarding();
    if (state.sheet === "nudge") root.insertAdjacentHTML("beforeend", nudgeSheet());
    if (state.toast) root.insertAdjacentHTML("beforeend", '<div class="toast" role="status">' + esc(state.toast) + "</div>");
    document.documentElement.lang = state.lang;
  }

  function softRender() {
    const c = document.querySelector(".content");
    const top = c ? c.scrollTop : 0;
    render();
    const n = document.querySelector(".content");
    if (n) n.scrollTop = top;
  }

  function finishOnboarding(allow, source) {
    state.usageAccess = allow;
    if (source) state.dataSource = source;
    state.dataCleared = false;
    state.onboarded = true;
    state.view = "home";
    save();
    render();
  }

  function finishFocus(completed) {
    const f = state.focus;
    f.status = "idle";
    f.endsAt = null;
    f.remainingMs = null;
    if (completed) state.focusSessions += 1;
    save();
    showToast(t(completed ? "doneToast" : "earlyToast"));
  }

  /* ---------- events ---------- */

  const ACTIONS = {
    lang: function (el) { state.lang = el.dataset.lang === "en" ? "en" : "vi"; },
    next: function () { state.step = 1; },
    preset: function (el) { state.dailyGoal = Number(el.dataset.min); },
    goal: function (el) { state.dailyGoal = clamp(state.dailyGoal + Number(el.dataset.delta), 60, 480); },
    "skip-perm": function () { finishOnboarding(false); return "stop"; },
    allow: function (el) { finishOnboarding(true, el.dataset.source === "sample" ? "sample" : "live"); return "stop"; },
    go: function (el) { go(el.dataset.view); return "stop"; },
    "open-app": function (el) { state.detailId = el.dataset.id; go("detail"); return "stop"; },
    "limit-app": function (el) { state.limitApp = el.dataset.id; },
    limit: function (el) {
      const id = state.view === "detail" ? state.detailId : state.limitApp;
      const next = clamp(Number(state.limits[id] || 0) + Number(el.dataset.delta), 0, 180);
      if (next === 0) delete state.limits[id]; else state.limits[id] = next;
    },
    "track-pick": function (el) { state.session.appId = el.dataset.id; },
    "track-start": function () { startTracker(state.session.appId); },
    "track-stop": function () {
      const tr = state.tracker;
      const mins = tr ? Math.max(1, Math.round((Date.now() - tr.startedAt) / 60000)) : 0;
      stopTracker();
      showToast(t("trkStopped", { time: longTime(mins) }));
      return "stop";
    },
    "open-nudge": function () { state.sheet = "nudge"; },
    "close-sheet": function () { state.sheet = null; },
    "nudge-more": function () {
      state.session.snoozeUntil = Date.now() + 5 * 60 * 1000;
      if (state.tracker) state.tracker.nudged = false;
      state.sheet = null;
      save();
      showToast(t("snoozeToast"));
      return "stop";
    },
    "nudge-break": function () {
      state.session.minutes = 0;
      stopTracker();
      state.sheet = null;
      showToast(t("breakToast"));
      return "stop";
    },
    "nudge-done": function () {
      state.session.minutes = 0;
      state.session.snoozeUntil = 0;
      stopTracker();
      state.sheet = null;
      showToast(t("doneNudgeToast"));
      return "stop";
    },
    duration: function (el) { state.focus.durationSec = Number(el.dataset.sec); },
    "start-focus": function () {
      state.focus.status = "running";
      state.focus.endsAt = Date.now() + state.focus.durationSec * 1000;
      state.focus.remainingMs = null;
    },
    pause: function () {
      const f = state.focus;
      if (f.status === "paused") {
        f.status = "running";
        f.endsAt = Date.now() + f.remainingMs;
      } else {
        f.remainingMs = Math.max(0, f.endsAt - Date.now());
        f.status = "paused";
        f.endsAt = null;
      }
    },
    "end-focus": function () {
      const f = state.focus;
      const left = f.status === "paused" ? f.remainingMs : f.endsAt - Date.now();
      finishFocus(left <= 1000);
      return "stop";
    },
    source: function (el) {
      state.dataSource = el.dataset.id === "sample" ? "sample" : "live";
      if (!live() && state.tracker) stopTracker();
    },
    "toggle-nudge": function () { state.nudgeOn = !state.nudgeOn; },
    "toggle-usage": function () {
      state.usageAccess = !state.usageAccess;
      if (!state.usageAccess && state.tracker) stopTracker();
    },
    freq: function (el) { state.nudgeEvery = Number(el.dataset.min) === 40 ? 40 : 25; },
    "delete-data": function () {
      if (!state.confirmDelete) { state.confirmDelete = true; return; }
      state.dataCleared = true;
      state.confirmDelete = false;
      state.log = {};
      state.tracker = null;
      state.session.minutes = 0;
      save();
      showToast(t("deletedToast"));
      return "stop";
    },
    restore: function () {
      state.dataCleared = false;
      state.usageAccess = true;
      state.session = { appId: "instagram", minutes: 28, snoozeUntil: 0 };
      save();
      showToast(t("restoreToast"));
      return "stop";
    },
    replay: function () { state.onboarded = false; state.step = 0; }
  };

  function onClick(event) {
    const el = event.target.closest("[data-action]");
    if (!el) return;
    const name = el.dataset.action;
    if (name === "close-sheet" && event.target !== el) return;
    const fn = ACTIONS[name];
    if (!fn) return;
    if (fn(el) === "stop") return;
    save();
    render();
  }

  document.body.addEventListener("click", onClick);
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && state.sheet) { state.sheet = null; render(); }
  });

  setInterval(function () {
    tickTracker();
    const f = state.focus;
    if (f.status !== "running") return;
    const left = f.endsAt - Date.now();
    if (left <= 0) { finishFocus(true); return; }
    document.querySelectorAll("[data-tick]").forEach(function (n) { n.textContent = clock(left); });
  }, 250);

  render();
})();

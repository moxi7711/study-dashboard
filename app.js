"use strict";

const STORAGE_KEY = "kaoyan22408:v1";
const ROUTES = ["overview", "review", "history", "plans", "weekly"];
const DEFAULT_PROGRESS = { politics: 0, english: 35, math: 30, cs408: 55 };

const $ = (selector, scope = document) => scope.querySelector(selector);
const $$ = (selector, scope = document) => Array.from(scope.querySelectorAll(selector));

function createDefaultState() {
  return {
    version: 1,
    examDate: "2026-12-19",
    dailyHours: 9,
    progress: { ...DEFAULT_PROGRESS },
    reviews: [],
    plans: [],
    weeklyReviews: {},
    reviewDrafts: {},
    weeklyDrafts: {},
  };
}

function normalizeState(raw) {
  const base = createDefaultState();
  if (!raw || typeof raw !== "object") return base;

  const progress = { ...base.progress };
  Object.keys(progress).forEach((key) => {
    progress[key] = clampNumber(raw.progress?.[key], 0, 100, progress[key]);
  });

  const reviews = Array.isArray(raw.reviews)
    ? raw.reviews.filter((item) => item && isValidDateKey(item.date) && typeof item.content === "string")
    : [];
  const plans = Array.isArray(raw.plans)
    ? raw.plans.filter((item) => item && isValidDateKey(item.date) && typeof item.text === "string")
    : [];

  return {
    ...base,
    ...raw,
    version: 1,
    examDate: isValidDateKey(raw.examDate) ? raw.examDate : base.examDate,
    dailyHours: clampNumber(raw.dailyHours, 1, 18, base.dailyHours),
    progress,
    reviews,
    plans,
    weeklyReviews: raw.weeklyReviews && typeof raw.weeklyReviews === "object" ? raw.weeklyReviews : {},
    reviewDrafts: raw.reviewDrafts && typeof raw.reviewDrafts === "object" ? raw.reviewDrafts : {},
    weeklyDrafts: raw.weeklyDrafts && typeof raw.weeklyDrafts === "object" ? raw.weeklyDrafts : {},
  };
}

let loadWarning = "";
function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? normalizeState(JSON.parse(raw)) : createDefaultState();
  } catch (error) {
    loadWarning = "本地数据读取失败，已使用默认数据。";
    return createDefaultState();
  }
}

let state = loadState();
let toastTimer = null;
let reviewDraftTimer = null;
let weeklyDraftTimer = null;
let activeReviewDate = "";
let activeWeekStart = "";
let reviewDirty = false;
let weeklyDirty = false;

function clampNumber(value, min, max, fallback = min) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

function roundOne(number) {
  return Math.round((Number(number) + Number.EPSILON) * 10) / 10;
}

function makeId(prefix) {
  if (window.crypto?.randomUUID) return window.crypto.randomUUID();
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function toDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseDateKey(key) {
  const [year, month, day] = String(key).split("-").map(Number);
  return new Date(year, month - 1, day);
}

function isValidDateKey(key) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(key))) return false;
  const parsed = parseDateKey(key);
  return !Number.isNaN(parsed.getTime()) && toDateKey(parsed) === key;
}

function addDays(key, amount) {
  const date = parseDateKey(key);
  date.setDate(date.getDate() + amount);
  return toDateKey(date);
}

function getWeekStart(key = toDateKey()) {
  const date = parseDateKey(key);
  const day = date.getDay();
  date.setDate(date.getDate() + (day === 0 ? -6 : 1 - day));
  return toDateKey(date);
}

function formatDate(key, options = {}) {
  if (!key) return "";
  return new Intl.DateTimeFormat("zh-CN", {
    month: "long",
    day: "numeric",
    weekday: "short",
    ...options,
  }).format(parseDateKey(key));
}

function formatShortDate(key) {
  if (!key) return "";
  return key.replaceAll("-", ".");
}

function showToast(message, type = "success") {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.toggle("error", type === "error");
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2200);
}

function saveState(message = "") {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    if (message) showToast(message);
    return true;
  } catch (error) {
    showToast("保存失败：浏览器可能禁止了本地存储。", "error");
    return false;
  }
}

function activateRoute() {
  const requested = window.location.hash.slice(1);
  const route = ROUTES.includes(requested) ? requested : "overview";
  $$(".page").forEach((page) => page.classList.toggle("active", page.id === route));
  $$(".nav-link").forEach((link) => {
    const active = link.dataset.route === route;
    link.classList.toggle("active", active);
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });

  if (route === "overview") updateOverview();
  if (route === "history") renderHistory();
  if (route === "plans") renderPlans();
  if (route === "weekly") loadWeeklyReview($("#week-start").value || getWeekStart());
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function updateOverview() {
  const today = parseDateKey(toDateKey());
  const exam = parseDateKey(state.examDate);
  const days = Math.max(0, Math.ceil((exam - today) / 86400000));
  $("#days-left").textContent = String(days);
  $("#exam-date-label").textContent = formatShortDate(state.examDate);
  $("#daily-hours-label").textContent = `${state.dailyHours} 小时`;

  let phaseIndex = 0;
  let phaseName = "基础收口期";
  let message = "时间紧，但还来得及。先把缺口变成今天能完成的一小步。";
  if (days <= 19) {
    phaseIndex = 3;
    phaseName = "冲刺保温期";
    message = "稳住节奏，回到错题和高频考点，不再盲目扩展新内容。";
  } else if (days <= 49) {
    phaseIndex = 2;
    phaseName = "真题整合期";
    message = "用整套真题暴露问题，再把每一个失分点送回专项训练。";
  } else if (days <= 84) {
    phaseIndex = 1;
    phaseName = "强化刷题期";
    message = "听懂不等于会做。把时间交给限时训练、订正和回炉。";
  }
  $("#phase-name").textContent = phaseName;
  $("#hero-message").textContent = message;
  $$(".phase-item").forEach((item, index) => item.classList.toggle("current", index === phaseIndex));

  const values = Object.values(state.progress).map(Number);
  const overall = Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
  $("#overall-progress").textContent = String(overall);
  updateTodaySummary();
}

function syncProgressControls() {
  $$(".subject-card").forEach((card) => {
    const subject = card.dataset.subject;
    const value = clampNumber(state.progress[subject], 0, 100, 0);
    $(".progress-number", card).value = value;
    $(".progress-range", card).value = value;
  });
  updateOverview();
}

function bindProgressControls() {
  $$(".subject-card").forEach((card) => {
    const subject = card.dataset.subject;
    const number = $(".progress-number", card);
    const range = $(".progress-range", card);

    const applyValue = (raw, announce = false) => {
      const value = Math.round(clampNumber(raw, 0, 100, state.progress[subject]));
      number.value = value;
      range.value = value;
      state.progress[subject] = value;
      const saved = saveState();
      updateOverview();
      if (announce && saved) showToast("进度已保存");
    };

    range.addEventListener("input", () => applyValue(range.value));
    range.addEventListener("change", () => applyValue(range.value, true));
    number.addEventListener("change", () => applyValue(number.value, true));
  });
}

function bindSettings() {
  const dialog = $("#settings-dialog");
  $("#open-settings").addEventListener("click", () => {
    $("#exam-date-input").value = state.examDate;
    $("#daily-hours-input").value = state.dailyHours;
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  });
  $("#close-settings").addEventListener("click", () => dialog.close());
  $("#settings-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const previousExamDate = state.examDate;
    const previousDailyHours = state.dailyHours;
    state.examDate = $("#exam-date-input").value || state.examDate;
    state.dailyHours = clampNumber($("#daily-hours-input").value, 1, 18, state.dailyHours);
    if (!saveState("备考参数已更新")) {
      state.examDate = previousExamDate;
      state.dailyHours = previousDailyHours;
      return;
    }
    dialog.close();
    updateOverview();
    renderPlans();
  });
  dialog.addEventListener("click", (event) => {
    const rect = dialog.getBoundingClientRect();
    const outside = event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
    if (outside) dialog.close();
  });
}

function loadReviewForm(date) {
  const review = state.reviews.find((item) => item.date === date);
  const draft = state.reviewDrafts[date];
  const source = draft || review || { content: "", hours: "", mood: "平稳" };
  $("#review-date").value = date;
  $("#review-content").value = source.content || "";
  $("#review-hours").value = source.hours ?? "";
  $("#review-mood").value = source.mood || "平稳";
  $("#review-form button[type='submit']").textContent = review ? "更新这天的复盘" : "保存今日复盘";
  $("#draft-status").textContent = draft ? "已恢复未提交草稿" : review ? "这天已有记录，保存后会更新" : "输入会暂存在本机";
  activeReviewDate = date;
  reviewDirty = false;
}

function saveReviewDraft(date = activeReviewDate || toDateKey()) {
  if (!reviewDirty) return;
  const draft = {
    content: $("#review-content").value,
    hours: $("#review-hours").value,
    mood: $("#review-mood").value,
  };
  if (draft.content || draft.hours) state.reviewDrafts[date] = draft;
  else delete state.reviewDrafts[date];
  if (saveState()) {
    $("#draft-status").textContent = "草稿已暂存";
    reviewDirty = false;
  } else {
    $("#draft-status").textContent = "暂存失败，内容仍保留在页面中";
  }
}

function bindReview() {
  $("#review-date").value = toDateKey();
  loadReviewForm(toDateKey());
  $("#review-date").addEventListener("change", () => {
    clearTimeout(reviewDraftTimer);
    saveReviewDraft(activeReviewDate);
    loadReviewForm($("#review-date").value || toDateKey());
  });

  ["#review-content", "#review-hours", "#review-mood"].forEach((selector) => {
    $(selector).addEventListener("input", () => {
      reviewDirty = true;
      $("#draft-status").textContent = "正在暂存…";
      clearTimeout(reviewDraftTimer);
      reviewDraftTimer = setTimeout(() => saveReviewDraft(activeReviewDate), 350);
    });
  });

  $("#review-form").addEventListener("submit", (event) => {
    event.preventDefault();
    clearTimeout(reviewDraftTimer);
    const date = $("#review-date").value || toDateKey();
    const content = $("#review-content").value.trim();
    if (!content) {
      showToast("先写一点今天的学习内容吧。", "error");
      $("#review-content").focus();
      return;
    }
    const hours = roundOne(clampNumber($("#review-hours").value, 0, 24, 0));
    const mood = $("#review-mood").value;
    const existing = state.reviews.find((item) => item.date === date);
    if (existing) {
      Object.assign(existing, { content, hours, mood, updatedAt: new Date().toISOString() });
    } else {
      state.reviews.push({ id: makeId("review"), date, content, hours, mood, updatedAt: new Date().toISOString() });
    }
    delete state.reviewDrafts[date];
    if (!saveState(existing ? "这天的复盘已更新" : "今日复盘已保存")) {
      state.reviewDrafts[date] = { content, hours, mood };
      reviewDirty = true;
      $("#draft-status").textContent = "保存失败，内容仍保留在页面中";
      return;
    }
    reviewDirty = false;
    loadReviewForm(date);
    renderHistory();
  });
}

function calculateReviewStreak() {
  const today = toDateKey();
  const dates = [...new Set(state.reviews.map((item) => item.date).filter((date) => date && date <= today))].sort().reverse();
  if (!dates.length) return 0;
  if (dates[0] !== today && dates[0] !== addDays(today, -1)) return 0;
  let streak = 1;
  for (let index = 1; index < dates.length; index += 1) {
    if (dates[index] === addDays(dates[index - 1], -1)) streak += 1;
    else break;
  }
  return streak;
}

function createEmptyState(title, description, actionLabel = "", actionRoute = "") {
  const wrapper = document.createElement("div");
  wrapper.className = "empty-state";
  const icon = document.createElement("div");
  icon.className = "empty-state-icon";
  icon.textContent = "岸";
  const heading = document.createElement("h3");
  heading.textContent = title;
  const paragraph = document.createElement("p");
  paragraph.textContent = description;
  wrapper.append(icon, heading, paragraph);
  if (actionLabel && actionRoute) {
    const link = document.createElement("a");
    link.className = "primary-button";
    link.href = `#${actionRoute}`;
    link.textContent = actionLabel;
    wrapper.append(link);
  }
  return wrapper;
}

function renderHistory() {
  const query = $("#history-search").value.trim().toLowerCase();
  const sorted = [...state.reviews].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const filtered = sorted.filter((review) => {
    const haystack = `${review.date} ${formatDate(review.date)} ${review.content} ${review.mood || ""}`.toLowerCase();
    return haystack.includes(query);
  });

  $("#review-count").textContent = String(state.reviews.length);
  $("#review-hours-total").textContent = String(roundOne(state.reviews.reduce((sum, item) => sum + Number(item.hours || 0), 0)));
  $("#review-streak").textContent = String(calculateReviewStreak());

  const list = $("#history-list");
  list.replaceChildren();
  if (!filtered.length) {
    list.append(
      createEmptyState(
        query ? "没有匹配的复盘" : "还没有复盘记录",
        query ? "换一个关键词，或搜索日期试试。" : "今晚花 5 分钟记录真实完成情况，第一条记录就会出现在这里。",
        query ? "" : "写今天的复盘",
        query ? "" : "review",
      ),
    );
    return;
  }

  filtered.forEach((review) => {
    const card = document.createElement("article");
    card.className = "history-card";
    const head = document.createElement("div");
    head.className = "history-card-head";
    const dateWrap = document.createElement("div");
    dateWrap.className = "history-date";
    const time = document.createElement("time");
    time.dateTime = review.date;
    time.textContent = formatDate(review.date, { year: "numeric" });
    dateWrap.append(time);
    if (review.date === toDateKey()) {
      const todayTag = document.createElement("span");
      todayTag.className = "today-tag";
      todayTag.textContent = "今天";
      dateWrap.append(todayTag);
    }
    const meta = document.createElement("div");
    meta.className = "history-meta";
    if (Number(review.hours) > 0) {
      const hours = document.createElement("span");
      hours.className = "meta-chip";
      hours.textContent = `${review.hours} 小时`;
      meta.append(hours);
    }
    if (review.mood) {
      const mood = document.createElement("span");
      mood.className = "meta-chip";
      mood.textContent = review.mood;
      meta.append(mood);
    }
    head.append(dateWrap, meta);

    const content = document.createElement("p");
    content.className = "history-content";
    content.textContent = review.content;

    const actions = document.createElement("div");
    actions.className = "history-actions";
    const edit = document.createElement("button");
    edit.className = "history-action";
    edit.type = "button";
    edit.textContent = "编辑";
    edit.addEventListener("click", () => {
      clearTimeout(reviewDraftTimer);
      saveReviewDraft(activeReviewDate);
      loadReviewForm(review.date);
      window.location.hash = "review";
      setTimeout(() => $("#review-content").focus(), 180);
    });
    const remove = document.createElement("button");
    remove.className = "history-action danger";
    remove.type = "button";
    remove.textContent = "删除";
    remove.addEventListener("click", () => {
      if (!window.confirm(`确定删除 ${formatDate(review.date)} 的复盘吗？`)) return;
      const previousReviews = state.reviews;
      const previousDraft = state.reviewDrafts[review.date];
      state.reviews = state.reviews.filter((item) => item.id !== review.id);
      delete state.reviewDrafts[review.date];
      if (!saveState("复盘记录已删除")) {
        state.reviews = previousReviews;
        if (previousDraft) state.reviewDrafts[review.date] = previousDraft;
        return;
      }
      if (activeReviewDate === review.date) loadReviewForm(review.date);
      renderHistory();
    });
    actions.append(edit, remove);
    card.append(head, content, actions);
    list.append(card);
  });
}

function bindHistory() {
  $("#history-search").addEventListener("input", renderHistory);
}

function getPlansForDate(date) {
  return state.plans.filter((plan) => plan.date === date).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
}

function updateTodaySummary() {
  const tasks = getPlansForDate(toDateKey());
  const completed = tasks.filter((task) => task.completed).length;
  const rate = tasks.length ? Math.round((completed / tasks.length) * 100) : 0;
  $("#today-completion").textContent = String(rate);
  $("#today-completion-bar").style.width = `${rate}%`;
  $("#today-plan-summary").textContent = tasks.length ? `已完成 ${completed} / ${tasks.length} 项，${tasks.length - completed} 项仍待完成。` : "今天还没有录入计划。";
}

function renderPlans() {
  const date = $("#plan-date").value || toDateKey();
  const tasks = getPlansForDate(date);
  const completedTasks = tasks.filter((task) => task.completed);
  const plannedHours = roundOne(tasks.reduce((sum, task) => sum + Number(task.hours || 0), 0));
  const completedHours = roundOne(completedTasks.reduce((sum, task) => sum + Number(task.hours || 0), 0));
  const rate = tasks.length ? Math.round((completedTasks.length / tasks.length) * 100) : 0;

  $("#plan-rate").textContent = String(rate);
  $("#plan-count-text").textContent = `${completedTasks.length} / ${tasks.length} 项完成`;
  $("#completed-hours").textContent = String(completedHours);
  $("#planned-hours").textContent = String(plannedHours);
  $("#target-hours").textContent = String(state.dailyHours);
  $("#hours-planned-bar").style.width = `${Math.min(100, (plannedHours / state.dailyHours) * 100)}%`;
  $("#hours-completed-bar").style.width = `${Math.min(100, (completedHours / state.dailyHours) * 100)}%`;
  $("#task-list-date").textContent = date === toDateKey() ? "今天的计划" : `${formatDate(date)}的计划`;

  let hint = "先录入今天最重要的 3 件事。";
  if (tasks.length && plannedHours < state.dailyHours) hint = `距离 ${state.dailyHours} 小时目标还差 ${roundOne(state.dailyHours - plannedHours)} 小时，可保留机动时间。`;
  if (plannedHours > state.dailyHours) hint = `计划比每日可用时间多 ${roundOne(plannedHours - state.dailyHours)} 小时，建议主动取舍。`;
  if (tasks.length && completedTasks.length === tasks.length) hint = "当日计划已经全部完成，记得做一次简短复盘。";
  $("#hours-hint").textContent = hint;

  const list = $("#task-list");
  list.replaceChildren();
  if (!tasks.length) {
    list.append(createEmptyState("这天还没有计划", "先写下最重要、最能推进分数的一件事。"));
  } else {
    tasks.forEach((task) => {
      const item = document.createElement("article");
      item.className = `task-item${task.completed ? " completed" : ""}`;
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.className = "task-check";
      checkbox.checked = Boolean(task.completed);
      checkbox.setAttribute("aria-label", `标记“${task.text}”${task.completed ? "未完成" : "完成"}`);
      checkbox.addEventListener("change", () => {
        const previousCompleted = task.completed;
        const previousCompletedAt = task.completedAt;
        task.completed = checkbox.checked;
        task.completedAt = checkbox.checked ? new Date().toISOString() : null;
        if (!saveState(checkbox.checked ? "完成一项，继续保持" : "已重新标记为未完成")) {
          task.completed = previousCompleted;
          task.completedAt = previousCompletedAt;
          checkbox.checked = Boolean(previousCompleted);
          return;
        }
        renderPlans();
        updateOverview();
        updateWeeklyStats($("#week-start").value || getWeekStart());
      });

      const copy = document.createElement("div");
      copy.className = "task-copy";
      const subject = document.createElement("span");
      subject.className = "task-subject";
      subject.textContent = task.subject || "其他";
      const text = document.createElement("p");
      text.textContent = task.text;
      copy.append(subject, text);

      const side = document.createElement("div");
      side.className = "task-side";
      const status = document.createElement("span");
      status.className = "task-status";
      status.textContent = task.completed ? "已完成" : "未完成";
      const hours = document.createElement("span");
      hours.className = "task-hours";
      hours.textContent = `${task.hours}h`;
      const remove = document.createElement("button");
      remove.className = "delete-task";
      remove.type = "button";
      remove.textContent = "×";
      remove.setAttribute("aria-label", `删除计划“${task.text}”`);
      remove.addEventListener("click", () => {
        if (!window.confirm("确定删除这项计划吗？")) return;
        const previousPlans = state.plans;
        state.plans = state.plans.filter((item) => item.id !== task.id);
        if (!saveState("计划已删除")) {
          state.plans = previousPlans;
          return;
        }
        renderPlans();
        updateOverview();
        updateWeeklyStats($("#week-start").value || getWeekStart());
      });
      side.append(status, hours, remove);
      item.append(checkbox, copy, side);
      list.append(item);
    });
  }
  updateTodaySummary();
}

function bindPlans() {
  $("#plan-date").value = toDateKey();
  $("#plan-date").addEventListener("change", renderPlans);
  $("#plan-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const text = $("#plan-text").value.trim();
    const hours = roundOne(clampNumber($("#plan-hours").value, 0.5, 12, 2));
    if (!text) {
      showToast("请先写下具体任务。", "error");
      $("#plan-text").focus();
      return;
    }
    const task = {
      id: makeId("plan"),
      date: $("#plan-date").value || toDateKey(),
      subject: $("#plan-subject").value,
      text,
      hours,
      completed: false,
      createdAt: new Date().toISOString(),
    };
    state.plans.push(task);
    if (!saveState("计划已加入，完成后记得打勾")) {
      state.plans = state.plans.filter((item) => item.id !== task.id);
      return;
    }
    $("#plan-text").value = "";
    renderPlans();
    updateWeeklyStats($("#week-start").value || getWeekStart());
  });
}

const WEEKLY_FIELDS = {
  achievements: "#week-achievements",
  subjects: "#week-subjects",
  unfinishedReasons: "#week-unfinished",
  weaknesses: "#week-weakness",
  nextWeekPriorities: "#week-priorities",
  timeAllocation: "#week-allocation",
  adjustment: "#week-adjustment",
  anxiety: "#week-anxiety",
  coping: "#week-coping",
};

function getWeeklyAnswers() {
  return Object.fromEntries(Object.entries(WEEKLY_FIELDS).map(([key, selector]) => [key, $(selector).value]));
}

function updateWeeklyStats(start) {
  const end = addDays(start, 6);
  const plans = state.plans.filter((plan) => plan.date >= start && plan.date <= end);
  const completed = plans.filter((plan) => plan.completed);
  const rate = plans.length ? Math.round((completed.length / plans.length) * 100) : 0;
  $("#weekly-plan-rate").textContent = String(rate);
  $("#weekly-done-count").textContent = String(completed.length);
  $("#weekly-total-count").textContent = String(plans.length);
  $("#weekly-hours").textContent = String(roundOne(completed.reduce((sum, plan) => sum + Number(plan.hours || 0), 0)));
}

function loadWeeklyReview(start) {
  if (activeWeekStart && activeWeekStart !== getWeekStart(start)) {
    clearTimeout(weeklyDraftTimer);
    saveWeeklyDraft(activeWeekStart);
  }
  const normalizedStart = getWeekStart(start);
  $("#week-start").value = normalizedStart;
  const saved = state.weeklyReviews[normalizedStart];
  const draft = state.weeklyDrafts[normalizedStart];
  const source = draft || saved?.answers || {};
  Object.entries(WEEKLY_FIELDS).forEach(([key, selector]) => {
    $(selector).value = source[key] ?? (key === "anxiety" ? "3" : "");
  });
  if (draft) $("#weekly-save-status").textContent = "已恢复这周的未提交草稿";
  else if (saved) $("#weekly-save-status").textContent = `上次保存：${new Date(saved.updatedAt).toLocaleString("zh-CN")}`;
  else $("#weekly-save-status").textContent = "这周还没有保存复盘";
  activeWeekStart = normalizedStart;
  weeklyDirty = false;
  updateWeeklyStats(normalizedStart);
}

function saveWeeklyDraft(start = activeWeekStart || getWeekStart()) {
  if (!weeklyDirty) return;
  const answers = getWeeklyAnswers();
  const hasContent = Object.entries(answers).some(([key, value]) => key !== "anxiety" && String(value).trim());
  if (hasContent) state.weeklyDrafts[start] = answers;
  else delete state.weeklyDrafts[start];
  if (saveState()) {
    $("#weekly-save-status").textContent = "草稿已暂存";
    weeklyDirty = false;
  } else {
    $("#weekly-save-status").textContent = "暂存失败，内容仍保留在页面中";
  }
}

function bindWeeklyReview() {
  $("#week-start").value = getWeekStart();
  loadWeeklyReview(getWeekStart());
  $("#week-start").addEventListener("change", () => loadWeeklyReview($("#week-start").value || getWeekStart()));
  $("#previous-week").addEventListener("click", () => loadWeeklyReview(addDays($("#week-start").value, -7)));
  $("#next-week").addEventListener("click", () => loadWeeklyReview(addDays($("#week-start").value, 7)));

  Object.values(WEEKLY_FIELDS).forEach((selector) => {
    $(selector).addEventListener("input", () => {
      weeklyDirty = true;
      $("#weekly-save-status").textContent = "正在暂存…";
      clearTimeout(weeklyDraftTimer);
      weeklyDraftTimer = setTimeout(() => saveWeeklyDraft(activeWeekStart), 450);
    });
  });

  $("#weekly-form").addEventListener("submit", (event) => {
    event.preventDefault();
    clearTimeout(weeklyDraftTimer);
    const start = $("#week-start").value || getWeekStart();
    const answers = getWeeklyAnswers();
    const meaningful = Object.entries(answers).some(([key, value]) => key !== "anxiety" && String(value).trim());
    if (!meaningful) {
      showToast("至少填写一项周复盘内容。", "error");
      $("#week-achievements").focus();
      return;
    }
    const previousReview = state.weeklyReviews[start];
    const previousDraft = state.weeklyDrafts[start];
    state.weeklyReviews[start] = { weekStart: start, answers, updatedAt: new Date().toISOString() };
    delete state.weeklyDrafts[start];
    if (!saveState("本周复盘已保存")) {
      if (previousReview) state.weeklyReviews[start] = previousReview;
      else delete state.weeklyReviews[start];
      if (previousDraft) state.weeklyDrafts[start] = previousDraft;
      weeklyDirty = true;
      $("#weekly-save-status").textContent = "保存失败，内容仍保留在页面中";
      return;
    }
    weeklyDirty = false;
    loadWeeklyReview(start);
  });
}

function bindExport() {
  $("#export-data").addEventListener("click", () => {
    try {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `向岸-备考数据-${toDateKey()}.json`;
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      showToast("数据备份已导出");
    } catch (error) {
      showToast("导出失败，请稍后再试。", "error");
    }
  });
}

function renderAll() {
  syncProgressControls();
  renderHistory();
  renderPlans();
  loadWeeklyReview($("#week-start").value || getWeekStart());
}

function init() {
  bindProgressControls();
  bindSettings();
  bindReview();
  bindHistory();
  bindPlans();
  bindWeeklyReview();
  bindExport();
  syncProgressControls();
  renderHistory();
  renderPlans();
  activateRoute();

  window.addEventListener("hashchange", activateRoute);
  window.addEventListener("storage", (event) => {
    if (event.key !== STORAGE_KEY || !event.newValue) return;
    const hasActiveDraft = Boolean(state.reviewDrafts[activeReviewDate] || state.weeklyDrafts[activeWeekStart]);
    if (reviewDirty || weeklyDirty || hasActiveDraft) {
      showToast("另一个标签页有更新；当前草稿未被覆盖。", "error");
      return;
    }
    try {
      state = normalizeState(JSON.parse(event.newValue));
      renderAll();
      showToast("已同步另一个标签页中的更新");
    } catch (error) {
      // Ignore malformed updates from another tab and keep the current state.
    }
  });
  window.addEventListener("beforeunload", () => {
    clearTimeout(reviewDraftTimer);
    clearTimeout(weeklyDraftTimer);
    saveReviewDraft(activeReviewDate);
    saveWeeklyDraft(activeWeekStart);
  });

  if (loadWarning) showToast(loadWarning, "error");
}

init();

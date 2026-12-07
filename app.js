"use strict";

const roster = {
  A: ["史悦彤", "胡凯欣", "韩静璇", "张哲玮"],
  B: ["韩珂", "黄嘉豪", "陈欣奕", "韩子阳"],
};
const groupNames = Object.keys(roster);
const localStorageKey = "lab-meeting-presenters-v1";
const table = "meeting_roster_progress";
const columns = "revision,state";
const groups = document.querySelector("#groups");
const next = document.querySelector("#next");
const syncNote = document.querySelector("#sync-note");
const message = document.querySelector("#message");
const undo = document.querySelector("#undo");
const importProgress = document.querySelector("#import-progress");
const loginPanel = document.querySelector("#login-panel");
const loginForm = document.querySelector("#login-form");
const loginButton = document.querySelector("#login");
const logout = document.querySelector("#logout");
const email = document.querySelector("#editor-email");
const password = document.querySelector("#editor-password");
const localProgress = readLocalProgress();
const views = Object.fromEntries(groupNames.map(group => [group, buildGroup(group)]));

let client;
let current = null;
let checking = null;
let readFailed = false;
let saving = false;
let signedIn = false;
let editor = false;
let authSequence = 0;

function validProgress(progress) {
  return groupNames.every(group => {
    const entry = progress?.[group];
    return Number.isSafeInteger(entry?.round) && entry.round >= 1 &&
      Array.isArray(entry.done) && entry.done.length < roster[group].length &&
      new Set(entry.done).size === entry.done.length &&
      entry.done.every(name => roster[group].includes(name));
  });
}

function readLocalProgress() {
  try {
    const saved = JSON.parse(localStorage.getItem(localStorageKey));
    if (!validProgress(saved?.progress)) return null;
    const started = groupNames.some(group => {
      const entry = saved.progress[group];
      return entry.round > 1 || entry.done.length > 0;
    });
    return started ? { progress: saved.progress, previous: null } : null;
  } catch {
    return null;
  }
}

function buildGroup(group) {
  const card = document.createElement("section");
  card.className = "group";
  card.dataset.group = group;
  card.setAttribute("aria-labelledby", "group-" + group);
  card.innerHTML = `
    <header class="group-header">
      <h3 id="group-${group}">${group} 组</h3>
      <p class="round"></p>
    </header>
    <ol role="list"></ol>`;

  const list = card.querySelector("ol");
  const people = roster[group].map((name, index) => {
    const row = document.createElement("li");
    row.className = "person";
    row.innerHTML = `
      <label>
        <span class="position" aria-hidden="true">${index + 1}.</span>
        <span class="person-name"></span>
        <input type="checkbox" aria-label="${name}已汇报" disabled>
      </label>`;
    row.querySelector(".person-name").textContent = name;
    const checkbox = row.querySelector("input");
    checkbox.addEventListener("change", () => {
      if (mayEdit()) void mark(group, name, checkbox.checked);
      else render();
    });
    list.append(row);
    return { name, row, checkbox };
  });

  const summary = document.createElement("p");
  summary.className = "next-person";
  summary.innerHTML = `<span class="next-group">${group} 组</span><strong class="next-name"></strong>`;
  groups.append(card);
  next.append(summary);
  return { people, round: card.querySelector(".round"), nextName: summary.querySelector(".next-name") };
}

function mayEdit() {
  return editor && current !== null && !saving && !readFailed;
}

function render() {
  const editable = mayEdit();
  for (const group of groupNames) {
    const view = views[group];
    const entry = current?.state.progress[group];
    const upcoming = entry ? roster[group].find(name => !entry.done.includes(name)) : "—";
    view.round.textContent = entry ? "第 " + entry.round + " 轮" : "等待同步";
    if (view.nextName.textContent !== upcoming) view.nextName.textContent = upcoming;
    for (const { name, row, checkbox } of view.people) {
      checkbox.checked = entry?.done.includes(name) ?? false;
      checkbox.disabled = !editable;
      row.classList.toggle("is-next", name === upcoming);
      row.classList.toggle("is-done", checkbox.checked);
    }
  }
  document.body.classList.toggle("can-edit", editable);

  undo.hidden = !editor;
  undo.disabled = !editable || !current?.state.previous;
  importProgress.hidden = !editor || !localProgress || current?.revision !== 0;
  importProgress.disabled = !editable;
  loginPanel.hidden = !client || signedIn;
  logout.hidden = !signedIn;

  let status = "正在读取共享进度…";
  if (!client) status = "共享进度尚未连接。";
  else if (saving) status = "正在保存…";
  else if (readFailed) status = current ? "同步中断，显示上次读取的进度。" : "暂时无法读取共享进度。";
  else if (current) status = editor ? "已同步 · 可编辑" : "已同步 · 只读";
  if (syncNote.textContent !== status) syncNote.textContent = status;
}

function accept(row) {
  if (!Number.isSafeInteger(row?.revision) || row.revision < 0 ||
    !validProgress(row.state?.progress)) return false;
  if (current && row.revision < current.revision) return true;

  current = {
    revision: row.revision,
    state: {
      progress: row.state.progress,
      previous: validProgress(row.state.previous) ? row.state.previous : null,
    },
  };
  readFailed = false;
  render();
  return true;
}

function refresh() {
  if (checking) return checking;
  checking = (async () => {
    try {
      const { data, error } = await client.from(table).select(columns).eq("id", 1).single();
      if (error || !accept(data)) throw error ?? new Error("Invalid progress");
    } catch {
      readFailed = true;
      render();
    }
  })().finally(() => { checking = null; });
  return checking;
}

async function save(state) {
  if (!mayEdit()) return;
  const revision = current.revision;
  saving = true;
  message.textContent = "";
  render();

  try {
    const { data, error } = await client.from(table)
      .update({ revision: revision + 1, state })
      .eq("id", 1)
      .eq("revision", revision)
      .select(columns)
      .maybeSingle();
    if (error) throw error;
    if (!data) {
      await refresh();
      message.textContent = "进度已被更新或权限已变化。请查看当前状态后再操作。";
    } else if (!accept(data)) {
      throw new Error("Invalid saved progress");
    }
  } catch {
    await refresh();
    message.textContent = "这次保存未能确认。请查看当前进度，再决定是否重试。";
  } finally {
    saving = false;
    render();
  }
}

function mark(group, name, checked) {
  const { progress } = current.state;
  const entry = progress[group];
  if (entry.done.includes(name) === checked) return;

  const done = checked ? [...entry.done, name] : entry.done.filter(person => person !== name);
  const updated = done.length === roster[group].length
    ? { round: entry.round + 1, done: [] }
    : { round: entry.round, done };
  return save({ progress: { ...progress, [group]: updated }, previous: progress });
}

async function resolveEditor(sequence) {
  try {
    const { data, error } = await client.rpc("meeting_roster_can_edit");
    if (sequence !== authSequence) return;
    editor = !error && data === true;
    if (!editor) {
      message.textContent = error ? "暂时无法确认编辑权限。请重新登录。" : "此账号只有查看权限。";
    }
  } catch {
    if (sequence !== authSequence) return;
    message.textContent = "暂时无法确认编辑权限。请重新登录。";
  }
  render();
}

function watchSession() {
  client.auth.onAuthStateChange((event, session) => {
    if (event === "TOKEN_REFRESHED") return;
    const sequence = ++authSequence;
    signedIn = Boolean(session?.user);
    editor = false;
    message.textContent = "";
    render();
    // Leave the auth callback before making another request with this client.
    if (signedIn) window.setTimeout(() => void resolveEditor(sequence), 0);
  });

  loginForm.addEventListener("submit", async event => {
    event.preventDefault();
    loginButton.disabled = true;
    message.textContent = "";
    try {
      const { error } = await client.auth.signInWithPassword({
        email: email.value.trim(),
        password: password.value,
      });
      if (error) throw error;
      loginPanel.open = false;
    } catch {
      message.textContent = "登录失败。请核对邮箱和密码，或稍后重试。";
    } finally {
      password.value = "";
      loginButton.disabled = false;
    }
  });

  logout.addEventListener("click", async () => {
    logout.disabled = true;
    try {
      const { error } = await client.auth.signOut({ scope: "local" });
      if (error) throw error;
    } catch {
      message.textContent = "退出未完成，请重试。";
    } finally {
      logout.disabled = false;
    }
  });
}

function start() {
  render();
  const config = window.MEETING_ROSTER_CONFIG;
  if (!config?.publishableKey?.startsWith("sb_publishable_") ||
    !config?.projectUrl?.startsWith("https://") || config.projectUrl.includes("YOUR_PROJECT_REF")) {
    message.textContent = "请在 config.js 填入 Supabase 项目 URL 和 Publishable key。";
    return;
  }
  if (!window.supabase?.createClient) {
    message.textContent = "同步组件加载失败，请刷新页面。";
    return;
  }
  try {
    client = window.supabase.createClient(config.projectUrl, config.publishableKey, {
      auth: { detectSessionInUrl: false },
    });
  } catch {
    message.textContent = "连接配置有误，请检查 config.js。";
    return;
  }

  undo.addEventListener("click", () => {
    if (mayEdit() && current.state.previous) {
      void save({ progress: current.state.previous, previous: null });
    }
  });
  importProgress.addEventListener("click", () => {
    if (mayEdit() && localProgress && current.revision === 0) {
      void save({ progress: localProgress.progress, previous: current.state.progress });
    }
  });

  watchSession();
  render();
  void refresh();
  client.channel("meeting-roster-progress")
    .on("postgres_changes", { event: "UPDATE", schema: "public", table, filter: "id=eq.1" },
      ({ new: row }) => {
        if (!accept(row)) void refresh();
      })
    .subscribe(status => {
      if (status === "SUBSCRIBED") void refresh();
    });
  window.setInterval(() => {
    if (!document.hidden) void refresh();
  }, 10000);
  window.addEventListener("online", () => void refresh());
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) void refresh();
  });
}

start();

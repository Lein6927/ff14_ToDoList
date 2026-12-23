const STORAGE_KEY = "quest-tracker-state-v1";
let state = null;
let saveTimer = null;

function uid() {
  return Math.random().toString(36).slice(2, 10);
}
function pad(n) {
  return String(n).padStart(2, "0");
}
//行事曆顏色
const EVENT_COLORS = [
  "#e2555a",
  "#d4af37",
  "#4fd1ae",
  "#6d8cff",
  "#c46be0",
  "#f2994a",
];

function getAllEvents() {
  const off = typeof OFFICIAL_EVENTS !== "undefined" ? OFFICIAL_EVENTS : [];
  return [...off, ...state.events];
}
//部族好感度等級與所需點數
const TRIBE_LEVELS = [
  "1.中立",
  "2.承認",
  "3.友好",
  "4.信賴",
  "5.尊敬",
  "6.名譽",
  "7.誓約",
  "8.盟友",
];
const TRIBE_LEVEL_POINTS = [null, 150, 360, 510, 720, 990, 1320, null];
//部族每日任務額度表（版本 => 等級 => 每日額度）這裡只列出2版
const TRIBE_QUOTA_TABLE = {
  2: [3, 6, 9, 12, 12, 12, 12, 12],
  3: [3, 3, 3, 3, 3, 3, 3, 3],
  4: [3, 3, 3, 3, 3, 3, 3, 3],
  5: [3, 3, 3, 3, 3, 3, 3, 3],
  6: [3, 3, 3, 3, 3, 3, 3, 3],
  7: [3, 3, 3, 3, 3, 3, 3, 3],
};
function quotaForLevel(version, levelIndex) {
  const table = TRIBE_QUOTA_TABLE[version];
  if (!table) return null;
  return table[levelIndex] ?? table[table.length - 1];
}

//部族列表與初始好感度
const TRIBE_DATA = {
  2: ["蜥蜴人族", "風精靈族", "地靈族", "魚人族", "鳥人族"],
  3: ["瓦努族", "骨頷族", "莫古利族"],
  4: ["甲人族", "阿難陀族", "鯰魚精族"],
  5: ["仙子族", "奇塔利族", "矮人族"],
  6: ["悌陽象族", "奥密克戎族", "兔兔族"],
  7: ["佩魯佩魯族", "輝鱗族", "尤卡巨人族"],
};

const WEEKLY_TASK_NAMES = [
  "時尚品鑑",
  "天書奇談",
  "多瑪飛地",
  "軍團任務",
  "高難幻本",
  "老主顧",
  "仙人彩",
  "青魔嘉年華",
];
//更改每日任務
const DAILY_TASK_NAMES = [
  "拾級",
  "練級",
  "討伐",
  "主線",
  "大型",
  "團隊",
  "PVP",
  "仙人微彩",
];

function defaultState() {
  const tribes = [];
  Object.keys(TRIBE_DATA).forEach((v) => {
    TRIBE_DATA[v].forEach((name, i) => {
      tribes.push({
        id: uid(),
        version: Number(v),
        index: i + 1,
        name,
        affinity: 0,
        note: "",
        dailyAllowance: 3,
        doneCountToday: 0,
      });
    });
  });
  return {
    dailyTribeCap: 12, //每日部族任務總上限
    currentVersion: Math.min(...Object.keys(TRIBE_DATA).map(Number)),
    /*設定更新時間*/
    settings: {
      dailyResetHour: 23,
      weeklyResetWeekday: 2,
      weeklyResetHour: 16,
    },
    lastDailyKey: "",
    lastWeeklyKey: "",
    // dailyTasks: [
    //   { id: uid(), name: "拾級", done: false },
    //   { id: uid(), name: "練級", done: false },
    //   { id: uid(), name: "討伐", done: false },
    //   { id: uid(), name: "主線", done: false },
    //   { id: uid(), name: "大型", done: false },
    //   { id: uid(), name: "團隊", done: false },
    //   { id: uid(), name: "PVP", done: false },
    // ],
    dailyTasks: DAILY_TASK_NAMES.map((name) => ({
      id: uid(),
      name,
      done: false,
    })),
    tribes,
    //改成用 WEEKLY_TASK_NAMES 生成，方便未來擴充
    weeklyTasks: WEEKLY_TASK_NAMES.map((name) => ({
      id: uid(),
      name,
      done: false,
    })),
    memos: [],
    links: [],
    events: [],
  };
}

async function loadState() {
  //從localStorage讀取
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      state = JSON.parse(raw);
    } else {
      state = defaultState();
    }
  } catch (e) {
    state = defaultState();
  }

  if (!state.settings)
    state.settings = {
      dailyResetHour: 6,
      weeklyResetWeekday: 3,
      weeklyResetHour: 6,
    };
  if (!state.events) state.events = [];
  if (!state.memos) state.memos = [];
  if (!state.links) state.links = [];
  if (!state.plans) state.plans = []; //優化地點用的陣列
  if (typeof state.dailyTribeCap !== "number") {
    state.dailyTribeCap = 12;
  }
  if (typeof state.currentVersion !== "number") {
    state.currentVersion = Math.min(...Object.keys(TRIBE_DATA).map(Number));
  }
  syncTribeNames();
  syncWeeklyTaskNames();
  migrateDailyTasks();
  migrateTribeQuota();
  migrateMemos();
}
//同步部族名稱
function syncTribeNames() {
  state.tribes.forEach((t) => {
    const names = TRIBE_DATA[t.version];
    if (names && names[t.index - 1]) {
      t.name = names[t.index - 1];
    }
  });
}
//同步每週任務名稱
function syncWeeklyTaskNames() {
  // 用名字比對，保留原本的勾選狀態，新加的項目補進去
  const existingByName = {};
  state.weeklyTasks.forEach((t) => {
    existingByName[t.name] = t;
  });
  state.weeklyTasks = WEEKLY_TASK_NAMES.map((name) => {
    if (existingByName[name]) return existingByName[name];
    return { id: uid(), name, done: false };
  });
}

//每日任務名稱遷移
function migrateDailyTasks() {
  // 用「名字」比對現有任務，保留使用者原本的勾選狀態
  const existingByName = {};
  state.dailyTasks.forEach((t) => {
    existingByName[t.name] = t;
  });
  state.dailyTasks = DAILY_TASK_NAMES.map((name) => {
    if (existingByName[name]) return existingByName[name]; // 舊的有這個名字，原封不動留著（含勾選狀態）
    return { id: uid(), name, done: false }; // 新加的項目，從未完成開始
  });
}

//部族每日任務額度遷移
function migrateTribeQuota() {
  state.tribes.forEach((t) => {
    if (typeof t.affinityLevel !== "number") t.affinityLevel = 0;
    const q = quotaForLevel(t.version, t.affinityLevel);
    if (q !== null) {
      t.dailyAllowance = q;
    } else if (typeof t.dailyAllowance !== "number") {
      t.dailyAllowance = 3;
    }
    if (typeof t.doneCountToday !== "number") {
      t.doneCountToday = t.doneToday ? 1 : 0;
    }
  });
}
//舊版備忘錄（text/tag）遷移成新格式（title/content）
function migrateMemos() {
  state.memos.forEach((m) => {
    if (typeof m.title !== "string") {
      m.title = m.text || "（未命名）";
    }
    if (typeof m.content !== "string") {
      m.content = m.tag ? `標籤：${m.tag}` : "";
    }
    if (typeof m.createdAt !== "number") {
      m.createdAt = Date.now();
    }
    if (typeof m.date !== "string") {
      m.date = fmtDate(m.createdAt);
    }
  });
}

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function dateKey(y, m, d) {
  return `${y}-${pad(m + 1)}-${pad(d)}`;
}
function fmtDate(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

//儲存狀態到localStorage，避免頻繁寫入
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.error("save failed", e);
    }
  }, 350);
}
//取得每日任務的key（例如：2023-08-15）
function getDailyKey(now, resetHour) {
  const d = new Date(now);
  if (d.getHours() < resetHour) d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function getNextDailyReset(now, resetHour) {
  const d = new Date(now);
  d.setHours(resetHour, 0, 0, 0);
  if (d <= now) d.setDate(d.getDate() + 1);
  return d;
}
//取得每週任務的key（例如：2023-08-15，代表本週的週二）
function getWeeklyKey(now, weekday, resetHour) {
  const cur = new Date(now);
  cur.setHours(resetHour, 0, 0, 0);
  let diff = (cur.getDay() - weekday + 7) % 7;
  cur.setDate(cur.getDate() - diff);
  if (cur > now) cur.setDate(cur.getDate() - 7);
  return `${cur.getFullYear()}-${pad(cur.getMonth() + 1)}-${pad(cur.getDate())}`;
}
function getNextWeeklyReset(now, weekday, resetHour) {
  const cur = new Date(now);
  cur.setHours(resetHour, 0, 0, 0);
  let diff = (weekday - cur.getDay() + 7) % 7;
  let target = new Date(cur);
  target.setDate(cur.getDate() + diff);
  if (target <= now) target.setDate(target.getDate() + 7);
  return target;
}
//檢查每日/每週任務是否需要重置
function checkResets() {
  const now = new Date();
  const dKey = getDailyKey(now, state.settings.dailyResetHour);
  const wKey = getWeeklyKey(
    now,
    state.settings.weeklyResetWeekday,
    state.settings.weeklyResetHour,
  );
  let changed = false;
  if (state.lastDailyKey !== dKey) {
    state.dailyTasks.forEach((t) => (t.done = false));
    state.tribes.forEach((t) => (t.doneCountToday = 0));
    state.lastDailyKey = dKey;
    changed = true;
  }
  if (state.lastWeeklyKey !== wKey) {
    state.weeklyTasks.forEach((t) => (t.done = false));
    state.lastWeeklyKey = wKey;
    changed = true;
  }
  if (changed) {
    scheduleSave();
    renderAll();
  }
}
//檢查每日/每週任務是否需要重置（每分鐘檢查一次）
function checkIcon() {
  return '<svg viewBox="0 0 16 16" fill="none"><path d="M3 8.5L6.2 11.5L13 4.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
}
//確認每日任務清單是否已有完成
function renderDaily() {
  const wrap = document.getElementById("daily-tasks");
  wrap.innerHTML = "";
  state.dailyTasks.forEach((t) => {
    const el = document.createElement("div");
    el.className = "task-card" + (t.done ? " done" : "");
    el.innerHTML = `<div class="chk">${checkIcon()}</div><input class="task-name-input" value="${escapeAttr(t.name)}" />`;
    el.querySelector(".chk").addEventListener("click", () => {
      t.done = !t.done;
      scheduleSave();
      renderDaily();
    });
    const inp = el.querySelector(".task-name-input");
    inp.addEventListener("click", (e) => e.stopPropagation());
    inp.addEventListener("input", () => {
      t.name = inp.value;
      scheduleSave();
    });
    wrap.appendChild(el);
  });
  const done = state.dailyTasks.filter((t) => t.done).length;
  document.getElementById("daily-count").textContent =
    `${done} / ${state.dailyTasks.length}`;

  // 今日部族任務（依版本分區塊）
  const twrap = document.getElementById("tribe-today-list");
  twrap.innerHTML = "";
  const todays = state.tribes.filter((t) => t.version <= state.currentVersion); //今日可交的部族任務
  const todaysByVersion = {};
  todays.forEach((t) => {
    (todaysByVersion[t.version] = todaysByVersion[t.version] || []).push(t);
  });
  Object.keys(todaysByVersion)
    .sort((a, b) => a - b)
    .forEach((v) => {
      const block = document.createElement("div");
      block.className = "version-block";
      block.innerHTML = `<div class="version-title">第 ${v} 版</div>`;
      const grid = document.createElement("div");
      grid.className = "card-grid";
      todaysByVersion[v].forEach((t) => {
        const full = t.doneCountToday >= t.dailyAllowance;
        const el = document.createElement("div");
        el.className = "task-card" + (full ? " done" : "");
        el.innerHTML = `
                <span style="font-size:13.5px;flex:1;">${escapeHtml(t.name)}</span>
                <button class="quota-btn quota-minus-d">−</button>
                <span class="quota-count${full ? " full" : ""}">${t.doneCountToday}/${t.dailyAllowance}</span>
                <button class="quota-btn quota-plus-d">+</button>
              `;
        el.querySelector(".quota-minus-d").addEventListener("click", (e) => {
          e.stopPropagation();
          t.doneCountToday = Math.max(0, t.doneCountToday - 1);
          scheduleSave();
          renderDaily();
          renderTribes();
        });
        el.querySelector(".quota-plus-d").addEventListener("click", (e) => {
          e.stopPropagation();
          t.doneCountToday = Math.min(t.dailyAllowance, t.doneCountToday + 1);
          scheduleSave();
          renderDaily();
          renderTribes();
        });
        grid.appendChild(el);
      });
      block.appendChild(grid);
      twrap.appendChild(block);
    });

  const totalDone = todays.reduce((s, t) => s + t.doneCountToday, 0); //今日已交總數
  const totalQuota = state.dailyTribeCap; //今日總上限
  document.getElementById("tribe-today-count").textContent =
    `${totalDone} / ${totalQuota}`; //今日已交 / 今日總上限
  const remaining = totalQuota - totalDone; //今日剩餘可交數
  const hintEl = document.getElementById("tribe-today-hint");
  if (hintEl) {
    hintEl.textContent =
      remaining > 0
        ? `今天還有 ${remaining} 次部族任務可以交，別忘記！`
        : `今天的部族任務額度都交完了`;
  }
}

let tribeVersionFilter = "all";
//友好部族清單
function renderTribes() {
  const wrap = document.getElementById("tribe-blocks");
  wrap.innerHTML = "";
  const byVersion = {};
  state.tribes.forEach((t) => {
    (byVersion[t.version] = byVersion[t.version] || []).push(t);
  });
  Object.keys(byVersion)
    .sort((a, b) => a - b)
    .filter((v) => Number(v) <= state.currentVersion)
    .filter((v) => tribeVersionFilter === "all" || v === tribeVersionFilter)
    .forEach((v) => {
      const block = document.createElement("div");
      block.className = "version-block";
      block.innerHTML = `<div class="version-title">第 ${v} 版</div>`;
      const grid = document.createElement("div");
      grid.className = "tribe-grid";
      const hasLevelTable = !!TRIBE_QUOTA_TABLE[v]; //是否有好感度等級表
      byVersion[v].forEach((t) => {
        const card = document.createElement("div");
        card.className = "tribe-card";
        const full = t.doneCountToday >= t.dailyAllowance; //今日已交完

        if (hasLevelTable) {
          card.innerHTML = `
        <div class="tribe-top">
          <input class="tribe-name-input" value="${escapeAttr(t.name)}" />
        </div>
        <div class="tribe-level-row">
          <select class="tribe-level-select">
            ${TRIBE_LEVELS.map((lv, i) => `<option value="${i}" ${i === t.affinityLevel ? "selected" : ""}>${lv}${TRIBE_LEVEL_POINTS[i] ? `（${TRIBE_LEVEL_POINTS[i]}）` : ""}</option>`).join("")}
          </select>
          <span class="quota-hint">今日上限 ${t.dailyAllowance} 次</span>
        </div>
        <div class="tribe-quota-row">
          <button class="quota-btn quota-minus">−</button>
          <span class="quota-count${full ? " full" : ""}">${t.doneCountToday}/${t.dailyAllowance}</span>
          <button class="quota-btn quota-plus">+</button>
        </div>
        <input class="tribe-note" placeholder="備註" value="${escapeAttr(t.note || "")}" />
      `;
          card
            .querySelector(".tribe-level-select")
            .addEventListener("change", (e) => {
              const lvl = parseInt(e.target.value);
              t.affinityLevel = lvl;
              t.dailyAllowance = quotaForLevel(t.version, lvl);
              if (t.doneCountToday > t.dailyAllowance)
                t.doneCountToday = t.dailyAllowance;
              scheduleSave();
              renderTribes();
              renderDaily();
            });
        } else {
          const pct = Math.max(0, Math.min(100, t.affinity));
          card.innerHTML = `
        <div class="tribe-top">
          <input class="tribe-name-input" value="${escapeAttr(t.name)}" />
        </div>
        <div class="tribe-quota-row">
          <button class="quota-btn quota-minus">−</button>
          <span class="quota-count${full ? " full" : ""}">${t.doneCountToday}/${t.dailyAllowance}</span>
          <button class="quota-btn quota-plus">+</button>
          <span class="quota-max-label">今日上限<input type="number" class="quota-max-input" value="${t.dailyAllowance}" min="1" /></span>
        </div>
        <div class="aff-row">
          <button class="aff-btn minus">−</button>
          <div class="aff-bar-wrap"><div class="aff-bar" style="width:${pct}%"></div></div>
          <button class="aff-btn plus">+</button>
          <span class="aff-num">${t.affinity}</span>
        </div>
        <input class="tribe-note" placeholder="備註，例如：還差 320 點" value="${escapeAttr(t.note || "")}" />
      `;
          card
            .querySelector(".quota-max-input")
            .addEventListener("input", (e) => {
              const v2 = parseInt(e.target.value) || 1;
              t.dailyAllowance = Math.max(1, v2);
              if (t.doneCountToday > t.dailyAllowance)
                t.doneCountToday = t.dailyAllowance;
              scheduleSave();
              renderTribes();
              renderDaily();
            });
          card.querySelector(".minus").addEventListener("click", () => {
            t.affinity = Math.max(0, t.affinity - 1);
            scheduleSave();
            renderTribes();
          });
          card.querySelector(".plus").addEventListener("click", () => {
            t.affinity = Math.min(100, t.affinity + 1);
            scheduleSave();
            renderTribes();
          });
        }

        card.querySelector(".quota-minus").addEventListener("click", () => {
          t.doneCountToday = Math.max(0, t.doneCountToday - 1);
          scheduleSave();
          renderTribes();
          renderDaily();
        });
        card.querySelector(".quota-plus").addEventListener("click", () => {
          t.doneCountToday = Math.min(t.dailyAllowance, t.doneCountToday + 1);
          scheduleSave();
          renderTribes();
          renderDaily();
        });
        const nameInp = card.querySelector(".tribe-name-input");
        nameInp.addEventListener("input", () => {
          t.name = nameInp.value;
          scheduleSave();
          renderDaily();
        });
        const noteInp = card.querySelector(".tribe-note");
        noteInp.addEventListener("input", () => {
          t.note = noteInp.value;
          scheduleSave();
        });
        grid.appendChild(card);
      });
      block.appendChild(grid);
      wrap.appendChild(block);
    });
  document.getElementById("tribe-count").textContent =
    `共 ${state.tribes.filter((t) => t.version <= state.currentVersion).length} 個部族（已開放）`;
}

//每週任務清單渲染（同一份資料，畫在兩個不同容器：每週任務頁 + 日常任務頁提醒）
function renderWeeklyList(containerId, countId) {
  const wrap = document.getElementById(containerId);
  if (!wrap) return;
  wrap.innerHTML = "";
  state.weeklyTasks.forEach((t) => {
    const el = document.createElement("div");
    el.className = "weekly-card" + (t.done ? " done" : "");
    //本週任務是否完成的勾選框 + 任務名稱輸入框
    el.innerHTML = `<div class="chk">${checkIcon()}</div><input class="task-name-input" value="${escapeAttr(t.name)}" />`;

    el.addEventListener("click", (e) => {
      if (e.target.tagName === "INPUT") return;
      t.done = !t.done;
      scheduleSave();
      renderWeekly();
    });
    const inp = el.querySelector("input");
    inp.addEventListener("click", (e) => e.stopPropagation());
    inp.addEventListener("input", () => {
      t.name = inp.value;
      scheduleSave();
    });
    wrap.appendChild(el);
  });
  const done = state.weeklyTasks.filter((t) => t.done).length;
  const countEl = document.getElementById(countId);
  if (countEl) countEl.textContent = `${done} / ${state.weeklyTasks.length}`;
}
//每週任務清單渲染（同一份資料，畫在兩個不同容器：每週任務頁 + 日常任務頁提醒）
function renderWeekly() {
  renderWeeklyList("weekly-tasks", "weekly-count");
  renderWeeklyList("weekly-tasks-daily", "weekly-count-daily");
}

let memoExpanded = {}; //記錄目前哪些備忘錄是展開狀態（id -> true/false）

// function renderMemos() {
//   const list = document.getElementById("memo-list");
//   const items = [...state.memos].sort((a, b) =>
//     a.done === b.done ? 0 : a.done ? 1 : -1,
//   );
//   if (list) {
//     list.innerHTML = "";
//     if (items.length === 0) {
//       list.innerHTML = `<div class="empty-hint">還沒有備忘事項，新增一筆開始追蹤</div>`;
//     } else {
//       items.forEach((m) => {
//         const wrapEl = document.createElement("div");
//         wrapEl.className = "memo-row-wrap";
//         const expanded = !!memoExpanded[m.id];
//         wrapEl.innerHTML = `
//           <div class="memo-row${m.done ? " done" : ""}">
//             <div class="chk">${checkIcon()}</div>
//             <span class="memo-text memo-row-click">${escapeHtml(m.title)}</span>
//             <span class="memo-date">${escapeHtml(m.date)}</span>
//             <button class="icon-btn del-memo" aria-label="刪除">✕</button>
//           </div>
//           <div class="memo-content" ${expanded ? "" : "hidden"}>${escapeHtml(m.content || "（沒有內文）")}</div>
//         `;
//         wrapEl.querySelector(".chk").addEventListener("click", () => {
//           m.done = !m.done;
//           scheduleSave();
//           renderMemos();
//         });
//         wrapEl
//           .querySelector(".memo-row-click")
//           .addEventListener("click", () => {
//             memoExpanded[m.id] = !memoExpanded[m.id];
//             renderMemos();
//           });
//         wrapEl.querySelector(".del-memo").addEventListener("click", () => {
//           state.memos = state.memos.filter((x) => x.id !== m.id);
//           delete memoExpanded[m.id];
//           scheduleSave();
//           renderMemos();
//         });
//         list.appendChild(wrapEl);
//       });
//     }
//     const countEl = document.getElementById("memo-count");
//     if (countEl)
//       countEl.textContent = `${state.memos.filter((m) => !m.done).length} 未完成`;
//   }
//   renderMemoDailyReminder();
// }

function renderMemos() {
  const list = document.getElementById("memo-list");
  const items = [...state.memos].sort((a, b) =>
    a.done === b.done ? 0 : a.done ? 1 : -1,
  );
  if (list) {
    list.innerHTML = "";
    if (items.length === 0) {
      list.innerHTML = `<div class="empty-hint">還沒有備忘事項，新增一筆開始追蹤</div>`;
    } else {
      items.forEach((m) => {
        const opened = !!memoContentOpen[m.id];
        const editing = !!memoEditing[m.id];
        const wrapEl = document.createElement("div");
        wrapEl.className = "memo-row-wrap";

        const dateHtml = editing
          ? `<input type="date" class="memo-edit-date" value="${escapeAttr(m.date)}" />`
          : `<span class="memo-date memo-row-click">${escapeHtml(m.date)}</span>`;
        const titleHtml = editing
          ? `<input class="task-name-input memo-edit-title" value="${escapeAttr(m.title)}" />`
          : `<span class="memo-text memo-row-click">${escapeHtml(m.title)}</span>`;

        wrapEl.innerHTML = `
          <div class="memo-row${m.done ? " done" : ""}">
            <div class="chk">${checkIcon()}</div>
            ${dateHtml}
            ${titleHtml}
            <button class="reset-btn-sm memo-edit-btn">${editing ? "完成" : "編輯"}</button>
            <button class="icon-btn del-memo" aria-label="刪除">✕</button>
          </div>
          <div class="memo-content" ${opened ? "" : "hidden"}>${
            editing
              ? `<textarea class="memo-content-input memo-edit-content" rows="2">${escapeHtml(m.content || "")}</textarea>`
              : escapeHtml(m.content || "（沒有內文）")
          }</div>
        `;

        wrapEl.querySelector(".chk").addEventListener("click", () => {
          m.done = !m.done;
          scheduleSave();
          renderMemos();
        });
        if (!editing) {
          wrapEl.querySelectorAll(".memo-row-click").forEach((el) => {
            el.addEventListener("click", () => {
              memoContentOpen[m.id] = !memoContentOpen[m.id];
              renderMemos();
            });
          });
        }
        wrapEl.querySelector(".memo-edit-btn").addEventListener("click", () => {
          memoEditing[m.id] = !memoEditing[m.id];
          if (memoEditing[m.id]) memoContentOpen[m.id] = true;
          renderMemos();
        });
        if (editing) {
          const dateInp = wrapEl.querySelector(".memo-edit-date");
          dateInp.addEventListener("input", () => {
            m.date = dateInp.value;
            scheduleSave();
          });
          const titleInp = wrapEl.querySelector(".memo-edit-title");
          titleInp.addEventListener("input", () => {
            m.title = titleInp.value;
            scheduleSave();
          });
          const contentInp = wrapEl.querySelector(".memo-edit-content");
          contentInp.addEventListener("input", () => {
            m.content = contentInp.value;
            scheduleSave();
          });
        }
        wrapEl.querySelector(".del-memo").addEventListener("click", () => {
          if (!confirmDelete(`確定要刪除「${m.title}」這筆備忘錄嗎？`)) return;
          state.memos = state.memos.filter((x) => x.id !== m.id);
          delete memoContentOpen[m.id];
          delete memoEditing[m.id];
          scheduleSave();
          renderMemos();
        });
        list.appendChild(wrapEl);
      });
    }
    const countEl = document.getElementById("memo-count");
    if (countEl)
      countEl.textContent = `${state.memos.filter((m) => !m.done).length} 未完成`;
  }
  renderMemoDailyReminder();
}

//---------------
let memoContentOpen = {}; // id -> 是否展開內文
let memoEditing = {}; // id -> 是否處於編輯模式
let dragMemoId = null; // 目前正在拖曳的備忘錄 id

//日常任務頁的備忘錄提醒：依新增日期排序，只顯示未完成的
function renderMemoDailyReminder() {
  const wrap = document.getElementById("memo-daily-list");
  if (!wrap) return;
  wrap.innerHTML = "";
  const items = state.memos; // 直接照陣列順序顯示，順序可以用拖曳調整
  const countEl = document.getElementById("memo-daily-count");
  if (countEl)
    countEl.textContent = `${items.filter((m) => !m.done).length} 未完成`;
  if (items.length === 0) {
    wrap.innerHTML = `<div class="empty-hint">還沒有備忘事項</div>`;
    return;
  }
  items.forEach((m) => {
    const opened = !!memoContentOpen[m.id];
    const editing = !!memoEditing[m.id];
    const row = document.createElement("div");
    row.className = "memo-row-wrap";
    row.draggable = true;

    const titleHtml = editing
      ? `<input class="task-name-input memo-edit-title" value="${escapeAttr(m.title)}" />`
      : `<span class="memo-text">${escapeHtml(m.title)}</span>`;

    const dateHtml = editing
      ? `<input type="date" class="memo-edit-date" value="${escapeAttr(m.date)}" />`
      : `<span class="memo-date">${escapeHtml(m.date)}</span>`;

    row.innerHTML = `
      <div class="memo-row${m.done ? " done" : ""}">
        <div class="chk">${checkIcon()}</div>
        ${dateHtml}
        ${titleHtml}
        <button class="icon-btn memo-caret-btn" aria-label="展開內文">${opened ? "▲" : "▼"}</button>
        <button class="reset-btn-sm memo-edit-btn">${editing ? "完成" : "編輯"}</button>
        <button class="icon-btn del-memo-daily" aria-label="刪除">✕</button>
      </div>
      <div class="memo-content" ${opened ? "" : "hidden"}>${
        editing
          ? `<textarea class="memo-content-input memo-edit-content" rows="2">${escapeHtml(m.content || "")}</textarea>`
          : escapeHtml(m.content || "（沒有內文）")
      }</div>
    `;

    row.querySelector(".chk").addEventListener("click", () => {
      m.done = !m.done;
      scheduleSave();
      renderMemos();
    });
    row.querySelector(".memo-caret-btn").addEventListener("click", () => {
      memoContentOpen[m.id] = !memoContentOpen[m.id];
      renderMemoDailyReminder();
    });
    row.querySelector(".memo-edit-btn").addEventListener("click", () => {
      memoEditing[m.id] = !memoEditing[m.id];
      if (memoEditing[m.id]) memoContentOpen[m.id] = true;
      renderMemoDailyReminder();
    });

    row.querySelector(".del-memo-daily").addEventListener("click", () => {
      if (!confirmDelete(`確定要刪除「${m.title}」這筆備忘錄嗎？`)) return;
      state.memos = state.memos.filter((x) => x.id !== m.id);
      scheduleSave();
      renderMemos();
    });

    if (editing) {
      //編輯模式下，備忘錄可改日期、標題、內文
      const dateInp = row.querySelector(".memo-edit-date");
      dateInp.addEventListener("input", () => {
        m.date = dateInp.value;
        scheduleSave();
      });
      const titleInp = row.querySelector(".memo-edit-title");
      titleInp.addEventListener("input", () => {
        m.title = titleInp.value;
        scheduleSave();
      });
      const contentInp = row.querySelector(".memo-edit-content");
      contentInp.addEventListener("input", () => {
        m.content = contentInp.value;
        scheduleSave();
      });
    }

    row.addEventListener("dragstart", () => {
      dragMemoId = m.id;
      row.classList.add("dragging");
    });
    row.addEventListener("dragend", () => {
      dragMemoId = null;
      row.classList.remove("dragging");
    });
    row.addEventListener("dragover", (e) => {
      e.preventDefault();
    });
    row.addEventListener("drop", (e) => {
      e.preventDefault();
      if (!dragMemoId || dragMemoId === m.id) return;
      const fromIdx = state.memos.findIndex((x) => x.id === dragMemoId);
      const toIdx = state.memos.findIndex((x) => x.id === m.id);
      if (fromIdx === -1 || toIdx === -1) return;
      const [moved] = state.memos.splice(fromIdx, 1);
      state.memos.splice(toIdx, 0, moved);
      scheduleSave();
      renderMemoDailyReminder();
    });

    wrap.appendChild(row);
  });
}

//實用網站清單
let linkEditing = {}; // id -> 是否在編輯模式
let dragLinkId = null; // 目前正在拖曳的網站 id
function renderLinks() {
  const list = document.getElementById("link-list");
  if (!list) return;
  list.innerHTML = "";
  if (state.links.length === 0) {
    list.innerHTML = `<div class="empty-hint">還沒有收藏的網站，新增一筆開始收藏</div>`;
  } else {
    state.links.forEach((l) => {
      const editing = !!linkEditing[l.id];
      const row = document.createElement("div");
      row.className = "memo-row-wrap";
      row.draggable = !editing; // 編輯中不能拖曳，不然輸入框裡沒辦法選取文字

      const mainHtml = editing
        ? `<input class="link-edit-input link-edit-name" value="${escapeAttr(l.name)}" placeholder="網站名稱" />
           <input class="link-edit-input link-edit-url" value="${escapeAttr(l.url)}" placeholder="網址" />`
        : `<a href="${escapeAttr(l.url)}" target="_blank" rel="noopener" draggable="false" class="memo-text" style="color:var(--text-0);text-decoration:none;">${escapeHtml(l.name)}</a>`;

      row.innerHTML = `
        <div class="memo-row">
          ${mainHtml}
          <button class="reset-btn-sm link-edit-btn">${editing ? "完成" : "編輯"}</button>
          <button class="icon-btn del-link" aria-label="刪除">✕</button>
        </div>
      `;

      row.querySelector(".link-edit-btn").addEventListener("click", () => {
        if (editing) {
          // 按完成時，補上 https:// 並避免名稱變空白
          if (l.url && !/^https?:\/\//i.test(l.url)) l.url = "https://" + l.url;
          if (!l.name.trim()) l.name = l.url;
          linkEditing[l.id] = false;
          scheduleSave();
        } else {
          linkEditing[l.id] = true;
        }
        renderLinks();
      });

      if (editing) {
        const nameInp = row.querySelector(".link-edit-name");
        nameInp.addEventListener("input", () => {
          l.name = nameInp.value;
          scheduleSave();
        });
        const urlInp = row.querySelector(".link-edit-url");
        urlInp.addEventListener("input", () => {
          l.url = urlInp.value.trim();
          scheduleSave();
        });
      }

      row.querySelector(".del-link").addEventListener("click", () => {
        if (!confirmDelete(`確定要刪除「${l.name}」這個網站嗎？`)) return;
        state.links = state.links.filter((x) => x.id !== l.id);
        delete linkEditing[l.id];
        scheduleSave();
        renderLinks();
      });

      // 拖曳排序
      row.addEventListener("dragstart", (e) => {
        dragLinkId = l.id;
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", l.id); // Firefox 要有這行才會開始拖曳
        row.classList.add("dragging");
      });
      row.addEventListener("dragend", () => {
        dragLinkId = null;
        row.classList.remove("dragging");
      });
      row.addEventListener("dragover", (e) => {
        e.preventDefault();
      });
      row.addEventListener("drop", (e) => {
        e.preventDefault();
        if (!dragLinkId || dragLinkId === l.id) return;
        const fromIdx = state.links.findIndex((x) => x.id === dragLinkId);
        const toIdx = state.links.findIndex((x) => x.id === l.id);
        if (fromIdx === -1 || toIdx === -1) return;
        const [moved] = state.links.splice(fromIdx, 1);
        state.links.splice(toIdx, 0, moved);
        scheduleSave();
        renderLinks();
      });

      list.appendChild(row);
    });
  }

  const countEl = document.getElementById("links-count");
  if (countEl) countEl.textContent = `${state.links.length} 筆`;
}

function escapeHtml(s) {
  return (s || "").replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[c],
  );
}
function exportData() {
  const blob = new Blob([JSON.stringify(state, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `quest-tracker-backup-${todayStr()}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function importData(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(reader.result);
      if (!parsed || typeof parsed !== "object") throw new Error("格式不正確");
      if (
        !confirmDelete(
          "匯入後會覆蓋目前所有資料，確定要繼續嗎？這個動作無法復原。",
        )
      )
        return;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
      location.reload();
    } catch (e) {
      alert("匯入失敗，檔案格式不正確。");
    }
  };
  reader.readAsText(file);
}
//-----------------------
//備份匯入匯出功能
function setupBackup() {
  document
    .getElementById("export-data-btn")
    .addEventListener("click", exportData);
  const fileInp = document.getElementById("import-data-input");
  document
    .getElementById("import-data-btn")
    .addEventListener("click", () => fileInp.click());
  fileInp.addEventListener("change", () => {
    if (fileInp.files && fileInp.files[0]) {
      importData(fileInp.files[0]);
    }
    fileInp.value = "";
  });
}
//-----------------------
//地點規劃（地點資料在 location.js：cityOrder、locations、types）
let planGrouped = false; // 是否已按下「優化地點」
let planEditing = {}; // 記錄哪些規劃目前在編輯模式（id -> true/false）
let dragPlanId = null; // 目前正在拖曳的規劃 id

//*更新
// 依目前選的版本，算出「已開放的地區與地點」：{ 區域: [地點, ...] }
function planUnlocked() {
  const idx = Math.max(
    0,
    planVersions.findIndex((v) => v.label === state.planVersion),
  );
  const allowed = {}; // 區域 -> "all" 或 Set(地點)
  for (let i = 0; i <= idx; i++) {
    Object.entries(planVersions[i].unlocks).forEach(([city, spec]) => {
      if (spec === "all") {
        allowed[city] = "all";
      } else if (allowed[city] !== "all") {
        allowed[city] = new Set([...(allowed[city] || []), ...spec]);
      }
    });
  }
  const result = {};
  Object.entries(allowed).forEach(([city, spec]) => {
    const places = locations[city] || [];
    result[city] = spec === "all" ? places : places.filter((p) => spec.has(p));
  });
  return result;
}

// 區域清單：只列有開放地點的區域，依 cityOrder 排序
function planCities(unlocked) {
  return Object.keys(unlocked)
    .filter((c) => unlocked[c].length > 0)
    .sort((a, b) => (cityOrder[a] ?? 999) - (cityOrder[b] ?? 999));
}

// 區域清單：依 cityOrder 排序（沒寫在 cityOrder 裡的區域排最後）
// function planCities() {
//   return Object.keys(locations).sort(
//     (a, b) => (cityOrder[a] ?? 999) - (cityOrder[b] ?? 999),
//   );
// }

// 地點在該區域陣列裡的位置（找不到排最後）
function planPlaceIndex(p) {
  const i = (locations[p.city] || []).indexOf(p.place);
  return i === -1 ? 999 : i;
}

// 編輯用的選項：目前的值就算已經不在清單裡（例如降低了版本），也會保留，避免被默默改掉
function optionsHtml(values, current) {
  const list = values.includes(current) ? values : [...values, current];
  return list
    .map(
      (v) =>
        `<option value="${escapeAttr(v)}" ${v === current ? "selected" : ""}>${escapeHtml(v)}</option>`,
    )
    .join("");
}
// 重新整理「新增表單」的區域/地點選單（換版本時用），盡量維持原本的選擇
function refreshPlanSelects() {
  const citySel = document.getElementById("plan-city");
  const placeSel = document.getElementById("plan-place");
  const unlocked = planUnlocked();
  const cities = planCities(unlocked);
  const prevCity = citySel.value;
  const prevPlace = placeSel.value;
  fillSelect(citySel, cities);
  if (cities.includes(prevCity)) citySel.value = prevCity;
  const places = unlocked[citySel.value] || [];
  fillSelect(placeSel, places);
  if (places.includes(prevPlace)) placeSel.value = prevPlace;
}
//-----------------------

function fillSelect(sel, values) {
  sel.innerHTML = values
    .map((v) => `<option value="${escapeAttr(v)}">${escapeHtml(v)}</option>`)
    .join("");
}

function planRow(p, showPlace, number) {
  //新增"任務地點優化頁面"數字
  const row = document.createElement("div");
  row.className = "memo-row-wrap";

  // 編輯模式
  if (planEditing[p.id]) {
    const unlocked = planUnlocked();
    row.innerHTML = `
      <div class="plan-edit-form">
      ${number ? `<span class="plan-num">${number}</span>` : ""}
        <select class="plan-edit-city">${optionsHtml(planCities(unlocked), p.city)}</select>
        <select class="plan-edit-place">${optionsHtml(unlocked[p.city] || [], p.place)}</select>
        <select class="plan-edit-type">${optionsHtml(types, p.type)}</select>
        <input class="plan-edit-text" value="${escapeAttr(p.text)}" placeholder="內容" />
        <button class="reset-btn-sm plan-edit-save">完成</button>
      </div>
    `;
    row.querySelector(".plan-edit-city").addEventListener("change", (e) => {
      p.city = e.target.value;
      if (planCityFilter !== "all") planCityFilter = p.city; // 篩選中換區域，畫面跟著這筆走
      const places = unlocked[p.city] || [];
      if (places.length > 0) p.place = places[0]; // 換區域後，地點改成該區域第一個
      scheduleSave();
      renderPlans();
    });
    row.querySelector(".plan-edit-place").addEventListener("change", (e) => {
      p.place = e.target.value;
      scheduleSave();
      renderPlans();
    });
    row.querySelector(".plan-edit-type").addEventListener("change", (e) => {
      p.type = e.target.value;
      scheduleSave();
    });
    row.querySelector(".plan-edit-text").addEventListener("input", (e) => {
      p.text = e.target.value; // 打字時只存資料，不重畫（不然游標會跳掉）
      scheduleSave();
    });
    row.querySelector(".plan-edit-save").addEventListener("click", () => {
      // 內容被清空時，用類型補上；類型是「其他」就用「（未命名）」
      if (!p.text.trim()) p.text = p.type !== "其他" ? p.type : "（未命名）";
      planEditing[p.id] = false;
      scheduleSave();
      renderPlans();
    });
    return row;
  }

  // 一般顯示
  row.innerHTML = `
    <div class="memo-row${p.done ? " done" : ""}">
    ${number ? `<span class="plan-num">${number}</span>` : ""}
      <div class="chk">${checkIcon()}</div>
      <span class="plan-cat-tag">${escapeHtml(p.type)}</span>
      <span class="memo-text">${escapeHtml(p.text)}</span>
      ${showPlace ? `<span class="plan-loc-tag">${escapeHtml(p.city)} › ${escapeHtml(p.place)}</span>` : ""}
      <button class="reset-btn-sm plan-edit-btn">編輯</button>
      <button class="icon-btn del-plan" aria-label="刪除">✕</button>
    </div>
  `;
  row.querySelector(".chk").addEventListener("click", () => {
    p.done = !p.done;
    scheduleSave();
    renderPlans();
  });
  row.querySelector(".plan-edit-btn").addEventListener("click", () => {
    planEditing[p.id] = true;
    renderPlans();
  });
  row.querySelector(".del-plan").addEventListener("click", () => {
    if (!confirmDelete(`確定要刪除「${p.text}」嗎？`)) return;
    state.plans = state.plans.filter((x) => x.id !== p.id);
    delete planEditing[p.id];
    scheduleSave();
    renderPlans();
  });

  // 拖曳排序：只有還沒按「優化地點」的清單才能拖（分組後的順序是依地點決定的）
  if (!planGrouped) {
    row.draggable = true;
    row.addEventListener("dragstart", (e) => {
      dragPlanId = p.id;
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", p.id); // Firefox 要有這行才會開始拖曳
      row.classList.add("dragging");
    });
    row.addEventListener("dragend", () => {
      dragPlanId = null;
      row.classList.remove("dragging");
      document
        .querySelectorAll("#plan-list .drag-over")
        .forEach((el) => el.classList.remove("drag-over"));
    });
    row.addEventListener("dragover", (e) => {
      e.preventDefault();
      document
        .querySelectorAll("#plan-list .drag-over")
        .forEach((el) => el.classList.remove("drag-over"));
      if (dragPlanId && dragPlanId !== p.id) row.classList.add("drag-over"); // 標示會放到哪一筆的位置
    });
    row.addEventListener("drop", (e) => {
      e.preventDefault();
      if (!dragPlanId || dragPlanId === p.id) return;
      const fromIdx = state.plans.findIndex((x) => x.id === dragPlanId);
      const toIdx = state.plans.findIndex((x) => x.id === p.id);
      if (fromIdx === -1 || toIdx === -1) return;
      const [moved] = state.plans.splice(fromIdx, 1);
      state.plans.splice(toIdx, 0, moved);
      scheduleSave();
      renderPlans();
    });
  }

  return row;
}
//-----------------------
//20261104 修正：新增「區域篩選」功能，方便只看某個區域的規劃
let planCityFilter = "all"; // 優化地點後，目前篩選的區域（"all" = 全部）

// 優化地點後的「區域篩選」按鈕（全部 + 目前有規劃的區域）
function renderPlanCityPills(cities) {
  const wrap = document.getElementById("plan-city-pills");
  if (!wrap) return;
  wrap.innerHTML = "";
  ["all", ...cities].forEach((c) => {
    const btn = document.createElement("button");
    btn.className = "version-pill" + (planCityFilter === c ? " active" : "");
    btn.textContent = c === "all" ? "全部" : c;
    btn.addEventListener("click", () => {
      planCityFilter = c;
      renderPlans();
    });
    wrap.appendChild(btn);
  });
}

function renderPlans() {
  const list = document.getElementById("plan-list");
  if (!list) return;
  list.innerHTML = "";
  const pillsWrap = document.getElementById("plan-city-pills");
  if (pillsWrap) pillsWrap.innerHTML = ""; // 沒按「優化地點」時，不顯示區域篩選

  const btn = document.getElementById("plan-optimize-btn");
  if (btn) btn.textContent = planGrouped ? "取消分組" : "優化地點";
  const countEl = document.getElementById("plan-count");
  if (countEl) {
    const total = state.plans.length;
    const remain = state.plans.filter((p) => !p.done).length;
    countEl.textContent = `共 ${total} 項・未完成 ${remain}`;
  }

  if (state.plans.length === 0) {
    list.innerHTML = `<div class="empty-hint">還沒有規劃，先選好地點、加入要做的事</div>`;
    return;
  }

  // 還沒按「優化地點」：照加入順序列出，每筆後面標示地點
  if (!planGrouped) {
    const group = document.createElement("div");
    group.className = "plan-group";
    state.plans.forEach((p, i) => group.appendChild(planRow(p, true, i + 1)));
    //分組後呼叫 planRow(p, false) 沒有傳第三個參數,所以不會有編號,這個不用動
    list.appendChild(group);
    return;
  }

  // 按下「優化地點」：先依區域分開（區域之間有隔線），區域裡再依地點分組
  const cities = [...new Set(state.plans.map((p) => p.city))].sort(
    (a, b) => (cityOrder[a] ?? 999) - (cityOrder[b] ?? 999),
  );
  if (planCityFilter !== "all" && !cities.includes(planCityFilter)) {
    planCityFilter = "all"; // 篩選的區域已經沒有任務了，回到全部
  }
  renderPlanCityPills(cities);

  const visibleCities = planCityFilter === "all" ? cities : [planCityFilter];
  visibleCities.forEach((city) => {
    const cityPlans = state.plans.filter((p) => p.city === city);
    const cityRemain = cityPlans.filter((p) => !p.done).length;

    const cityBlock = document.createElement("div");
    cityBlock.className = "plan-city-block";
    cityBlock.innerHTML = `<div class="plan-city-title"><span>${escapeHtml(city)}</span><span class="plan-remain">${cityRemain > 0 ? `還剩 ${cityRemain} 項` : "已完成"}</span></div>`;

    // 同一個區域裡，依 locations 裡的順序，把同一個地點的事情放一組
    const places = [...new Set(cityPlans.map((p) => p.place))].sort(
      (a, b) =>
        planPlaceIndex({ city, place: a }) - planPlaceIndex({ city, place: b }),
    );
    places.forEach((place) => {
      const items = cityPlans.filter((p) => p.place === place);
      const remain = items.filter((p) => !p.done).length;
      const placeBlock = document.createElement("div");
      placeBlock.className = "plan-place-block";
      placeBlock.innerHTML = `<div class="plan-place-title"><span>${escapeHtml(place)}</span><span class="plan-remain">${remain > 0 ? `還剩 ${remain} 項` : "已完成"}</span></div>`;
      const group = document.createElement("div");
      group.className = "plan-group";
      items.forEach((p) => group.appendChild(planRow(p, false)));
      placeBlock.appendChild(group);
      cityBlock.appendChild(placeBlock);
    });
    list.appendChild(cityBlock);
  });
}
//-----------------------

//舊版
// function renderPlans() {
//   const list = document.getElementById("plan-list");
//   if (!list) return;
//   list.innerHTML = "";

//   const btn = document.getElementById("plan-optimize-btn");
//   if (btn) btn.textContent = planGrouped ? "取消分組" : "優化地點";
//   const countEl = document.getElementById("plan-count");
//   if (countEl)
//     countEl.textContent = `${state.plans.filter((p) => !p.done).length} 未完成`;

//   if (state.plans.length === 0) {
//     list.innerHTML = `<div class="empty-hint">還沒有規劃，先選好地點、加入要做的事</div>`;
//     return;
//   }

//   // 還沒按「優化地點」：照加入順序列出，每筆後面標示地點
//   if (!planGrouped) {
//     const group = document.createElement("div");
//     group.className = "plan-group";
//     state.plans.forEach((p) => group.appendChild(planRow(p, true)));
//     list.appendChild(group);
//     return;
//   }

//   // 按下「優化地點」：同一個地點放一組，組別依 區域順序 → 區域內地點順序 排列
//   const groups = new Map();
//   state.plans.forEach((p) => {
//     const key = `${p.city}||${p.place}`;
//     if (!groups.has(key)) groups.set(key, []);
//     groups.get(key).push(p);
//   });
//   const sorted = [...groups.values()].sort((a, b) => {
//     const ca = cityOrder[a[0].city] ?? 999;
//     const cb = cityOrder[b[0].city] ?? 999;
//     if (ca !== cb) return ca - cb;
//     return planPlaceIndex(a[0]) - planPlaceIndex(b[0]);
//   });

//   sorted.forEach((items) => {
//     const remain = items.filter((p) => !p.done).length;
//     const block = document.createElement("div");
//     block.className = "version-block";
//     block.innerHTML = `<div class="version-title">${escapeHtml(items[0].city)} › ${escapeHtml(items[0].place)}　${remain > 0 ? `還剩 ${remain} 項` : "已完成"}</div>`;
//     const group = document.createElement("div");
//     group.className = "plan-group";
//     items.forEach((p) => group.appendChild(planRow(p, false)));
//     block.appendChild(group);
//     list.appendChild(block);
//   });
// }

function setupPlan() {
  const verSel = document.getElementById("plan-version");
  const citySel = document.getElementById("plan-city");
  const placeSel = document.getElementById("plan-place");
  const typeSel = document.getElementById("plan-type");
  const descInp = document.getElementById("plan-desc");

  // 第一次使用（或存的版本已經不在清單裡）：預設是第一個版本
  if (!planVersions.some((v) => v.label === state.planVersion)) {
    state.planVersion = planVersions[0].label;
    scheduleSave();
  }
  fillSelect(
    verSel,
    planVersions.map((v) => v.label),
  );
  verSel.value = state.planVersion;

  // fillSelect(citySel, planCities());
  // fillSelect(placeSel, locations[citySel.value] || []);
  fillSelect(typeSel, types);
  refreshPlanSelects();

  // 換版本：重新算有哪些地區可選
  verSel.addEventListener("change", () => {
    state.planVersion = verSel.value;
    scheduleSave();
    refreshPlanSelects();
    renderPlans();
  });

  // 第1版-換區域時，地點選單只列出該區域的地點
  // citySel.addEventListener("change", () => {
  //   fillSelect(placeSel, locations[citySel.value] || []);
  // });

  // 換區域時，地點選單只列出該區域「已開放」的地點
  citySel.addEventListener("change", () => {
    fillSelect(placeSel, planUnlocked()[citySel.value] || []);
  });

  function addPlan() {
    const city = citySel.value;
    const place = placeSel.value;
    if (!city || !place) return;
    const type = typeSel.value;
    // 內容沒填時，用類型當內容；類型是「其他」就一定要填內容
    const text = descInp.value.trim() || (type !== "其他" ? type : "");
    if (!text) {
      descInp.focus();
      return;
    }
    state.plans.push({ id: uid(), city, place, type, text, done: false });
    descInp.value = "";
    scheduleSave();
    renderPlans(); // 區域、地點、類型選單維持原選擇，方便連續新增同一地點的事情
    descInp.focus();
  }
  document.getElementById("plan-add-btn").addEventListener("click", addPlan);
  descInp.addEventListener("keydown", (e) => {
    if (e.key === "Enter") addPlan();
  });

  document.getElementById("plan-optimize-btn").addEventListener("click", () => {
    planGrouped = !planGrouped;
    if (planGrouped) planCityFilter = "all"; // 剛按下優化地點：預設顯示全部
    renderPlans();
  });
}

//-----------------------
//確認是否刪除-對話框
function confirmDelete(message) {
  return window.confirm(message || "確定要刪除嗎？這個動作無法復原。");
}

function escapeAttr(s) {
  return escapeHtml(s);
}

function renderTodayBanner() {
  const banner = document.getElementById("today-events-banner");
  const todays = getAllEvents().filter((e) => isEventOnDay(e, todayStr()));
  if (todays.length === 0) {
    banner.classList.add("empty");
    banner.innerHTML = `<span class="label">今日活動</span><span class="items" style="color:var(--text-2);font-size:12.5px;">今天沒有安排的活動</span>`;
  } else {
    banner.classList.remove("empty");
    banner.innerHTML = `<span class="label">今日活動</span><div class="items">${todays.map((e) => `<span class="pill">${escapeHtml(e.title)}</span>`).join("")}</div>`;
  }
}
//-----------------------
//行事曆相關
function isEventOnDay(e, key) {
  const isValidDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s);
  const end = e.endDate && isValidDate(e.endDate) ? e.endDate : e.date;
  return key >= e.date && key <= end;
}
//-----------------------
//官方行事曆活動
function eventLinkHtml(ev) {
  if (ev.url) {
    return `<a href="${escapeAttr(ev.url)}" target="_blank" rel="noopener">${escapeHtml(ev.title)}</a>`;
  }
  return escapeHtml(ev.title);
}

let calViewYear, calViewMonth, calSelectedDate;
let calSelectedColor = EVENT_COLORS[0]; //預設顏色
let calEventEditing = {}; // 記錄哪些活動目前在編輯模式
const EVENT_TYPES = ["挖寶", "副本", "其他"];

//行事曆顏色選擇器的顏色格子 HTML
function colorSwatchesInlineHtml(selectedColor, swatchClass) {
  return EVENT_COLORS.map(
    (c) =>
      `<div class="cal-color-swatch ${swatchClass}${c === selectedColor ? " selected" : ""}" data-color="${c}" style="background:${c}"></div>`,
  ).join("");
}

//行事曆顏色選擇器
function renderColorPicker() {
  const wrap = document.getElementById("cal-color-picker");
  wrap.innerHTML = "";
  EVENT_COLORS.forEach((c) => {
    const sw = document.createElement("div");
    sw.className =
      "cal-color-swatch" + (c === calSelectedColor ? " selected" : "");
    sw.style.background = c;
    sw.addEventListener("click", () => {
      calSelectedColor = c;
      renderColorPicker();
    });
    wrap.appendChild(sw);
  });
}
//行事曆
function renderCalendar() {
  const y = calViewYear,
    m = calViewMonth;
  document.getElementById("cal-title").textContent = `${y} 年 ${m + 1} 月`;

  const dowRow = document.getElementById("cal-dow-row");
  dowRow.innerHTML = ["日", "一", "二", "三", "四", "五", "六"]
    .map((d) => `<div class="cal-dow">${d}</div>`)
    .join("");

  const grid = document.getElementById("cal-grid");
  grid.innerHTML = "";
  const firstDay = new Date(y, m, 1);
  const startOffset = firstDay.getDay();
  const daysInMonth = new Date(y, m + 1, 0).getDate();
  const daysInPrevMonth = new Date(y, m, 0).getDate();
  const today = todayStr();

  const cells = [];
  for (let i = 0; i < startOffset; i++) {
    const dnum = daysInPrevMonth - startOffset + 1 + i;
    const pm = m === 0 ? 11 : m - 1;
    const py = m === 0 ? y - 1 : y;
    cells.push({ key: dateKey(py, pm, dnum), dnum, other: true });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({ key: dateKey(y, m, d), dnum: d, other: false });
  }
  const remainder = (7 - (cells.length % 7)) % 7;
  for (let i = 1; i <= remainder; i++) {
    const nm = m === 11 ? 0 : m + 1;
    const ny = m === 11 ? y + 1 : y;
    cells.push({ key: dateKey(ny, nm, i), dnum: i, other: true });
  }

  // 生成每個日期格子
  cells.forEach((c) => {
    const evs = getAllEvents().filter((e) => isEventOnDay(e, c.key));
    const maxShow = 3;
    const bars = evs
      .slice(0, maxShow)
      .map(
        (e) =>
          `<div class="cal-event-bar" style="background:${e.color || EVENT_COLORS[0]};color:${e.textColor || "#FFF"}">${escapeHtml(e.title)}</div>`,
      )
      //.map 裡的e.textColor || "#FFF" 2026/10/16 更改從黑字換白字試試
      .join("");
    const more =
      evs.length > maxShow
        ? `<div class="cal-event-more">+${evs.length - maxShow}</div>`
        : "";
    const cell = document.createElement("div");
    cell.className =
      "cal-cell" +
      (c.other ? " other-month" : "") +
      (c.key === today ? " today" : "") +
      (c.key === calSelectedDate ? " selected" : "");
    cell.innerHTML = `<span class="cal-daynum">${c.dnum}</span><div class="cal-event-bars">${bars}${more}</div>`;
    cell.addEventListener("click", () => {
      calSelectedDate = c.key;
      renderCalendar();
    });
    grid.appendChild(cell);
  });

  const detailDate = document.getElementById("cal-detail-date");
  const [sy, sm, sd] = calSelectedDate.split("-").map(Number);
  const wd = ["日", "一", "二", "三", "四", "五", "六"][
    new Date(sy, sm - 1, sd).getDay()
  ];
  detailDate.textContent = `${sy} 年 ${sm} 月 ${sd} 日（週${wd}）${calSelectedDate === today ? " · 今天" : ""}`;

  const list = document.getElementById("cal-event-list");
  const dayEvents = getAllEvents().filter((e) =>
    isEventOnDay(e, calSelectedDate),
  );
  if (dayEvents.length === 0) {
    list.innerHTML = `<div class="empty-hint" style="padding:14px;font-size:12px;">這天還沒有安排活動</div>`;
  } else {
    list.innerHTML = "";
    // dayEvents.forEach((ev) => {
    //   const row = document.createElement("div");
    //   row.className = "cal-event-row";
    //   const delHtml = ev.official
    //     ? `<span style="font-size:10px;color:var(--text-2);flex-shrink:0;">官方</span>`
    //     : `<button class="icon-btn del-ev" aria-label="刪除">✕</button>`;
    //   row.innerHTML = `<span class="dot" style="background:${ev.color || EVENT_COLORS[0]}"></span><div class="cal-event-body"><div class="cal-event-title">${eventLinkHtml(ev)}</div>${ev.note ? `<div class="cal-event-note">${escapeHtml(ev.note)}</div>` : ""}</div>${delHtml}`;
    //   if (!ev.official) {
    //     row.querySelector(".del-ev").addEventListener("click", () => {
    //       if (!confirmDelete(`確定要刪除「${ev.title}」這個活動嗎？`)) return;
    //       state.events = state.events.filter((x) => x.id !== ev.id);
    //       scheduleSave();
    //       renderCalendar();
    //       renderTodayBanner();
    //     });
    //   }
    //   list.appendChild(row);
    // });
    // 改成可編輯模式
    dayEvents.forEach((ev) => {
      const row = document.createElement("div");
      row.className = "cal-event-row";
      const editing = !ev.official && !!calEventEditing[ev.id];

      if (editing) {
        row.innerHTML = `
          <div class="cal-edit-form">
            <div class="cal-edit-color-row">${colorSwatchesInlineHtml(ev.color || EVENT_COLORS[0], "cal-edit-color")}</div>
            <input type="date" class="cal-edit-end" value="${escapeAttr(ev.endDate || ev.date)}" />
            <select class="cal-edit-type">
              ${EVENT_TYPES.map((t) => `<option value="${t}" ${t === (ev.type || "其他") ? "selected" : ""}>${t}</option>`).join("")}
            </select>
            <input type="text" class="cal-edit-title" value="${escapeAttr(ev.title)}" placeholder="活動名稱" />
            <textarea class="cal-edit-note" rows="2" placeholder="備註（選填）">${escapeHtml(ev.note || "")}</textarea>
            <button class="reset-btn-sm cal-edit-save">完成</button>
          </div>
        `;
        row.querySelectorAll(".cal-edit-color").forEach((sw) => {
          sw.addEventListener("click", () => {
            ev.color = sw.dataset.color;
            scheduleSave();
            renderCalendar();
          });
        });
        row.querySelector(".cal-edit-end").addEventListener("input", (e) => {
          ev.endDate = e.target.value;
          scheduleSave();
        });
        row.querySelector(".cal-edit-type").addEventListener("change", (e) => {
          ev.type = e.target.value;
          scheduleSave();
        });
        row.querySelector(".cal-edit-title").addEventListener("input", (e) => {
          ev.title = e.target.value;
          scheduleSave();
        });
        row.querySelector(".cal-edit-note").addEventListener("input", (e) => {
          ev.note = e.target.value;
          scheduleSave();
        });
        row.querySelector(".cal-edit-save").addEventListener("click", () => {
          calEventEditing[ev.id] = false;
          renderCalendar();
          renderTodayBanner();
        });
      } else {
        const typeTag =
          ev.type && ev.type !== ev.title
            ? `<span class="cal-event-type-tag">${escapeHtml(ev.type)}</span>`
            : "";

        const actionsHtml = ev.official
          ? `<span style="font-size:10px;color:var(--text-2);flex-shrink:0;">官方</span>`
          : `<button class="reset-btn-sm cal-edit-btn">編輯</button><button class="icon-btn del-ev" aria-label="刪除">✕</button>`;
        row.innerHTML = `<span class="dot" style="background:${ev.color || EVENT_COLORS[0]}"></span><div class="cal-event-body">${typeTag}<div class="cal-event-title">${eventLinkHtml(ev)}</div>${ev.note ? `<div class="cal-event-note">${escapeHtml(ev.note)}</div>` : ""}</div>${actionsHtml}`;
        if (!ev.official) {
          row.querySelector(".cal-edit-btn").addEventListener("click", () => {
            calEventEditing[ev.id] = true;
            renderCalendar();
          });
          row.querySelector(".del-ev").addEventListener("click", () => {
            if (!confirmDelete(`確定要刪除「${ev.title}」這個活動嗎？`)) return;
            state.events = state.events.filter((x) => x.id !== ev.id);
            delete calEventEditing[ev.id];
            scheduleSave();
            renderCalendar();
            renderTodayBanner();
          });
        }
      }
      list.appendChild(row);
    });
  }
}

function setupCalendar() {
  const now = new Date();
  calViewYear = now.getFullYear();
  calViewMonth = now.getMonth();
  calSelectedDate = todayStr();

  document.getElementById("cal-prev").addEventListener("click", () => {
    calViewMonth--;
    if (calViewMonth < 0) {
      calViewMonth = 11;
      calViewYear--;
    }
    renderCalendar();
  });
  document.getElementById("cal-next").addEventListener("click", () => {
    calViewMonth++;
    if (calViewMonth > 11) {
      calViewMonth = 0;
      calViewYear++;
    }
    renderCalendar();
  });
  document.getElementById("cal-today").addEventListener("click", () => {
    const n = new Date();
    calViewYear = n.getFullYear();
    calViewMonth = n.getMonth();
    calSelectedDate = todayStr();
    renderCalendar();
  });

  //新增活動表單
  const titleInp = document.getElementById("cal-ev-title");
  const noteInp = document.getElementById("cal-ev-note");
  const endInp = document.getElementById("cal-ev-end");
  const typeInp = document.getElementById("cal-ev-type");
  renderColorPicker();

  // 只有選「其他」才顯示標題輸入框
  function syncTitleVisibility() {
    titleInp.hidden = typeInp.value !== "其他";
  }
  typeInp.addEventListener("change", syncTitleVisibility);
  syncTitleVisibility();

  document.getElementById("cal-ev-add-btn").addEventListener("click", () => {
    const type = typeInp.value;
    // 挖寶、副本：標題直接用類型名稱；其他：用使用者輸入的標題
    const title = type === "其他" ? titleInp.value.trim() : type;
    if (!title) return;

    const endDate = endInp.value || calSelectedDate;
    state.events.push({
      id: uid(),
      date: calSelectedDate,
      endDate,
      title,
      note: noteInp.value.trim(),
      color: calSelectedColor,
      type: typeInp.value,
    });

    titleInp.value = "";
    noteInp.value = "";
    endInp.value = "";
    scheduleSave();
    renderCalendar();
    renderTodayBanner();
    titleInp.focus();
  });
  titleInp.addEventListener("keydown", (e) => {
    if (e.key === "Enter") document.getElementById("cal-ev-add-btn").click();
  });
}

function renderAll() {
  renderDaily();
  renderTribes();
  renderWeekly();
  renderMemos();
  renderLinks();
  renderPlans(); //回傳優化地點
  renderTodayBanner();
  renderCalendar();
}

function setupTabs() {
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document
        .querySelectorAll(".tab-btn")
        .forEach((b) => b.classList.remove("active"));
      document
        .querySelectorAll(".panel")
        .forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      document
        .getElementById("panel-" + btn.dataset.tab)
        .classList.add("active");
    });
  });
}

function setupSettings() {
  const dHourLabel = document.getElementById("daily-reset-hour-label");
  if (dHourLabel) {
    dHourLabel.textContent = `${pad(state.settings.dailyResetHour)}:00`;
  }

  const wDay = document.getElementById("weekly-reset-day");

  ["日", "一", "二", "三", "四", "五", "六"].forEach((d, i) => {
    const o = document.createElement("option");
    o.value = i;
    o.textContent = `週${d}`;
    wDay.appendChild(o);
  });
  wDay.value = state.settings.weeklyResetWeekday;
  wDay.addEventListener("change", () => {
    state.settings.weeklyResetWeekday = parseInt(wDay.value);
    scheduleSave();
    checkResets();
    updateCountdowns();
  });

  const wHour = document.getElementById("weekly-reset-hour");
  for (let h = 0; h < 24; h++) {
    const o = document.createElement("option");
    o.value = h;
    o.textContent = `${pad(h)}:00`;
    wHour.appendChild(o);
  }
  wHour.value = state.settings.weeklyResetHour;
  wHour.addEventListener("change", () => {
    state.settings.weeklyResetHour = parseInt(wHour.value);
    scheduleSave();
    checkResets();
    updateCountdowns();
  });

  document
    .getElementById("manual-daily-reset")
    .addEventListener("click", () => {
      state.dailyTasks.forEach((t) => (t.done = false));
      state.tribes.forEach((t) => (t.doneCountToday = 0));
      scheduleSave();
      renderAll();
    });
  document
    .getElementById("manual-weekly-reset")
    .addEventListener("click", () => {
      state.weeklyTasks.forEach((t) => (t.done = false));
      scheduleSave();
      renderAll();
    });
}

// function setupMemoAdd() {
//   const titleInp = document.getElementById("memo-title");
//   const contentInp = document.getElementById("memo-content");
//   document.getElementById("memo-add-btn").addEventListener("click", () => {
//     const title = titleInp.value.trim();
//     if (!title) return;
//     state.memos.push({
//       id: uid(),
//       title,
//       content: contentInp.value.trim(),
//       done: false,
//       createdAt: Date.now(),
//     });
//     titleInp.value = "";
//     contentInp.value = "";
//     scheduleSave();
//     renderMemos();
//     titleInp.focus();
//   });
//   titleInp.addEventListener("keydown", (e) => {
//     if (e.key === "Enter") document.getElementById("memo-add-btn").click();
//   });
// }
function setupMemoAdd() {
  const dateInp = document.getElementById("memo-date");
  const titleInp = document.getElementById("memo-title");
  const contentInp = document.getElementById("memo-content");
  dateInp.value = todayStr();
  document.getElementById("memo-add-btn").addEventListener("click", () => {
    const title = titleInp.value.trim();
    if (!title) return;
    state.memos.push({
      id: uid(),
      date: dateInp.value || todayStr(),
      title,
      content: contentInp.value.trim(),
      done: false,
      createdAt: Date.now(),
    });
    dateInp.value = todayStr();
    titleInp.value = "";
    contentInp.value = "";
    scheduleSave();
    renderMemos();
    titleInp.focus();
  });
  titleInp.addEventListener("keydown", (e) => {
    if (e.key === "Enter") document.getElementById("memo-add-btn").click();
  });
}

function setupLinkAdd() {
  const nameInp = document.getElementById("link-name");
  const urlInp = document.getElementById("link-url");
  document.getElementById("link-add-btn").addEventListener("click", () => {
    const name = nameInp.value.trim();
    let url = urlInp.value.trim();
    if (!name || !url) return;
    if (!/^https?:\/\//i.test(url)) url = "https://" + url;
    state.links.push({ id: uid(), name, url });
    nameInp.value = "";
    urlInp.value = "";
    scheduleSave();
    renderLinks();
    nameInp.focus();
  });
  urlInp.addEventListener("keydown", (e) => {
    if (e.key === "Enter") document.getElementById("link-add-btn").click();
  });
}

//部族版本進度選擇器
function setupVersionProgress() {
  const selectIds = ["current-version-select", "current-version-select-daily"];
  const selects = selectIds
    .map((id) => document.getElementById(id))
    .filter(Boolean);
  const versions = Object.keys(TRIBE_DATA).sort((a, b) => a - b);
  selects.forEach((sel) => {
    sel.innerHTML = "";
    versions.forEach((v) => {
      const o = document.createElement("option");
      o.value = v;
      o.textContent = `第 ${v} 版`;
      sel.appendChild(o);
    });
    sel.value = state.currentVersion;
    sel.addEventListener("change", () => {
      state.currentVersion = parseInt(sel.value);
      if (
        tribeVersionFilter !== "all" &&
        Number(tribeVersionFilter) > state.currentVersion
      ) {
        tribeVersionFilter = "all";
      }
      selects.forEach((other) => {
        if (other !== sel) other.value = state.currentVersion;
      });
      scheduleSave();
      setupTribeFilter();
      renderTribes();
      renderDaily();
    });
  });
}

//部族版本篩選器
function setupTribeFilter() {
  const wrap = document.getElementById("tribe-version-pills");
  const versions = Object.keys(TRIBE_DATA)
    .sort((a, b) => a - b)
    .filter((v) => Number(v) <= state.currentVersion);
  function draw() {
    wrap.innerHTML = "";
    const allBtn = document.createElement("button");
    allBtn.className =
      "version-pill" + (tribeVersionFilter === "all" ? " active" : "");
    allBtn.textContent = "全部";
    allBtn.addEventListener("click", () => {
      tribeVersionFilter = "all";
      draw();
      renderTribes();
    });
    wrap.appendChild(allBtn);
    versions.forEach((v) => {
      const btn = document.createElement("button");
      btn.className =
        "version-pill" + (tribeVersionFilter === v ? " active" : "");
      btn.textContent = `${v}版`;
      btn.addEventListener("click", () => {
        tribeVersionFilter = v;
        draw();
        renderTribes();
      });
      wrap.appendChild(btn);
    });
  }
  draw();
}

function fmtCountdown(ms) {
  if (ms < 0) ms = 0;
  const totalSec = Math.floor(ms / 1000);
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return d > 0
    ? `${d}天 ${pad(h)}:${pad(m)}:${pad(s)}`
    : `${pad(h)}:${pad(m)}:${pad(s)}`;
}
function updateCountdowns() {
  const now = new Date();
  const nd = getNextDailyReset(now, state.settings.dailyResetHour);
  const nw = getNextWeeklyReset(
    now,
    state.settings.weeklyResetWeekday,
    state.settings.weeklyResetHour,
  );
  document.getElementById("daily-countdown").textContent = fmtCountdown(
    nd - now,
  );
  document.getElementById("weekly-countdown").textContent = fmtCountdown(
    nw - now,
  );
}
//更新時間-現實+艾奧
function updateTime() {
  const now = new Date();

  // 現實時間
  document.getElementById("realTime").textContent = now.toLocaleTimeString();

  // FF14 ET時間
  const etTimestamp = now.getTime() * 20.571428571428573;

  const etDate = new Date(etTimestamp);

  const hh = String(etDate.getUTCHours()).padStart(2, "0");
  const mm = String(etDate.getUTCMinutes()).padStart(2, "0");
  const ss = String(etDate.getUTCSeconds()).padStart(2, "0");

  document.getElementById("etTime").textContent = `${hh}:${mm}:${ss}`;
}

(async function init() {
  await loadState();
  setupCalendar();
  checkResets();
  setupTabs();
  setupSettings();
  updateTime();

  setupMemoAdd();
  setupLinkAdd();
  setupBackup();
  setupVersionProgress();
  setupTribeFilter();
  renderAll();
  updateCountdowns();
  setInterval(updateTime, 1000);
  setInterval(updateCountdowns, 1000);
  setInterval(checkResets, 30000);
  setupPlan(); // 地點優化-先放最後，萬一地點規劃出錯，才不會影響其他功能
})();

console.log(document.querySelector(".timer-chip.et"));

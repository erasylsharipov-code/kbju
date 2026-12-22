const KEY = "kbju.v1";
const MEALS = ["Завтрак", "Обед", "Ужин", "Перекус"];
const GLASS = 250;
const $ = (s, el = document) => el.querySelector(s);
const view = $("#view"), sheet = $("#sheet"), toastEl = $("#toast");

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const r0 = (v) => Math.round(v).toLocaleString("ru-RU");
const r1 = (v) => (Math.round(v * 10) / 10).toLocaleString("ru-RU");
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const copy = (o) => JSON.parse(JSON.stringify(o));
const dateText = (k, opt = { day: "numeric", month: "long" }) => KB.parseDay(k).toLocaleDateString("ru-RU", opt);
const plural = (n, one, few, many) =>
  n % 10 === 1 && n % 100 !== 11 ? one : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? few : many;

const icon = (d) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICONS = {
  back: icon('<path d="M15 5l-7 7 7 7"/>'),
  next: icon('<path d="M9 5l7 7-7 7"/>'),
  close: icon('<path d="M6 6l12 12M18 6L6 18"/>'),
  diary: icon('<rect x="4" y="4" width="16" height="17" rx="3"/><path d="M8 2v4M16 2v4M8 11h8M8 16h5"/>'),
  dishes: icon('<path d="M4 10h16v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM2 10h20M9 3v3M15 3v3"/>'),
  progress: icon('<path d="M4 19V5M4 19h16M8 15l4-5 3 3 5-7"/>'),
  profile: icon('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'),
};
const TABS = [["diary", "Дневник"], ["dishes", "Блюда"], ["progress", "Прогресс"], ["profile", "Профиль"]];

/* ---------- Данные ---------- */
let state = load();
const ui = { tab: "diary", day: KB.dayKey(), sheet: null };

function load() {
  try {
    return KB.clean(JSON.parse(localStorage.getItem(KEY))) || KB.EMPTY();
  } catch {
    return KB.EMPTY();
  }
}
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch {
    toast("Не удалось сохранить: в браузере закончилось место или включён приватный режим");
    return false;
  }
}
function day(key = ui.day) {
  return (state.days[key] ||= { entries: [], water: 0 });
}
const ownFoods = () => [
  ...state.dishes.map((d) => {
    const x = KB.dishPer100(d.items, d.weight);
    return { id: d.id, name: d.name, kcal: x.kcal, p: x.p, f: x.f, c: x.c, own: "моё блюдо" };
  }),
  ...state.custom.map((f) => ({ ...f, own: "мой продукт" })),
];
const allFoods = () => [...ownFoods(), ...FOODS];

function recent() {
  const seen = new Map();
  for (const k of Object.keys(state.days).sort().reverse().slice(0, 30)) {
    for (const e of [...state.days[k].entries].reverse()) {
      if (!seen.has(e.name)) seen.set(e.name, { ...e, lastG: e.g });
    }
    if (seen.size >= 12) break;
  }
  return [...seen.values()].slice(0, 12);
}
const lastGrams = (name) => recent().find((e) => e.name === name)?.lastG;

/* ---------- Общие элементы ---------- */
let toastTimer;
function toast(text, undo) {
  clearTimeout(toastTimer);
  toastEl.innerHTML = `<span>${esc(text)}</span>${undo ? '<button type="button">Вернуть</button>' : ""}`;
  if (undo) $("button", toastEl).onclick = () => { undo(); toastEl.classList.remove("on"); };
  toastEl.classList.add("on");
  toastTimer = setTimeout(() => toastEl.classList.remove("on"), undo ? 6000 : 3500);
}
function removeWithUndo(text, change) {
  const before = copy(state);
  change();
  save();
  render();
  toast(text, () => { state = before; save(); render(); });
}
const line = (x) => `Б ${r1(x.p)} · Ж ${r1(x.f)} · У ${r1(x.c)}`;
const previewHTML = (x) =>
  [["kcal", "ккал"], ["p", "белки, г"], ["f", "жиры, г"], ["c", "углев., г"]]
    .map(([k, t]) => `<div><b>${k === "kcal" ? r0(x[k]) : r1(x[k])}</b><span>${t}</span></div>`).join("");

/* ---------- Экраны ---------- */
function render() {
  if (!state.profile) {
    view.innerHTML = `<h1>Рассчитаем твою норму</h1>
      <p class="muted">Нужны несколько цифр. Они хранятся только на этом устройстве.</p>
      <section class="card">${profileForm()}</section>
      <label class="link">Восстановить из копии<input type="file" accept=".json,application/json" data-import></label>`;
    $("#tabs").innerHTML = "";
    return;
  }
  view.innerHTML = { diary, dishes, progress, profile }[ui.tab]();
  $("#tabs").innerHTML = TABS.map(([id, name]) =>
    `<button type="button" data-act="tab" data-id="${id}" ${ui.tab === id ? 'aria-current="page"' : ""}>${ICONS[id]}<span>${name}</span></button>`).join("");
}

function dayTitle(k) {
  const today = KB.dayKey();
  if (k === today) return "Сегодня";
  if (k === KB.shiftDay(today, -1)) return "Вчера";
  return dateText(k, { weekday: "short", day: "numeric", month: "long" });
}

function diary() {
  const d = state.days[ui.day] || { entries: [], water: 0 };
  const t = state.targets, s = KB.sum(d.entries), left = t.kcal - s.kcal;
  const parts = { p: s.p * 4, f: s.f * 9, c: s.c * 4 };
  const macroKcal = parts.p + parts.f + parts.c;
  const fill = Math.min(1, t.kcal ? s.kcal / t.kcal : 0) * 100;
  const macro = (k, name) => {
    const rest = t[k] - s[k];
    return `<div class="macro" style="--dot:var(--${k})"><span class="key">${name}</span>
      <b>${r0(s[k])}</b> <span class="muted small">/ ${r0(t[k])} г</span>
      <p>${rest >= 0.5 ? `ещё ${r0(rest)} г` : rest > -0.5 ? "норма" : `больше на ${r0(-rest)} г`}</p></div>`;
  };
  const waterGoal = Math.round((state.profile.w * 30) / GLASS) * GLASS;

  return `<div class="daybar">
      <button type="button" class="icon-btn" data-act="day" data-n="-1" aria-label="Предыдущий день">${ICONS.back}</button>
      <h1>${esc(dayTitle(ui.day))}</h1>
      <button type="button" class="icon-btn" data-act="day" data-n="1" aria-label="Следующий день" ${ui.day >= KB.dayKey() ? "disabled" : ""}>${ICONS.next}</button>
    </div>
    <section aria-label="Итог дня" style="display:grid;gap:14px">
      <div><p class="left-label">${left >= 0 ? "Осталось" : "Больше нормы на"}</p>
        <p class="left">${r0(Math.abs(left))}<small>ккал</small></p>
        <p class="muted small">Съедено ${r0(s.kcal)} из ${r0(t.kcal)}</p></div>
      <div class="stack" aria-hidden="true">${macroKcal ? ["p", "f", "c"].map((k) =>
        parts[k] > 0 ? `<i class="bg-${k}" style="width:${(parts[k] / macroKcal) * fill}%"></i>` : "").join("") : ""}</div>
      <div class="macros">${macro("p", "Белки")}${macro("f", "Жиры")}${macro("c", "Углеводы")}</div>
    </section>
    ${MEALS.map((name, m) => {
      const list = d.entries.filter((e) => e.meal === m);
      return `<section class="card meal"><div class="row"><h2>${name}</h2>${list.length ? `<span class="muted num">${r0(KB.sum(list).kcal)} ккал</span>` : ""}</div>
        ${list.map((e) => { const x = KB.portion(e, e.g); return `<button type="button" class="entry" data-act="edit" data-id="${esc(e.id)}">
          <span>${esc(e.name)}</span><span class="num">${r0(x.kcal)}</span><span class="sub">${r1(e.g)} г · ${line(x)}</span></button>`; }).join("")}
        <button type="button" class="add" data-act="add" data-meal="${m}" aria-label="Добавить еду: ${name}">+ Добавить еду</button></section>`;
    }).join("")}
    <section class="card"><div class="row"><div><h2>Вода</h2>
      <p class="muted small">${r1((d.water * GLASS) / 1000)} л, ориентир ${r1(waterGoal / 1000)} л</p></div>
      <div class="water"><button type="button" class="round" data-act="water" data-n="-1" aria-label="Убрать стакан" ${d.water ? "" : "disabled"}>−</button>
      <button type="button" class="chip" data-act="water" data-n="1">+ стакан ${GLASS} мл</button></div></div></section>`;
}

function dishes() {
  const own = ownFoods();
  const block = (title, tag, act, empty) => {
    const list = own.filter((f) => f.own === tag);
    return `<section class="card meal"><h2>${title}</h2>${list.length ? list.map((f) =>
      `<button type="button" class="entry" data-act="${act}" data-id="${esc(f.id)}"><span>${esc(f.name)}</span><span class="num">${r0(f.kcal)}</span>
       <span class="sub">на 100 г · ${line(f)}</span></button>`).join("") : `<p class="muted small">${empty}</p>`}
      <button type="button" class="add" data-act="${act}">${act === "dish" ? "+ Собрать блюдо" : "+ Добавить продукт"}</button></section>`;
  };
  return `<h1>Блюда</h1>
    ${block("Домашние блюда", "моё блюдо", "dish", "Внеси ингредиенты и вес готового. Потом блюдо добавляется в дневник по весу порции.")}
    ${block("Свои продукты", "мой продукт", "food", "Для того, чего нет в базе. Перепиши КБЖУ с упаковки один раз.")}`;
}

/* ---------- Прогресс ---------- */
function progress() {
  const today = KB.dayKey(), t = state.targets, w = KB.week(state.days, today);
  const lowDays = w.done.filter((d) => d.p < t.p * 0.9).length;
  const weights = [...state.weights].sort((a, b) => a.d.localeCompare(b.d));
  const last = weights.at(-1);
  return `<h1>Прогресс</h1>
    <section class="card"><h2>Вес</h2>
      <form data-form="weight"><div class="grid2"><label>Вес, кг<input name="w" inputmode="decimal" autocomplete="off" placeholder="${last ? r1(last.w) : r1(state.profile.w)}"></label>
        <label>Дата<input name="d" type="date" value="${today}" max="${today}"></label></div>
        <p class="err"></p><button class="btn alt">Записать вес</button></form>
      ${weights.length > 1 ? weightChart(weights) : `<p class="muted small">График появится после второй записи. Взвешивайся утром натощак, так цифры сравнимы.</p>`}
      ${weights.length ? `<details><summary>Все записи</summary><table><tr><th>Дата</th><th>Вес, кг</th><th></th></tr>
        ${[...weights].reverse().map((x) => `<tr><td>${dateText(x.d)}</td><td>${r1(x.w)}</td><td><button type="button" class="link bad" data-act="delWeight" data-id="${x.d}" aria-label="Удалить запись за ${dateText(x.d)}">Удалить</button></td></tr>`).join("")}</table></details>` : ""}
    </section>
    <section class="card"><h2>Последние 7 дней, ккал</h2>
      ${w.list.some((d) => d.has) ? weekChart(w.list, t.kcal) : `<p class="muted small">Здесь появятся калории по дням, когда запишешь еду.</p>`}
      ${w.avg ? `<div><p class="small muted">В среднем за день (${w.count} ${plural(w.count, "полный день", "полных дня", "полных дней")} с записями)</p>
        <div class="preview" style="margin-top:8px">${previewHTML(w.avg)}</div></div>
        <p class="small">${lowDays ? `Белка меньше 90% нормы: ${lowDays} ${plural(lowDays, "день", "дня", "дней")} из ${w.count}. Норма ${r0(t.p)} г.` : `Белок в норме все дни с записями. Норма ${r0(t.p)} г.`}</p>`
        : w.list.some((d) => d.has) ? `<p class="muted small">Средние появятся завтра: сегодняшний день ещё не закончен.</p>` : ""}
      ${w.list.some((d) => d.has) ? `<details><summary>Таблица по дням</summary><table><tr><th>День</th><th>ккал</th><th>Б</th><th>Ж</th><th>У</th></tr>
        ${w.list.map((d) => `<tr><td>${dateText(d.key, { weekday: "short", day: "numeric" })}</td>${d.has ? ["kcal", "p", "f", "c"].map((k) => `<td>${r0(d[k])}</td>`).join("") : '<td colspan="4">нет записей</td>'}</tr>`).join("")}</table></details>` : ""}
    </section>`;
}

const W = 340, H = 170, PAD = { l: 38, r: 8, t: 20, b: 22 };

function weekChart(list, target) {
  const top = Math.max(target, ...list.map((d) => d.kcal)) * 1.08;
  const step = top > 4000 ? 2000 : top > 1500 ? 1000 : 500;
  const y = (v) => H - PAD.b - (v / top) * (H - PAD.b - PAD.t);
  const slot = (W - PAD.l - PAD.r) / list.length, bw = 22;
  let g = "";
  for (let v = 0; v <= top; v += step) g += `<line class="grid" x1="${PAD.l}" x2="${W - PAD.r}" y1="${y(v)}" y2="${y(v)}"/><text x="${PAD.l - 6}" y="${y(v) + 4}" text-anchor="end">${r0(v)}</text>`;
  list.forEach((d, i) => {
    const x = PAD.l + slot * i + (slot - bw) / 2, h = y(0) - y(d.kcal), r = Math.min(4, h);
    if (h > 0) g += `<path fill="var(--ink)" d="M${x} ${y(0)}V${y(d.kcal) + r}q0-${r} ${r}-${r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${y(0)}z"/>`;
    g += `<text x="${x + bw / 2}" y="${H - 5}" text-anchor="middle">${dateText(d.key, { weekday: "short" })}</text>`;
  });
  g += `<line class="ref" x1="${PAD.l}" x2="${W - PAD.r}" y1="${y(target)}" y2="${y(target)}"/><text x="${W - PAD.r}" y="${y(target) - 6}" text-anchor="end">норма ${r0(target)}</text>`;
  list.forEach((d, i) => {
    const info = `${dateText(d.key, { weekday: "long", day: "numeric", month: "long" })}: ${d.has ? `${r0(d.kcal)} ккал, ${line(d)}` : "нет записей"}`;
    g += `<rect class="hit" tabindex="0" role="img" aria-label="${esc(info)}" data-info="${esc(info)}" x="${PAD.l + slot * i}" y="0" width="${slot}" height="${H}"/>`;
  });
  return `<div><svg class="chart" viewBox="0 0 ${W} ${H}">${g}</svg><p class="readout" data-readout>Нажми на день, чтобы увидеть детали</p></div>`;
}

function weightChart(all) {
  const pts = all.slice(-60), vals = pts.map((p) => p.w);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const step = hi - lo > 12 ? 5 : hi - lo > 5 ? 2 : 1;
  lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
  if (hi === lo) { hi += step; lo -= step; }
  const t0 = +KB.parseDay(pts[0].d), t1 = +KB.parseDay(pts.at(-1).d);
  const right = W - 44;
  const x = (p) => PAD.l + 6 + ((+KB.parseDay(p.d) - t0) / (t1 - t0 || 1)) * (right - PAD.l - 6);
  const y = (v) => H - PAD.b - ((v - lo) / (hi - lo)) * (H - PAD.b - PAD.t);
  let g = "";
  for (let v = lo; v <= hi + 1e-9; v += step) g += `<line class="grid" x1="${PAD.l}" x2="${right}" y1="${y(v)}" y2="${y(v)}"/><text x="${PAD.l - 6}" y="${y(v) + 4}" text-anchor="end">${r0(v)}</text>`;
  g += `<path d="M${pts.map((p) => `${x(p).toFixed(1)} ${y(p.w).toFixed(1)}`).join("L")}" fill="none" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
  const end = pts.at(-1);
  g += `<circle cx="${x(end)}" cy="${y(end.w)}" r="5" fill="var(--ink)" stroke="var(--card)" stroke-width="2"/><text x="${x(end) + 9}" y="${y(end.w) + 4}" style="fill:var(--ink);font-weight:650">${r1(end.w)}</text>`;
  g += `<text x="${PAD.l}" y="${H - 5}">${dateText(pts[0].d, { day: "numeric", month: "short" })}</text><text x="${right}" y="${H - 5}" text-anchor="end">${dateText(end.d, { day: "numeric", month: "short" })}</text>`;
  pts.forEach((p, i) => {
    const a = i ? (x(pts[i - 1]) + x(p)) / 2 : PAD.l, b = i < pts.length - 1 ? (x(p) + x(pts[i + 1])) / 2 : W;
    const info = `${dateText(p.d)}: ${r1(p.w)} кг`;
    g += `<rect class="hit" data-info="${esc(info)}" x="${a}" y="0" width="${Math.max(1, b - a)}" height="${H}"/>`;
  });
  const diff = end.w - pts[0].w;
  return `<div><svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="График веса: от ${r1(pts[0].w)} до ${r1(end.w)} кг">${g}</svg>
    <p class="readout" data-readout>${Math.abs(diff) < 0.05 ? "Вес не изменился" : `${diff > 0 ? "+" : "−"}${r1(Math.abs(diff))} кг`} с ${dateText(pts[0].d)}</p></div>`;
}

/* ---------- Профиль ---------- */
function profileForm() {
  const p = state.profile || {};
  const opt = (v, t, cur) => `<option value="${v}" ${String(cur) === String(v) ? "selected" : ""}>${t}</option>`;
  const f = (name, label, mode = "decimal") => `<label>${label}<input name="${name}" inputmode="${mode}" autocomplete="off" value="${p[name] ? r1(p[name]).replace(/\s/g, "") : ""}"></label>`;
  return `<form data-form="profile" novalidate>
    <div class="grid2"><label>Пол<select name="sex">${p.sex ? "" : '<option value="">Выбери</option>'}${opt("m", "Мужской", p.sex)}${opt("f", "Женский", p.sex)}</select></label>${f("age", "Возраст, лет", "numeric")}
    ${f("h", "Рост, см")}${f("w", "Вес, кг")}</div>
    <label>Активность<select name="act">${KB.ACTIVITY.map(([v, t]) => opt(v, t, p.act || 1.55)).join("")}</select></label>
    <label>Цель<select name="goal">${Object.entries(KB.GOALS).map(([k, g]) => opt(k, g.name, p.goal || "recomp")).join("")}</select></label>
    <p class="err"></p><button class="btn">Рассчитать норму</button></form>`;
}

function profile() {
  const t = state.targets, calc = KB.targets(state.profile), pr = state.profile;
  const last = [...state.weights].sort((a, b) => a.d.localeCompare(b.d)).at(-1);
  const drift = last && Math.abs(last.w - pr.w) >= 1;
  const why = calc.minor
    ? "Тебе нет 18, поэтому норма посчитана без дефицита. Формула рассчитана на взрослых, цифры лучше обсудить с врачом или тренером."
    : `Расход около ${r0(calc.spend)} ккал в день по формуле Миффлина — Сан-Жеора. Для цели «${KB.GOALS[pr.goal].name}» берём ${Math.round(KB.GOALS[pr.goal].k * 100)}% от него.`;
  const f = (k, label) => `<label>${label}<input name="${k}" inputmode="numeric" autocomplete="off" value="${Math.round(t[k])}"></label>`;
  return `<h1>Профиль</h1>
    <section class="card"><h2>Норма на день</h2>
      <p class="small muted">${t.manual ? "Норма введена вручную." : why}</p>
      ${drift ? `<button type="button" class="btn alt" data-act="useWeight">Пересчитать на вес ${r1(last.w)} кг</button>` : ""}
      <form data-form="targets" novalidate><div class="grid4">${f("kcal", "ккал")}${f("p", "Белки")}${f("f", "Жиры")}${f("c", "Углев.")}</div>
        <p class="err"></p><button class="btn alt">Сохранить свою норму</button></form>
      <p class="small muted">Это оценка. Если за 2–3 недели вес идёт не туда, измени калории на 100–150.</p></section>
    <section class="card"><h2>Мои данные</h2>${profileForm()}</section>
    <section class="card"><h2>Копия данных</h2>
      <p class="small muted">Записи лежат только в этом телефоне. Сохраняй копию в «Файлы» раз в пару недель.</p>
      <button type="button" class="btn alt" data-act="export">Сохранить копию</button>
      <label class="link">Восстановить из копии<input type="file" accept=".json,application/json" data-import></label></section>`;
}

/* ---------- Окно ввода ---------- */
function openSheet(s) {
  ui.sheet = s;
  renderSheet();
  if (!sheet.open) sheet.showModal();
  $("[data-focus]", sheet)?.focus();
}
function closeSheet() {
  ui.sheet = null;
  sheet.close();
  render();
}
const head = (title, back) => {
  const btn = `<button type="button" class="icon-btn" data-act="${back ? "back" : "close"}" aria-label="${back ? "Назад" : "Закрыть"}">${back ? ICONS.back : ICONS.close}</button>`;
  return `<div class="sheet-head${back ? " has-back" : ""}">${back ? btn : ""}<h2>${esc(title)}</h2>${back ? "" : btn}</div>`;
};

function renderSheet() {
  const s = ui.sheet;
  sheet.innerHTML = { search: searchSheet, amount: amountSheet, food: foodSheet, dish: dishSheet }[s.type](s);
}

function searchSheet(s) {
  return head(s.dish ? "Добавить ингредиент" : MEALS[s.meal], !!s.dish) + `<div class="sheet-body">
    <input type="search" data-search data-focus placeholder="Гречка, грудка, плов" aria-label="Поиск продукта" autocomplete="off" autocorrect="off" enterkeyhint="search" value="${esc(s.q || "")}">
    ${s.added ? `<p class="ok" role="status">Добавлено: ${esc(s.added)}</p>` : ""}
    <div data-results style="display:grid;gap:14px">${resultsHTML(s)}</div>
    <button type="button" class="link" data-act="food">Нет в списке? Добавить свой продукт</button>
    ${s.added ? '<button type="button" class="btn" data-act="close">Готово</button>' : ""}</div>`;
}
function resultsHTML(s) {
  const q = (s.q || "").trim();
  s.list = q ? KB.search(allFoods(), q) : [...recent(), ...ownFoods().filter((f) => !recent().some((r) => r.name === f.name))];
  if (s.dish) s.list = s.list.filter((f) => f.id !== s.dish.id);
  if (!s.list.length) return `<p class="muted small">${q ? `«${esc(q)}» не нашлось. Попробуй короче или добавь продукт с упаковки.` : "Начни вводить название. Крупы и мясо есть в сыром и готовом виде, выбирай тот, который взвесил."}</p>`;
  return `${q ? "" : '<p class="muted small">Недавнее и своё</p>'}<div class="results">${s.list.map((f, i) =>
    `<button type="button" class="entry" data-act="pick" data-i="${i}"><span>${esc(f.name)}</span><span class="num">${r0(f.kcal)}</span>
     <span class="sub">на 100 г · ${line(f)}${f.own ? ` · ${f.own}` : ""}</span></button>`).join("")}</div>`;
}

function amountSheet(s) {
  const f = s.food;
  const chips = f.unit
    ? [1, 2, 3, 4].map((n) => [n * f.unit, `${n} × ${f.unitName}`])
    : [50, 100, 150, 200, 250, 300].map((n) => [n, `${n} г`]);
  return head(f.name, !s.entryId) + `<div class="sheet-body">
    <form data-form="amount" novalidate>
      <label>Вес, г<input class="grams" name="g" data-focus data-grams inputmode="decimal" autocomplete="off" value="${s.g}"></label>
      <div class="chips">${chips.map(([g, t]) => `<button type="button" class="chip" data-act="grams" data-g="${g}">${esc(t)}</button>`).join("")}</div>
      <div class="card"><div class="preview" data-preview>${previewHTML(KB.portion(f, s.g))}</div></div>
      ${s.entryId ? `<label>Приём пищи<select name="meal">${MEALS.map((m, i) => `<option value="${i}" ${i === s.meal ? "selected" : ""}>${m}</option>`).join("")}</select></label>` : ""}
      <p class="err"></p><button class="btn">${s.entryId ? "Сохранить" : "Добавить"}</button>
      ${s.entryId ? '<button type="button" class="link bad" data-act="delEntry">Удалить запись</button>' : ""}
    </form></div>`;
}

function foodSheet(s) {
  const f = s.food || {};
  const inp = (k, t) => `<label>${t}<input name="${k}" inputmode="decimal" autocomplete="off" value="${f[k] ?? ""}"></label>`;
  return head(f.id ? "Свой продукт" : "Новый продукт", !!s.parent) + `<div class="sheet-body"><form data-form="food" novalidate>
    <label>Название<input name="name" data-focus maxlength="80" autocomplete="off" value="${esc(f.name || "")}"></label>
    <p class="muted small">Значения на 100 г с упаковки</p>
    <div class="grid2">${inp("kcal", "Калории, ккал")}${inp("p", "Белки, г")}${inp("f", "Жиры, г")}${inp("c", "Углеводы, г")}</div>
    <p class="err"></p><button class="btn">Сохранить продукт</button>
    ${f.id ? '<button type="button" class="link bad" data-act="delFood">Удалить продукт</button>' : ""}</form></div>`;
}

function dishSheet(s) {
  const d = s.dish, x = KB.dishPer100(d.items, d.weight);
  return head(s.isNew ? "Новое блюдо" : "Блюдо") + `<div class="sheet-body"><form data-form="dish" novalidate>
    <label>Название<input name="name" data-dish="name" maxlength="80" autocomplete="off" placeholder="Плов с курицей" value="${esc(d.name)}"></label>
    <div><h2>Ингредиенты</h2><p class="muted small">Взвешивай сырыми и сухими, до готовки. Не забудь масло.</p></div>
    ${d.items.length ? `<div class="results">${d.items.map((i, n) => `<div class="ing"><span>${esc(i.name)}</span>
      <input data-ing="${n}" inputmode="decimal" aria-label="Вес, г: ${esc(i.name)}" value="${i.g}">
      <button type="button" class="icon-btn" data-act="delIng" data-i="${n}" aria-label="Убрать ${esc(i.name)}">${ICONS.close}</button></div>`).join("")}</div>` : ""}
    <button type="button" class="btn alt" data-act="addIng">Добавить ингредиент</button>
    <label>Вес готового блюда без посуды, г<input name="weight" data-dish="weight" inputmode="decimal" autocomplete="off" value="${d.weight || ""}"></label>
    <div class="card"><p class="small muted" data-dish-note>${dishNote(d, x)}</p><div class="preview" data-preview>${previewHTML(x)}</div></div>
    <p class="err"></p><button class="btn">Сохранить блюдо</button>
    ${s.isNew ? "" : '<p class="muted small">Изменения не затронут то, что уже записано в дневнике.</p><button type="button" class="link bad" data-act="delDish">Удалить блюдо</button>'}</form></div>`;
}
const dishNote = (d, x) => d.weight > 0 ? "На 100 г готового блюда" : `На 100 г, пока по весу сырых продуктов (${r0(x.raw)} г). Впиши вес готового, чтобы было точно.`;
function refreshDish() {
  const d = ui.sheet.dish, x = KB.dishPer100(d.items, d.weight);
  $("[data-preview]", sheet).innerHTML = previewHTML(x);
  $("[data-dish-note]", sheet).textContent = dishNote(d, x);
}

/* ---------- Действия ---------- */
const actions = {
  tab: (b) => { ui.tab = b.dataset.id; ui.day = KB.dayKey(); render(); scrollTo(0, 0); },
  day: (b) => { ui.day = KB.shiftDay(ui.day, +b.dataset.n); render(); },
  water: (b) => { const d = day(); d.water = Math.max(0, d.water + +b.dataset.n); save(); render(); },
  add: (b) => openSheet({ type: "search", meal: +b.dataset.meal }),
  edit: (b) => {
    const e = day().entries.find((x) => x.id === b.dataset.id);
    const base = FOODS.find((f) => f.name === e.name);
    openSheet({ type: "amount", food: { ...e, unit: base?.unit, unitName: base?.unitName }, g: e.g, meal: e.meal, entryId: e.id });
  },
  pick: (b) => {
    const s = ui.sheet, item = s.list[+b.dataset.i], base = FOODS.find((f) => f.name === item.name);
    const food = { ...item, unit: base?.unit, unitName: base?.unitName };
    openSheet({ type: "amount", food, parent: s, meal: s.meal, dish: s.dish, g: item.lastG || lastGrams(item.name) || food.unit || 100 });
    $("[data-grams]", sheet).select();
  },
  grams: (b) => { const i = $("[data-grams]", sheet); i.value = b.dataset.g; i.dispatchEvent(new Event("input", { bubbles: true })); },
  food: (b) => {
    const food = state.custom.find((f) => f.id === b.dataset.id);
    openSheet({ type: "food", food, parent: ui.sheet });
  },
  dish: (b) => {
    const found = state.dishes.find((d) => d.id === b.dataset.id);
    openSheet({ type: "dish", isNew: !found, dish: found ? copy(found) : { id: uid(), name: "", items: [], weight: 0 } });
  },
  addIng: () => openSheet({ type: "search", dish: ui.sheet.dish, parent: ui.sheet }),
  delIng: (b) => { ui.sheet.dish.items.splice(+b.dataset.i, 1); renderSheet(); },
  back: () => openSheet(ui.sheet.parent),
  close: closeSheet,
  delEntry: () => {
    const id = ui.sheet.entryId;
    closeSheet();
    removeWithUndo("Запись удалена", () => { const d = day(); d.entries = d.entries.filter((e) => e.id !== id); });
  },
  delFood: () => {
    const id = ui.sheet.food.id;
    closeSheet();
    removeWithUndo("Продукт удалён", () => { state.custom = state.custom.filter((f) => f.id !== id); });
  },
  delDish: () => {
    const id = ui.sheet.dish.id;
    closeSheet();
    removeWithUndo("Блюдо удалено", () => { state.dishes = state.dishes.filter((d) => d.id !== id); });
  },
  delWeight: (b) => removeWithUndo("Запись веса удалена", () => { state.weights = state.weights.filter((w) => w.d !== b.dataset.id); }),
  useWeight: () => {
    state.profile.w = [...state.weights].sort((a, b) => a.d.localeCompare(b.d)).at(-1).w;
    state.targets = { ...KB.targets(state.profile), manual: false };
    save(); render(); toast("Норма пересчитана");
  },
  export: async () => {
    const name = `kbju-${KB.dayKey()}.json`;
    const file = new File([JSON.stringify(state)], name, { type: "application/json" });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === "AbortError") return; }
    }
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(file), download: name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  },
};

const forms = {
  profile: (v, fail) => {
    const p = { sex: v.sex, age: KB.num(v.age), h: KB.num(v.h), w: KB.num(v.w), act: +v.act, goal: v.goal };
    if (!p.sex) return fail("Выбери пол: от него зависит формула");
    if (!(p.age >= 14 && p.age <= 100)) return fail("Проверь возраст: от 14 до 100 лет");
    if (!(p.h >= 120 && p.h <= 230)) return fail("Проверь рост: от 120 до 230 см");
    if (!(p.w >= 35 && p.w <= 300)) return fail("Проверь вес: от 35 до 300 кг");
    const first = !state.profile;
    state.profile = p;
    state.targets = { ...KB.targets(p), manual: false };
    if (first) { state.weights.push({ d: KB.dayKey(), w: p.w }); ui.tab = "diary"; }
    save(); render(); scrollTo(0, 0);
    toast(`Норма: ${r0(state.targets.kcal)} ккал, белка ${r0(state.targets.p)} г`);
  },
  targets: (v, fail) => {
    const t = Object.fromEntries(KB.MACROS.map((k) => [k, KB.num(v[k])]));
    if (KB.MACROS.some((k) => !(t[k] >= 0))) return fail("Заполни все четыре поля числами");
    if (t.kcal < 1000 || t.kcal > 8000) return fail("Калории должны быть от 1000 до 8000");
    state.targets = { ...t, manual: true };
    save(); render(); toast("Своя норма сохранена");
  },
  weight: (v, fail) => {
    const w = KB.num(v.w);
    if (!(w >= 35 && w <= 300)) return fail("Введи вес от 35 до 300 кг");
    if (!v.d || v.d > KB.dayKey()) return fail("Выбери дату не позже сегодняшней");
    state.weights = [...state.weights.filter((x) => x.d !== v.d), { d: v.d, w }];
    save(); render(); toast("Вес записан");
  },
  amount: (v, fail) => {
    const s = ui.sheet, g = KB.num(v.g);
    if (!(g > 0 && g <= 5000)) return fail("Введи вес от 1 до 5000 г");
    const { name, kcal, p, f, c } = s.food;
    if (s.entryId) {
      Object.assign(day().entries.find((e) => e.id === s.entryId), { g, meal: +v.meal });
      save();
      return closeSheet();
    }
    if (s.dish) {
      s.dish.items.push({ id: uid(), name, kcal, p, f, c, g });
      return openSheet(s.parent.parent);
    }
    day().entries.push({ id: uid(), meal: s.meal, name, kcal, p, f, c, g });
    save(); render();
    openSheet({ type: "search", meal: s.meal, added: `${name}, ${r1(g)} г` });
  },
  food: (v, fail) => {
    const s = ui.sheet, name = v.name.trim();
    const x = Object.fromEntries(KB.MACROS.map((k) => [k, KB.num(v[k])]));
    if (!name) return fail("Напиши название");
    if (KB.MACROS.some((k) => !(x[k] >= 0))) return fail("Заполни калории, белки, жиры и углеводы. Если чего-то нет, поставь 0");
    if (x.kcal > 900 || x.p + x.f + x.c > 101) return fail("Так не бывает на 100 г. Проверь, что цифры не за всю упаковку");
    const food = { id: s.food?.id || uid(), name, ...x };
    state.custom = [...state.custom.filter((f) => f.id !== food.id), food];
    save();
    if (!s.parent) return closeSheet();
    openSheet({ type: "amount", food, parent: s.parent, meal: s.parent.meal, dish: s.parent.dish, g: 100 });
  },
  dish: (v, fail) => {
    const d = ui.sheet.dish;
    d.name = v.name.trim();
    if (!d.name) return fail("Напиши название блюда");
    if (!d.items.length) return fail("Добавь хотя бы один ингредиент");
    if (d.items.some((i) => !(i.g > 0))) return fail("У каждого ингредиента нужен вес больше нуля");
    if (v.weight.trim() && !(d.weight > 0)) return fail("Проверь вес готового блюда");
    state.dishes = [...state.dishes.filter((x) => x.id !== d.id), d];
    save(); closeSheet(); toast("Блюдо сохранено, ищи его при добавлении еды");
  },
};

document.addEventListener("click", (e) => {
  if (e.target === sheet) return closeSheet();
  const b = e.target.closest("[data-act]");
  if (b) actions[b.dataset.act](b);
});
document.addEventListener("submit", (e) => {
  e.preventDefault();
  const form = e.target;
  forms[form.dataset.form](Object.fromEntries(new FormData(form)), (msg) => { $(".err", form).textContent = msg; });
});
document.addEventListener("input", (e) => {
  const t = e.target, s = ui.sheet;
  if (t.matches("[data-search]")) { s.q = t.value; $("[data-results]", sheet).innerHTML = resultsHTML(s); }
  else if (t.matches("[data-grams]")) $("[data-preview]", sheet).innerHTML = previewHTML(KB.portion(s.food, KB.num(t.value) || 0));
  else if (t.dataset.dish === "name") s.dish.name = t.value;
  else if (t.dataset.dish === "weight") { s.dish.weight = Math.max(0, KB.num(t.value) || 0); refreshDish(); }
  else if (t.dataset.ing) { s.dish.items[+t.dataset.ing].g = Math.max(0, KB.num(t.value) || 0); refreshDish(); }
});
const readout = (e) => {
  const hit = e.target.closest?.("[data-info]");
  if (hit) $("[data-readout]", hit.closest("div")).textContent = hit.dataset.info;
};
document.addEventListener("pointerover", readout);
document.addEventListener("click", readout);
document.addEventListener("focusin", readout);

document.addEventListener("change", async (e) => {
  if (!e.target.matches("[data-import]")) return;
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  let data = null;
  try { data = KB.clean(JSON.parse(await file.text())); } catch { /* не JSON: сообщим ниже */ }
  if (!data) return toast("Это не похоже на копию из этого приложения");
  const before = copy(state);
  state = data;
  save(); render();
  toast("Данные восстановлены", () => { state = before; save(); render(); });
});
sheet.addEventListener("cancel", (e) => { e.preventDefault(); closeSheet(); });

// Приложение могло пролежать открытым ночь: при возврате показываем новый день
let shownToday = KB.dayKey();
document.addEventListener("visibilitychange", () => {
  const now = KB.dayKey();
  if (document.hidden || now === shownToday) return;
  if (ui.day === shownToday && !ui.sheet) { ui.day = now; render(); }
  shownToday = now;
});

render();
navigator.storage?.persist?.();
if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js").catch(() => {});

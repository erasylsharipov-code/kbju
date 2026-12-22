// Расчёты без привязки к экрану, чтобы их можно было проверить тестами (tests.js).
const KB = (() => {
  const MACROS = ["kcal", "p", "f", "c"];

  const ACTIVITY = [
    [1.2, "Сидячий день, без тренировок"],
    [1.375, "1–3 тренировки в неделю"],
    [1.55, "3–5 тренировок в неделю"],
    [1.725, "6–7 тренировок в неделю"],
  ];

  // k — доля от расхода калорий, p — белок в граммах на кг веса
  const GOALS = {
    recomp: { name: "Рекомпозиция", k: 0.95, p: 2 },
    gain: { name: "Набор мышц", k: 1.1, p: 1.8 },
    lose: { name: "Похудение", k: 0.85, p: 2 },
    keep: { name: "Поддержание", k: 1, p: 1.6 },
  };

  const num = (s) => {
    const v = parseFloat(String(s ?? "").replace(",", ".").replace(/\s/g, ""));
    return Number.isFinite(v) ? v : NaN;
  };

  // Миффлин — Сан-Жеор
  const bmr = ({ sex, age, h, w }) => 10 * w + 6.25 * h - 5 * age + (sex === "m" ? 5 : -161);

  function targets(profile) {
    const minor = profile.age < 18;
    const goal = GOALS[minor ? "keep" : profile.goal] || GOALS.recomp;
    const base = bmr(profile);
    const spend = base * profile.act;
    const kcal = Math.round(Math.max(base, spend * goal.k) / 10) * 10;
    // При большом весе белок и жиры считаем от веса при ИМТ 27, иначе цифры завышены
    const ref = Math.min(profile.w, 27 * (profile.h / 100) ** 2);
    const p = Math.round(ref * goal.p);
    const f = Math.round(ref * 0.9);
    const c = Math.max(0, Math.round((kcal - p * 4 - f * 9) / 4));
    return { kcal, p, f, c, spend: Math.round(spend), minor };
  }

  // Норма на новый вес. Поправку, найденную проверкой нормы, сохраняем
  function reweigh(state, w) {
    const next = targets({ ...state.profile, w });
    if (!state.normAt) return { ...next, manual: false };
    const kcal = next.kcal + state.targets.kcal - targets(state.profile).kcal;
    return { ...next, kcal, c: Math.max(0, Math.round((kcal - next.p * 4 - next.f * 9) / 4)), manual: true };
  }

  const portion = (per100, g) =>
    Object.fromEntries(MACROS.map((k) => [k, (per100[k] * g) / 100]));

  const sum = (entries) =>
    entries.reduce(
      (t, e) => {
        const x = portion(e, e.g);
        MACROS.forEach((k) => (t[k] += x[k]));
        return t;
      },
      { kcal: 0, p: 0, f: 0, c: 0 }
    );

  // КБЖУ блюда на 100 г готового: сумма ингредиентов делится на вес после готовки
  function dishPer100(items, cookedWeight) {
    const raw = items.reduce((s, i) => s + i.g, 0);
    const weight = cookedWeight > 0 ? cookedWeight : raw;
    const total = sum(items);
    const per100 = Object.fromEntries(
      MACROS.map((k) => [k, weight > 0 ? (total[k] / weight) * 100 : 0])
    );
    return { ...per100, raw, weight, total };
  }
  // Сколько граммов в одной порции; 0 — блюдо делят по весу
  const portionSize = (d) => (d.portions > 0 ? dishPer100(d.items, d.weight).weight / d.portions : 0);

  // Локальная дата, а не UTC: иначе ночью записи попадали бы в чужой день
  const dayKey = (d = new Date()) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const parseDay = (k) => {
    const [y, m, d] = k.split("-").map(Number);
    return new Date(y, m - 1, d, 12);
  };
  const shiftDay = (k, n) => {
    const d = parseDay(k);
    d.setDate(d.getDate() + n);
    return dayKey(d);
  };

  const norm = (s) => String(s).toLowerCase().replace(/ё/g, "е");
  const split = (s) => norm(s).split(/[^a-zа-я0-9%]+/).filter(Boolean);
  const stem = (t) => (t.length >= 6 ? t.slice(0, -2) : t.length >= 4 ? t.slice(0, -1) : t);

  // Как продукт называют в жизни -> как он назван в базе
  const ALIASES = {
    картошка: "картофель", картошку: "картофель", картоха: "картофель", пюрешка: "пюре", томат: "помидор", томаты: "помидор",
    греча: "гречка", яичница: "глазунья", филе: "грудка", геркулес: "овсяные", паста: "макароны", спагетти: "макароны",
    семга: "лосось", селедка: "сельдь", шаверма: "шаурма", бурак: "свекла",
  };

  // Одна опечатка: лишняя, пропущенная, неверная буква или две соседние местами
  function nearly(a, b) {
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    const ra = a.slice(i), rb = b.slice(i);
    return ra.slice(1) === rb.slice(1) || ra === rb.slice(1) || ra.slice(1) === rb ||
      (ra[0] === rb[1] && ra[1] === rb[0] && ra.slice(2) === rb.slice(2));
  }
  const typo = (word, t) => t.length >= 4 && [-1, 0, 1].some((d) => nearly(word.slice(0, t.length + d), t));

  // Каждое слово запроса должно совпасть с началом слова в названии; окончания не важны
  function find(foods, tokens, limit, fuzzy) {
    const scored = [];
    foods.forEach((food, i) => {
      const words = split(food.name);
      let score = food.own ? -0.5 : 0;
      for (const t of tokens) {
        const options = [t, ALIASES[t]].filter(Boolean);
        const exact = words.findIndex((w) => options.some((o) => w.startsWith(o)));
        let at = exact, fine = 0;
        if (at < 0) { at = words.findIndex((w) => options.some((o) => w.startsWith(stem(o)))); fine = 2; }
        if (at < 0 && fuzzy) { at = words.findIndex((w) => typo(w, t)); fine = 4; }
        if (at < 0) return;
        score += at + fine;
      }
      scored.push([score, i, food]);
    });
    return scored.sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, limit).map((x) => x[2]);
  }
  function search(foods, query, limit = 40) {
    const tokens = split(query);
    if (!tokens.length) return [];
    const strict = find(foods, tokens, limit, false);
    return strict.length ? strict : find(foods, tokens, limit, true);
  }

  // Тот же продукт в другом состоянии: «Гречка, сухая» и «Гречка, варёная на воде»
  const STATE = /^(сыр(ая|ой|ое|ые)|сух(ая|ой|ое|ие)|варен|готов|запечен|жарен)/;
  function variants(foods, name) {
    const cut = (n) => {
      const at = n.lastIndexOf(", ");
      return at > 0 && STATE.test(norm(n.slice(at + 2))) ? [n.slice(0, at), n.slice(at + 2)] : null;
    };
    const own = cut(name);
    if (!own) return [];
    const list = foods.filter((f) => cut(f.name)?.[0] === own[0]).map((food) => ({ food, label: cut(food.name)[1] }));
    return list.length > 1 ? list : [];
  }

  // Последний день (до недели назад), когда в этот приём пищи что-то ели
  function lastMeal(days, key, meal) {
    for (let i = 1; i <= 7; i++) {
      const k = shiftDay(key, -i);
      const entries = (days[k]?.entries || []).filter((e) => e.meal === meal);
      if (entries.length) return { key: k, entries };
    }
    return null;
  }

  // Готовая еда, которой удобно добрать белок: [название, наибольшая порция в граммах]
  const PROTEIN = [
    ["Куриная грудка, варёная", 200], ["Творог 5%", 250], ["Тунец в собственном соку", 180], ["Йогурт греческий 2%", 300],
    ["Яйцо куриное, варёное", 150], ["Индейка, филе грудки, готовое", 200], ["Творог обезжиренный", 250],
    ["Говядина постная, варёная", 200], ["Горбуша, готовая", 200], ["Протеин сывороточный (порошок)", 60],
  ];
  function proteinIdeas(foods, left, usedNames, count = 3) {
    const out = [];
    for (const [name, max] of PROTEIN) {
      const food = foods.find((f) => f.name === name);
      if (!food) continue;
      const step = food.unit || 10;
      const g = Math.min(max, Math.ceil((left.p / food.p) * 100 / step) * step);
      const x = portion(food, g);
      if (x.kcal > left.kcal || x.f > left.f + 5) continue;
      out.push({ food, g, ...x, used: usedNames.has(name) });
    }
    // Сначала привычное, затем то, что закрывает больше белка
    return out.sort((a, b) => b.used - a.used || b.p - a.p).slice(0, count);
  }

  // Средние только по завершённым дням с записями: сегодняшний неполный день их занижает
  function week(days, today, n = 7) {
    const list = [];
    for (let i = n - 1; i >= 0; i--) {
      const key = shiftDay(today, -i);
      const entries = days[key]?.entries || [];
      list.push({ key, has: entries.length > 0, ...sum(entries) });
    }
    const done = list.filter((d) => d.has && d.key !== today);
    const avg = done.length
      ? Object.fromEntries(MACROS.map((k) => [k, done.reduce((s, d) => s + d[k], 0) / done.length]))
      : null;
    return { list, avg, count: done.length, done };
  }

  // Сколько дней подряд есть записи; пустое сегодня серию не обрывает
  function streak(days, today) {
    const has = (k) => (days[k]?.entries || []).length > 0;
    let k = has(today) ? today : shiftDay(today, -1), n = 0;
    while (has(k)) { n++; k = shiftDay(k, -1); }
    return n;
  }

  const byDate = (weights) => [...weights].sort((a, b) => a.d.localeCompare(b.d));
  const daysBetween = (a, b) => Math.round((parseDay(b) - parseDay(a)) / 864e5);

  // Сглаженный вес: вода и соль качают его на 1–2 кг в день, а важно общее направление
  function smooth(weights) {
    let value, prev;
    return byDate(weights).map((x) => {
      value = value === undefined ? x.w : value + (x.w - value) * (1 - Math.exp(-daysBetween(prev, x.d) / 6));
      prev = x.d;
      return { d: x.d, w: x.w, s: value };
    });
  }

  // Сверяет норму с жизнью: сколько ел в среднем и куда при этом шёл вес.
  // 1 кг веса — примерно 7700 ккал. За раз меняем не больше чем на 150 ккал.
  const NEED = { food: 10, weights: 6, span: 14 };
  function checkNorm(state, today) {
    const { profile, targets: t } = state;
    if (!profile || profile.age < 18) return null;
    if (state.normAt && daysBetween(state.normAt, today) < 14) return { kind: "wait", days: 14 - daysBetween(state.normAt, today) };
    const from = shiftDay(today, -28);
    const list = byDate(state.weights).filter((x) => x.d >= from && x.d <= today);
    const span = list.length > 1 ? daysBetween(list[0].d, list.at(-1).d) : 0;
    const eaten = [];
    for (let k = list[0]?.d || today; k < today; k = shiftDay(k, 1)) {
      const kcal = sum(state.days[k]?.entries || []).kcal;
      if (kcal > t.kcal * 0.5) eaten.push(kcal); // меньше половины нормы — почти наверняка записано не всё
    }
    const have = { food: eaten.length, weights: list.length, span };
    if (have.food < NEED.food || have.weights < NEED.weights || span < NEED.span) return { kind: "need", have };
    const xs = list.map((x) => daysBetween(list[0].d, x.d));
    const mx = xs.reduce((a, b) => a + b) / xs.length, my = list.reduce((a, x) => a + x.w, 0) / list.length;
    const slope = xs.reduce((a, x, i) => a + (x - mx) * (list[i].w - my), 0) / xs.reduce((a, x) => a + (x - mx) ** 2, 0);
    const avg = eaten.reduce((a, b) => a + b) / eaten.length;
    const spend = avg - slope * 7700;
    const want = Math.max(bmr(profile), spend * GOALS[profile.goal].k);
    const step = Math.max(-150, Math.min(150, Math.round((want - t.kcal) / 10) * 10));
    const base = { avg, perWeek: slope * 7, spend, have };
    return Math.abs(step) < 100 ? { kind: "ok", ...base } : { kind: "change", step, kcal: t.kcal + step, ...base };
  }

  // Дни с записями после последней копии
  const unsaved = (state) =>
    Object.keys(state.days).filter((k) => state.days[k].entries.length && (!state.backupAt || k > state.backupAt)).length;

  const EMPTY = () => ({
    v: 1, profile: null, targets: null, days: {}, custom: [], dishes: [], weights: [],
    backupAt: "", backupLater: "", normAt: "",
  });

  // Приводит данные из файла копии к ожидаемому виду; null, если это не наша копия
  function clean(raw) {
    if (!raw || typeof raw !== "object" || raw.v !== 1 || typeof raw.days !== "object" || !raw.days) return null;
    const n = (v) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : 0);
    const arr = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);
    const isDay = (k) => /^\d{4}-\d{2}-\d{2}$/.test(k);
    const food = (x) => ({
      id: String(x.id || ""), name: String(x.name || "Без названия").slice(0, 80),
      kcal: n(x.kcal), p: n(x.p), f: n(x.f), c: n(x.c),
    });
    const out = EMPTY();
    if (raw.profile && typeof raw.profile === "object") {
      const p = raw.profile;
      out.profile = {
        sex: p.sex === "m" ? "m" : "f", age: n(p.age), h: n(p.h), w: n(p.w),
        act: n(p.act) || 1.375, goal: Object.hasOwn(GOALS, p.goal) ? p.goal : "recomp",
      };
      const t = raw.targets;
      out.targets = t && typeof t === "object"
        ? { kcal: n(t.kcal), p: n(t.p), f: n(t.f), c: n(t.c), manual: !!t.manual }
        : { ...targets(out.profile), manual: false };
    }
    for (const [k, d] of Object.entries(raw.days)) {
      if (!isDay(k) || !d || typeof d !== "object") continue;
      out.days[k] = {
        water: Math.round(n(d.water)),
        entries: arr(d.entries).map((e) => ({ ...food(e), g: n(e.g), meal: Math.min(3, Math.round(n(e.meal))), ...(n(e.per) > 0 && { per: n(e.per) }) })),
      };
    }
    out.custom = arr(raw.custom).map(food);
    out.dishes = arr(raw.dishes).map((d) => ({
      id: String(d.id || ""), name: String(d.name || "Блюдо").slice(0, 80), weight: n(d.weight), pot: n(d.pot), portions: n(d.portions),
      items: arr(d.items).map((i) => ({ ...food(i), g: n(i.g) })),
    }));
    out.weights = arr(raw.weights).filter((w) => isDay(w.d) && n(w.w) > 0).map((w) => ({ d: w.d, w: n(w.w) }));
    for (const k of ["backupAt", "backupLater", "normAt"]) if (typeof raw[k] === "string" && isDay(raw[k])) out[k] = raw[k];
    return out;
  }

  return { MACROS, ACTIVITY, GOALS, num, bmr, targets, portion, sum, dishPer100, portionSize, dayKey, parseDay, shiftDay, reweigh, search, variants, lastMeal, proteinIdeas, smooth, NEED, checkNorm, unsaved, week, streak, EMPTY, clean };
})();

if (typeof module !== "undefined") module.exports = KB;

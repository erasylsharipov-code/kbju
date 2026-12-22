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
  const stem = (t) => (t.length >= 6 ? t.slice(0, -2) : t.length >= 4 ? t.slice(0, -1) : t);

  // Каждое слово запроса должно совпасть с началом слова в названии; окончания не важны
  function search(foods, query, limit = 40) {
    const tokens = norm(query).split(/[^a-zа-я0-9%]+/).filter(Boolean);
    if (!tokens.length) return [];
    const scored = [];
    foods.forEach((food, i) => {
      const words = norm(food.name).split(/[^a-zа-я0-9%]+/).filter(Boolean);
      let score = food.own ? -0.5 : 0;
      for (const t of tokens) {
        const exact = words.findIndex((w) => w.startsWith(t));
        const loose = exact >= 0 ? exact : words.findIndex((w) => w.startsWith(stem(t)));
        if (loose < 0) return;
        score += loose + (exact >= 0 ? 0 : 2);
      }
      scored.push([score, i, food]);
    });
    return scored.sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, limit).map((x) => x[2]);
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

  const EMPTY = () => ({ v: 1, profile: null, targets: null, days: {}, custom: [], dishes: [], weights: [] });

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
        entries: arr(d.entries).map((e) => ({ ...food(e), g: n(e.g), meal: Math.min(3, Math.round(n(e.meal))) })),
      };
    }
    out.custom = arr(raw.custom).map(food);
    out.dishes = arr(raw.dishes).map((d) => ({
      id: String(d.id || ""), name: String(d.name || "Блюдо").slice(0, 80), weight: n(d.weight),
      items: arr(d.items).map((i) => ({ ...food(i), g: n(i.g) })),
    }));
    out.weights = arr(raw.weights).filter((w) => isDay(w.d) && n(w.w) > 0).map((w) => ({ d: w.d, w: n(w.w) }));
    return out;
  }

  return { MACROS, ACTIVITY, GOALS, num, bmr, targets, portion, sum, dishPer100, dayKey, parseDay, shiftDay, search, week, streak, EMPTY, clean };
})();

if (typeof module !== "undefined") module.exports = KB;

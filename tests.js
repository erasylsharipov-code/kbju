// Запуск: node tests.js
const test = require("node:test");
const eq = require("node:assert/strict");
const KB = require("./calc.js");
const { FOODS } = require("./foods.js");
const near = (a, b, d = 0.01) => eq.ok(Math.abs(a - b) <= d, `${a} != ${b}`);
const me = { sex: "m", age: 25, h: 180, w: 75, act: 1.55, goal: "recomp" };

test("обмен по Миффлину — Сан-Жеору", () => {
  eq.equal(KB.bmr(me), 1755);
  eq.equal(KB.bmr({ ...me, sex: "f" }), 1589);
});
test("норма для рекомпозиции", () => {
  const t = KB.targets(me);
  eq.equal(t.kcal, 2580); // 1755 * 1.55 * 0.95
  eq.equal(t.p, 150);
  near(t.p * 4 + t.f * 9 + t.c * 4, t.kcal, 5);
});
test("до 18 лет дефицита нет, норма не ниже базового обмена", () => {
  const teen = KB.targets({ ...me, age: 16, goal: "lose" });
  eq.ok(teen.minor && Math.abs(teen.kcal - teen.spend) <= 5);
  const low = { ...me, act: 1.1, goal: "lose" };
  eq.ok(KB.targets(low).kcal >= Math.floor(KB.bmr(low) / 10) * 10);
});
test("при большом весе углеводы не уходят в минус", () => {
  const t = KB.targets({ sex: "f", age: 60, h: 155, w: 140, act: 1.2, goal: "lose" });
  eq.ok(t.c > 0 && t.p < 150);
});
test("блюдо: КБЖУ на 100 г по весу готового", () => {
  const rice = { kcal: 344, p: 6.7, f: 0.7, c: 78.9, g: 200 };
  const d = KB.dishPer100([rice], 500);
  near(d.kcal, 137.6);
  near(d.p, 2.68);
  near(KB.dishPer100([rice], 0).kcal, 344);
  eq.equal(KB.dishPer100([], 0).kcal, 0);
});
test("дни переключаются через месяц и год", () => {
  eq.equal(KB.shiftDay("2026-12-31", 1), "2027-01-01");
  eq.equal(KB.shiftDay("2028-03-01", -1), "2028-02-29");
  eq.equal(KB.dayKey(new Date(2026, 0, 5, 0, 10)), "2026-01-05");
});
test("поиск понимает окончания и ё", () => {
  const top = (q) => KB.search(FOODS, q)[0]?.name;
  eq.match(top("гречка"), /Гречка/);
  eq.match(top("яйца"), /Яйцо/);
  eq.match(top("вареная грудка"), /Куриная грудка, варёная/);
  eq.match(top("куриная грудь"), /Куриная грудка/);
  eq.equal(KB.search(FOODS, "").length, 0);
  eq.equal(KB.search(FOODS, "ъъъ").length, 0);
});
test("числа с запятой", () => {
  eq.equal(KB.num("72,5"), 72.5);
  eq.ok(Number.isNaN(KB.num("")));
});
test("средние за неделю не включают сегодня и пустые дни", () => {
  const e = (g) => ({ entries: [{ kcal: 100, p: 10, f: 1, c: 1, g }], water: 0 });
  const w = KB.week({ "2026-12-22": e(100), "2026-12-21": e(2000), "2026-12-20": e(1000) }, "2026-12-22");
  eq.equal(w.count, 2);
  eq.equal(w.avg.kcal, 1500);
});
test("серия дней с записями", () => {
  const d = { entries: [{}] };
  const days = { "2026-12-31": d, "2027-01-01": d, "2027-01-02": d, "2026-12-29": d };
  eq.equal(KB.streak(days, "2027-01-02"), 3);
  eq.equal(KB.streak(days, "2027-01-03"), 3);
  eq.equal(KB.streak(days, "2027-01-04"), 0);
  eq.equal(KB.streak({}, "2027-01-04"), 0);
});
test("база: калории сходятся с БЖУ, названия не повторяются", () => {
  eq.equal(new Set(FOODS.map((f) => f.name)).size, FOODS.length);
  for (const f of FOODS) {
    const e = f.p * 4 + f.f * 9 + f.c * 4;
    eq.ok(Math.abs(e - f.kcal) <= Math.max(12, f.kcal * 0.08), `${f.name}: ${f.kcal} и ${e}`);
  }
});
test("копия: чужой файл отклоняется, испорченные поля чистятся", () => {
  eq.equal(KB.clean({ a: 1 }), null);
  eq.equal(KB.clean(null), null);
  const s = KB.clean({ v: 1, days: { bad: {}, "2026-01-01": { entries: [{ name: "x", kcal: "<b>", g: -5, meal: 9 }] } } });
  eq.deepEqual(Object.keys(s.days), ["2026-01-01"]);
  eq.equal(s.days["2026-01-01"].entries[0].kcal, 0);
  eq.equal(s.days["2026-01-01"].entries[0].meal, 3);
});

test("поиск: разговорные названия и опечатки", () => {
  const top = (q) => KB.search(FOODS, q)[0]?.name || "";
  eq.match(top("картошка"), /Картофель/);
  eq.match(top("гречька"), /Гречка/);
  eq.match(top("твоорг"), /Творог/);
  eq.match(top("бнан"), /Банан/);
  eq.match(top("вареная картошка"), /Картофель, варёный/);
  eq.equal(KB.search(FOODS, "ыыыыы").length, 0);
});
test("сырое и готовое: варианты одного продукта", () => {
  const v = (n) => KB.variants(FOODS, n).map((x) => x.label);
  eq.deepEqual(v("Куриная грудка, варёная"), ["сырая", "варёная", "жареная"]);
  eq.deepEqual(v("Гречка, сухая"), ["сухая", "варёная на воде"]);
  eq.deepEqual(v("Банан"), []);
  eq.deepEqual(v("Свинина, вырезка, сырая"), []);
});
test("повтор: последний такой же приём пищи за неделю", () => {
  const e = (meal) => ({ entries: [{ meal }] });
  const days = { "2026-12-20": e(0), "2026-12-21": e(1), "2026-12-01": e(2) };
  eq.equal(KB.lastMeal(days, "2026-12-22", 0).key, "2026-12-20");
  eq.equal(KB.lastMeal(days, "2026-12-22", 1).key, "2026-12-21");
  eq.equal(KB.lastMeal(days, "2026-12-22", 2), null);
});
test("чем добрать белок: влезает в калории, привычное первым", () => {
  const left = { kcal: 400, p: 40, f: 20, c: 50 };
  const a = KB.proteinIdeas(FOODS, left, new Set(["Творог 5%"]));
  eq.equal(a.length, 3);
  eq.equal(a[0].food.name, "Творог 5%");
  for (const x of a) eq.ok(x.kcal <= 400 && x.g > 0 && x.p >= 15);
  eq.equal(KB.proteinIdeas(FOODS, { ...left, kcal: 20 }, new Set()).length, 0);
});
// 28 дней: ел kcal, вес менялся на perDay кг в день
const life = (kcal, perDay, extra = {}) => {
  const s = { ...KB.EMPTY(), profile: me, targets: { kcal: 2580, p: 150, f: 68, c: 342 }, ...extra };
  for (let i = 1; i <= 28; i++) {
    const k = KB.shiftDay("2026-12-22", -i);
    s.days[k] = { entries: [{ kcal, p: 10, f: 1, c: 1, g: 100, meal: 1 }], water: 0 };
    if (i % 3 === 0) s.weights.push({ d: k, w: 75 - perDay * i });
  }
  return s;
};
test("проверка нормы: вес стоит на нормальных калориях", () => {
  const r = KB.checkNorm(life(2716, 0), "2026-12-22");
  eq.equal(r.kind, "ok");
  near(r.spend, 2716, 1);
});
test("проверка нормы: худеет слишком быстро — добавить, но не больше 150", () => {
  const r = KB.checkNorm(life(2580, -0.08), "2026-12-22");
  eq.equal(r.kind, "change");
  eq.equal(r.step, 150);
  eq.equal(KB.checkNorm(life(2580, 0.08), "2026-12-22").step, -150);
});
test("проверка нормы: мало данных, недавняя правка, до 18 лет", () => {
  eq.equal(KB.checkNorm({ ...KB.EMPTY(), profile: me, targets: { kcal: 2580 } }, "2026-12-22").kind, "need");
  eq.equal(KB.checkNorm(life(2580, -0.08, { normAt: "2026-12-15" }), "2026-12-22").days, 7);
  eq.equal(KB.checkNorm(life(2580, 0, { profile: { ...me, age: 16 } }), "2026-12-22"), null);
});
test("сглаженный вес не прыгает за одним взвешиванием", () => {
  const s = KB.smooth([{ d: "2026-12-01", w: 75 }, { d: "2026-12-02", w: 77 }]);
  eq.ok(s[1].s > 75 && s[1].s < 75.5);
});
test("копия: дни без копии и новые поля сохраняются", () => {
  const s = life(2000, 0);
  eq.equal(KB.unsaved(s), 28);
  eq.equal(KB.unsaved({ ...s, backupAt: "2026-12-16" }), 5);
  const back = KB.clean(JSON.parse(JSON.stringify({ ...s, backupAt: "2026-12-16", normAt: "2026-12-10", dishes: [{ id: "a", name: "Плов", weight: 1400, pot: 900, items: [] }] })));
  eq.equal(back.backupAt, "2026-12-16");
  eq.equal(back.normAt, "2026-12-10");
  eq.equal(back.dishes[0].pot, 900);
});
test("пересчёт на новый вес сохраняет поправку проверки нормы", () => {
  const base = KB.targets(me);
  const s = { ...KB.EMPTY(), profile: me, targets: { ...base, kcal: base.kcal + 150 }, normAt: "2026-12-10" };
  const plain = KB.targets({ ...me, w: 80 });
  eq.equal(KB.reweigh(s, 80).kcal, plain.kcal + 150);
  eq.equal(KB.reweigh(s, 80).p, plain.p);
  eq.equal(KB.reweigh({ ...s, normAt: "" }, 80).kcal, plain.kcal);
});
test("порции: блюдо делится поровну и сохраняется в копии", () => {
  const item = { name: "Рис", kcal: 344, p: 6.7, f: 0.7, c: 78.9, g: 400 };
  const d = { id: "a", name: "Рис", items: [item], weight: 0, pot: 0, portions: 4 };
  eq.equal(KB.portionSize(d), 100);
  near(KB.portion(KB.dishPer100(d.items, 0), KB.portionSize(d)).kcal, 344);
  eq.equal(KB.portionSize({ ...d, portions: 0 }), 0);
  const s = { ...KB.EMPTY(), dishes: [d], days: { "2026-12-22": { water: 0, entries: [{ ...item, id: "e", meal: 1, g: 100, per: 100 }, { ...item, id: "z", meal: 1 }] } } };
  const back = KB.clean(JSON.parse(JSON.stringify(s)));
  eq.equal(back.dishes[0].portions, 4);
  eq.equal(back.days["2026-12-22"].entries[0].per, 100);
  eq.equal("per" in back.days["2026-12-22"].entries[1], false);
});

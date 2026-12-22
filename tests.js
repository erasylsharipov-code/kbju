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

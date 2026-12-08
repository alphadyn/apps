import test from "node:test";
import assert from "node:assert/strict";
import { dailyAverages, weightRange } from "./model.js";

test("weight range uses chronological daily averages and elapsed calendar days", () => {
  const days = dailyAverages([
    { date: "2024-03-09", kg: 80 },
    { date: "2024-03-09", kg: 82 },
    { date: "2024-03-11", kg: 79 },
  ], "kg");
  const range = weightRange(days[1], days[0]);
  assert.equal(range.start.date, "2024-03-09");
  assert.equal(range.end.date, "2024-03-11");
  assert.equal(range.start.weight, 81);
  assert.equal(range.end.weight, 79);
  assert.equal(range.days, 2);
  assert.equal(range.change, -2);
  assert.equal(range.weeklyRate, -7);
});

test("weight range handles positive, zero, and same-day changes", () => {
  const first = { date: "2024-02-28", weight: 150 };
  const last = { date: "2024-03-01", weight: 151 };
  assert.equal(weightRange(first, last).weeklyRate, 3.5);
  assert.equal(weightRange(first, { ...last, weight: 150 }).weeklyRate, 0);
  assert.deepEqual(weightRange(first, first), {
    start: first, end: first, days: 0, change: 0, weeklyRate: null,
  });
});

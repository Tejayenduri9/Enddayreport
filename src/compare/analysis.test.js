// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildAnalysis, priorRange, datesIn } from "./analysis.js";
import { saleExclTipOf } from "../salesMath.js";

const rep = (date, cashSale, extra = {}) => ({ date, cashSale, lunchGuests: 10, dinnerGuests: 10, ...extra });

test("prior range is the same length right before", () => {
  assert.deepEqual(priorRange("2026-11-01", "2026-11-30"), { start: "2026-10-02", end: "2026-10-31" });
  assert.deepEqual(priorRange("2026-11-23", "2026-11-29"), { start: "2026-11-16", end: "2026-11-22" });
});

test("datesIn is inclusive", () => {
  assert.deepEqual(datesIn("2026-11-28", "2026-12-01"), ["2026-11-28", "2026-11-29", "2026-11-30", "2026-12-01"]);
});

test("per-restaurant and combined totals, prior-period change", () => {
  const a = { key: "a", name: "A", color: "#f00", taxRate: 0.07, reports: [rep("2026-11-02", 100), rep("2026-11-03", 300), rep("2026-10-30", 200)] };
  const b = { key: "b", name: "B", color: "#00f", taxRate: 0.07, reports: [rep("2026-11-02", 50)] };
  const out = buildAnalysis([a, b], "2026-11-01", "2026-11-07");

  assert.equal(out.rows[0].metrics.totalSale, 400);
  assert.equal(out.rows[0].metrics.days, 2);
  assert.equal(out.rows[0].metrics.best.date, "2026-11-03");
  assert.equal(out.rows[0].prior.totalSale, 200); // Oct 30 is in the prior week
  assert.equal(out.rows[0].change.totalSale, 100);
  assert.equal(out.combined.metrics.totalSale, 450);
  assert.equal(out.combined.metrics.avgDaily, 200 + 50); // sum of each restaurant's daily average
  assert.equal(out.rows[1].change.totalSale, null); // no prior data -> no %

  const nov2 = out.trend.find((t) => t.date === "2026-11-02");
  assert.equal(nov2.a, 100);
  assert.equal(nov2.combined, 150);
  assert.equal(out.trend.find((t) => t.date === "2026-11-05").a, null);

  assert.equal(out.channels.find((c) => c.channel === "Cash").a, 400);
  assert.equal(out.weekday[0].a, 100); // Monday Nov 2
});

test("matches salesMath for a full report", () => {
  const full = rep("2026-11-02", 500, { totalSettle: 2200, creditCardTip: 200, creditCardSale: 2000, restaurantOnline: 330, restaurantOnlineTips: 30, grubhub: 100, totalCatering: 50 });
  const out = buildAnalysis([{ key: "a", name: "A", color: "#000", taxRate: 0.07, reports: [full] }], "2026-11-01", "2026-11-07");
  assert.equal(out.rows[0].metrics.totalSale, saleExclTipOf(full));
});

test("combined tax adds each restaurant's tax at its own rate", () => {
  const a = { key: "a", name: "A", color: "#f00", taxRate: 0.07, reports: [rep("2026-11-02", 100)] };
  const b = { key: "b", name: "B", color: "#00f", taxRate: 0.08, reports: [rep("2026-11-02", 200)] };
  const out = buildAnalysis([a, b], "2026-11-01", "2026-11-07");
  assert.ok(Math.abs(out.rows[1].metrics.tax - 16) < 1e-9);
  assert.ok(Math.abs(out.combined.metrics.tax - 23) < 1e-9);
  assert.ok(Math.abs(out.combined.metrics.netExclTax - 277) < 1e-9);
});

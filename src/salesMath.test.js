// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  tipsOf, onlineSaleOf, inHouseSaleOf, saleExclTipOf, totalIncTipOf, guestsOf,
  taxableSaleOf, taxableChannelsOf, taxExemptOf, summarizeReports, buildTaxAudit,
} from "./salesMath.js";
import { restaurants } from "./restaurants.js";

const TAX_RATE = 0.07;

// A typical day: every field set, so each formula has something to get wrong.
const day = {
  date: "2026-10-06",
  lunchGuests: 40, dinnerGuests: 60,
  cashSale: 500, cashTip: 50, cashCatering: 200, chequesCatering: 300, totalCatering: 500,
  totalSettle: 2200, creditCardTip: 200, creditCardSale: 2000,
  giftCard: 100,
  restaurantOnline: 330, restaurantOnlineTips: 30,
  grubhub: 100, doordash: 150, uberEats: 50,
};

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} !== ${expected}`);

test("tips include cash, credit card and online tips", () => {
  assert.equal(tipsOf(day), 50 + 200 + 30);
});

test("online sale nets the online tip out of restaurantOnline", () => {
  assert.equal(onlineSaleOf(day), 300 + 100 + 150 + 50);
});

test("in-house sale does NOT subtract gift card redemptions", () => {
  assert.equal(inHouseSaleOf(day), 500 + 2000);
});

test("sale excl. tip = in-house + online + catering", () => {
  assert.equal(saleExclTipOf(day), 2500 + 600 + 500);
});

test("total incl. tip = sale excl. tip + all tips", () => {
  assert.equal(totalIncTipOf(day), 3600 + 280);
});

test("guests = lunch + dinner", () => {
  assert.equal(guestsOf(day), 100);
});

test("taxable sale excludes cash catering and does not subtract gift cards", () => {
  assert.equal(taxableSaleOf(day), 500 + 2000 + 600 + 300);
});

test("missing, empty and text fields count as zero", () => {
  const sparse = { date: "2026-10-07", cashSale: "250.50", cashTip: "", grubhub: undefined };
  assert.equal(saleExclTipOf(sparse), 250.5);
  assert.equal(tipsOf(sparse), 0);
  assert.equal(totalIncTipOf(undefined), 0);
});

test("ignores stale stored totals and rebuilds from raw fields", () => {
  // Old reports saved before the online-tip fix stored totals that included tips.
  const stale = { ...day, totalSalesDay: 99999, totalRestaurantOnline: 99999, totalInHouse: 99999 };
  assert.equal(saleExclTipOf(stale), saleExclTipOf(day));
});

test("summary totals equal the sum of the daily totals", () => {
  const other = { ...day, date: "2026-10-07", cashSale: 800, giftCard: 0, creditCardTip: 75 };
  const s = summarizeReports([day, other], TAX_RATE);
  close(s.totalSale, saleExclTipOf(day) + saleExclTipOf(other));
  close(s.totalTips, tipsOf(day) + tipsOf(other));
  close(s.totalAmountIncTip, totalIncTipOf(day) + totalIncTipOf(other));
  close(s.totalOnline, onlineSaleOf(day) + onlineSaleOf(other));
  close(s.totalInHouse, inHouseSaleOf(day) + inHouseSaleOf(other));
  assert.equal(s.giftCard, 100);
  assert.equal(s.totalGuests, 200);
  close(s.tax, (taxableSaleOf(day) + taxableSaleOf(other)) * TAX_RATE);
  close(s.netSalesExclTax, s.totalSale - s.tax);
});

test("summary of no reports is all zeros", () => {
  const s = summarizeReports([], TAX_RATE);
  assert.equal(s.totalAmountIncTip, 0);
  assert.equal(s.tax, 0);
});

test("tax audit has one row per day of the month, zero-filled", () => {
  const { dayRows, summary } = buildTaxAudit([day], 2026, 9, (d) => d, TAX_RATE);
  assert.equal(dayRows.length, 31);
  const filled = dayRows.find((r) => r.dateStr === "2026-10-06");
  assert.equal(filled.hasData, true);
  assert.equal(filled.totalWithoutTip, taxableSaleOf(day));
  close(filled.tax, taxableSaleOf(day) * TAX_RATE);
  assert.equal(filled.grandTotal, taxableSaleOf(day) + tipsOf(day));
  const empty = dayRows.find((r) => r.dateStr === "2026-10-07");
  assert.equal(empty.hasData, false);
  assert.equal(empty.grandTotal, 0);
  assert.equal(summary.totalTaxableSale, taxableSaleOf(day));
  close(summary.totalNetSale, summary.totalTaxableSale - summary.totalTax);
});

test("tax audit handles February and leap years", () => {
  assert.equal(buildTaxAudit([], 2026, 1, (d) => d, TAX_RATE).dayRows.length, 28);
  assert.equal(buildTaxAudit([], 2028, 1, (d) => d, TAX_RATE).dayRows.length, 29);
});

// Same day, but $400 of the sales were to tax-exempt customers.
const exemptDay = {
  ...day,
  taxExemptEntries: [
    { name: "St. Mary's Church", taxExemptNumber: "EX-123", paidBy: "creditCard", amount: "250" },
    { name: "City School", taxExemptNumber: "EX-456", paidBy: "cash", amount: "150" },
    { name: "", taxExemptNumber: "", paidBy: "", amount: "" }, // blank entry is ignored
  ],
};

test("tax-exempt sales are still sales but come out of their channel's taxable amount", () => {
  assert.equal(taxExemptOf(exemptDay), 400);
  assert.equal(saleExclTipOf(exemptDay), saleExclTipOf(day));
  assert.equal(taxableSaleOf(exemptDay), taxableSaleOf(day) - 400);
  const c = taxableChannelsOf(exemptDay);
  assert.equal(c.creditCardSale, 2000 - 250);
  assert.equal(c.cashSale, 500 - 150);
  const s = summarizeReports([exemptDay], TAX_RATE);
  assert.equal(s.taxExempt, 400);
  assert.equal(s.taxExemptCreditCard, 250);
  assert.equal(s.taxExemptCash, 150);
  close(s.tax, (taxableSaleOf(day) - 400) * TAX_RATE);
  close(s.netSalesExclTax, s.totalSale - s.tax);
});

test("a channel's taxable amount never goes negative", () => {
  const all = { cashSale: 100, taxExemptEntries: [{ name: "A", taxExemptNumber: "1", paidBy: "cash", amount: 500 }] };
  assert.equal(taxableSaleOf(all), 0);
});

test("a stored taxExemptAmount (no entries) still comes out of the taxable total", () => {
  assert.equal(taxExemptOf({ taxExemptAmount: "75" }), 75);
  assert.equal(taxableSaleOf({ cashSale: 100, taxExemptAmount: "75" }), 25);
});

test("tax audit: 7% on the non-exempt part only, exempt sales added back into the totals", () => {
  const { dayRows, summary, exemptRows } = buildTaxAudit([exemptDay], 2026, 9, (d) => d, TAX_RATE);
  const row = dayRows.find((r) => r.dateStr === "2026-10-06");
  // Sale columns and totals keep the exempt sales...
  assert.equal(row.creditCardSale, 2000);
  assert.equal(row.cashSale, 500);
  assert.equal(row.totalWithoutTip, taxableSaleOf(day));
  assert.equal(row.grandTotal, taxableSaleOf(day) + tipsOf(day));
  // ...but the 7% is only on the rest.
  assert.equal(row.taxExempt, 400);
  close(row.tax, (taxableSaleOf(day) - 400) * TAX_RATE);
  assert.equal(summary.totalSale, taxableSaleOf(day));
  assert.equal(summary.totalTaxExempt, 400);
  assert.equal(summary.totalTaxableSale, taxableSaleOf(day) - 400);
  // Net = (sale - exempt) - tax + exempt = sale - tax
  close(summary.totalNetSale, summary.totalSale - summary.totalTax);
  assert.equal(summary.totalCcSettle, 2000 + 200);
  assert.equal(summary.totalCashExclCatering, 500 + 50);
  assert.deepEqual(
    exemptRows.map((e) => [e.dateStr, e.name, e.taxExemptNumber, e.paidBy, e.amount]),
    [["2026-10-06", "St. Mary's Church", "EX-123", "Credit Card", 250], ["2026-10-06", "City School", "EX-456", "Cash", 150]],
  );
  close(exemptRows[0].taxNotCharged, 250 * TAX_RATE);
});

test("each restaurant uses its own tax rate", () => {
  assert.equal(restaurants.spice.taxRate, 0.07);
  assert.equal(restaurants.karavalli.taxRate, 0.08);
  const taxable = taxableSaleOf(exemptDay);
  close(summarizeReports([exemptDay], restaurants.karavalli.taxRate).tax, taxable * 0.08);
  const { summary, exemptRows } = buildTaxAudit([exemptDay], 2026, 9, (d) => d, restaurants.karavalli.taxRate);
  close(summary.totalTax, taxable * 0.08);
  close(exemptRows[0].taxNotCharged, 250 * 0.08);
});

test("working out tax without a rate is an error, not a silent default", () => {
  assert.throws(() => summarizeReports([day]), /tax rate/);
  assert.throws(() => buildTaxAudit([day], 2026, 9, (d) => d), /tax rate/);
});

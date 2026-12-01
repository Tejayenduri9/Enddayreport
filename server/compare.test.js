// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { allowedKeys, rangeError, cleanReports, REPORT_FIELDS, superAdminEmails } from "./compare.js";

const ALL = ["spice", "karavalli"];

test("super admin sees every restaurant", () => {
  assert.deepEqual(allowedKeys(null, true, ALL), ALL);
});

test("approved user sees only mapped restaurants that exist", () => {
  assert.deepEqual(allowedKeys({ status: "approved", restaurants: ["karavalli", "gone"] }, false, ALL), ["karavalli"]);
});

test("pending, rejected or missing users see nothing", () => {
  assert.deepEqual(allowedKeys({ status: "pending", restaurants: ALL }, false, ALL), []);
  assert.deepEqual(allowedKeys({ status: "rejected", restaurants: ALL }, false, ALL), []);
  assert.deepEqual(allowedKeys(null, false, ALL), []);
});

test("range validation", () => {
  assert.equal(rangeError("2026-11-01", "2026-11-30"), null);
  assert.ok(rangeError("2026-11-30", "2026-11-01"));
  assert.ok(rangeError("bad", "2026-11-01"));
  assert.ok(rangeError("2023-01-01", "2026-11-01"));
});

test("cleanReports keeps one report per date, prefers the date-ID doc, trims fields", () => {
  const out = cleanReports([
    { id: "random1", data: { date: "2026-11-02", cashSale: "10", ownerEmails: "x@y.z" } },
    { id: "2026-11-02", data: { date: "2026-11-02", cashSale: "20" } },
    { id: "random2", data: { date: "2026-11-02", cashSale: "30" } },
    { id: "2026-11-01", data: { date: "2026-11-01", cashSale: "5" } },
    { id: "nodate", data: { cashSale: "1" } },
  ]);
  assert.deepEqual(out.map((r) => [r.date, r.cashSale]), [["2026-11-01", "5"], ["2026-11-02", "20"]]);
  assert.deepEqual(Object.keys(out[0]).sort(), [...REPORT_FIELDS].sort());
  assert.equal(out[0].ownerEmails, undefined);
});

test("admin@enddayreports.com is always a super admin; the setting only adds more", () => {
  assert.deepEqual(superAdminEmails({}), ["admin@enddayreports.com"]);
  assert.deepEqual(superAdminEmails({ SUPER_ADMIN_EMAILS: " Owner@Example.com , admin@enddayreports.com" }), ["admin@enddayreports.com", "owner@example.com"]);
});

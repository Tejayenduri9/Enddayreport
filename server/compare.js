// Shared logic for the /compare dashboard's server functions (functions/compare-api).
//
// /compare users sign in to the platform Firebase project (Spice's), and their
// access lives in its `compareUsers/{uid}` collection, which only these server
// functions read or write (firestore.rules leave it closed to browsers):
//   { email, name, status: "pending" | "approved" | "rejected",
//     restaurants: ["spice", "karavalli"], createdAt, reviewedAt?, reviewedBy? }
// The super admin is SUPER_ADMIN_EMAIL (src/platform.js), plus any in SUPER_ADMIN_EMAILS.
// Sales data is read server-side from each restaurant's own Firebase project with
// its service account: FIREBASE_SERVICE_ACCOUNT_<KEY> (e.g. _KARAVALLI), falling
// back to FIREBASE_SERVICE_ACCOUNT when that key belongs to the restaurant.

import { restaurants } from "../src/restaurants.js";
import { SUPER_ADMIN_EMAIL } from "../src/platform.js";
import { verifyIdToken } from "./auth.js";
import { adminClient, getAccessToken, parseServiceAccount } from "./firebaseAdmin.js";

export const PLATFORM = "spice";
export const COLLECTION = "compareUsers";
export const STATUSES = ["pending", "approved", "rejected"];
const PLATFORM_PROJECT = restaurants[PLATFORM].firebase.projectId;
const MAX_RANGE_DAYS = 800; // a year plus its prior-period comparison

// Report fields the dashboard needs. Anything else (owner emails, notes) stays server-side.
export const REPORT_FIELDS = [
  "date", "lunchGuests", "dinnerGuests", "cashSale", "cashTip", "cashCatering", "chequesCatering",
  "totalCatering", "totalSettle", "creditCardTip", "creditCardSale", "giftCard",
  "restaurantOnline", "restaurantOnlineTips", "grubhub", "doordash", "uberEats",
  "taxExemptAmount", // total only - exempt customers' names and numbers stay server-side
];

export const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

const toHex = ([r, g, b]) => "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("");

export const restaurantList = () =>
  Object.entries(restaurants).map(([key, r]) => ({
    key, name: r.name, color: toHex(r.theme.primary), closedDay: r.closedDay ?? null, taxRate: r.taxRate,
  }));

const emailList = (value) => String(value || "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);

/** The built-in super admin plus any extras from the optional SUPER_ADMIN_EMAILS setting. */
export const superAdminEmails = (env) => [...new Set([SUPER_ADMIN_EMAIL.toLowerCase(), ...emailList(env?.SUPER_ADMIN_EMAILS)])];

/** Which restaurant keys may this caller see? */
export function allowedKeys(record, isSuperAdmin, allKeys) {
  if (isSuperAdmin) return allKeys;
  if (record?.status !== "approved") return [];
  return (record.restaurants || []).filter((k) => allKeys.includes(k));
}

/** Returns an error message for a bad ?start=&end= range, or null if it's fine. */
export function rangeError(start, end) {
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  if (!iso.test(start || "") || !iso.test(end || "")) return "Pick a start and end date.";
  if (start > end) return "The start date must be before the end date.";
  const days = (Date.parse(end) - Date.parse(start)) / 86400000;
  if (!(days >= 0)) return "Pick a valid date range.";
  if (days > MAX_RANGE_DAYS) return "That range is too long. Pick a year or less.";
  return null;
}

/** One report per date (prefer the doc whose ID is the date), trimmed to REPORT_FIELDS. */
export function cleanReports(docs) {
  const byDate = new Map();
  for (const { id, data } of docs) {
    if (typeof data?.date !== "string") continue;
    const existing = byDate.get(data.date);
    if (existing && existing.id === data.date) continue;
    byDate.set(data.date, { id, data });
  }
  return [...byDate.values()]
    .map(({ data }) => Object.fromEntries(REPORT_FIELDS.map((f) => [f, data[f] ?? ""])))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** Verifies the caller's platform login. Returns caller info or a 401 Response. */
export async function compareCaller(context) {
  const match = /^Bearer (.+)$/.exec(context.request.headers.get("Authorization") || "");
  const payload = match ? await verifyIdToken(match[1], PLATFORM_PROJECT) : null;
  if (!payload || payload.firebase?.sign_in_provider === "anonymous") {
    return json({ error: "Please sign in again." }, 401);
  }
  const email = String(payload.email || "").toLowerCase();
  return {
    uid: payload.sub, email, name: payload.name || "",
    // No email verification by design: Firebase allows one account per email,
    // so whoever creates the admin address's password first owns it.
    isSuperAdmin: Boolean(email) && superAdminEmails(context.env).includes(email),
  };
}

const tokenCache = new Map();
async function clientFor(sa) {
  const hit = tokenCache.get(sa.client_email);
  if (hit && hit.expiresAt > Date.now()) return adminClient(sa, hit.token);
  const token = await getAccessToken(sa);
  tokenCache.set(sa.client_email, { token, expiresAt: Date.now() + 50 * 60 * 1000 });
  return adminClient(sa, token);
}

function serviceAccountFor(env, key) {
  const projectId = restaurants[key]?.firebase.projectId;
  if (!projectId) return null;
  for (const raw of [env[`FIREBASE_SERVICE_ACCOUNT_${key.toUpperCase()}`], env.FIREBASE_SERVICE_ACCOUNT]) {
    if (!raw) continue;
    const sa = parseServiceAccount(raw);
    if (sa.project_id === projectId) return sa; // never read one restaurant's data with another's key
  }
  return null;
}

/** Admin Firestore client for a restaurant's own project. */
export async function dbFor(env, key) {
  const sa = serviceAccountFor(env, key);
  if (!sa) {
    throw new Error(`${restaurants[key]?.name || key} isn't connected yet (set FIREBASE_SERVICE_ACCOUNT_${key.toUpperCase()} in Cloudflare).`);
  }
  return clientFor(sa);
}

export const platformDb = (env) => dbFor(env, PLATFORM);

export const failure = (label, err) => {
  console.error(`${label}:`, err);
  return json({ error: label, detail: String(err?.message || err).slice(0, 300) }, 500);
};

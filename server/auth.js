// Login check shared by every Pages Function in /functions.
//
// The browser sends the signed-in user's Firebase ID token as
// "Authorization: Bearer <token>" (see src/authedFetch.js). This verifies the
// token's signature against Google's public keys and checks it was issued for
// this Firebase project, then looks up the caller's access in Firestore - using
// their own token, so firestore.rules decide what they may read:
//   users/{uid}.role == 'admin'          -> admin
//   devices/{uid}.status == 'approved'   -> kiosk (a connected iPad)

const JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
const CLOCK_SKEW_SECONDS = 60;

// Read the Firebase project ID from the service account secret (already
// required by other functions) so no extra env var is needed per restaurant.
function projectIdFromEnv(env) {
  try {
    const raw = String(env?.FIREBASE_SERVICE_ACCOUNT || "").trim();
    const text = raw.startsWith('"') ? JSON.parse(raw) : raw;
    return JSON.parse(text).project_id || "invoice-bded6";
  } catch {
    return "invoice-bded6";
  }
}

let cachedKeys = null;
let cachedKeysExpireAt = 0;

async function getPublicKeys() {
  if (cachedKeys && Date.now() < cachedKeysExpireAt) return cachedKeys;
  const res = await fetch(JWKS_URL);
  if (!res.ok) throw new Error(`Could not fetch Firebase public keys (${res.status})`);
  const { keys } = await res.json();
  const maxAge = Number(/max-age=(\d+)/.exec(res.headers.get("cache-control") || "")?.[1] || 3600);
  cachedKeys = keys;
  cachedKeysExpireAt = Date.now() + maxAge * 1000;
  return keys;
}

const base64UrlToBytes = (str) => {
  const b64 = str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
};

const decodeJson = (part) => JSON.parse(new TextDecoder().decode(base64UrlToBytes(part)));

// Returns the token's payload if valid, otherwise null.
export async function verifyIdToken(token, projectId) {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [headerPart, payloadPart, signaturePart] = parts;

  let header, payload;
  try {
    header = decodeJson(headerPart);
    payload = decodeJson(payloadPart);
  } catch {
    return null;
  }
  if (header.alg !== "RS256" || !header.kid) return null;

  const jwk = (await getPublicKeys()).find((k) => k.kid === header.kid);
  if (!jwk) return null;

  const key = await crypto.subtle.importKey(
    "jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]
  );
  const signedData = new TextEncoder().encode(`${headerPart}.${payloadPart}`);
  const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, base64UrlToBytes(signaturePart), signedData);
  if (!valid) return null;

  const now = Math.floor(Date.now() / 1000);
  if (payload.aud !== projectId) return null;
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) return null;
  if (typeof payload.sub !== "string" || !payload.sub) return null;
  if (!(payload.exp > now - CLOCK_SKEW_SECONDS)) return null;
  if (!(payload.iat <= now + CLOCK_SKEW_SECONDS)) return null;
  return payload;
}

const emailList = (value) =>
  (value || "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);

// Reads one string field of a Firestore document as the caller. Returns null
// if the document is missing or the caller may not read it.
async function readField(token, projectId, path, field) {
  const base = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;
  const res = await fetch(`${base}/${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) return null;
  const doc = await res.json();
  return doc.fields?.[field]?.stringValue ?? null;
}

async function roleOf(token, payload, projectId) {
  const uid = encodeURIComponent(payload.sub);
  const isAnonymous = payload.firebase?.sign_in_provider === "anonymous";
  if (!isAnonymous && (await readField(token, projectId, `users/${uid}`, "role")) === "admin") return "admin";
  if ((await readField(token, projectId, `devices/${uid}`, "status")) === "approved") return "kiosk";
  return null;
}

/**
 * Checks the request's login. Returns { uid, email, role } where role is
 * "admin" or "kiosk", or a Response (401/403) to return as-is.
 */
export async function requireUser(context, allowedRoles = ["admin", "kiosk"]) {
  const projectId = projectIdFromEnv(context.env);
  const match = /^Bearer (.+)$/.exec(context.request.headers.get("Authorization") || "");
  const payload = match ? await verifyIdToken(match[1], projectId) : null;
  if (!payload) return new Response("Unauthorized", { status: 401 });

  const role = await roleOf(match[1], payload, projectId);
  if (!role || !allowedRoles.includes(role)) return new Response("Forbidden", { status: 403 });
  return { uid: payload.sub, email: (payload.email || "").toLowerCase(), role };
}

// Owner recipients configured on the server (never taken from the request).
export const ownerEmails = (env) => emailList(env.OWNER_EMAILS);

export const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

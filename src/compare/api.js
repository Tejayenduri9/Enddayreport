import { auth } from "./compareFirebase";

// Calls /compare-api/<path> as the signed-in user. Throws an Error whose message
// is safe to show; times out so the page can never spin forever.
export async function api(path, { method = "GET", body, forceRefresh = false } = {}) {
  const user = auth.currentUser;
  if (!user) throw new Error("Please sign in again.");
  const token = await user.getIdToken(forceRefresh);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);
  try {
    const res = await fetch(`/compare-api/${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status}).`);
      err.detail = data.detail;
      err.status = res.status;
      throw err;
    }
    return data;
  } catch (err) {
    if (err?.name === "AbortError") throw new Error("The server took too long to respond. Please try again.", { cause: err });
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

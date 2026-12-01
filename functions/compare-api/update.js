// POST /compare-api/update { uid, status?, restaurants?, remove? }
// Super admin: approve / decline / remove a user and choose their restaurants.
import { COLLECTION, STATUSES, compareCaller, failure, json, platformDb, restaurantList } from "../../server/compare.js";

export async function onRequest(context) {
  if (context.request.method !== "POST") return new Response("Method Not Allowed", { status: 405 });
  const caller = await compareCaller(context);
  if (caller instanceof Response) return caller;
  if (!caller.isSuperAdmin) return json({ error: "Only the EndDay Reports admin can manage access." }, 403);

  const body = await context.request.json().catch(() => ({}));
  const uid = typeof body.uid === "string" ? body.uid : "";
  if (!uid) return json({ error: "Missing user." }, 400);
  if (uid === caller.uid) return json({ error: "You can't change your own access." }, 400);

  try {
    const db = await platformDb(context.env);
    if (body.remove === true) {
      await db.deleteDoc(COLLECTION, uid);
      return json({ removed: true });
    }

    const record = await db.getDoc(COLLECTION, uid);
    if (!record) return json({ error: "That user no longer exists." }, 404);

    const status = body.status === undefined ? record.status : body.status;
    if (!STATUSES.includes(status)) return json({ error: "Invalid status." }, 400);
    const validKeys = restaurantList().map((r) => r.key);
    const restaurants = Array.isArray(body.restaurants)
      ? [...new Set(body.restaurants)].filter((k) => validKeys.includes(k))
      : record.restaurants || [];

    const next = {
      ...record,
      status,
      restaurants,
      createdAt: record.createdAt ? new Date(record.createdAt) : new Date(),
      reviewedAt: new Date(),
      reviewedBy: caller.email,
    };
    await db.setDoc(COLLECTION, uid, next);
    return json({ uid, status, restaurants });
  } catch (err) {
    return failure("Couldn't update that user", err);
  }
}

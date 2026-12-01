// GET /compare-api/users — super admin: every compare user and the restaurant list.
import { COLLECTION, compareCaller, failure, json, platformDb, restaurantList } from "../../server/compare.js";

const ORDER = { pending: 0, approved: 1, rejected: 2 };

export async function onRequest(context) {
  if (context.request.method !== "GET") return new Response("Method Not Allowed", { status: 405 });
  const caller = await compareCaller(context);
  if (caller instanceof Response) return caller;
  if (!caller.isSuperAdmin) return json({ error: "Only the EndDay Reports admin can manage access." }, 403);

  try {
    const db = await platformDb(context.env);
    const users = (await db.listAll(COLLECTION))
      .map(({ id, data }) => ({
        uid: id,
        email: data.email || "",
        name: data.name || "",
        status: data.status || "pending",
        restaurants: Array.isArray(data.restaurants) ? data.restaurants : [],
        createdAt: data.createdAt || null,
        isSelf: id === caller.uid,
      }))
      .sort((a, b) => (ORDER[a.status] ?? 3) - (ORDER[b.status] ?? 3) || a.name.localeCompare(b.name));
    return json({ users, restaurants: restaurantList() });
  } catch (err) {
    return failure("Couldn't load users", err);
  }
}

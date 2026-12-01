// GET /compare-api/me — who am I on the compare dashboard, and what may I see?
import { COLLECTION, compareCaller, failure, json, platformDb, restaurantList } from "../../server/compare.js";

export async function onRequest(context) {
  if (context.request.method !== "GET") return new Response("Method Not Allowed", { status: 405 });
  const caller = await compareCaller(context);
  if (caller instanceof Response) return caller;

  try {
    const db = await platformDb(context.env);
    let record = await db.getDoc(COLLECTION, caller.uid);
    const all = restaurantList();

    if (caller.isSuperAdmin) {
      // Keep a record for the super admin too, so the login cleanup never removes it.
      if (record?.status !== "approved") {
        record = {
          email: caller.email,
          name: record?.name || caller.name || caller.email,
          status: "approved",
          restaurants: all.map((r) => r.key),
          createdAt: record?.createdAt ? new Date(record.createdAt) : new Date(),
        };
        await db.setDoc(COLLECTION, caller.uid, record);
      }
      return json({ email: caller.email, name: record.name, status: "approved", isSuperAdmin: true, restaurants: all });
    }

    const mapped = record?.status === "approved" ? all.filter((r) => (record.restaurants || []).includes(r.key)) : [];
    return json({
      email: caller.email,
      name: record?.name || caller.name || "",
      status: record?.status || "none",
      isSuperAdmin: false,
      needsVerification: caller.listedSuper && !caller.emailVerified,
      restaurants: mapped,
    });
  } catch (err) {
    return failure("Couldn't load your access", err);
  }
}

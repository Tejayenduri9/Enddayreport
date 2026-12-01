// GET /compare-api/data?start=YYYY-MM-DD&end=YYYY-MM-DD
// Daily reports for each restaurant the caller is mapped to, in the date range.
import {
  COLLECTION, allowedKeys, cleanReports, compareCaller, dbFor, failure, json, platformDb, rangeError, restaurantList,
} from "../../server/compare.js";

export async function onRequest(context) {
  if (context.request.method !== "GET") return new Response("Method Not Allowed", { status: 405 });
  const caller = await compareCaller(context);
  if (caller instanceof Response) return caller;

  const params = new URL(context.request.url).searchParams;
  const start = params.get("start");
  const end = params.get("end");
  const badRange = rangeError(start, end);
  if (badRange) return json({ error: badRange }, 400);

  try {
    const all = restaurantList();
    const record = caller.isSuperAdmin ? null : await (await platformDb(context.env)).getDoc(COLLECTION, caller.uid);
    const keys = allowedKeys(record, caller.isSuperAdmin, all.map((r) => r.key));
    if (!keys.length) return json({ error: "You don't have access to any restaurants yet." }, 403);

    const results = await Promise.all(all.filter((r) => keys.includes(r.key)).map(async (r) => {
      try {
        const db = await dbFor(context.env, r.key);
        return { ...r, reports: cleanReports(await db.queryRange("restaurants", "date", start, end)) };
      } catch (err) {
        console.error(`compare data for ${r.key} failed:`, err);
        return { ...r, reports: [], error: String(err?.message || err).slice(0, 200) };
      }
    }));
    return json({ start, end, restaurants: results });
  } catch (err) {
    return failure("Couldn't load sales", err);
  }
}

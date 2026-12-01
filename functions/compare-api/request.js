// POST /compare-api/request { name } — ask the super admin for dashboard access.
import { Resend } from "resend";
import { COLLECTION, compareCaller, failure, json, platformDb } from "../../server/compare.js";

export async function onRequest(context) {
  if (context.request.method !== "POST") return new Response("Method Not Allowed", { status: 405 });
  const caller = await compareCaller(context);
  if (caller instanceof Response) return caller;
  if (!caller.email) return json({ error: "Your login needs an email address." }, 400);

  const body = await context.request.json().catch(() => ({}));
  const name = String(body.name || caller.name || "").trim().slice(0, 80);
  if (!name) return json({ error: "Please enter your name." }, 400);

  try {
    const db = await platformDb(context.env);
    const existing = await db.getDoc(COLLECTION, caller.uid);
    if (existing) return json({ status: existing.status });

    await db.setDoc(COLLECTION, caller.uid, {
      email: caller.email, name, status: "pending", restaurants: [], createdAt: new Date(),
    });

    // Let the super admin know there's a request waiting. Best effort only.
    const supers = String(context.env.SUPER_ADMIN_EMAILS || "").split(",").map((e) => e.trim()).filter(Boolean);
    if (supers.length && context.env.RESEND_API_KEY) {
      const origin = new URL(context.request.url).origin;
      await new Resend(context.env.RESEND_API_KEY).emails.send({
        from: context.env.RESEND_FROM || "reports@enddayreports.com",
        to: supers,
        subject: `Compare dashboard access request — ${name}`,
        text: `${name} (${caller.email}) asked for access to the compare dashboard.\n\nApprove them and choose their restaurants here: ${origin}/compare`,
      }).catch((err) => console.error("Request notification failed:", err));
    }

    return json({ status: "pending" });
  } catch (err) {
    return failure("Couldn't send your request", err);
  }
}

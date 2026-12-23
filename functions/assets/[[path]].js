// Guards /assets/*: built JS/CSS files are served as usual, but a file that
// doesn't exist gets a plain 404 that browsers don't keep.
//
// Without this, Cloudflare Pages answers a missing asset with index.html (the
// single-page-app fallback). During a deploy a browser can briefly ask for a
// file that isn't there yet, get the HTML page instead, and keep it in its
// cache under the .js/.css name for hours - leaving the page blank with
// "Expected a JavaScript module ... MIME type of text/html" errors.
export async function onRequest(context) {
  const res = await context.next();
  const type = res.headers.get("content-type") || "";
  if (type.includes("text/html")) {
    return new Response("Not found", {
      status: 404,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
    });
  }
  return res;
}

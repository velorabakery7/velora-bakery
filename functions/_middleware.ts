// 1) Send www.velorabakery.com to the main address.
// 2) English only: any /ar address goes to the same page under /en.
//    To bring Arabic back, delete block 2 and set ENGLISH_ONLY=false in lib/i18n.ts.
// 3) The admin page lives at a private path. The old /admin address must look
//    like it never existed: an edge cache can still hold the old page, so the
//    answer is given here instead of being left to the static assets.
type Ctx = {
  request: Request;
  next: () => Promise<Response>;
  env?: { ASSETS?: { fetch: (input: Request | URL | string) => Promise<Response> } };
};

async function notFound(ctx: Ctx, url: URL): Promise<Response> {
  const headers: Record<string, string> = { "x-robots-tag": "noindex" };
  try {
    const page = await ctx.env?.ASSETS?.fetch(new URL("/404.html", url));
    if (page?.ok) return new Response(page.body, { status: 404, headers });
  } catch {
    /* fall through to the plain answer */
  }
  return new Response("Not found", {
    status: 404,
    headers: { ...headers, "content-type": "text/plain; charset=utf-8" },
  });
}

export const onRequest = async (ctx: Ctx): Promise<Response> => {
  const url = new URL(ctx.request.url);
  if (url.pathname === "/admin" || url.pathname.startsWith("/admin/")) {
    return notFound(ctx, url);
  }
  if (url.hostname === "www.velorabakery.com") {
    url.hostname = "velorabakery.com";
    return Response.redirect(url.toString(), 301);
  }
  if (url.pathname === "/ar" || url.pathname.startsWith("/ar/")) {
    url.pathname = "/en" + url.pathname.slice(3);
    return Response.redirect(url.toString(), 302);
  }
  return ctx.next();
};

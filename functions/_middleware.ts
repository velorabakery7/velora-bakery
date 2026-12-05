// 1) Send www.velorabakery.com to the main address.
// 2) English only: any /ar address goes to the same page under /en.
//    To bring Arabic back, delete block 2 and set ENGLISH_ONLY=false in lib/i18n.ts.
export const onRequest = async (ctx: { request: Request; next: () => Promise<Response> }): Promise<Response> => {
  const url = new URL(ctx.request.url);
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

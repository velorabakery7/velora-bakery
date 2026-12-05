// Send www.velorabakery.com to the main address.
export const onRequest = async (ctx: { request: Request; next: () => Promise<Response> }): Promise<Response> => {
  const url = new URL(ctx.request.url);
  if (url.hostname === "www.velorabakery.com") {
    url.hostname = "velorabakery.com";
    return Response.redirect(url.toString(), 301);
  }
  return ctx.next();
};

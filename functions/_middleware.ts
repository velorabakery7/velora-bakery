// 1) Send www.velorabakery.com to the main address.
// 2) English only: any /ar address goes to the same page under /en.
//    To bring Arabic back, delete block 2 and set ENGLISH_ONLY=false in lib/i18n.ts.
// 3) The admin page lives at a private path. The old /admin address must look
//    like it never existed: an edge cache can still hold the old page, so the
//    answer is given here instead of being left to the static assets.
// 4) Set the Content-Security-Policy. Its script-src lists the sha256 of every
//    inline script on the page, so it cannot live in _headers, where a line is
//    capped at 2,000 characters. functions/_csp.ts is generated from the built
//    HTML by scripts/build-static.mjs.
import { HASHES_BY_PATH, HASHES_FALLBACK, STYLE_HASHES } from "./_csp";

type Ctx = {
  request: Request;
  next: () => Promise<Response>;
  env?: { ASSETS?: { fetch: (input: Request | URL | string) => Promise<Response> } };
};

/**
 * default-src 'none' and every directive named explicitly: nothing is allowed
 * that this list does not name. script-src and the style hashes change per
 * page; the rest is fixed.
 */
function policy(hashes: string[]): string {
  return [
    "default-src 'none'",
    `script-src 'self' ${hashes.join(" ")} https://challenges.cloudflare.com`,
    // 'unsafe-hashes' is what lets a hash cover a style attribute; it does not
    // allow any other inline style, only the exact strings hashed at build time.
    `style-src 'self' 'unsafe-hashes' ${STYLE_HASHES.join(" ")} https://fonts.googleapis.com`,
    "img-src 'self' data: https://fonts.gstatic.com https://ydajxejjmovvebghvddz.supabase.co",
    "font-src 'self' https://fonts.gstatic.com",
    "connect-src 'self' https://challenges.cloudflare.com",
    "frame-src https://challenges.cloudflare.com",
    "media-src 'self'",
    "manifest-src 'self'",
    "worker-src 'self' blob:",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    "upgrade-insecure-requests",
  ].join("; ");
}

function withPolicy(res: Response, pathname: string): Response {
  const hashes = HASHES_BY_PATH[pathname] ?? HASHES_FALLBACK;
  const headers = new Headers(res.headers);
  headers.set("Content-Security-Policy", policy(hashes));
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}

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
    return withPolicy(await notFound(ctx, url), "/404.html");
  }
  if (url.hostname === "www.velorabakery.com") {
    url.hostname = "velorabakery.com";
    return withPolicy(Response.redirect(url.toString(), 301), url.pathname);
  }
  if (url.pathname === "/ar" || url.pathname.startsWith("/ar/")) {
    url.pathname = "/en" + url.pathname.slice(3);
    return withPolicy(Response.redirect(url.toString(), 302), url.pathname);
  }
  return withPolicy(await ctx.next(), url.pathname);
};

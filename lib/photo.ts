/**
 * Photos added from the admin live in Supabase Storage, a different origin.
 * Under Cross-Origin-Embedder-Policy: require-corp a plain <img> to a host that
 * sends no Cross-Origin-Resource-Policy is blocked, so those are fetched in CORS
 * mode instead. Supabase answers with Access-Control-Allow-Origin: *, which
 * satisfies the policy. Same-origin images are left alone.
 */
export function photoProps(src: string): { crossOrigin?: "anonymous" } {
  return /^https?:/i.test(src) ? { crossOrigin: "anonymous" } : {};
}

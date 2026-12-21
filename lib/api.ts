/**
 * Where the JSON API lives.
 *
 * Left empty by default: on both hosts the API answers at /api on the same
 * origin (Next.js route handlers on Netlify, the Pages Function on Cloudflare).
 * Set NEXT_PUBLIC_API_BASE only to point the site at an API on another host.
 */
export const API_BASE = (process.env.NEXT_PUBLIC_API_BASE ?? "").replace(/\/+$/, "");

export function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

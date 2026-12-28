/**
 * Where the JSON API lives.
 *
 * Left empty by default: the API answers at /api on the same origin, served by
 * the Pages Function in functions/api. Set NEXT_PUBLIC_API_BASE only to point
 * the site at an API on another host.
 */
export const API_BASE = (process.env.NEXT_PUBLIC_API_BASE ?? "").replace(/\/+$/, "");

export function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

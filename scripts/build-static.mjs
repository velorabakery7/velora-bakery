/**
 * Static build for Cloudflare Pages.
 *
 * The site is exported as plain HTML/CSS/JS. The Next.js route handlers under
 * app/api only exist on the server host (Netlify), so they are parked outside
 * the app directory for the duration of this build and put back afterwards.
 * Orders, menu edits and admin auth on the static host are served by the
 * Cloudflare Pages Function in functions/api (same origin, /api/*), which talks
 * to Supabase.
 */
import { execFileSync } from "node:child_process";
import { existsSync, renameSync } from "node:fs";

const API_DIR = "app/api";
const PARKED = ".server-api";

const parked = existsSync(PARKED);
if (existsSync(API_DIR)) renameSync(API_DIR, `${PARKED}/api`);

try {
  execFileSync("npx", ["next", "build"], {
    stdio: "inherit",
    env: { ...process.env, NEXT_STATIC_EXPORT: "1" },
  });
} finally {
  if (existsSync(`${PARKED}/api`)) {
    if (existsSync(API_DIR)) throw new Error(`${API_DIR} already exists, refusing to overwrite`);
    renameSync(`${PARKED}/api`, API_DIR);
  }
  if (parked && !existsSync(`${PARKED}/api`)) {
    // leave the directory; it is empty now
  }
}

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
import { existsSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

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

/* ---------------------------------------------------------------------------
 * Keep the private admin page private.
 *
 * The admin page lives at an unguessable path (the app/manage-* directory).
 * Next inlines the list of root segments into the prefetch payload of every
 * public page, which would put that path into the HTML of the shop. After the
 * build we take that one entry back out, then fail the build if the path is
 * still reachable from anything public.
 * ------------------------------------------------------------------------- */
const PRIVATE_DIR = readdirSync("app", { withFileTypes: true }).find(
  (e) => e.isDirectory() && e.name.startsWith("manage-"),
)?.name;

if (PRIVATE_DIR) {
  const OUT = "out";
  const PRIVATE_OUT = join(OUT, PRIVATE_DIR);
  // These two name the path on purpose (a crawler rule and response headers).
  const ALLOWED = new Set([join(OUT, "_headers"), join(OUT, "robots.txt")]);

  const walk = (dir, fn) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (full === PRIVATE_OUT) continue;
        walk(full, fn);
        continue;
      }
      if (!/\.(html|txt|json|js)$/.test(entry.name) || ALLOWED.has(full)) continue;
      fn(full);
    }
  };

  walk(OUT, (file) => {
    const src = readFileSync(file, "utf8");
    if (!src.includes(PRIVATE_DIR)) return;
    const next = src
      .split(`["${PRIVATE_DIR}"]`)
      .join("[]")
      .split(`[\\"${PRIVATE_DIR}\\"]`)
      .join("[]");
    if (next !== src) writeFileSync(file, next);
  });

  const leaks = [];
  walk(OUT, (file) => {
    if (readFileSync(file, "utf8").includes(PRIVATE_DIR)) leaks.push(file);
  });
  if (leaks.length) {
    throw new Error(`private admin path still visible in: ${leaks.join(", ")}`);
  }
  console.log(`private admin path /${PRIVATE_DIR}/ kept out of the public build`);
}

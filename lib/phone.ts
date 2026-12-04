/**
 * Egyptian mobile numbers. Accepts 010/011/012/015 numbers with an optional
 * +20, 0020 or 20 prefix, spaces or dashes, and Arabic-Indic digits.
 * Returns the 11-digit form (01xxxxxxxxx) or null when the number is not valid.
 */
export function normalizeEgPhone(input: unknown): string | null {
  let s = String(input ?? "").trim();
  s = s
    .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (c) => String(c.charCodeAt(0) - 0x06f0));
  s = s.replace(/[\s\-().]/g, "");
  if (s.startsWith("+")) s = s.slice(1);
  if (!/^\d+$/.test(s)) return null;
  let prefixed = false;
  if (s.startsWith("0020")) {
    s = s.slice(4);
    prefixed = true;
  } else if (s.startsWith("20") && (s.length === 12 || (s.length === 13 && s[2] === "0"))) {
    s = s.slice(2);
    prefixed = true;
  }
  if (prefixed && s.length === 10 && s[0] === "1") s = "0" + s;
  return /^01[0125]\d{8}$/.test(s) ? s : null;
}

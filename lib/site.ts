/**
 * Business details shown across the site.
 * Everything here is editable. Values marked PLACEHOLDER must be confirmed with
 * the bakery before the site goes live.
 */
export const site = {
  name: "Velora",
  legalName: "Velora Bakery",
  tagline: {
    en: "Artisan Bakes & Sweet Comforts",
    ar: "مخبوزات حرفية وحلويات دافئة",
  },
  // Confirmed by the client on 3 Dec 2026: Smouha, Alexandria. The PDF's
  // Sidi Gaber address was a placeholder, so it has been replaced.
  address: {
    line1: { en: "Smouha", ar: "سموحة" },
    line2: { en: "Alexandria, Egypt", ar: "الإسكندرية، مصر" },
    mapUrl: "https://maps.google.com/?q=Smouha+Alexandria+Egypt",
  },
  // Left empty on purpose: the client has no social accounts and no confirmation
  // number yet. Fill these in and the links/rows appear by themselves.
  whatsapp: "",
  phone: "",
  email: "",
  instagram: "",
  facebook: "",
  hours: {
    en: [{ days: "Every day", time: "10:00 AM – 10:00 PM" }],
    ar: [{ days: "كل يوم", time: "١٠:٠٠ ص – ١٠:٠٠ م" }],
  },
  // Delivery zones and fees, confirmed by the client on 3 Dec 2026.
  // The delivery fee is set by the customer's area; add or edit a zone here.
  delivery: {
    minimumOrder: 100,
    leadTimeHours: 24,
    zones: [
      { id: "smouha", name: { en: "Smouha", ar: "سموحة" }, fee: 20 },
      { id: "sidi-gaber", name: { en: "Sidi Gaber", ar: "سيدي جابر" }, fee: 30 },
      { id: "san-stefano", name: { en: "San Stefano", ar: "سان ستيفانو" }, fee: 50 },
      { id: "montaza", name: { en: "Montaza", ar: "المنتزه" }, fee: 60 },
    ],
  },
  pickup: {
    slot: { en: "Pickup from the bakery in Smouha, 10:00 AM – 10:00 PM", ar: "الاستلام من المخبز في سموحة، ١٠:٠٠ ص – ١٠:٠٠ م" },
  },
  currency: "EGP",
  /**
   * Cloudflare Turnstile, protecting the order form from bots. The site key is
   * public by design; the matching secret lives only in the host's environment
   * variables (TURNSTILE_SECRET) and is checked server-side in the order API.
   */
  turnstileSiteKey: "0x4AAAAAAGn9DuNSllo1V18Z",
  /**
   * Customer reviews. The brand brief asks for no invented reviews, so this
   * starts empty and the section stays hidden. Fill it in with real quotes:
   * { name: "Nour", text: { en: "...", ar: "..." }, source: "Instagram" }
   */
  testimonials: [] as { name: string; text: { en: string; ar: string }; source?: string }[],
} as const;

export type Locale = "en" | "ar";
export const locales: Locale[] = ["en", "ar"];

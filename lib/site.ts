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
  // PLACEHOLDER: leave empty to hide the WhatsApp buttons until a number is supplied.
  whatsapp: "",
  phone: "",
  email: "",
  instagram: "",
  facebook: "",
  hours: {
    en: [
      { days: "Saturday – Thursday", time: "8:00 AM – 10:00 PM" },
      { days: "Friday", time: "1:00 PM – 10:00 PM" },
    ],
    ar: [
      { days: "السبت – الخميس", time: "٨:٠٠ ص – ١٠:٠٠ م" },
      { days: "الجمعة", time: "١:٠٠ م – ١٠:٠٠ م" },
    ],
  },
  // Ordering rules. PLACEHOLDER values: confirm with the bakery.
  delivery: {
    fee: 30,
    freeOver: 400,
    minimumOrder: 150,
    areas: {
      en: ["Sidi Gaber", "Smouha", "Sporting", "Cleopatra", "Stanley", "Gleem"],
      ar: ["سيدي جابر", "سموحة", "سبورتنج", "كليوباترا", "ستانلي", "جليم"],
    },
    leadTimeHours: 24,
  },
  pickup: {
    slot: { en: "Pickup from the bakery in Smouha, 10:00 AM – 9:00 PM", ar: "الاستلام من المخبز في سموحة، ١٠:٠٠ ص – ٩:٠٠ م" },
  },
  currency: "EGP",
  /**
   * Customer reviews. The brand brief asks for no invented reviews, so this
   * starts empty and the section stays hidden. Fill it in with real quotes:
   * { name: "Nour", text: { en: "...", ar: "..." }, source: "Instagram" }
   */
  testimonials: [] as { name: string; text: { en: string; ar: string }; source?: string }[],
} as const;

export type Locale = "en" | "ar";
export const locales: Locale[] = ["en", "ar"];

import type { Locale } from "./site";

export type CategoryId = "viennoiserie" | "signature" | "cakes" | "tarts" | "cookies" | "boxes";

export type MenuItem = {
  id: string;
  category: CategoryId;
  name: { en: string; ar: string };
  description: { en: string; ar: string };
  price: number; // EGP
  image: string;
  badge?: "bestseller" | "new";
  available: boolean;
  /** Units left. null / undefined means unlimited (no stock tracking). */
  stock?: number | null;
  sort: number;
};

export function isSoldOut(item: MenuItem): boolean {
  if (!item.available) return true;
  return typeof item.stock === "number" && item.stock <= 0;
}

/**
 * Show the "Only N left" label on a card only while stock is at or below this
 * number, so a bakery with 80 boxes does not advertise a random-looking figure.
 * The quantity limit itself always applies, whatever the stock.
 */
export const LOW_STOCK_THRESHOLD = 10;

export function showsLowStock(item: MenuItem): boolean {
  return typeof item.stock === "number" && item.stock > 0 && item.stock <= LOW_STOCK_THRESHOLD;
}

export function maxQty(item: MenuItem): number {
  return typeof item.stock === "number" ? item.stock : Number.POSITIVE_INFINITY;
}

export type Category = {
  id: CategoryId;
  name: { en: string; ar: string };
  blurb: { en: string; ar: string };
  image: string;
};

export const categories: Category[] = [
  {
    id: "viennoiserie",
    name: { en: "Viennoiserie", ar: "الفيينوازري" },
    blurb: { en: "Laminated by hand, baked golden every morning.", ar: "عجين مورّق باليد، يُخبز ذهبياً كل صباح." },
    image: "/images/velora-croissant-classic.jpg",
  },
  {
    id: "signature",
    name: { en: "Signature Bakes", ar: "المخبوزات المميزة" },
    blurb: { en: "Our swirls and loaves, made to be shared.", ar: "لفائفنا وقوالبنا، مصنوعة للمشاركة." },
    image: "/images/velora-cinnamon-roll.jpg",
  },
  {
    id: "cakes",
    name: { en: "Cakes & Loaves", ar: "الكيك والقوالب" },
    blurb: { en: "Slow-baked, generous slices.", ar: "مخبوزة على مهل، بحصص كريمة." },
    image: "/images/velora-blueberry-cheesecake.jpg",
  },
  {
    id: "tarts",
    name: { en: "Tarts & Treats", ar: "التارت والحلويات" },
    blurb: { en: "Crisp shells, silky fillings, fresh fruit.", ar: "قوالب مقرمشة، حشوات ناعمة، وفاكهة طازجة." },
    image: "/images/velora-lemon-tart.jpg",
  },
  {
    id: "cookies",
    name: { en: "Cookies", ar: "الكوكيز" },
    blurb: { en: "Thick, soft-centred, still warm.", ar: "سميكة، طرية من الداخل، وما زالت دافئة." },
    image: "/images/velora-cookie-chocolate-chip.jpg",
  },
  {
    id: "boxes",
    name: { en: "Boxes & Gifts", ar: "البوكسات والهدايا" },
    blurb: { en: "Ribbon-tied boxes for little celebrations.", ar: "بوكسات بشريط، للاحتفالات الصغيرة." },
    image: "/images/velora-box-deluxe.jpg",
  },
];

export const menu: MenuItem[] = [
  {
    id: "classic-croissant",
    category: "viennoiserie",
    name: { en: "Classic Croissant", ar: "كرواسون كلاسيك" },
    description: { en: "All-butter, 27 layers, shattering crust.", ar: "بالزبدة الصافية، ٢٧ طبقة، وقشرة مقرمشة." },
    price: 75,
    image: "/images/velora-croissant-classic.jpg",
    badge: "bestseller",
    available: true,
    sort: 1,
  },
  {
    id: "almond-croissant",
    category: "viennoiserie",
    name: { en: "Almond Croissant", ar: "كرواسون باللوز" },
    description: { en: "Filled with frangipane, toasted almonds on top.", ar: "محشو بكريمة اللوز ومغطى بلوز محمص." },
    price: 95,
    image: "/images/velora-croissant-almond.jpg",
    available: true,
    sort: 2,
  },
  {
    id: "chocolate-croissant",
    category: "viennoiserie",
    name: { en: "Chocolate Croissant", ar: "كرواسون بالشوكولاتة" },
    description: { en: "Two batons of dark chocolate, folded in butter.", ar: "أصبعان من الشوكولاتة الداكنة داخل عجينة الزبدة." },
    price: 95,
    image: "/images/velora-croissant-chocolate.jpg",
    available: true,
    sort: 3,
  },
  {
    id: "pistachio-croissant",
    category: "viennoiserie",
    name: { en: "Pistachio Croissant", ar: "كرواسون بالفستق" },
    description: { en: "Pistachio cream, crushed pistachios, icing sugar.", ar: "كريمة الفستق، فستق مجروش، وسكر ناعم." },
    price: 105,
    image: "/images/velora-croissant-pistachio.jpg",
    badge: "bestseller",
    available: true,
    sort: 4,
  },
  {
    id: "cinnamon-roll",
    category: "signature",
    name: { en: "Cinnamon Roll", ar: "رول القرفة" },
    description: { en: "Soft spiral, caramelised edges, cream glaze.", ar: "لفافة طرية، حواف مكرملة، وجليز كريمي." },
    price: 100,
    image: "/images/velora-cinnamon-roll.jpg",
    badge: "bestseller",
    available: true,
    sort: 1,
  },
  {
    id: "pecan-roll",
    category: "signature",
    name: { en: "Pecan Roll", ar: "رول البيكان" },
    description: { en: "Sticky caramel, brown sugar, whole pecans.", ar: "كراميل لزج، سكر بني، وبيكان كامل." },
    price: 110,
    image: "/images/velora-pecan-roll.jpg",
    available: true,
    sort: 2,
  },
  {
    id: "babka",
    category: "signature",
    name: { en: "Chocolate & Hazelnut Babka", ar: "بابكا الشوكولاتة والبندق" },
    description: { en: "Twisted chocolate ribbons, hazelnut crunch.", ar: "طبقات شوكولاتة مجدولة مع قرمشة البندق." },
    price: 115,
    image: "/images/velora-babka.jpg",
    available: true,
    sort: 3,
  },
  {
    id: "blueberry-cheesecake",
    category: "cakes",
    name: { en: "Blueberry Cheesecake", ar: "تشيز كيك البلوبيري" },
    description: { en: "Baked vanilla cheesecake, blueberry compote.", ar: "تشيز كيك فانيليا مخبوز مع كومبوت البلوبيري." },
    price: 125,
    image: "/images/velora-blueberry-cheesecake.jpg",
    available: true,
    sort: 1,
  },
  {
    id: "chocolate-fudge-cake",
    category: "cakes",
    name: { en: "Chocolate Fudge Cake", ar: "كيك الشوكولاتة فادج" },
    description: { en: "Dense crumb, dark ganache, cocoa dust.", ar: "قوام كثيف، جاناش داكن، وغبار كاكاو." },
    price: 125,
    image: "/images/velora-chocolate-fudge-cake.jpg",
    available: true,
    sort: 2,
  },
  {
    id: "banana-bread",
    category: "cakes",
    name: { en: "Banana Bread", ar: "خبز الموز" },
    description: { en: "Ripe bananas, walnuts, cracked top.", ar: "موز ناضج، جوز، وسطح ذهبي متشقق." },
    price: 95,
    image: "/images/velora-banana-bread.jpg",
    available: true,
    sort: 3,
  },
  {
    id: "lemon-tart",
    category: "tarts",
    name: { en: "Lemon Tart", ar: "تارت الليمون" },
    description: { en: "Sharp lemon curd, torched meringue peaks.", ar: "كريمة ليمون حامضة مع ميرانج محمّر." },
    price: 105,
    image: "/images/velora-lemon-tart.jpg",
    available: true,
    sort: 1,
  },
  {
    id: "chocolate-tart",
    category: "tarts",
    name: { en: "Chocolate Tart", ar: "تارت الشوكولاتة" },
    description: { en: "Silky dark ganache in a cocoa shell.", ar: "جاناش داكن ناعم داخل قالب كاكاو." },
    price: 110,
    image: "/images/velora-chocolate-tart.jpg",
    available: true,
    sort: 2,
  },
  {
    id: "strawberry-tart",
    category: "tarts",
    name: { en: "Strawberry Tart", ar: "تارت الفراولة" },
    description: { en: "Vanilla pastry cream, fresh strawberries.", ar: "كريمة فانيليا وفراولة طازجة." },
    price: 115,
    image: "/images/velora-strawberry-tart.jpg",
    badge: "bestseller",
    available: true,
    sort: 3,
  },
  {
    id: "chocolate-chip-cookie",
    category: "cookies",
    name: { en: "Chocolate Chip Cookie", ar: "كوكيز قطع الشوكولاتة" },
    description: { en: "Brown butter, dark chocolate pools, sea salt.", ar: "زبدة بنية، شوكولاتة سائلة، وملح البحر." },
    price: 80,
    image: "/images/velora-cookie-chocolate-chip.jpg",
    available: true,
    sort: 1,
  },
  {
    id: "double-chocolate-cookie",
    category: "cookies",
    name: { en: "Double Chocolate Cookie", ar: "كوكيز شوكولاتة مضاعفة" },
    description: { en: "Cocoa dough, molten centre, cracked top.", ar: "عجينة كاكاو، قلب سائل، وسطح متشقق." },
    price: 85,
    image: "/images/velora-cookie-double-chocolate.jpg",
    available: true,
    sort: 2,
  },
  {
    id: "pistachio-cookie",
    category: "cookies",
    name: { en: "Pistachio Cookie", ar: "كوكيز الفستق" },
    description: { en: "Roasted pistachio, white chocolate, salt.", ar: "فستق محمص، شوكولاتة بيضاء، ورشة ملح." },
    price: 90,
    image: "/images/velora-cookie-pistachio.jpg",
    available: true,
    sort: 3,
  },
  {
    id: "breakfast-box",
    category: "boxes",
    name: { en: "Breakfast Box", ar: "بوكس الفطار" },
    description: { en: "2 croissants + 1 roll + 1 cookie.", ar: "٢ كرواسون + ١ رول + ١ كوكيز." },
    price: 220,
    image: "/images/velora-box-breakfast.jpg",
    available: true,
    sort: 1,
  },
  {
    id: "sweet-box",
    category: "boxes",
    name: { en: "Sweet Box", ar: "بوكس الحلويات" },
    description: { en: "4 assorted pastries.", ar: "٤ مخبوزات مشكلة." },
    price: 290,
    image: "/images/velora-box-sweet.jpg",
    available: true,
    sort: 2,
  },
  {
    id: "deluxe-box",
    category: "boxes",
    name: { en: "Deluxe Box", ar: "بوكس ديلوكس" },
    description: { en: "6 assorted pastries, ribbon-tied.", ar: "٦ مخبوزات مشكلة، بشريط أنيق." },
    price: 390,
    image: "/images/velora-box-deluxe.jpg",
    badge: "bestseller",
    available: true,
    sort: 3,
  },
];

export function itemById(id: string) {
  return menu.find((m) => m.id === id);
}

export function itemsByCategory(category: CategoryId, list: MenuItem[] = menu) {
  return list.filter((m) => m.category === category).sort((a, b) => a.sort - b.sort);
}

export const bestsellers = menu.filter((m) => m.badge === "bestseller");

export function categoryName(id: CategoryId, locale: Locale, list = categories) {
  return list.find((c) => c.id === id)?.name[locale] ?? id;
}

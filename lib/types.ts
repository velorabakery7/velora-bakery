export type Locale = "en" | "ar";

export type OrderStatus =
  | "new"
  | "confirmed"
  | "preparing"
  | "ready"
  | "out_for_delivery"
  | "completed"
  | "cancelled";

export const orderStatuses: OrderStatus[] = [
  "new",
  "confirmed",
  "preparing",
  "ready",
  "out_for_delivery",
  "completed",
  "cancelled",
];

export type OrderItem = {
  id: string;
  name: { en: string; ar: string };
  price: number;
  qty: number;
};

export type Order = {
  id: string;
  orderNumber: string;
  createdAt: string;
  status: OrderStatus;
  customerName: string;
  phone: string;
  email?: string;
  fulfilment: "delivery" | "pickup";
  address?: string;
  area?: string;
  date?: string;
  slot?: string;
  when?: string;
  notes?: string;
  items: OrderItem[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  locale: Locale;
  emailStatus?: string;
};

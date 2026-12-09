import type { Metadata } from "next";

// Private page: keep it out of search engines and out of link previews.
export const metadata: Metadata = {
  title: "Velora Admin",
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return children;
}

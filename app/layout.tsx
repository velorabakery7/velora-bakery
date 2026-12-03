import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Velora Bakery — Artisan Bakes & Sweet Comforts",
    template: "%s · Velora Bakery",
  },
  description:
    "Hand-laminated croissants, signature bakes and small-batch tarts, baked fresh every morning in Alexandria. Order for delivery or pickup.",
  metadataBase: new URL("https://velora.example.com"),
  openGraph: {
    title: "Velora Bakery — Artisan Bakes & Sweet Comforts",
    description:
      "Hand-laminated croissants, signature bakes and small-batch tarts, baked fresh every morning in Alexandria.",
    images: ["/images/velora-hero.jpg"],
    type: "website",
  },
  icons: {
    icon: [
      {
        url: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' fill='%234a1220'/%3E%3Ctext x='16' y='23' font-family='Georgia,serif' font-size='19' fill='%23faf5ec' text-anchor='middle'%3EV%3C/text%3E%3C/svg%3E",
      },
    ],
  },
};

const FONT_HREF =
  "https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,300;0,400;0,500;1,400&family=Jost:wght@200;300;400;500&family=Amiri:ital,wght@0,400;0,700;1,400&family=Cairo:wght@200;300;400;500&display=swap";

export const viewport: Viewport = {
  themeColor: "#4a1220",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" style={{ backgroundColor: "#faf5ec", colorScheme: "light" }}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="preload" as="style" href={FONT_HREF} />
        <link id="velora-fonts" rel="stylesheet" href={FONT_HREF} media="print" />
        <script
          dangerouslySetInnerHTML={{
            __html:
              "(function(){var l=document.getElementById('velora-fonts');if(!l)return;var on=function(){l.media='all'};l.addEventListener('load',on);setTimeout(on,1500);})();",
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}

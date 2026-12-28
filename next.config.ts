import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: { unoptimized: true },
  // The site is a static export for Cloudflare Pages. There is no server build:
  // every JSON route is the Pages Function in functions/api.
  ...(process.env.NEXT_STATIC_EXPORT ? { output: "export" as const, trailingSlash: true } : {}),
};

export default nextConfig;

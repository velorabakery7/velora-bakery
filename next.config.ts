import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: { unoptimized: true },
  // Static export is used for the Cloudflare Pages build; the Netlify build
  // keeps the server route handlers.
  ...(process.env.NEXT_STATIC_EXPORT ? { output: "export" as const, trailingSlash: true } : {}),
};

export default nextConfig;

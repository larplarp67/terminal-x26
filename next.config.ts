import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Build ID for lib/build.ts: lets an open dashboard notice a new deploy and reload itself.
  env: { APP_BUILD: process.env.VERCEL_GIT_COMMIT_SHA || 'unknown' },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

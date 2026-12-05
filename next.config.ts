import type { NextConfig } from "next";

// GitHub Pages (project site) is served under /<repo-name>.
// Set NEXT_PUBLIC_BASE_PATH="/<repo-name>" at build time (the deploy workflow does this).
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

const nextConfig: NextConfig = {
  output: "export",
  basePath,
  trailingSlash: true,
  images: { unoptimized: true },
  devIndicators: false,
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

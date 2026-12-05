import type { MetadataRoute } from "next";
import { withBasePath } from "@/lib/base-path";

export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ssdh233 private",
    short_name: "private",
    description: "Personal PWA",
    id: withBasePath("/"),
    start_url: withBasePath("/"),
    scope: withBasePath("/"),
    display: "standalone",
    background_color: "#0a0a0a",
    theme_color: "#0a0a0a",
    icons: [
      { src: withBasePath("/icon-192x192.png"), sizes: "192x192", type: "image/png" },
      { src: withBasePath("/icon-512x512.png"), sizes: "512x512", type: "image/png" },
      {
        src: withBasePath("/icon-maskable-512x512.png"),
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}

import type { MetadataRoute } from "next";
import { listSlugs } from "@/server/catalog.ts";

export const dynamic = "force-dynamic";
const base = () => process.env.SITE_URL || "http://localhost:3100";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/perfumes", "/dupes", "/comparar", "/contacto", ...listSlugs().map((s) => `/perfumes/${s}`)].map((path) => ({
    url: base() + path,
  }));
}

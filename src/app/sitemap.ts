import type { MetadataRoute } from "next";
import { listSlugs } from "@/server/catalog.ts";
import { HOUSE_WORTH_LISTING, listHouses } from "@/server/houses.ts";

export const dynamic = "force-dynamic";
const base = () => process.env.SITE_URL || "http://localhost:3100";

export default function sitemap(): MetadataRoute.Sitemap {
  const houses = listHouses().filter((h) => h.count >= HOUSE_WORTH_LISTING).map((h) => `/casas/${h.slug}`);
  const perfumes = listSlugs().map((s) => `/perfumes/${s}`);
  return ["", "/perfumes", "/casas", "/dupes", "/comparar", "/contacto", ...houses, ...perfumes].map((path) => ({
    url: base() + path,
  }));
}

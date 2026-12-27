import { BRAND_STORES } from "../../data/brands.ts";

const siteOf = (host: string) => host.replace(/^www\./, "");
const SITES: Record<string, string> = {
  ...Object.fromEntries(BRAND_STORES.map((store) => [siteOf(store.host), `${store.house} (${siteOf(store.host)})`])),
  "fragplace.com": "Fragplace",
  "scento.com": "Scento Team, scento.com",
  "intenseoud.com": "Intense Oud",
  "soghaat.co.uk": "Soghaat",
  "theperfumespot.com": "The Perfume Spot",
  "emiratesoud.co.uk": "Emirates Oud",
};

/** A quién se citan las notas de una ficha. Null si las escribió PerfuApp. `openData`: es el catálogo CC BY de Scento. */
export function noteCredit(source: string): { name: string; openData: boolean } | null {
  if (source === "editorial") return null;
  const site = siteOf(new URL(source).hostname);
  return { name: SITES[site] ?? site, openData: site === "scento.com" };
}

/** De quién es la foto que se enlaza desde `page`. */
export function photoCredit(page: string): string {
  const site = siteOf(new URL(page).hostname);
  return site === "scento.com" ? "Scento" : (SITES[site] ?? site);
}

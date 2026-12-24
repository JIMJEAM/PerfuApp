import { writeFileSync } from "node:fs";
import { setTimeout as pause } from "node:timers/promises";
import { BRAND_STORES, type BrandStore } from "../data/brands.ts";
import { photoAt } from "../src/core/photo-url.ts";
import { look, orderPhotos, type PhotoLook } from "../src/server/bottle-photos.ts";
import { mergeBrands, readStore, type StoreProduct } from "../src/server/brands.ts";

/** Lee el catálogo público de cada marca y reescribe `data/brand-perfumes.json`. Si una tienda falla no se guarda nada. */
const FILE = "data/brand-perfumes.json";
const PAUSE_MS = 1500;
const MAX_PAGES = 20;

interface ShopifyProduct {
  title: string;
  handle: string;
  product_type: string;
  tags: string[];
  body_html: string | null;
  images: { src: string }[];
}
interface WooProduct {
  name: string;
  permalink: string;
  short_description: string;
  description: string;
  tags: { name: string }[];
  images: { src: string }[];
}

async function getJson(url: string): Promise<unknown> {
  await pause(PAUSE_MS);
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`${response.status} en ${url}`);
  return response.json();
}

async function readPages(store: BrandStore): Promise<StoreProduct[]> {
  const products: StoreProduct[] = [];
  const size = store.kind === "shopify" ? 250 : 100;
  for (let page = 1; page <= MAX_PAGES; page++) {
    let found: StoreProduct[];
    if (store.kind === "shopify") {
      const answer = (await getJson(`https://${store.host}/products.json?limit=${size}&page=${page}`)) as { products: ShopifyProduct[] };
      found = answer.products.map((p) => ({
        title: p.title, type: p.product_type, tags: p.tags, html: p.body_html ?? "", images: p.images.map((i) => i.src),
        url: `https://${store.host}/products/${p.handle}`,
      }));
    } else {
      const answer = (await getJson(`https://${store.host}/wp-json/wc/store/v1/products?per_page=${size}&page=${page}`)) as WooProduct[];
      found = answer.map((p) => ({
        title: p.name, type: "", tags: p.tags.map((t) => t.name), html: `${p.short_description}\n${p.description}`,
        images: p.images.map((i) => i.src), url: p.permalink,
      }));
    }
    products.push(...found);
    if (found.length < size) return products;
  }
  return products;
}

const unknown = new Map<string, number>();
// Todas las tiendas a la vez, pero a cada una se le pide una página tras otra.
const lists = await Promise.all(
  BRAND_STORES.map(async (store) => {
    const products = await readPages(store);
    const perfumes = readStore(store, products, (item) => unknown.set(item, (unknown.get(item) ?? 0) + 1));
    console.log(`${store.host}: ${products.length} productos, ${perfumes.length} son perfumes.`);
    return perfumes;
  }),
);
const merged = mergeBrands(lists);

/** Mira una miniatura de cada foto para poner primero la del frasco solo. */
const looks = new Map<string, PhotoLook>();
const queue = [...new Set(merged.flatMap((p) => p.images))];
const total = queue.length;
await Promise.all(
  Array.from({ length: 24 }, async () => {
    for (let url = queue.pop(); url; url = queue.pop()) {
      try {
        const small = await fetch(photoAt(url, 120), { signal: AbortSignal.timeout(20_000) });
        const response = small.ok ? small : await fetch(url, { signal: AbortSignal.timeout(20_000) });
        if (response.ok) looks.set(url, await look(Buffer.from(await response.arrayBuffer())));
      } catch {
        // Se queda sin mirar y al final de la lista.
      }
    }
  }),
);
const perfumes = orderPhotos(merged, looks).filter((p) => p.images.length > 0);
console.log(`Fotos vistas: ${looks.size} de ${total}.`);
writeFileSync(FILE, `[\n${perfumes.map((p) => `  ${JSON.stringify(p)}`).join(",\n")}\n]\n`);
console.log(`Guardados ${perfumes.length} perfumes en ${FILE}; ${perfumes.filter((p) => !p.top && !p.heart && !p.base).length} sin notas.`);
const often = [...unknown].filter(([, times]) => times > 1).sort((a, b) => b[1] - a[1]).slice(0, 15);
if (often.length > 0) console.log(`Notas que faltan en data/brands.ts: ${often.map(([item, times]) => `${item} (${times})`).join(", ")}`);

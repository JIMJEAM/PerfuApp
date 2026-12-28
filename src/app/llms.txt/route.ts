import { siteUrl } from "@/components/json-ld.tsx";
import { HOUSE_WORTH_LISTING, listHouses, type House } from "@/server/houses.ts";

export const dynamic = "force-dynamic";

/** Resumen del sitio para asistentes de IA, según https://llmstxt.org. */
export function GET() {
  const site = siteUrl();
  const houses = listHouses();
  const total = houses.reduce((sum, h) => sum + h.count, 0);
  const lines = (list: House[]) =>
    list.filter((h) => h.count >= HOUSE_WORTH_LISTING).map((h) => `- [${h.name}](${site}/casas/${h.slug}): ${h.count} perfumes`).join("\n");
  const text = `# PerfuApp

> Catálogo en español de ${total} perfumes árabes, de diseñador y de nicho: qué perfume árabe se parece a cada original y en qué porcentaje, con notas y videos cortos.

PerfuApp es un proyecto experimental sin fines de lucro: no vende perfumes ni tiene relación con las marcas.
El porcentaje de parecido es una estimación a partir de notas, fuentes públicas y votos, no una medición.
Un parecido marcado como «Sin confirmar, solo por notas» no tiene ninguna fuente que lo respalde.

## Páginas principales

- [Dupes árabes](${site}/dupes): originales con sus perfumes árabes parecidos, por porcentaje
- [Explorar perfumes](${site}/perfumes): búsqueda por nombre, nota, acorde, temporada y género
- [Casas](${site}/casas): todas las casas de perfumes
- [Comparar](${site}/comparar): dos perfumes lado a lado
- [Contacto](${site}/contacto)

Cada perfume tiene su ficha en ${site}/perfumes/<casa>-<nombre>. La lista completa está en ${site}/sitemap.xml.

## Casas árabes

${lines(houses.filter((h) => h.isArab))}

## Diseñador y nicho

${lines(houses.filter((h) => !h.isArab))}
`;
  return new Response(text, { headers: { "content-type": "text/plain; charset=utf-8" } });
}

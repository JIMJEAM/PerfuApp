export const siteUrl = () => process.env.SITE_URL || "http://localhost:3100";

/** Datos estructurados de schema.org. Se escapa «<» para que ningún nombre pueda cerrar la etiqueta. */
export function JsonLd({ graph }: { graph: object[] }) {
  const data = { "@context": "https://schema.org", "@graph": graph };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}

/** Las migas de una página: cada paso es [nombre, ruta]. */
export const breadcrumbs = (...steps: [string, string][]) => ({
  "@type": "BreadcrumbList",
  itemListElement: steps.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: siteUrl() + path })),
});

export const itemList = (items: [string, string][], from = 0) => ({
  "@type": "ItemList",
  itemListElement: items.map(([name, path], i) => ({ "@type": "ListItem", position: from + i + 1, name, url: siteUrl() + path })),
});

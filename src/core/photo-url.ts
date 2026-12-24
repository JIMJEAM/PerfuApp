/** La misma foto con el ancho que hace falta, si quien la publica sabe darla en varios tamaños. */
export function photoAt(url: string, width: number): string {
  if (/\/cdn\/shop\/|cdn\.shopify\.com/.test(url)) return `${url}${url.includes("?") ? "&" : "?"}width=${width}`;
  if (url.startsWith("https://imagedelivery.net/")) return url.replace(/\/[^/]+$/, `/w=${width}`);
  // WordPress guarda copias cuadradas. Las fotos más pequeñas que la copia no la tienen: quien la pida debe poder volver a `url`.
  if (width <= 300 && url.includes("/wp-content/uploads/")) return url.replace(/(\.\w+)$/, "-300x300$1");
  return url;
}

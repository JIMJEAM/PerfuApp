import { isIPv4, isIPv6 } from "node:net";

/** En IPv6 cada casa recibe un bloque entero de direcciones (/64) y puede cambiar de una a otra: cuenta el bloque. */
function network(ip: string): string {
  const address = ip.replace(/%.*$/, "");
  if (!isIPv6(address)) return ip;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1];
  if (mapped) return mapped;
  // URL escribe siempre igual una misma dirección.
  const [start = [], end] = new URL(`http://[${address}]`).hostname.slice(1, -1).split("::").map((part) => part.split(":").filter(Boolean));
  const groups = end ? [...start, ...Array<string>(8 - start.length - end.length).fill("0"), ...end] : start;
  return `${groups.slice(0, 4).join(":")}::/64`;
}

let told = false;

/** Escribe una vez, a medias, la dirección elegida: así se ve si es la de quien entra o la de un proxy. */
function tell(count: number, ip: string): void {
  if (told) return;
  told = true;
  if (count === 0) return console.log("[red] No llega X-Forwarded-For: todos cuentan como una sola conexión");
  // Lo que no es una dirección lo escribió quien entra: no se copia.
  let shown = "una que no es válida";
  if (isIPv4(ip)) shown = ip.replace(/\.\d+\.\d+$/, ".x.x");
  else if (ip.endsWith("/64") && isIPv6(ip.slice(0, -3))) shown = `${ip.split(":", 2).join(":")}:…`;
  console.log(`[red] X-Forwarded-For trae ${count}; se usa ${shown}`);
}

/**
 * La dirección de quien entra. Cada proxy añade al final de X-Forwarded-For la de quien le habló, y lo anterior lo pudo
 * escribir cualquiera: se cuenta desde el final. PROXY_HOPS dice cuántos proxies hay delante de la app.
 */
export function clientIp(headers: Headers, env: NodeJS.ProcessEnv = process.env): string {
  const chain = (headers.get("x-forwarded-for") ?? "").split(",").map((ip) => ip.trim()).filter(Boolean);
  const ip = chain.at(-Math.min(Number(env.PROXY_HOPS) || 1, chain.length));
  const from = ip ? network(ip) : "local";
  tell(chain.length, from);
  return from;
}

const buckets = new Map<string, { count: number; resetAt: number }>();

/** Límite por ventana fija en memoria. Basta para un solo proceso; con varios, usa un almacén compartido. */
export function allow(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  if (buckets.size > 10_000) for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (bucket.count >= limit) return false;
  bucket.count += 1;
  return true;
}

/** Devuelve un intento que al final no se atendió. */
export function giveBack(key: string): void {
  const bucket = buckets.get(key);
  if (bucket && bucket.count > 0) bucket.count -= 1;
}

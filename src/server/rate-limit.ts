/**
 * La dirección de quien entra. Cada proxy añade al final de X-Forwarded-For la de quien le habló, y lo anterior lo pudo
 * escribir cualquiera: se cuenta desde el final. PROXY_HOPS dice cuántos proxies hay delante de la app.
 */
export function clientIp(headers: Headers, env: NodeJS.ProcessEnv = process.env): string {
  const chain = (headers.get("x-forwarded-for") ?? "").split(",").map((ip) => ip.trim()).filter(Boolean);
  return chain.at(-Math.min(Number(env.PROXY_HOPS) || 1, chain.length)) ?? "local";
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
  bucket.count += 1;
  return bucket.count <= limit;
}

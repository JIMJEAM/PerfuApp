import { lookup, type LookupAddress } from "node:dns";
import type { IncomingMessage } from "node:http";
import { get } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";

/** Lo que no es internet: la propia máquina, la red del hosting y direcciones reservadas. En dos listas porque toda IPv4 cabe en `::/3`. */
const inner = { ipv4: new BlockList(), ipv6: new BlockList() };
for (const [network, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 3],
] as const) inner.ipv4.addSubnet(network, bits, "ipv4");
// De IPv6 solo queda libre 2000::/3, sin los dos rangos que llevan dentro una dirección IPv4.
for (const [network, bits] of [["::", 3], ["2001::", 32], ["2002::", 16], ["4000::", 2], ["8000::", 1]] as const) {
  inner.ipv6.addSubnet(network, bits, "ipv6");
}

const isInner = ({ address, family }: LookupAddress) => (family === 6 ? inner.ipv6.check(address, "ipv6") : inner.ipv4.check(address));
const notPublic = () => new Error("no es una dirección pública");

/** Se comprueba al conectar, y no antes, porque un nombre puede cambiar de dirección entre una cosa y la otra. */
const onlyPublic: LookupFunction = (hostname, options, done) =>
  lookup(hostname, { ...options, all: true }, (error, found) => {
    if (error) return done(error, []);
    if (found.length === 0 || found.some(isInner)) return done(notPublic(), []);
    if (options.all) done(null, found);
    else done(null, found[0]!.address, found[0]!.family);
  });

/**
 * Descarga un archivo de internet. El enlace lo escribe una persona: ni él ni adonde redirija pueden llevar a la red del
 * servidor, ni traer más de `limit` bytes.
 */
export async function download(url: string, limit: number, redirects = 3): Promise<Buffer> {
  const { protocol, hostname } = new URL(url);
  // Una dirección escrita con números no pasa por `onlyPublic`.
  if (protocol !== "https:" || isIP(hostname.replace(/^\[|\]$/g, ""))) throw notPublic();
  const response = await new Promise<IncomingMessage>((resolve, reject) => {
    const options = { lookup: onlyPublic, signal: AbortSignal.timeout(20_000), headers: { "user-agent": "node", accept: "image/*" } };
    get(url, options, resolve).on("error", reject);
  });
  const { statusCode, headers: { location } } = response;
  if (location && statusCode! >= 300 && statusCode! < 400 && redirects > 0) {
    response.destroy();
    return download(new URL(location, url).href, limit, redirects - 1);
  }
  if (statusCode !== 200) {
    response.destroy();
    throw new Error(`${statusCode}`);
  }
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of response as AsyncIterable<Buffer>) {
    size += part.length;
    // Salir del bucle así cierra la conexión.
    if (size > limit) throw new Error("pesa demasiado");
    parts.push(part);
  }
  return Buffer.concat(parts);
}

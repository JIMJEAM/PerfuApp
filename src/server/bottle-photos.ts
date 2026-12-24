import sharp from "sharp";

const SIDE = 64;
const RING = 3;

export interface PhotoLook {
  /** El frasco sobre fondo liso y claro, sin escenario. */
  plain: boolean;
  /** Huella de 64 bits: dos copias de la misma imagen dan la misma aunque cambien de tamaño. */
  hash: string;
}

/** Cómo es una foto, mirando solo una miniatura. */
export async function look(image: Buffer): Promise<PhotoLook> {
  const flat = sharp(image).flatten({ background: "#fff" });
  const pixels = await flat.clone().resize(SIDE, SIDE, { fit: "fill" }).removeAlpha().toColourspace("srgb").raw().toBuffer();
  const border: number[][] = [[], [], []];
  for (let y = 0; y < SIDE; y++) {
    for (let x = 0; x < SIDE; x++) {
      if (x >= RING && x < SIDE - RING && y >= RING && y < SIDE - RING) continue;
      for (const c of [0, 1, 2]) border[c]!.push(pixels[(y * SIDE + x) * 3 + c]!);
    }
  }
  const plain = border.every((values) => {
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    const spread = Math.sqrt(values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length);
    return mean > 195 && spread < 14;
  });
  const gray = await flat.clone().greyscale().resize(9, 8, { fit: "fill" }).raw().toBuffer();
  let hash = 0n;
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) hash = (hash << 1n) | BigInt(gray[y * 9 + x]! > gray[y * 9 + x + 1]!);
  return { plain, hash: hash.toString(16) };
}

/**
 * Deja primero la foto que mejor sirve de miniatura y quita las que se repiten en varios perfumes: son el logotipo de la
 * tienda o un anuncio de toda la línea. `looks`: dirección → cómo es; lo que no se pudo ver se queda al final.
 */
export function orderPhotos<T extends { images: string[] }>(perfumes: T[], looks: Map<string, PhotoLook>): T[] {
  const uses = new Map<string, Set<T>>();
  for (const p of perfumes) {
    for (const url of p.images) {
      const hash = looks.get(url)?.hash;
      if (hash) uses.set(hash, (uses.get(hash) ?? new Set()).add(p));
    }
  }
  const shared = (url: string) => (uses.get(looks.get(url)?.hash ?? "")?.size ?? 0) >= 3;
  const rank = (url: string) => (looks.get(url)?.plain ? 0 : looks.has(url) ? 1 : 2);
  return perfumes.map((p) => ({ ...p, images: p.images.filter((url) => !shared(url)).sort((a, b) => rank(a) - rank(b)) }));
}

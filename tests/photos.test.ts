import sharp from "sharp";
import { beforeEach, describe, expect, it } from "vitest";
import { photoCredit } from "../src/core/credit.ts";
import { photoAt } from "../src/core/photo-url.ts";
import { orderPhotos } from "../src/server/bottle-photos.ts";
import { colorProfile } from "../src/server/vision/color.ts";
import { COLOR_SIZE, dot, fromBlob, MODEL, toBlob } from "../src/server/vision/fingerprint.ts";
import { galleryReady, loadFingerprints, mostAlike } from "../src/server/vision/gallery.ts";
import { useTestDatabase } from "./helpers.ts";

const paint = (background: string) => sharp({ create: { width: 60, height: 90, channels: 3, background } }).png().toBuffer();

describe("fotos de los frascos", () => {
  it("pide la foto al tamaño que hace falta a quien sabe darla", () => {
    expect(photoAt("https://cdn.shopify.com/s/files/a.png?v=1", 200)).toBe("https://cdn.shopify.com/s/files/a.png?v=1&width=200");
    expect(photoAt("https://armaf.com/cdn/shop/files/a.png", 200)).toBe("https://armaf.com/cdn/shop/files/a.png?width=200");
    expect(photoAt("https://imagedelivery.net/cuenta/foto/public", 200)).toBe("https://imagedelivery.net/cuenta/foto/w=200");
    const alhambra = "https://maisonalhambra.co/wp-content/uploads/2026/10/avant-1.jpg";
    expect(photoAt(alhambra, 200)).toBe("https://maisonalhambra.co/wp-content/uploads/2026/10/avant-1-300x300.jpg");
    expect(photoAt(alhambra, 680)).toBe(alhambra);
    expect(photoAt("https://otra.com/a.jpg", 200)).toBe("https://otra.com/a.jpg");
  });

  it("nombra a quien publica la foto", () => {
    expect(photoCredit("https://www.armaf.ae/products/x")).toBe("Armaf (armaf.ae)");
    expect(photoCredit("https://www.scento.com/perfumes/x")).toBe("Scento");
    expect(photoCredit("https://otra.com/x")).toBe("otra.com");
  });

  it("pone primero el frasco sobre fondo liso y quita lo que se repite en varios perfumes", () => {
    const looks = new Map([
      ["logo", { plain: true, hash: "1" }], ["escena", { plain: false, hash: "2" }], ["frasco", { plain: true, hash: "3" }],
    ]);
    const [first] = orderPhotos([{ images: ["logo", "sin-ver", "escena", "frasco"] }, { images: ["logo"] }, { images: ["logo"] }], looks);
    expect(first!.images).toEqual(["frasco", "escena", "sin-ver"]);
  });

  it("casi todos los perfumes tienen foto y la ficha dice de dónde sale", () => {
    const { total, seen, unsourced } = useTestDatabase()
      .prepare(
        `SELECT COUNT(*) AS total, SUM(EXISTS (SELECT 1 FROM perfume_photos f WHERE f.perfume_id = p.id)) AS seen,
           (SELECT COUNT(*) FROM perfume_photos WHERE url NOT LIKE 'https://%' OR page NOT LIKE 'https://%') AS unsourced FROM perfumes p`,
      )
      .get() as { total: number; seen: number; unsourced: number };
    expect(seen / total).toBeGreaterThan(0.95);
    expect(unsourced).toBe(0);
  });
});

describe("parecido entre fotos", () => {
  it("el color distingue sin contar el fondo blanco", async () => {
    const [red, darkerRed, blue] = await Promise.all([paint("#d01818"), paint("#c81414"), paint("#1830c0")].map(async (p) => colorProfile(await p)));
    expect(dot(red!, red!)).toBeCloseTo(1, 3);
    expect(dot(red!, darkerRed!)).toBeGreaterThan(0.85);
    expect(dot(red!, blue!)).toBeLessThan(0.2);
    const onWhite = await sharp(await paint("#d01818")).extend({ left: 60, right: 60, background: "#fff" }).png().toBuffer();
    expect(dot(red!, await colorProfile(onWhite))).toBeGreaterThan(0.9);
    expect(Math.max(...(await colorProfile(await paint("#ffffff"))))).toBe(0);
  });

  describe("con huellas guardadas", () => {
    // Números cualquiera pero siempre los mismos.
    const shape = (seed: number) => {
      const v = Float32Array.from({ length: MODEL.size }, (_, i) => Math.sin((i + 1) * seed * 1.7));
      const length = Math.sqrt(dot(v, v));
      return v.map((x) => x / length);
    };
    const color = (at: number) => Float32Array.from({ length: COLOR_SIZE }, (_, i) => (i === at ? 1 : 0));
    let slugs: string[];

    beforeEach(() => {
      const db = useTestDatabase();
      const photos = db
        .prepare("SELECT p.slug, f.url FROM perfume_photos f JOIN perfumes p ON p.id = f.perfume_id WHERE f.position = 0 GROUP BY f.url LIMIT 6")
        .all() as { slug: string; url: string }[];
      slugs = photos.map((p) => p.slug);
      const save = db.prepare("INSERT INTO photo_vectors (model, url, vector) VALUES (?, ?, ?)");
      // Los dos primeros son el mismo frasco en otro color.
      photos.forEach((p, i) => save.run(MODEL.id, p.url, toBlob({ shape: shape(i === 1 ? 1 : i + 1), color: color(i) })));
    });

    it("se guardan y se leen igual, y una de otro modelo se rechaza", () => {
      const saved = { shape: shape(3), color: color(5) };
      const read = fromBlob(toBlob(saved));
      expect(dot(read.shape, saved.shape)).toBeGreaterThan(0.9999);
      expect(read.color).toEqual(saved.color);
      expect(() => fromBlob(new Uint8Array(16))).toThrow(/fotos:preparar/);
      expect(galleryReady()).toBe(true);
    });

    it("gana la misma forma y, entre dos iguales, el mismo color", () => {
      const ask = (seed: number, at: number) => mostAlike({ shapes: [shape(9), shape(seed)], color: color(at) }, 3);
      expect(ask(1, 0)[0]!.slug).toBe(slugs[0]);
      expect(ask(1, 1)[0]!.slug).toBe(slugs[1]);
      expect(ask(4, 0)[0]!.slug).toBe(slugs[3]);
      expect(ask(1, 0)).toHaveLength(3);
    });
  });

  it("las huellas llegan con el código y cubren casi todas las fotos", () => {
    const db = useTestDatabase();
    expect(galleryReady()).toBe(false);
    loadFingerprints(db);
    loadFingerprints(db);
    expect(galleryReady()).toBe(true);
    const { photos, known } = db
      .prepare("SELECT COUNT(DISTINCT f.url) AS photos, COUNT(DISTINCT v.url) AS known FROM perfume_photos f LEFT JOIN photo_vectors v ON v.url = f.url")
      .get() as { photos: number; known: number };
    expect(known / photos).toBeGreaterThan(0.99);
  });
});

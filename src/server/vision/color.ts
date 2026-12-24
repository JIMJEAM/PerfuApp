import sharp from "sharp";
import { COLOR_SIZE, HUES, LIGHTS } from "./fingerprint.ts";

/** Ancho de cada casilla de color en unidades Lab; con 9 casillas cubre de −80 a 80. */
const STEP = 20;
const SIDE = 48;

const LINEAR = Float32Array.from({ length: 256 }, (_, i) => {
  const x = i / 255;
  return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
});
const curve = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);

/** De RGB a Lab, donde la distancia entre dos colores se parece a la que ve una persona. */
function toLab(red: number, green: number, blue: number): [light: number, a: number, b: number] {
  const [r, g, b] = [LINEAR[red]!, LINEAR[green]!, LINEAR[blue]!];
  const x = curve((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505);
  const y = curve(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = curve((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/** Cuánto hay de cada color, sin contar el fondo blanco. Dos perfiles se comparan con su producto: 1 si son iguales. */
export async function colorProfile(photo: Uint8Array): Promise<Float32Array> {
  const pixels = await sharp(photo).resize(SIDE, SIDE, { fit: "fill" }).removeAlpha().toColourspace("srgb").raw().toBuffer();
  const amounts = new Float32Array(COLOR_SIZE);
  const place = (value: number) => Math.min(HUES - 1.001, Math.max(0, value / STEP + (HUES - 1) / 2));
  let total = 0;
  for (let i = 0; i < pixels.length; i += 3) {
    const [light, a, b] = toLab(pixels[i]!, pixels[i + 1]!, pixels[i + 2]!);
    if (light > 93 && Math.hypot(a, b) < 6) continue;
    const row = Math.min(LIGHTS - 1, Math.floor((light / 100) * LIGHTS));
    const [pa, pb] = [place(a), place(b)];
    const [ia, ib] = [Math.floor(pa), Math.floor(pb)];
    // Se reparte entre las casillas vecinas para que un cambio leve de luz no salte de una a otra.
    for (const [da, wa] of [[0, 1 - pa + ia], [1, pa - ia]] as const) {
      for (const [db, wb] of [[0, 1 - pb + ib], [1, pb - ib]] as const) {
        amounts[(row * HUES + ia + da) * HUES + ib + db]! += wa * wb;
      }
    }
    total += 1;
  }
  return amounts.map((amount) => Math.sqrt(amount / (total || 1)));
}

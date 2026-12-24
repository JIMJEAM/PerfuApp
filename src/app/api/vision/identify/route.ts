import { allow, clientIp } from "@/server/rate-limit.ts";
import { identifyPerfume, MAX_IMAGE_BYTES, readImage, readLimited, visionProviders } from "@/server/vision/index.ts";
import { UnreadableImageError, type VisionProvider } from "@/server/vision/types.ts";

const fail = (status: number, code: string, error: string) => Response.json({ code, error }, { status });

/**
 * Fotos al día por conexión que pueden salir a un servicio de pago: así nadie agota solo el tope de todos. Se olvida si la
 * app se apaga; el tope de todos, que es el que protege el gasto, está en la base.
 */
const PAID_PER_DAY = 40;
const DAY = 24 * 60 * 60_000;

/** POST con la imagen como cuerpo de la petición. */
export async function POST(request: Request) {
  const providers = visionProviders();
  if (providers.length === 0) return fail(503, "sin-configurar", "El reconocimiento por foto aún no está activado.");
  const ip = clientIp(request.headers);
  if (!allow(`vision:${ip}`, 15, 10 * 60_000)) return fail(429, "limite", "Demasiadas fotos seguidas. Espera unos minutos.");

  const bytes = await readLimited(request.body, MAX_IMAGE_BYTES);
  if (!bytes) return fail(413, "tamano", "La foto pesa más de 6 MB.");
  const image = readImage(bytes);
  if (!image) return fail(415, "formato", "Usa una foto JPG, PNG o WebP.");
  const mayPay = (provider: VisionProvider) => provider.id !== "openrouter" || allow(`vision-paid:${ip}`, PAID_PER_DAY, DAY);
  try {
    return Response.json(await identifyPerfume(providers, image, mayPay));
  } catch (error) {
    if (error instanceof UnreadableImageError) return fail(415, "formato", "No se pudo abrir la foto. Prueba con otra.");
    console.error("[vision]", error instanceof Error ? error.message : error);
    return fail(502, "proveedor", "El reconocimiento falló. Intenta de nuevo o busca por nombre.");
  }
}

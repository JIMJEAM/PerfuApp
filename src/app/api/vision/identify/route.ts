import { allow, clientIp, giveBack } from "@/server/rate-limit.ts";
import { BusyError, turns } from "@/server/turns.ts";
import { identifyPerfume, MAX_IMAGE_BYTES, readImage, readLimited, visionProviders } from "@/server/vision/index.ts";
import { LimitError, UnreadableImageError } from "@/server/vision/types.ts";

const fail = (status: number, code: string, error: string) => Response.json({ code, error }, { status });
const busy = () => fail(503, "ocupado", "Hay muchas fotos en espera. Intenta de nuevo en unos segundos.");

/**
 * Fotos al día por conexión que pueden salir a un servicio de pago: así nadie agota solo el tope de todos. Se olvida si la
 * app se apaga; el tope de todos, que es el que protege el gasto, está en la base.
 */
const PAID_PER_DAY = 40;
const DAY = 24 * 60 * 60_000;
/** Abrir y comparar una foto ocupa el procesador y mucha memoria: de dos en dos, con unas pocas esperando. */
const { take, isFull } = turns(2, 6);

/** POST con la imagen como cuerpo de la petición. */
export async function POST(request: Request) {
  const providers = visionProviders();
  if (providers.length === 0) return fail(503, "sin-configurar", "El reconocimiento por foto aún no está activado.");
  // Antes de recibirla y de contarla.
  if (isFull()) return busy();
  const ip = clientIp(request.headers);
  const attempts = `vision:${ip}`;
  if (!allow(attempts, 15, 10 * 60_000)) return fail(429, "limite", "Demasiadas fotos seguidas. Espera unos minutos.");

  const bytes = await readLimited(request.body, MAX_IMAGE_BYTES);
  if (!bytes) return fail(413, "tamano", "La foto pesa más de 6 MB.");
  const image = readImage(bytes);
  if (!image) return fail(415, "formato", "Usa una foto JPG, PNG o WebP.");
  try {
    const answer = await take(async (leave) => {
      // Quien cerró la página mientras esperaba ya no quiere la respuesta.
      if (request.signal.aborted) return null;
      return identifyPerfume(providers, image, (provider) => {
        if (provider.id !== "openrouter") return true;
        // Lo que falta lo hace otro servidor: que pase la siguiente foto.
        leave();
        return allow(`vision-paid:${ip}`, PAID_PER_DAY, DAY);
      });
    });
    return answer ? Response.json(answer) : new Response(null, { status: 499 });
  } catch (error) {
    if (error instanceof BusyError) {
      // Se llenó mientras llegaba la foto.
      giveBack(attempts);
      return busy();
    }
    if (error instanceof LimitError) return fail(429, "limite", "Por hoy ya no se pueden analizar más fotos. Busca por nombre.");
    if (error instanceof UnreadableImageError) return fail(415, "formato", "No se pudo abrir la foto. Prueba con otra.");
    console.error("[vision]", error instanceof Error ? error.message : error);
    return fail(502, "proveedor", "El reconocimiento falló. Intenta de nuevo o busca por nombre.");
  }
}

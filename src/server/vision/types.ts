/** El navegador las manda de 1600 px. Esto deja pasar las de un móvil de 24 MP, pero no un archivo pequeño que se vuelve enorme al abrirlo. */
export const MAX_PIXELS = 25_000_000;

/** El archivo dice ser una foto pero no se puede abrir. */
export class UnreadableImageError extends Error {}

/** Ya se gastaron las fotos de hoy. */
export class LimitError extends Error {}

/** Lo que un modelo de visión cree ver en la foto. Todo es opcional salvo que haya algo. */
export interface VisionGuess {
  /** Perfume del catálogo, cuando el modelo compara la foto con las nuestras. Se suma a lo que diga la etiqueta. */
  slug?: string | undefined;
  house?: string | undefined;
  name?: string | undefined;
  /** Texto leído en la etiqueta, por si no separa casa y nombre. */
  text?: string | undefined;
  /** 0–1 */
  confidence?: number | undefined;
}

export interface VisionImage {
  bytes: Uint8Array;
  mime: "image/jpeg" | "image/png" | "image/webp";
}

/** Contrato del sistema de visión: recibe la foto, devuelve conjeturas. El catálogo hace el resto. */
export interface VisionProvider {
  id: string;
  /** A quién se envía la foto, si sale de este servidor: la página lo avisa. */
  sendsTo?: string;
  identify(image: VisionImage, signal: AbortSignal): Promise<VisionGuess[]>;
}

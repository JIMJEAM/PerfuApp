export type Platform = "youtube" | "tiktok" | "instagram" | "facebook";

export interface ShortVideo {
  platform: Platform;
  externalId: string;
  url: string;
  title: string;
  channel: string | null;
  thumbnail: string | null;
  durationS: number | null;
  /** Milisegundos. Null si la red no lo dice. */
  publishedAt: number | null;
  /** «es», «en»… Null si no se sabe; al guardarlo se deduce del título. */
  language: string | null;
}

export interface VideoQuery {
  house: string;
  name: string;
}

/** Contrato para sumar otra fuente de videos: implementa esto y regístrala en `index.ts`. */
export interface VideoProvider {
  id: string;
  /** Búsquedas permitidas por día, para no agotar la cuota contratada. */
  dailyLimit: number;
  search(query: VideoQuery, signal: AbortSignal): Promise<ShortVideo[]>;
}

export interface Upload {
  externalId: string;
  title: string;
  publishedAt: number | null;
}

/** De dónde se leen las novedades de los canales que se siguen. */
export interface ChannelSource {
  id: string;
  /** Últimas subidas, sean cortas o no. `deep` pide también las de meses atrás, si la fuente las tiene. */
  uploads(channelId: string, deep: boolean, signal: AbortSignal): Promise<Upload[]>;
  /** Solo los que siguen publicados y son verticales. */
  details(ids: string[], signal: AbortSignal): Promise<ShortVideo[]>;
}

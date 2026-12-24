export type SearchParams = Promise<Record<string, string | string[] | undefined>>;
type Value = string | string[] | undefined;

export const one = (value: Value): string | undefined => (Array.isArray(value) ? value[0] : value) || undefined;
export const many = (value: Value): string[] => [value ?? []].flat().filter(Boolean).slice(0, 8);

/** Lee un porcentaje de la URL y lo encaja en los pasos del control (35–95, de 5 en 5). */
export function percentParam(value: Value, fallback: number): number {
  const n = Number(one(value) ?? fallback);
  return Number.isFinite(n) ? Math.min(95, Math.max(35, Math.round(n / 5) * 5)) : fallback;
}

export const pageParam = (value: Value): number => Math.min(500, Math.max(1, Math.trunc(Number(one(value) ?? 1)) || 1));

/** Devuelve la ruta solo si es de este sitio: evita que ?volver= mande a otro. */
export function safePath(value: unknown, fallback: string): string {
  if (typeof value !== "string" || !value.startsWith("/")) return fallback;
  // Se decide con el mismo analizador que usa el navegador: quita tabuladores, resuelve «/./» y cambia «\» por «/».
  const base = "http://interno.invalid";
  if (!URL.canParse(value, base)) return fallback;
  const url = new URL(value, base);
  const path = url.pathname + url.search;
  return url.origin === base && !path.startsWith("//") ? path : fallback;
}

export function oneOf<T extends string>(value: Value, options: readonly T[]): T | undefined {
  return options.find((option) => option === one(value));
}

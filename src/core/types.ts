export type Layer = "top" | "heart" | "base";
export type Gender = "M" | "F" | "U";
export type Season = "primavera" | "verano" | "otono" | "invierno";

export interface PerfumeNote {
  slug: string;
  label: string;
  layer: Layer;
}

export interface AccordWeight {
  id: string;
  /** Peso relativo; los pesos de un perfume suman 1. */
  weight: number;
}

/** Lo mínimo que necesita el motor de similitud. */
export interface Composition {
  notes: { slug: string; layer: Layer }[];
  accords: AccordWeight[];
}

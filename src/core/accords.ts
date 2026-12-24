import type { AccordWeight, Layer } from "./types.ts";

export interface Accord {
  label: string;
  color: string;
}

/** Los acordes son el vocabulario visual de la app: cada uno tiñe la tira olfativa. */
export const ACCORDS: Record<string, Accord> = {
  citrico: { label: "Cítrico", color: "#f2c230" },
  frutal: { label: "Frutal", color: "#ee6c4d" },
  verde: { label: "Verde", color: "#4f9d57" },
  acuatico: { label: "Acuático", color: "#4ba3c7" },
  aromatico: { label: "Aromático", color: "#7fae9a" },
  lavanda: { label: "Lavanda", color: "#8c7bc6" },
  "floral-blanco": { label: "Floral blanco", color: "#f1dfa8" },
  rosa: { label: "Rosa", color: "#dd5c86" },
  floral: { label: "Floral", color: "#e9a3c0" },
  especiado: { label: "Especiado", color: "#c4501b" },
  cafe: { label: "Café y cacao", color: "#5a3626" },
  gourmand: { label: "Goloso", color: "#c98a5b" },
  vainilla: { label: "Vainilla", color: "#ecd08f" },
  ambar: { label: "Ámbar", color: "#db8b1c" },
  tabaco: { label: "Tabaco", color: "#7d5a2b" },
  licor: { label: "Licoroso", color: "#8f2f3f" },
  amaderado: { label: "Amaderado", color: "#95653f" },
  oud: { label: "Oud", color: "#3d2622" },
  cuero: { label: "Cuero", color: "#6b3a2a" },
  ahumado: { label: "Ahumado", color: "#6a6763" },
  musgo: { label: "Musgo", color: "#65713b" },
  almizcle: { label: "Almizcle", color: "#c3bccd" },
  atalcado: { label: "Atalcado", color: "#cdb4d3" },
};

/** El fondo define el rastro que queda en la piel; la salida dura minutos. */
export const LAYER_WEIGHT: Record<Layer, number> = { top: 0.7, heart: 0.9, base: 1 };

/** Deriva los acordes de las notas para que catálogo propio e importado se midan igual. */
export function deriveAccords(
  notes: { layer: Layer; accords: Record<string, number> }[],
): AccordWeight[] {
  const totals = new Map<string, number>();
  for (const note of notes) {
    for (const [id, amount] of Object.entries(note.accords)) {
      totals.set(id, (totals.get(id) ?? 0) + amount * LAYER_WEIGHT[note.layer]);
    }
  }
  const sum = [...totals.values()].reduce((a, b) => a + b, 0);
  if (sum === 0) return [];
  return [...totals]
    .map(([id, value]) => ({ id, weight: value / sum }))
    .sort((a, b) => b.weight - a.weight || a.id.localeCompare(b.id));
}

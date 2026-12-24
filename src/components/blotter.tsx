import { ACCORDS } from "../core/accords.ts";
import type { AccordWeight } from "../core/types.ts";

interface Band {
  id: string;
  size: number;
  shared: boolean;
}

/** Con `against`, abajo queda lo que ambos comparten y arriba, rayado, lo que cambia. */
function bands(accords: AccordWeight[], against?: AccordWeight[]): Band[] {
  if (!against) return accords.map((a) => ({ id: a.id, size: a.weight, shared: true }));
  const own = new Map(accords.map((a) => [a.id, a.weight]));
  const shared = against
    .map((a) => ({ id: a.id, size: Math.min(a.weight, own.get(a.id) ?? 0), shared: true }))
    .filter((b) => b.size > 0);
  const other = new Map(against.map((a) => [a.id, a.weight]));
  const extra = accords
    .map((a) => ({ id: a.id, size: a.weight - (other.get(a.id) ?? 0), shared: false }))
    .filter((b) => b.size > 0.005);
  return [...shared, ...extra];
}

export function Blotter({
  accords, against, size = "m",
}: {
  accords: AccordWeight[];
  against?: AccordWeight[] | undefined;
  size?: "s" | "m" | "l";
}) {
  return (
    <span className={`blotter blotter-${size}`} aria-hidden="true">
      <span className="blotter-ink">
        {bands(accords, against).map((band) => (
          <span
            key={`${band.id}-${band.shared}`}
            className={band.shared ? "band" : "band band-other"}
            style={{ flexGrow: band.size, "--band": ACCORDS[band.id]?.color } as React.CSSProperties}
          />
        ))}
      </span>
    </span>
  );
}

export const accordNames = (accords: AccordWeight[], count = 3) =>
  accords.slice(0, count).map((a) => ACCORDS[a.id]?.label ?? a.id).join(", ");

import Link from "next/link";
import type { PerfumeCard } from "../server/catalog.ts";
import { accordNames } from "./blotter.tsx";
import { Bottle } from "./bottle.tsx";

export function PerfumeRow({ perfume }: { perfume: PerfumeCard }) {
  return (
    <Link href={`/perfumes/${perfume.slug}`} className="perfume-row">
      <Bottle image={perfume.image} accords={perfume.accords} size="s" strip />
      <span className="perfume-row-text">
        <span className="house">{perfume.house}</span>
        <strong>{perfume.name}</strong>
        {perfume.nameAr && <span className="arabic" lang="ar" dir="rtl">{perfume.nameAr}</span>}
        <span className="muted">{accordNames(perfume.accords) || "Sin notas publicadas"}</span>
      </span>
    </Link>
  );
}

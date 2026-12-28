import type { Metadata } from "next";
import Link from "next/link";
import { listHouses } from "@/server/houses.ts";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Casas de perfumes árabes, de diseñador y de nicho",
  description: "Lattafa, Armaf, Rasasi, Dior, Creed y más: elige una casa y mira sus perfumes, notas y parecidos.",
  alternates: { canonical: "/casas" },
};

export default function Houses() {
  const houses = listHouses();
  const groups = [
    ["Casas árabes", houses.filter((h) => h.isArab)],
    ["Diseñador y nicho", houses.filter((h) => !h.isArab)],
  ] as const;
  return (
    <div className="wrap section">
      <h1>Casas de perfumes</h1>
      {groups.map(([title, list]) => (
        <section key={title} className="house-group">
          <h2>{title}</h2>
          <ul className="quick">
            {list.map((h) => (
              <li key={h.slug}><Link href={`/casas/${h.slug}`}>{h.name} <span className="muted">{h.count}</span></Link></li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

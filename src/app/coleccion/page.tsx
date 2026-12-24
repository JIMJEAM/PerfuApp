import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PerfumeRow } from "@/components/perfume-row.tsx";
import { type CollectionStatus, getCollection } from "@/server/community.ts";
import { currentUser } from "../session.ts";

export const metadata: Metadata = { title: "Mi colección", robots: { index: false } };
const GROUPS: [CollectionStatus, string, string][] = [
  ["tengo", "Tengo", "Marca «Lo tengo» en un perfume para verlo aquí."],
  ["quiero", "Quiero", "Guarda aquí los que te llaman la atención."],
  ["probe", "Probé", "Lleva la cuenta de lo que ya oliste."],
];

export default async function Collection() {
  const user = await currentUser();
  if (!user) redirect("/entrar?volver=/coleccion");
  const groups = getCollection(user.id);
  return (
    <div className="wrap section">
      <h1>Mi colección</h1>
      {GROUPS.map(([status, title, hint]) => (
        <section key={status} className="shelf">
          <h2>{title} <span className="muted">{groups[status].length}</span></h2>
          {groups[status].length === 0 ? (
            <p className="empty">{hint} <Link href="/perfumes">Explorar perfumes</Link></p>
          ) : (
            <ul className="perfume-grid">{groups[status].map((p) => <li key={p.id}><PerfumeRow perfume={p} /></li>)}</ul>
          )}
        </section>
      ))}
    </div>
  );
}

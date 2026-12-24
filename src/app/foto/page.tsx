import type { Metadata } from "next";
import Link from "next/link";
import { PhotoSearch } from "@/components/photo-search.tsx";
import { visionProviders } from "@/server/vision/index.ts";

export const metadata: Metadata = { title: "Buscar con una foto" };

export default function Photo() {
  const providers = visionProviders();
  const outside = providers.flatMap((p) => p.sendsTo ?? []);
  return (
    <div className="wrap section narrow">
      <h1>Buscar con una foto</h1>
      {providers.length > 0 ? (
        <>
          <PhotoSearch />
          <p className="muted photo-privacy">
            No guardamos tu foto.
            {outside.length > 0 && (providers.length > outside.length
              ? ` Si aquí no la reconocemos, la enviamos a ${outside.join(" y ")} para que la lea.`
              : ` La enviamos a ${outside.join(" y ")} para que la lea.`)}
          </p>
        </>
      ) : (
        <p className="empty">
          El reconocimiento por foto aún no está activado. Mientras tanto, <Link href="/perfumes">busca por nombre o por notas</Link>.
        </p>
      )}
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { DupeFinder } from "@/components/dupe-finder.tsx";
import { JsonLd, siteUrl } from "@/components/json-ld.tsx";
import { ShortVideos } from "@/components/short-videos.tsx";
import { getPerfume } from "@/server/catalog.ts";
import { getDb } from "@/server/db.ts";
import { findDupes } from "@/server/dupes.ts";
import { latestVideos } from "@/server/videos/store.ts";
import { one, percentParam, type SearchParams } from "./params.ts";

export const metadata: Metadata = { alternates: { canonical: "/" } };

export default async function Home({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const requested = getPerfume(one(params.de) ?? "");
  const original = requested && !requested.isArab ? requested : getPerfume("creed-aventus")!;
  const videos = latestVideos(getDb(), 12);
  const site = siteUrl();
  return (
    <>
      <JsonLd
        graph={[
          { "@type": "Organization", "@id": `${site}/#organizacion`, name: "PerfuApp", url: site, logo: `${site}/icon.svg` },
          { "@type": "WebSite", "@id": `${site}/#sitio`, name: "PerfuApp", url: site, inLanguage: "es-MX", publisher: { "@id": `${site}/#organizacion` } },
        ]}
      />
      <DupeFinder
        key={original.slug}
        initial={original}
        initialMatches={findDupes(original.id)}
        initialMin={percentParam(params.min, 60)}
      />
      <section className="wrap section" aria-labelledby="videos">
        <div className="section-head">
          <h2 id="videos">Videos cortos</h2>
          <p>Lo más nuevo en español de YouTube, TikTok, Instagram y Facebook.</p>
        </div>
        <ShortVideos videos={videos} />
      </section>
      <section className="wrap section" aria-labelledby="notas">
        <div className="section-head">
          <h2 id="notas">Busca por lo que te gusta y lo que no</h2>
          <p>Pide vainilla sin lavanda, u oud para otoño, y mira solo lo que cumple.</p>
        </div>
        <ul className="quick">
          <li><Link href="/perfumes?nota=vainilla&sin=lavanda">Vainilla, sin lavanda</Link></li>
          <li><Link href="/perfumes?nota=oud&temporada=otono">Oud para otoño</Link></li>
          <li><Link href="/perfumes?origen=arabe&acorde=citrico">Árabes cítricos</Link></li>
          <li><Link href="/perfumes?nota=cafe">Con café</Link></li>
          <li><Link href="/perfumes?nota=pina&nota=abedul">Piña y abedul</Link></li>
        </ul>
      </section>
    </>
  );
}

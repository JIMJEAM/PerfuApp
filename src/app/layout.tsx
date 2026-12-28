import type { Metadata, Viewport } from "next";
import { El_Messiri, Hanken_Grotesk } from "next/font/google";
import Link from "next/link";
import { Analytics } from "@/components/analytics.tsx";
import { BrandMark } from "@/components/brand-mark.tsx";
import { SiteSearch } from "@/components/site-search.tsx";
import { isModerator } from "@/server/auth.ts";
import { countWaiting } from "@/server/moderation.ts";
import { leave } from "./actions.ts";
import { currentUser } from "./session.ts";
import "./globals.css";

const display = El_Messiri({ subsets: ["latin", "arabic"], variable: "--font-display", display: "swap" });
const body = Hanken_Grotesk({ subsets: ["latin", "latin-ext"], variable: "--font-body", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.SITE_URL || "http://localhost:3100"),
  title: { default: "PerfuApp: dupes árabes, notas y videos de perfumes", template: "%s | PerfuApp" },
  description:
    "Encuentra el perfume árabe que más se parece al tuyo según el porcentaje que elijas. Compara notas, mira videos cortos y lleva tu colección.",
  // Vista previa al compartir. La imagen es opengraph-image.png; cada página pone su título y descripción.
  openGraph: { type: "website", locale: "es_MX", siteName: "PerfuApp" },
  twitter: { card: "summary_large_image" },
  // Comprueba en Google Search Console que el sitio es nuestro (el código es público).
  verification: { google: "MPidl1BXNl8enPu4Z00qmmkx9ANC0uXKH6yxF19HfOU" },
};
export const viewport: Viewport = { themeColor: "#12241d" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  const waiting = isModerator(user) ? countWaiting() : null;
  return (
    <html lang="es-MX" className={`${display.variable} ${body.variable}`}>
      <body>
        <a href="#contenido" className="skip">Saltar al contenido</a>
        <header className="site-header">
          <Link href="/" className="brand"><BrandMark />PerfuApp</Link>
          <nav aria-label="Principal">
            {waiting && <Link href="/moderacion">Moderación <span className="count">{waiting.reviews + waiting.videos}</span></Link>}
            <Link href="/perfumes">Explorar</Link>
            <Link href="/casas">Casas</Link>
            <Link href="/dupes">Dupes árabes</Link>
            <Link href="/comparar">Comparar</Link>
            <Link href="/coleccion">Mi colección</Link>
          </nav>
          <SiteSearch />
          {user ? (
            <form action={leave} className="account">
              <Link href="/cuenta" aria-label={`Mi cuenta, ${user.username}`}>{user.username}</Link><button className="link">Salir</button>
            </form>
          ) : (
            <Link href="/entrar" className="account">Entrar</Link>
          )}
        </header>
        <main id="contenido">{children}</main>
        <footer className="site-footer">
          <p>
            PerfuApp es un proyecto experimental sin fines de lucro: no vende perfumes ni tiene relación con las marcas. Las marcas y las
            fotos pertenecen a sus dueños. El porcentaje es una estimación a partir de notas, fuentes públicas y votos.
          </p>
          <p>
            ¿Es tuya una foto y quieres que la quitemos? <Link href="/contacto">Escríbenos</Link>.
          </p>
        </footer>
        <Analytics />
      </body>
    </html>
  );
}

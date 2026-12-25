import type { MetadataRoute } from "next";

export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/coleccion", "/cuenta", "/entrar", "/moderacion", "/recuperar"] },
    sitemap: `${process.env.SITE_URL || "http://localhost:3100"}/sitemap.xml`,
  };
}

"use client";

import { usePathname } from "next/navigation";
import Script from "next/script";

const ID = "G-L3QM4DJ34D";

/**
 * Google Analytics, solo en el sitio publicado.
 * No se carga en /recuperar: su dirección lleva el enlace secreto para cambiar la contraseña.
 */
export function Analytics() {
  if (usePathname() === "/recuperar") return null;
  return (
    <Script id="google-analytics" strategy="afterInteractive">{`
      if (location.hostname === "perfuapp.com.mx") {
        var s = document.createElement("script");
        s.async = true;
        s.src = "https://www.googletagmanager.com/gtag/js?id=${ID}";
        document.head.appendChild(s);
        window.dataLayer = window.dataLayer || [];
        window.gtag = function () { dataLayer.push(arguments); };
        gtag("js", new Date());
        gtag("config", "${ID}");
      }
    `}</Script>
  );
}

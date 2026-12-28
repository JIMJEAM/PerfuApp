import Script from "next/script";

const ID = "G-L3QM4DJ34D";

/**
 * Google Analytics, solo en el sitio publicado.
 *
 * Los enlaces que mandamos por correo llevan una clave secreta (`enlace` para cambiar la contraseña, `confirmar` para
 * el correo). En la pestaña donde se abre uno de esos enlaces, también dentro de `volver`, ya no se mide nada, ni
 * siquiera al recargar y regresar con el botón de atrás. De la página anterior se manda solo la ruta, sin lo que va
 * después de «?».
 */
export function Analytics() {
  return (
    <Script id="google-analytics" strategy="afterInteractive">{`
      if (/(enlace|confirmar)(=|%3D)/i.test(location.search)) sessionStorage.setItem("sin-medir", "1");
      if (location.hostname === "perfuapp.com.mx" && !sessionStorage.getItem("sin-medir")) {
        var s = document.createElement("script");
        s.async = true;
        s.src = "https://www.googletagmanager.com/gtag/js?id=${ID}";
        document.head.appendChild(s);
        window.dataLayer = window.dataLayer || [];
        window.gtag = function () { dataLayer.push(arguments); };
        gtag("js", new Date());
        gtag("config", "${ID}", { page_referrer: document.referrer.split("?")[0] });
      }
    `}</Script>
  );
}

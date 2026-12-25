import type { NextConfig } from "next";

const headers = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Permissions-Policy", value: "geolocation=(), microphone=()" },
  // Solo se permiten iframes de los reproductores de video que usa la app.
  {
    key: "Content-Security-Policy",
    value: "frame-src https://www.youtube-nocookie.com https://www.tiktok.com https://www.instagram.com https://www.facebook.com; frame-ancestors 'self'; object-src 'none'; base-uri 'self'",
  },
];

/** Archivos que estos programas abren al funcionar y que Next.js no ve al leer el código. */
const native = [
  "@img/**",
  `onnxruntime-node/bin/napi-v6/${process.platform}/${process.arch}/**`,
  "{tesseract.js,bmp-js,is-url,node-fetch,whatwg-url,tr46,webidl-conversions,regenerator-runtime,wasm-feature-detect,zlibjs}/**",
  "tesseract.js-core/{package.json,tesseract-core*.js,tesseract-core*.wasm}",
  "@tesseract.js-data/eng/4.0.0_best_int/**",
].map((files) => `node_modules/${files}`);

const config: NextConfig = {
  poweredByHeader: false,
  // Sin las pruebas: un servidor que no instala las dependencias de desarrollo no tiene con qué revisarlas.
  typescript: { tsconfigPath: "tsconfig.build.json" },
  // Hostinger lo activa por su cuenta; aquí sirve para probar lo mismo que se publica.
  ...(process.env.NEXT_OUTPUT === "standalone" && { output: "standalone" as const }),
  // Para saber qué versión es más nueva cuando dos comparten la base: ver src/server/startup.ts.
  env: { BUILT_AT: String(Date.now()) },
  // Traen programas propios (.node, .wasm) que no se pueden empaquetar.
  serverExternalPackages: ["onnxruntime-node", "sharp", "tesseract.js"],
  outputFileTracingIncludes: { "/api/vision/identify": native },
  headers: async () => [{ source: "/:path*", headers }],
  // Una sola dirección: la sesión no pasa de una a otra, y quien entró en www parecería haber salido.
  redirects: async () => [
    { source: "/:path*", has: [{ type: "host", value: "www\\.(?<site>.+)" }], destination: "https://:site/:path*", permanent: true },
  ],
};

export default config;

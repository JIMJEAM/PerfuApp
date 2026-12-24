import { fileURLToPath } from "node:url";

export default {
  // Las rutas de la app importan con «@/»: aquí significa lo mismo que en tsconfig.json.
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  // Varias cargan el catálogo entero, y el servidor de GitHub es más lento que una computadora.
  test: { testTimeout: 30_000 },
};

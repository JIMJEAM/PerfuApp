import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { databasePath } from "../src/server/db.ts";

const env = (extra: Record<string, string> = {}) => ({ NODE_ENV: "production" as const, ...extra });

describe("dónde vive la base de datos", () => {
  it("en Hostinger, fuera de la carpeta que cada despliegue estrena", () => {
    const site = "/home/u1/domains/perfu.app";
    expect(databasePath(env(), `${site}/hbuilds/versions/abc/nodejs`)).toBe(resolve(`${site}/perfuapp-datos/perfuapp.db`));
    expect(databasePath(env(), `${site}/hbuilds/versions/def/nodejs`)).toBe(resolve(`${site}/perfuapp-datos/perfuapp.db`));
  });

  it("en cualquier otro sitio, en var, salvo que se indique", () => {
    expect(databasePath(env(), "/srv/perfuapp")).toBe(resolve("/srv/perfuapp/var/perfuapp.db"));
    expect(databasePath(env({ PERFUAPP_DB: "" }), "/srv/perfuapp")).toBe(resolve("/srv/perfuapp/var/perfuapp.db"));
    expect(databasePath(env({ PERFUAPP_DB: "/datos/a.db" }), "/srv/perfuapp")).toBe(resolve("/datos/a.db"));
  });
});

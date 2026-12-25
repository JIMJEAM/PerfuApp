import { beforeEach, expect, it, vi } from "vitest";
import { onlyModerators } from "../src/app/session.ts";
import { createSession, registerUser } from "../src/server/auth.ts";
import { openDatabase } from "../src/server/db.ts";

let token: string | undefined;
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => token && { value: token } }) }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => { throw new Error(`ir a ${to}`); },
  notFound: () => { throw new Error("no existe"); },
}));

beforeEach(() => {
  (globalThis as { __perfuappDb?: unknown }).__perfuappDb = openDatabase(":memory:");
  token = undefined;
  return () => vi.unstubAllEnvs();
});

it("a las páginas de moderación solo entra quien modera", async () => {
  const visit = () => onlyModerators("/moderacion/perfumes").then(() => "entra", (error: Error) => error.message);
  expect(await visit()).toBe("ir a /entrar?volver=%2Fmoderacion%2Fperfumes");
  const enter = async (username: string) => void (token = createSession((await registerUser(username, "clave-de-prueba"))!.id));
  await enter("ana");
  expect(await visit()).toBe("no existe");
  await enter("jefa");
  vi.stubEnv("MODERATORS", "jefa");
  expect(await visit()).toBe("entra");
  vi.stubEnv("MODERATORS", "otra");
  expect(await visit()).toBe("no existe");
});

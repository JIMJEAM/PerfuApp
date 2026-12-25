import type { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { choosePassword, confirmAccountEmail, enter, recover, saveEmail } from "../src/app/actions.ts";
import {
  accountEmail, checkCredentials, createSession, emailToConfirm, recoveryLinks, registerUser, requestEmail, type SessionUser, userForToken,
  userToRecover,
} from "../src/server/auth.ts";
import { openDatabase } from "../src/server/db.ts";

let db: DatabaseSync;
/** Quien hace la petición: su dirección, su sesión y las cookies que recibe. */
let ip = 0;
/** Otro correo en cada prueba: el límite por destinatario dura más que una. */
let ana = "";
let visitor: SessionUser | null = null;
let cookie: string | undefined;
let mails: { to: string; subject: string; text: string }[] = [];
let refusal: Error | null = null;
/** Lo que queda para después de responder. */
let later: (() => unknown)[] = [];

vi.mock("nodemailer", () => ({
  createTransport: () => ({
    sendMail: async (mail: (typeof mails)[number]) => {
      if (refusal) throw refusal;
      mails.push(mail);
      return { rejected: [] };
    },
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ set: (_name: string, value: string) => void (cookie = value) }),
  headers: async () => new Headers({ "x-forwarded-for": `198.51.100.${ip}` }),
}));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`ir a ${to}`); } }));
vi.mock("next/server", () => ({ after: (run: () => unknown) => void later.push(run) }));
vi.mock("../src/app/session.ts", () => ({ currentUser: async () => visitor }));

const [OLD, NEW] = ["clave-de-prueba", "otra-clave-nueva"];
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.append(name, value);
  return data;
};
const goes = (action: Promise<unknown>) => action.then(() => "se queda", (error: Error) => error.message);
const finish = async () => { for (const run of later.splice(0)) await run(); };
const token = (kind: "confirmar" | "enlace", text = mails.at(-1)!.text) => new RegExp(`${kind}=([\\w-]+)`).exec(text)![1]!;
const ask = async (email: string) => {
  const answer = await recover({}, form({ email }));
  await finish();
  return answer;
};
/** Una cuenta con su correo ya confirmado. */
const account = async (username: string, email: string) => {
  const user = (await registerUser(username, OLD))!;
  visitor = user;
  await goes(confirmAccountEmail(requestEmail(user.id, email)));
  visitor = null;
  return user;
};

beforeEach(() => {
  db = openDatabase(":memory:");
  (globalThis as { __perfuappDb?: unknown }).__perfuappDb = db;
  [visitor, cookie, mails, refusal, later] = [null, undefined, [], null, []];
  ip += 1;
  ana = `ana${ip}@example.com`;
  vi.stubEnv("SMTP_PASSWORD", "x");
  vi.stubEnv("SITE_URL", "https://perfuapp.example");
  return () => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  };
});

describe("recuperar la contraseña", () => {
  it("el enlace cambia la contraseña, cierra las otras sesiones y entra", async () => {
    const user = await account("ana", ana);
    const stolen = createSession(user.id);
    expect((await ask(` ${ana.toUpperCase()} `)).ok).toMatch(/te llegará un enlace/);
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ to: ana, subject: "Recupera tu contraseña de PerfuApp" });
    expect(mails[0]!.text).toContain("Usuario: ana\nhttps://perfuapp.example/recuperar?enlace=");
    expect(userToRecover(token("enlace"))).toBe("ana");

    expect(await goes(choosePassword(token("enlace"), {}, form({ password: NEW })))).toBe("ir a /coleccion");
    expect(await checkCredentials("ana", NEW)).toEqual(user);
    expect(await checkCredentials("ana", OLD)).toBeNull();
    expect(userForToken(stolen)).toBeNull();
    expect(userForToken(cookie)).toEqual(user);
  });

  it("vale una sola vez y una hora", async () => {
    await account("ana", ana);
    await ask(ana);
    const used = token("enlace");
    // Una contraseña corta no gasta el enlace.
    expect((await choosePassword(used, {}, form({ password: "corta" }))).error).toMatch(/8 caracteres/);
    await goes(choosePassword(used, {}, form({ password: NEW })));
    expect(await goes(choosePassword(used, {}, form({ password: "una-tercera" })))).toBe("ir a /recuperar?enlace=usado");
    expect(await checkCredentials("ana", NEW)).not.toBeNull();

    await ask(ana);
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 3_600_001);
    expect(userToRecover(token("enlace"))).toBeNull();
    expect(await goes(choosePassword(token("enlace"), {}, form({ password: "una-tercera" })))).toBe("ir a /recuperar?enlace=usado");
    expect(await goes(choosePassword({} as string, {}, form({ password: "una-tercera" })))).toBe("ir a /recuperar?enlace=usado");
  });

  it("dos usos a la vez: solo uno cambia la contraseña", async () => {
    await account("ana", ana);
    await ask(ana);
    const both = [NEW, "una-tercera"].map((password) => goes(choosePassword(token("enlace"), {}, form({ password }))));
    expect((await Promise.all(both)).sort()).toEqual(["ir a /coleccion", "ir a /recuperar?enlace=usado"]);
  });

  it("la respuesta no dice si el correo tiene cuenta", async () => {
    await account("ana", ana);
    const known = await recover({}, form({ email: ana }));
    // Nada se busca ni se envía antes de responder.
    expect(mails).toEqual([]);
    await finish();
    expect(await ask("nadie@example.com")).toEqual(known);
    expect(mails.map((mail) => mail.to)).toEqual([ana]);
  });

  it("un correo sin confirmar no recupera la cuenta", async () => {
    const user = (await registerUser("ana", OLD))!;
    requestEmail(user.id, "errata@example.com");
    await ask("errata@example.com");
    expect(mails).toEqual([]);
  });

  it("si varias cuentas usan el mismo correo, llega un enlace para cada una", async () => {
    await account("ana", ana);
    const second = await account("ana2", ana);
    await ask(ana);
    expect(mails).toHaveLength(1);
    const links = mails[0]!.text.split("Usuario: ").slice(1).map((part) => userToRecover(token("enlace", part)));
    expect(links).toEqual(["ana", "ana2"]);
    await goes(choosePassword(token("enlace", mails[0]!.text.split("ana2")[1]), {}, form({ password: NEW })));
    expect(await checkCredentials("ana2", NEW)).toEqual(second);
    expect(await checkCredentials("ana", OLD)).not.toBeNull();
  });

  it("si el envío falla, el registro lo dice sin copiar el correo", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await account("ana", ana);
    refusal = new Error(`550 5.1.1 ${ana} unknown`);
    expect((await ask(ana)).ok).toBeDefined();
    expect(log.mock.calls).toEqual([["[correo] no se pudo enviar:", "Error: 550 5.1.1 … unknown"]]);
  });

  it("quien entraba con la contraseña anterior mientras se cambiaba se queda fuera", async () => {
    await account("ana", ana);
    const link = recoveryLinks(ana)[0]!.token;
    const entering = checkCredentials("ana", OLD);
    db.prepare("UPDATE users SET password_hash = 'otra' WHERE username = 'ana'").run();
    expect(await entering).toBeNull();
    expect(userToRecover(link)).toBe("ana");
  });

  it("los enlaces no se guardan en claro", async () => {
    await account("ana", ana);
    const secret = recoveryLinks(ana)[0]!.token;
    expect(JSON.stringify(db.prepare("SELECT * FROM email_links").all())).not.toContain(secret);
  });
});

describe("el correo de la cuenta", () => {
  it("al crear la cuenta se envía el enlace para confirmarlo", async () => {
    const create = (fields: object) => goes(enter({}, form({ mode: "crear", password: OLD, volver: "/dupes", ...fields })));
    expect(await create({ username: "ana", email: ana })).toBe("ir a /cuenta?volver=%2Fdupes");
    await finish();
    expect(mails[0]).toMatchObject({ to: ana, subject: "Confirma tu correo en PerfuApp" });
    const user = userForToken(cookie)!;
    expect(accountEmail(user.id)).toEqual({ confirmed: null, waiting: ana });
    visitor = user;
    expect(await goes(confirmAccountEmail(token("confirmar")))).toBe("ir a /cuenta");
    expect(accountEmail(user.id)).toEqual({ confirmed: ana, waiting: null });

    expect(await create({ username: "sin-correo", email: "" })).toBe("ir a /dupes");
    expect((await enter({}, form({ mode: "crear", username: "beto", password: OLD, email: "beto@" }))).error).toMatch(/Revisa tu correo/);
    expect(await checkCredentials("beto", OLD)).toBeNull();
  });

  it("solo lo confirma la cuenta que lo pidió", async () => {
    const [user, beto] = [(await registerUser("ana", OLD))!, (await registerUser("beto", OLD))!];
    const link = requestEmail(user.id, "errata@example.com");
    expect((await confirmAccountEmail(link)).error).toMatch(/Entra a tu cuenta/);
    visitor = beto;
    expect(await goes(confirmAccountEmail(link))).toBe("ir a /cuenta?confirmar=usado");
    expect(emailToConfirm(beto.id, link)).toBeNull();
    expect(accountEmail(user.id).confirmed).toBeNull();
    expect(accountEmail(beto.id).confirmed).toBeNull();
  });

  it("un enlace no sirve para lo que no es", async () => {
    const user = await account("ana", ana);
    const [recovery] = recoveryLinks(ana);
    expect(emailToConfirm(user.id, recovery!.token)).toBeNull();
    expect(userToRecover(requestEmail(user.id, "otro@example.com"))).toBeNull();
  });

  it("cambiarlo o quitarlo pide la contraseña y anula los enlaces enviados al anterior", async () => {
    const user = await account("ana", "vieja@example.com");
    const old = recoveryLinks("vieja@example.com")[0]!.token;
    visitor = user;
    expect((await saveEmail({}, form({ email: "nueva@example.com", password: "no-es-esta" }))).error).toBe("Esa no es tu contraseña.");
    expect(mails).toEqual([]);
    expect((await saveEmail({}, form({ email: "nueva@example.com", password: OLD }))).ok).toMatch(/Enlace enviado/);
    // Hasta confirmar el nuevo sigue valiendo el de antes.
    expect(accountEmail(user.id)).toEqual({ confirmed: "vieja@example.com", waiting: "nueva@example.com" });
    expect(userToRecover(old)).toBe("ana");
    await goes(confirmAccountEmail(token("confirmar")));
    expect(accountEmail(user.id)).toEqual({ confirmed: "nueva@example.com", waiting: null });
    expect(userToRecover(old)).toBeNull();

    expect((await saveEmail({}, form({ email: "", password: OLD }))).ok).toMatch(/ya no tiene correo/);
    expect(accountEmail(user.id)).toEqual({ confirmed: null, waiting: null });
    // Cada correo que deja de usarse recibe un aviso; confirmar el primero no avisa a nadie.
    await finish();
    const warned = mails.filter((mail) => mail.subject === "Tu cuenta de PerfuApp ya no usa este correo");
    expect(warned.map((mail) => mail.to)).toEqual(["vieja@example.com", "nueva@example.com"]);
    expect(warned[0]!.text).toContain("La cuenta «ana»");
    visitor = null;
    expect((await saveEmail({}, form({ email: "", password: OLD }))).error).toMatch(/Entra a tu cuenta/);
  });
});

it("si el enlace para confirmar no sale, la cuenta no dice que está en camino", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  refusal = new Error("550");
  await goes(enter({}, form({ mode: "crear", username: "ana", password: OLD, email: ana })));
  visitor = userForToken(cookie)!;
  expect(accountEmail(visitor.id).waiting).toBe(ana);
  await finish();
  expect(accountEmail(visitor.id).waiting).toBeNull();
  expect((await saveEmail({}, form({ email: ana, password: OLD }))).error).toMatch(/No se pudo enviar/);
  expect(accountEmail(visitor.id).waiting).toBeNull();
});

it("sin la contraseña del buzón se crea la cuenta y se puede quitar el correo", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("SMTP_PASSWORD", "");
  expect(await goes(enter({}, form({ mode: "crear", username: "ana", password: OLD, email: ana })))).toBe("ir a /coleccion");
  visitor = await account("beto", ana);
  expect((await saveEmail({}, form({ email: "", password: OLD }))).ok).toMatch(/ya no tiene correo/);
  expect(accountEmail(visitor.id).confirmed).toBeNull();
});

describe("límites", () => {
  it("pedir confirmar un correo ajeno no impide a su dueño recuperar su cuenta", async () => {
    await account("ana", ana);
    visitor = (await registerUser("otro", OLD))!;
    for (let i = 0; i < 3; i++) expect((await saveEmail({}, form({ email: ana, password: OLD }))).ok).toBeDefined();
    expect((await saveEmail({}, form({ email: ana, password: OLD }))).error).toMatch(/Prueba mañana/);
    ip += 1;
    mails = [];
    expect((await ask(ana)).ok).toBeDefined();
    expect(mails).toHaveLength(1);
  });

  it("cinco correos por hora y conexión, tres por destinatario", async () => {
    for (let i = 0; i < 5; i++) expect((await ask(`p${i}@example.com`)).ok).toBeDefined();
    expect((await ask("p5@example.com")).error).toMatch(/Demasiados intentos/);
    for (let i = 0; i < 3; i++) {
      ip += 1;
      expect((await ask("misma@example.com")).ok).toBeDefined();
    }
    ip += 1;
    expect((await ask("misma@example.com")).error).toMatch(/Demasiados intentos/);
  });

  it("diez correos al día por conexión", async () => {
    const start = Date.now();
    const clock = vi.spyOn(Date, "now");
    const answers: boolean[] = [];
    for (let i = 0; i < 11; i++) {
      clock.mockReturnValue(start + Math.floor(i / 5) * 3_600_001);
      answers.push((await ask(`dia${i}@example.com`)).ok !== undefined);
    }
    expect(answers).toEqual([...Array(10).fill(true), false]);
  });

  // La última: agota el tope del día.
  it("tope diario: cuentan los que se envían, no los que preguntan por correos sin cuenta", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    // Mañana, para no contar lo que enviaron las pruebas de arriba.
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 86_400_001);
    for (let i = 0; i < 60; i++) {
      ip = 100 + i;
      expect((await ask(`nadie${i}@example.com`)).ok).toBeDefined();
    }
    for (let i = 0; i < 45; i++) db.prepare("INSERT INTO users (username, password_hash, created_at, email) VALUES (?, 'x', 0, ?)").run(`u${i}`, `u${i}@example.com`);
    let refused = 0;
    for (let i = 0; i < 45; i++) {
      ip = 160 + i;
      if ((await ask(`u${i}@example.com`)).error) refused += 1;
    }
    expect([mails.length, refused]).toEqual([20, 25]);
    expect(String(log.mock.calls)).toMatch(/20 enlaces para recuperar hoy/);
  });
});

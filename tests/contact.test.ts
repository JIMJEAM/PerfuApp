import { beforeEach, expect, it, vi } from "vitest";
import { contact } from "../src/app/actions.ts";
import { mailServer } from "../src/server/mail.ts";
import { checkMail } from "../src/server/startup.ts";

interface Sent {
  envelope: { from: string; to: string[] };
  raw: string;
}
let sent: Sent[] = [];
let opened: unknown[] = [];
/** Lo que responde el servidor de correo, si no acepta el mensaje. */
let refusal: Error | null = null;
let rejected: string[] = [];
/** La librería arma el correo de verdad; solo se cambia la salida a la red. */
vi.mock("nodemailer", async (load) => {
  const { createTransport } = await load<typeof import("nodemailer")>();
  return {
    createTransport: (server: unknown) => {
      opened.push(server);
      return {
        sendMail: async (mail: object) => {
          if (refusal) throw refusal;
          const { envelope, message } = await createTransport({ streamTransport: true, buffer: true }).sendMail(mail);
          sent.push({ envelope: envelope as Sent["envelope"], raw: String(message) });
          return { rejected };
        },
      };
    },
  };
});

let ip = 0;
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: async () => new Headers({ "x-forwarded-for": `203.0.113.${ip}` }) }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("../src/app/session.ts", () => ({ currentUser: vi.fn() }));

const MESSAGE = { name: "Ana Núñez", email: "ana@example.com", text: "Esa foto es mía.\r\n¿La quitan?" };
const send = (changes: Record<string, string> = {}) => {
  const form = new FormData();
  for (const [name, value] of Object.entries({ ...MESSAGE, ...changes })) form.append(name, value);
  return contact({}, form);
};
const header = (name: string) => new RegExp(`^${name}: (.*(?:\\r?\\n[ \\t].*)*)`, "im").exec(sent[0]!.raw.split(/\r?\n\r?\n/)[0]!)?.[1];

beforeEach(() => {
  [sent, opened, refusal, rejected] = [[], [], null, []];
  ip += 1;
  vi.stubEnv("SMTP_PASSWORD", "clave-de-prueba");
  vi.stubEnv("CONTACT_COPY", "copia@example.net");
  return () => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  };
});

it("el mensaje llega al buzón y a la copia, y se responde a quien escribió", async () => {
  expect(await send()).toEqual({ ok: "Mensaje enviado. Te responderemos por correo." });
  expect(sent).toHaveLength(1);
  expect(sent[0]!.envelope).toEqual({ from: "contacto@perfuapp.com.mx", to: ["contacto@perfuapp.com.mx", "copia@example.net"] });
  expect(header("Reply-To")).toContain("<ana@example.com>");
  expect(sent[0]!.raw).toContain("ana@example.com");
});

it("la dirección de la copia no aparece en el correo", async () => {
  await send();
  expect(sent[0]!.raw).not.toContain("copia@example.net");
});

it("sin CONTACT_COPY solo llega al buzón", async () => {
  vi.stubEnv("CONTACT_COPY", "");
  await send();
  expect(sent[0]!.envelope.to).toEqual(["contacto@perfuapp.com.mx"]);
});

it("nadie puede añadir destinatarios desde el formulario", async () => {
  await send({ name: "Ana\r\nBcc: otra@example.org" });
  expect(sent[0]!.envelope.to).toEqual(["contacto@perfuapp.com.mx", "copia@example.net"]);
  expect(header("Bcc")).toBeUndefined();
  sent = [];
  expect((await send({ email: "ana@example.com, otra@example.org" })).error).toMatch(/Revisa tu correo/);
  expect(sent).toEqual([]);
});

it("dice qué falta y no envía nada a medias", async () => {
  expect((await send({ name: "  " })).error).toBe("Escribe tu nombre.");
  expect((await send({ email: "ana" })).error).toMatch(/Revisa tu correo/);
  expect((await send({ text: " \r\n " })).error).toBe("Escribe tu mensaje.");
  expect((await send({ text: "a".repeat(4001) })).error).toMatch(/4000/);
  // Cada salto de línea cuenta como uno.
  expect((await send({ text: `${"a".repeat(3998)}\r\nb` })).ok).toBeDefined();
  expect(sent).toHaveLength(1);
});

it("lo que llena la casilla oculta no se envía", async () => {
  expect((await send({ extra: "x" })).error).toMatch(/contacto@perfuapp\.com\.mx/);
  expect(sent).toEqual([]);
});

it("cinco mensajes por hora y conexión; equivocarse no cuenta", async () => {
  await send({ name: "" });
  for (let i = 0; i < 5; i++) expect((await send()).ok).toBeDefined();
  expect((await send()).error).toMatch(/Demasiados intentos/);
  ip += 1;
  expect((await send()).ok).toBeDefined();
});

it("si el servidor lo rechaza, da el correo y apunta el motivo sin copiar el mensaje", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  refusal = new Error("Can't send mail - all recipients were rejected: 554 5.7.1 <copia@example.net>: rejected, copia@example.net");
  expect((await send()).error).toBe("No se pudo enviar. Escríbenos a contacto@perfuapp.com.mx.");
  expect(log.mock.calls).toEqual([["[contacto] no se pudo enviar:", "Error: Can't send mail - all recipients were rejected: 554 5.7.1 <…>: rejected, …"]]);
});

it("si solo falla la copia, el mensaje cuenta como enviado y queda apuntado", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  rejected = ["copia@example.net"];
  expect((await send()).ok).toBeDefined();
  expect(String(log.mock.calls)).toMatch(/CONTACT_COPY/);
  expect(String(log.mock.calls)).not.toContain("copia@example.net");
});

it("si el buzón lo rechaza y solo llega la copia, el registro lo dice", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  rejected = ["contacto@perfuapp.com.mx"];
  expect((await send()).ok).toBeDefined();
  expect(String(log.mock.calls)).toMatch(/contacto@perfuapp\.com\.mx lo rechazó/);
  expect(String(log.mock.calls)).not.toMatch(/CONTACT_COPY/);
});

it("sin contraseña no intenta enviar y lo dice al arrancar", async () => {
  const [error, warn] = [vi.spyOn(console, "error").mockImplementation(() => {}), vi.spyOn(console, "warn").mockImplementation(() => {})];
  checkMail();
  expect(warn).not.toHaveBeenCalled();
  vi.stubEnv("SMTP_PASSWORD", "");
  expect((await send()).error).toMatch(/No se pudo enviar/);
  expect(opened).toEqual([]);
  expect(error).toHaveBeenCalledOnce();
  checkMail();
  expect(String(warn.mock.calls)).toMatch(/SMTP_PASSWORD/);
});

it("la conexión va siempre cifrada", () => {
  const server = (env: Record<string, string>) => mailServer({ NODE_ENV: "test", SMTP_PASSWORD: "x", ...env });
  expect(server({})).toMatchObject({ host: "smtp.hostinger.com", port: 465, secure: true, auth: { user: "contacto@perfuapp.com.mx", pass: "x" } });
  expect(server({ SMTP_HOST: "smtp.example", SMTP_PORT: "587", SMTP_USER: "otro@example.com" }))
    .toMatchObject({ host: "smtp.example", port: 587, secure: false, requireTLS: true, auth: { user: "otro@example.com" } });
});

// El último: agota el tope de todos.
it("tope de 20 mensajes al día entre todos", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  // Mañana, para no contar lo que enviaron las pruebas de arriba.
  vi.spyOn(Date, "now").mockReturnValue(Date.now() + 86_400_001);
  let ok = 0;
  for (let i = 0; i < 10; i++) {
    ip = 100 + i;
    for (let j = 0; j < 5; j++) if ((await send()).ok) ok += 1;
  }
  expect(ok).toBe(20);
  ip += 1;
  log.mockClear();
  expect((await send()).error).toMatch(/Escríbenos a contacto@perfuapp\.com\.mx/);
  expect(String(log.mock.calls)).toMatch(/20 mensajes hoy/);
});

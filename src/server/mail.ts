import { createTransport, type SendMailOptions } from "nodemailer";
import { CONTACT_EMAIL } from "../core/contact.ts";

export interface ContactMessage {
  name: string;
  email: string;
  text: string;
}

/** Cómo entrar al buzón desde el que sale el correo. Null si falta la contraseña. */
export function mailServer(env: NodeJS.ProcessEnv = process.env) {
  if (!env.SMTP_PASSWORD) return null;
  const port = Number(env.SMTP_PORT) || 465;
  return {
    host: env.SMTP_HOST || "smtp.hostinger.com",
    port,
    // Siempre cifrado: desde el saludo en el 465, y con STARTTLS en los demás.
    secure: port === 465,
    requireTLS: true,
    auth: { user: env.SMTP_USER || CONTACT_EMAIL, pass: env.SMTP_PASSWORD },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    // También cubre lo que tarda el servidor en revisar el mensaje antes de aceptarlo.
    socketTimeout: 30_000,
  };
}

async function send(mail: SendMailOptions, env: NodeJS.ProcessEnv) {
  const server = mailServer(env);
  if (!server) throw new Error("falta SMTP_PASSWORD");
  return createTransport(server).sendMail({ from: { name: "PerfuApp", address: server.auth.user }, ...mail });
}

/** El motivo para el registro, sin direcciones: el servidor suele repetirlas en su respuesta. */
export const mailError = (error: unknown) => String(error).replace(/[^\s<>]+@[^\s<>]+/g, "…");

/**
 * Entrega el mensaje en el buzón de contacto. Sale de ese mismo buzón, porque el servidor no deja enviar en nombre de
 * otros; al responder, la respuesta va a quien escribió.
 */
export async function sendContact(message: ContactMessage, env: NodeJS.ProcessEnv = process.env): Promise<void> {
  const { rejected } = await send({
    to: CONTACT_EMAIL,
    // La copia va solo en el sobre: dentro del correo, «responder a todos» le enseñaría esa dirección a quien escribió.
    envelope: { from: env.SMTP_USER || CONTACT_EMAIL, to: [CONTACT_EMAIL, ...(env.CONTACT_COPY ? [env.CONTACT_COPY] : [])] },
    replyTo: { name: message.name, address: message.email },
    subject: `Mensaje de ${message.name}`,
    text: `${message.text}\n\n${message.name}, ${message.email}\nEnviado desde el formulario de contacto de PerfuApp.`,
  }, env);
  if (rejected.length > 0) {
    const reason = rejected.includes(CONTACT_EMAIL) ? `${CONTACT_EMAIL} lo rechazó; solo llegó la copia` : "llegó al buzón, pero no a la copia. Revisa CONTACT_COPY";
    console.error(`[contacto] ${reason}.`);
  }
}

/** La dirección del sitio sale de la configuración, nunca de la petición: ahí la podría cambiar quien pide el enlace. */
const link = (path: string, env: NodeJS.ProcessEnv) => new URL(path, env.SITE_URL || "http://localhost:3100").href;

export async function sendConfirmation(email: string, token: string, env: NodeJS.ProcessEnv = process.env): Promise<void> {
  await send({
    to: email,
    subject: "Confirma tu correo en PerfuApp",
    text: `Abre este enlace para confirmar tu correo. Vale un día:

${link(`/cuenta?confirmar=${token}`, env)}

Lo usaremos solo si olvidas tu contraseña. Si no tienes cuenta en PerfuApp, ignora este mensaje.`,
  }, env);
}

/** Al correo que la cuenta deja de usar: si el cambio lo hizo otra persona, su dueño se entera. */
export async function sendEmailChanged(email: string, username: string, env: NodeJS.ProcessEnv = process.env): Promise<void> {
  await send({
    to: email,
    subject: "Tu cuenta de PerfuApp ya no usa este correo",
    text: `La cuenta «${username}» ya no usa este correo para recuperar la contraseña.

Si lo cambiaste tú, no hagas nada. Si no fuiste tú, responde a este mensaje.`,
  }, env);
}

export async function sendRecovery(
  email: string, accounts: { username: string; token: string }[], env: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  const links = accounts.map(({ username, token }) => `Usuario: ${username}\n${link(`/recuperar?enlace=${token}`, env)}`);
  await send({
    to: email,
    subject: "Recupera tu contraseña de PerfuApp",
    text: `Abre este enlace para elegir una contraseña nueva. Vale una hora y una sola vez:

${links.join("\n\n")}

Si no lo pediste, no hagas nada: tu contraseña sigue igual.`,
  }, env);
}

import { createTransport } from "nodemailer";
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

/**
 * Entrega el mensaje en el buzón de contacto. Sale de ese mismo buzón, porque el servidor no deja enviar en nombre de
 * otros; al responder, la respuesta va a quien escribió.
 */
export async function sendContact(message: ContactMessage, env: NodeJS.ProcessEnv = process.env): Promise<void> {
  const server = mailServer(env);
  if (!server) throw new Error("falta SMTP_PASSWORD");
  const { rejected } = await createTransport(server).sendMail({
    from: { name: "PerfuApp", address: server.auth.user },
    to: CONTACT_EMAIL,
    // La copia va solo en el sobre: dentro del correo, «responder a todos» le enseñaría esa dirección a quien escribió.
    envelope: { from: server.auth.user, to: [CONTACT_EMAIL, ...(env.CONTACT_COPY ? [env.CONTACT_COPY] : [])] },
    replyTo: { name: message.name, address: message.email },
    subject: `Mensaje de ${message.name}`,
    text: `${message.text}\n\n${message.name}, ${message.email}\nEnviado desde el formulario de contacto de PerfuApp.`,
  });
  if (rejected.length > 0) {
    const reason = rejected.includes(CONTACT_EMAIL) ? `${CONTACT_EMAIL} lo rechazó; solo llegó la copia` : "llegó al buzón, pero no a la copia. Revisa CONTACT_COPY";
    console.error(`[contacto] ${reason}.`);
  }
}

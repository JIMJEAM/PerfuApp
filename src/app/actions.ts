"use server";

import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import {
  accountEmail, cancelLink, checkCredentials, confirmEmail, createSession, destroySession, isModerator, recoveryLinks, registerUser,
  requestEmail, resetPassword, SESSION_COOKIE, SESSION_SECONDS, type SessionUser, setEmail,
} from "../server/auth.ts";
import { CONTACT_EMAIL } from "../core/contact.ts";
import { getPerfume } from "../server/catalog.ts";
import { RATING_KEYS, saveReview, setCollection } from "../server/community.ts";
import { saveDupeVote } from "../server/dupes.ts";
import { mailError, mailServer, sendConfirmation, sendContact, sendEmailChanged, sendRecovery } from "../server/mail.ts";
import * as moderation from "../server/moderation.ts";
import { allow, clientIp, giveBack } from "../server/rate-limit.ts";
import { mentionsPerfume } from "../server/videos/relevance.ts";
import { resolveVideo, type LinkError } from "../server/videos/oembed.ts";
import { safePath } from "./params.ts";
import { currentUser } from "./session.ts";

export interface FormState {
  ok?: string;
  error?: string;
}

const NEEDS_LOGIN: FormState = { error: "Entra a tu cuenta para continuar." };
const NOT_SENT: FormState = { error: `No se pudo enviar. Escríbenos a ${CONTACT_EMAIL}.` };
const TOO_MANY: FormState = { error: `Demasiados intentos. Espera un poco o escríbenos a ${CONTACT_EMAIL}.` };
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** Los formularios envían cada salto de línea como dos caracteres; se cuenta como lo ve quien escribe. */
const longText = z.string().transform((s) => s.replace(/\r\n/g, "\n").trim());

/** En minúsculas, para que valga lo mismo como se escriba. */
const emailText = z.string().trim().toLowerCase().max(254, "Ese correo es demasiado largo.");
const emailSchema = emailText.pipe(z.email("Revisa tu correo: parece que está mal escrito."));
const optionalEmail = emailText.pipe(z.literal("").or(emailSchema));

const credentials = z.object({
  username: z.string().trim()
    .refine((name) => !name.includes("@"), "Aquí va tu nombre de usuario, no tu correo.")
    .regex(/^[\p{L}\p{N}_.-]{3,24}$/u, "El usuario lleva de 3 a 24 letras, números, puntos o guiones, sin espacios."),
  password: z.string().min(8, "La contraseña necesita al menos 8 caracteres.").max(200, "La contraseña es demasiado larga."),
});

export async function enter(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = credentials.safeParse({ username: form.get("username"), password: form.get("password") });
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const { username, password } = parsed.data;
  const ip = clientIp(await headers());
  // El límite por usuario va atado a la IP: si no, cualquiera podría dejar fuera al dueño de la cuenta.
  if (!allow(`login-ip:${ip}`, 20, 10 * MINUTE) || !allow(`login-user:${ip}:${username.toLowerCase()}`, 8, 10 * MINUTE)) {
    return { error: "Demasiados intentos. Espera 10 minutos y vuelve a probar." };
  }
  const creating = form.get("mode") === "crear";
  const email = optionalEmail.safeParse((creating && form.get("email")) || "");
  if (!email.success) return { error: "Revisa tu correo: parece que está mal escrito." };
  const user = creating ? await registerUser(username, password) : await checkCredentials(username, password);
  if (!user) {
    return { error: creating ? "Ese nombre de usuario ya está ocupado." : "El usuario o la contraseña no coinciden." };
  }
  await startSession(user.id);
  const next = safePath(form.get("volver"), "/coleccion");
  if (!email.data || !mailServer()) redirect(next);
  // Si ya no se pueden enviar más, la página de la cuenta dice que falta el correo.
  if (await mayMail("confirmar", email.data)) {
    const token = requestEmail(user.id, email.data);
    after(() => mailConfirmation(email.data, token));
  }
  redirect(`/cuenta?volver=${encodeURIComponent(next)}`);
}

async function startSession(userId: number): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, createSession(userId), {
    httpOnly: true, sameSite: "lax", path: "/", maxAge: SESSION_SECONDS, secure: process.env.NODE_ENV === "production",
  });
}

/**
 * Límites por conexión, por destinatario y entre todos: el buzón de prueba de Hostinger envía 100 correos al día.
 * Cada clase lleva su cuenta: si no, pidiendo confirmar un correo ajeno se dejaría a su dueño sin poder recuperar la suya.
 */
async function mayMail(kind: "confirmar" | "recuperar", email: string): Promise<boolean> {
  const ip = clientIp(await headers());
  if (!allow(`correo-ip:${ip}`, 5, 60 * MINUTE) || !allow(`correo-ip-dia:${ip}`, 10, DAY)) return false;
  if (!allow(`${kind}:${email}`, 3, kind === "recuperar" ? 60 * MINUTE : DAY)) return false;
  if (allow(kind, 20, DAY)) return true;
  console.error(`[correo] no se pudo enviar: ya van 20 enlaces para ${kind} hoy.`);
  return false;
}

const sent = (sending: Promise<void>): Promise<boolean> => sending.then(() => true, (error) => {
  console.error("[correo] no se pudo enviar:", mailError(error));
  return false;
});

async function mailConfirmation(email: string, token: string): Promise<boolean> {
  const ok = await sent(sendConfirmation(email, token));
  if (!ok) cancelLink(token);
  return ok;
}

/** Hace el cambio y avisa al correo que la cuenta tenía confirmado, si deja de usarlo. */
function changeEmail<T>(user: SessionUser, change: () => T): T {
  const before = accountEmail(user.id).confirmed;
  const done = change();
  if (before && accountEmail(user.id).confirmed !== before) after(() => sent(sendEmailChanged(before, user.username)));
  return done;
}

export async function saveEmail(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await currentUser();
  if (!user) return NEEDS_LOGIN;
  const email = optionalEmail.safeParse(form.get("email") ?? "");
  if (!email.success) return { error: "Revisa tu correo: parece que está mal escrito." };
  if (!allow(`cuenta:${user.id}`, 10, 60 * MINUTE)) return TOO_MANY;
  // Quien encuentre la sesión abierta no puede quedarse con la cuenta poniendo su correo.
  if (!(await checkCredentials(user.username, String(form.get("password") ?? "")))) return { error: "Esa no es tu contraseña." };
  if (!email.data) changeEmail(user, () => setEmail(user.id, null));
  else if (!(await mayMail("confirmar", email.data))) {
    return { error: `Ya se enviaron demasiados enlaces. Prueba mañana o escríbenos a ${CONTACT_EMAIL}.` };
  }
  const failed = email.data && !(await mailConfirmation(email.data, requestEmail(user.id, email.data)));
  revalidatePath("/cuenta");
  if (failed) return NOT_SENT;
  return { ok: email.data ? "Enlace enviado. Ábrelo para confirmar tu correo." : "Tu cuenta ya no tiene correo." };
}

export async function confirmAccountEmail(token: string): Promise<FormState> {
  const user = await currentUser();
  if (!user) return NEEDS_LOGIN;
  // Con un enlace que no vale, la página lo explica.
  redirect(changeEmail(user, () => confirmEmail(user.id, token)) ? "/cuenta" : "/cuenta?confirmar=usado");
}

export async function recover(_prev: FormState, form: FormData): Promise<FormState> {
  const email = emailSchema.safeParse(form.get("email") ?? "");
  if (!email.success) return { error: email.error.issues[0]!.message };
  if (!(await mayMail("recuperar", email.data))) return TOO_MANY;
  // Después de responder y con el mismo mensaje siempre: ni el texto ni el tiempo dicen si ese correo tiene cuenta.
  after(async () => {
    const accounts = recoveryLinks(email.data);
    if (accounts.length > 0) await sent(sendRecovery(email.data, accounts));
    else giveBack("recuperar");
  });
  return { ok: "Si ese correo está confirmado en una cuenta, te llegará un enlace en unos minutos. Revisa también el spam." };
}

export async function choosePassword(token: string, _prev: FormState, form: FormData): Promise<FormState> {
  const password = credentials.shape.password.safeParse(form.get("password") ?? "");
  if (!password.success) return { error: password.error.issues[0]!.message };
  const user = await resetPassword(token, password.data);
  // La página dice que ya no vale y ofrece pedir otro.
  if (!user) redirect("/recuperar?enlace=usado");
  await startSession(user.id);
  redirect("/coleccion");
}

export async function leave(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) destroySession(token);
  jar.delete(SESSION_COOKIE);
  redirect("/");
}

const rating = z.coerce.number().int().min(1).max(10);
const reviewSchema = z.object({
  scent: rating, longevity: rating, sillage: rating, value: rating,
  body: longText.pipe(z.string().max(2000, "La reseña admite hasta 2000 caracteres.")),
});

export async function review(slug: string, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await currentUser();
  if (!user) return NEEDS_LOGIN;
  if (!allow(`resena:${user.id}`, 20, 60 * MINUTE)) return { error: "Llegaste al límite de 20 reseñas por hora." };
  const perfume = getPerfume(slug);
  if (!perfume) return { error: "Este perfume ya no existe." };
  const parsed = reviewSchema.safeParse(Object.fromEntries([...RATING_KEYS, "body"].map((k) => [k, form.get(k) ?? ""])));
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const { body, ...ratings } = parsed.data;
  saveReview(user.id, perfume.id, ratings, body, isModerator(user));
  revalidatePath(`/perfumes/${slug}`);
  return { ok: "Reseña guardada." };
}

export async function collect(slug: string, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await currentUser();
  if (!user) return NEEDS_LOGIN;
  const perfume = getPerfume(slug);
  const status = z.enum(["tengo", "quiero", "probe", "quitar"]).safeParse(form.get("status"));
  if (!perfume || !status.success) return { error: "No se pudo guardar. Recarga la página." };
  setCollection(user.id, perfume.id, status.data === "quitar" ? null : status.data);
  revalidatePath(`/perfumes/${slug}`);
  revalidatePath("/coleccion");
  return { ok: status.data === "quitar" ? "Quitado de tu colección." : "Guardado en tu colección." };
}

export async function voteDupe(a: string, b: string, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await currentUser();
  if (!user) return NEEDS_LOGIN;
  const [first, second] = [getPerfume(a), getPerfume(b)];
  const score = z.coerce.number().int().min(0).max(100).safeParse(form.get("score"));
  if (!first || !second || first.isArab === second.isArab || !score.success) {
    return { error: "Solo se vota el parecido entre un original y un perfume árabe." };
  }
  const [original, dupe] = first.isArab ? [second, first] : [first, second];
  saveDupeVote(user.id, original.id, dupe.id, score.data);
  revalidatePath("/comparar");
  return { ok: `Voto guardado: ${score.data} %.` };
}

const SUGGESTION_ERRORS: Record<LinkError, string> = {
  "enlace-invalido":
    "No reconocemos ese video. Si el enlace es corto (vm.tiktok.com, fb.watch), ábrelo y copia la dirección completa.",
  "falta-titulo": "Escribe el título del video, tal como aparece en la red.",
  "no-disponible": "El video es privado, fue borrado o no permite insertarse.",
  "sin-respuesta": "YouTube no responde en este momento. Inténtalo en unos minutos.",
  horizontal: "Ese video es horizontal. Aquí van solo videos cortos verticales.",
};

export async function suggestVideo(slug: string, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await currentUser();
  if (!user) return NEEDS_LOGIN;
  if (!allow(`video:${user.id}`, 10, 60 * MINUTE)) return { error: "Llegaste al límite de 10 videos por hora." };
  const perfume = getPerfume(slug);
  if (!perfume) return { error: "Este perfume ya no existe." };
  const video = await resolveVideo(String(form.get("url") ?? ""), String(form.get("title") ?? ""));
  if ("error" in video) return { error: SUGGESTION_ERRORS[video.error] };
  if (!mentionsPerfume(video.title, perfume)) {
    return { error: `El título del video no menciona ${perfume.name}.` };
  }
  const state = moderation.suggestVideo(perfume.id, user.id, video, isModerator(user));
  revalidatePath(`/perfumes/${slug}`);
  return SUGGESTED[state];
}

const SUGGESTED: Record<moderation.State | "quitado", FormState> = {
  espera: { ok: "Gracias. El video se verá cuando lo revisemos." },
  publicada: { ok: "El video ya está en la ficha." },
  rechazada: { error: "Ese video ya se revisó y no se publicó." },
  quitado: { error: "Ese video se quitó de la app." },
};

const contactSchema = z.object({
  name: z.string().trim().min(1, "Escribe tu nombre.").max(80, "El nombre admite hasta 80 caracteres."),
  email: emailSchema,
  text: longText.pipe(z.string().min(1, "Escribe tu mensaje.").max(4000, "El mensaje admite hasta 4000 caracteres.")),
});

export async function contact(_prev: FormState, form: FormData): Promise<FormState> {
  // Casilla que la gente no ve: la llenan los programas que envían basura.
  if (form.get("extra")) return NOT_SENT;
  const parsed = contactSchema.safeParse({ name: form.get("name"), email: form.get("email"), text: form.get("text") });
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  if (!allow(`contacto:${clientIp(await headers())}`, 5, 60 * MINUTE)) return TOO_MANY;
  // Del mismo buzón salen los correos de las cuentas, y la copia puede contar aparte. Así queda sitio para responder.
  if (!allow("contacto", 20, DAY)) {
    console.error("[contacto] no se pudo enviar: ya van 20 mensajes hoy.");
    return NOT_SENT;
  }
  try {
    await sendContact(parsed.data);
  } catch (error) {
    console.error("[contacto] no se pudo enviar:", mailError(error));
    return NOT_SENT;
  }
  return { ok: "Mensaje enviado. Te responderemos por correo." };
}

const DECIDED: Record<moderation.Verdict | Exclude<moderation.Outcome, "hecho">, FormState> = {
  publicada: { ok: "Publicado" },
  rechazada: { ok: "Rechazado" },
  cambiada: { error: "Su autor lo cambió, o ya lo revisó alguien más, después de que abriste la página. Míralo otra vez." },
  oculta: { error: "Está en la lista HIDDEN de data/videos.ts y no se puede publicar." },
};

async function moderate(form: FormData, decide: (verdict: moderation.Verdict) => moderation.Outcome): Promise<FormState> {
  if (!isModerator(await currentUser())) return { error: "Tu cuenta no modera." };
  const verdict = z.enum(["publicada", "rechazada"]).safeParse(form.get("verdict"));
  if (!verdict.success) return { error: "No se pudo guardar. Recarga la página." };
  const outcome = decide(verdict.data);
  // Si no se pudo, también: la página trae el texto nuevo.
  revalidatePath("/", "layout");
  return DECIDED[outcome === "hecho" ? verdict.data : outcome];
}

export async function moderateReview(read: moderation.ReviewRead, _prev: FormState, form: FormData): Promise<FormState> {
  return moderate(form, (verdict) => moderation.decideReview(read, verdict));
}

export async function moderateVideo(read: moderation.VideoRead, _prev: FormState, form: FormData): Promise<FormState> {
  return moderate(form, (verdict) => moderation.decideVideo(read, verdict));
}

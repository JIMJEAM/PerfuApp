"use server";

import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  checkCredentials, createSession, destroySession, isModerator, registerUser, SESSION_COOKIE, SESSION_SECONDS,
} from "../server/auth.ts";
import { CONTACT_EMAIL } from "../core/contact.ts";
import { getPerfume } from "../server/catalog.ts";
import { RATING_KEYS, saveReview, setCollection } from "../server/community.ts";
import { saveDupeVote } from "../server/dupes.ts";
import { sendContact } from "../server/mail.ts";
import * as moderation from "../server/moderation.ts";
import { allow, clientIp } from "../server/rate-limit.ts";
import { mentionsPerfume } from "../server/videos/relevance.ts";
import { resolveVideo, type LinkError } from "../server/videos/oembed.ts";
import { safePath } from "./params.ts";
import { currentUser } from "./session.ts";

export interface FormState {
  ok?: string;
  error?: string;
}

const NEEDS_LOGIN: FormState = { error: "Entra a tu cuenta para continuar." };
const MINUTE = 60_000;
/** Los formularios envían cada salto de línea como dos caracteres; se cuenta como lo ve quien escribe. */
const longText = z.string().transform((s) => s.replace(/\r\n/g, "\n").trim());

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
  const user = creating ? await registerUser(username, password) : await checkCredentials(username, password);
  if (!user) {
    return { error: creating ? "Ese nombre de usuario ya está ocupado." : "El usuario o la contraseña no coinciden." };
  }
  (await cookies()).set(SESSION_COOKIE, createSession(user.id), {
    httpOnly: true, sameSite: "lax", path: "/", maxAge: SESSION_SECONDS, secure: process.env.NODE_ENV === "production",
  });
  redirect(safePath(form.get("volver"), "/coleccion"));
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
  email: z.string().trim().max(254, "Ese correo es demasiado largo.").pipe(z.email("Revisa tu correo: así no podríamos responderte.")),
  text: longText.pipe(z.string().min(1, "Escribe tu mensaje.").max(4000, "El mensaje admite hasta 4000 caracteres.")),
});
const NOT_SENT: FormState = { error: `No se pudo enviar. Escríbenos a ${CONTACT_EMAIL}.` };

export async function contact(_prev: FormState, form: FormData): Promise<FormState> {
  // Casilla que la gente no ve: la llenan los programas que envían basura.
  if (form.get("extra")) return NOT_SENT;
  const parsed = contactSchema.safeParse({ name: form.get("name"), email: form.get("email"), text: form.get("text") });
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  if (!allow(`contacto:${clientIp(await headers())}`, 5, 60 * MINUTE)) {
    return { error: `Demasiados intentos. Espera un poco o escríbenos a ${CONTACT_EMAIL}.` };
  }
  // El buzón de prueba de Hostinger envía 100 correos al día, y la copia puede contar aparte. Así queda sitio para responder.
  if (!allow("contacto", 40, 24 * 60 * MINUTE)) {
    console.error("[contacto] no se pudo enviar: ya van 40 mensajes hoy.");
    return NOT_SENT;
  }
  try {
    await sendContact(parsed.data);
  } catch (error) {
    // El servidor puede repetir la dirección de la copia en su respuesta.
    console.error("[contacto] no se pudo enviar:", String(error).replace(/<[^>]*>/g, "<…>"));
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

import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { getDb, transaction } from "./db.ts";

const derive = promisify(scrypt) as (password: string, salt: Buffer, length: number) => Promise<Buffer>;
const SESSION_MS = 30 * 86_400_000;
export const SESSION_COOKIE = "perfuapp_sesion";
export const SESSION_SECONDS = SESSION_MS / 1000;

export interface SessionUser {
  id: number;
  username: string;
}

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${(await derive(password, salt, 64)).toString("hex")}`;
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [salt, hash] = stored.split(":").map((part) => Buffer.from(part, "hex")) as [Buffer, Buffer];
  return timingSafeEqual(await derive(password, salt, 64), hash);
}

/** Hash válido de una contraseña imposible: iguala el tiempo de respuesta si el usuario no existe. */
const DUMMY_HASH = `${"0".repeat(32)}:${"0".repeat(128)}`;
/** En la base solo se guarda el resumen: robarla no permite suplantar sesiones. Una acción puede recibir algo que no es texto. */
const hashToken = (token: string) => createHash("sha256").update(String(token)).digest("hex");
const newToken = () => randomBytes(32).toString("base64url");

/** La base solo iguala mayúsculas y minúsculas sin acento: «josé» y «JOSÉ» son dos cuentas. Aquí tiene que valer lo mismo. */
const fold = (name: string) => name.trim().replace(/[A-Z]/g, (letter) => letter.toLowerCase());

/** Las cuentas que moderan, separadas por comas en MODERATORS. */
export const moderators = (env: NodeJS.ProcessEnv = process.env) => (env.MODERATORS ?? "").split(",").map(fold).filter(Boolean);

export const isModerator = (user: Pick<SessionUser, "username"> | null, env?: NodeJS.ProcessEnv) =>
  user !== null && moderators(env).includes(fold(user.username));

/** Nulo si el nombre está ocupado. El de quien modera no se puede crear: otra persona lo tomaría para moderar. */
export async function registerUser(username: string, password: string): Promise<SessionUser | null> {
  const hash = await hashPassword(password);
  // Después de calcularlo: si respondiera antes, el tiempo diría quién modera.
  if (isModerator({ username })) return null;
  const row = getDb()
    .prepare("INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING RETURNING id, username")
    .get(username, hash, Date.now()) as SessionUser | undefined;
  return row ? { ...row } : null;
}

export async function checkCredentials(username: string, password: string): Promise<SessionUser | null> {
  const row = getDb().prepare("SELECT id, username, password_hash FROM users WHERE username = ?").get(username) as
    | (SessionUser & { password_hash: string })
    | undefined;
  const ok = await verifyPassword(password, row?.password_hash ?? DUMMY_HASH);
  if (!ok || !row) return null;
  // Otra vez: pudo cambiarse mientras se comprobaba.
  const current = getDb().prepare("SELECT 1 FROM users WHERE id = ? AND password_hash = ?").get(row.id, row.password_hash);
  return current ? { id: row.id, username: row.username } : null;
}

export function createSession(userId: number): string {
  const token = newToken();
  const db = getDb();
  db.prepare("DELETE FROM sessions WHERE expires_at < ?").run(Date.now());
  db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").run(
    hashToken(token), userId, Date.now() + SESSION_MS,
  );
  return token;
}

export function userForToken(token: string | undefined): SessionUser | null {
  if (!token) return null;
  const row = getDb()
    .prepare("SELECT u.id, u.username FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?")
    .get(hashToken(token), Date.now()) as SessionUser | undefined;
  return row ? { ...row } : null;
}

export function destroySession(token: string): void {
  getDb().prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
}

const HOUR = 3_600_000;
const LINK_MS = { confirmar: 24 * HOUR, recuperar: HOUR };

function createLink(kind: keyof typeof LINK_MS, userId: number, email: string): string {
  const token = newToken();
  const db = getDb();
  db.prepare("DELETE FROM email_links WHERE expires_at < ?").run(Date.now());
  db.prepare("INSERT INTO email_links (token_hash, user_id, kind, email, expires_at) VALUES (?, ?, ?, ?, ?)").run(
    hashToken(token), userId, kind, email, Date.now() + LINK_MS[kind],
  );
  return token;
}

function findLink(kind: keyof typeof LINK_MS, token: string) {
  return getDb()
    .prepare(
      `SELECT u.id, u.username, l.email FROM email_links l JOIN users u ON u.id = l.user_id
       WHERE l.token_hash = ? AND l.kind = ? AND l.expires_at > ?`,
    )
    .get(hashToken(token), kind, Date.now()) as (SessionUser & { email: string }) | undefined;
}

const dropLinks = (userId: number) => getDb().prepare("DELETE FROM email_links WHERE user_id = ?").run(userId);

/** El correo confirmado y el que espera a que abran su enlace. */
export function accountEmail(userId: number): { confirmed: string | null; waiting: string | null } {
  const db = getDb();
  const user = db.prepare("SELECT email FROM users WHERE id = ?").get(userId) as { email: string | null } | undefined;
  const link = db.prepare("SELECT email FROM email_links WHERE user_id = ? AND kind = 'confirmar' AND expires_at > ?")
    .get(userId, Date.now()) as { email: string } | undefined;
  return { confirmed: user?.email ?? null, waiting: link?.email ?? null };
}

/** Devuelve el código del enlace que confirma el correo. Hasta entonces no sirve para recuperar la cuenta. */
export function requestEmail(userId: number, email: string): string {
  getDb().prepare("DELETE FROM email_links WHERE user_id = ? AND kind = 'confirmar'").run(userId);
  return createLink("confirmar", userId, email);
}

/** Si el correo no salió, la cuenta no debe decir que está en camino. */
export const cancelLink = (token: string) => getDb().prepare("DELETE FROM email_links WHERE token_hash = ?").run(hashToken(token));

/** El correo que confirma ese enlace. Solo vale en la cuenta que lo pidió: con una errata, el enlace le llega a otra persona. */
export function emailToConfirm(userId: number, token: string): string | null {
  const link = findLink("confirmar", token);
  return link?.id === userId ? link.email : null;
}

export function confirmEmail(userId: number, token: string): boolean {
  return transaction(getDb(), () => {
    const email = emailToConfirm(userId, token);
    if (email) setEmail(userId, email);
    return email !== null;
  });
}

/** Los enlaces que ya salieron dejan de valer: pudieron ir al correo anterior. */
export function setEmail(userId: number, email: string | null): void {
  transaction(getDb(), () => {
    getDb().prepare("UPDATE users SET email = ? WHERE id = ?").run(email, userId);
    dropLinks(userId);
  });
}

/** Un enlace por cada cuenta que confirmó ese correo. */
export function recoveryLinks(email: string): { username: string; token: string }[] {
  const users = getDb().prepare("SELECT id, username FROM users WHERE email = ? ORDER BY id").all(email) as unknown as SessionUser[];
  return users.map(({ id, username }) => ({ username, token: createLink("recuperar", id, email) }));
}

export const userToRecover = (token: string): string | null => findLink("recuperar", token)?.username ?? null;

/** Cambia la contraseña y cierra las sesiones abiertas: quizá una es de quien la robó. Nulo si el enlace ya no vale. */
export async function resetPassword(token: string, password: string): Promise<SessionUser | null> {
  if (!findLink("recuperar", token)) return null;
  const hash = await hashPassword(password);
  const db = getDb();
  return transaction(db, () => {
    // Otra vez: pudo usarse mientras se calculaba.
    const link = findLink("recuperar", token);
    if (!link) return null;
    db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(hash, link.id);
    db.prepare("DELETE FROM sessions WHERE user_id = ?").run(link.id);
    dropLinks(link.id);
    return { id: link.id, username: link.username };
  });
}

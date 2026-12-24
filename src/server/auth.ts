import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { getDb } from "./db.ts";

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
/** En la base solo se guarda el resumen: robarla no permite suplantar sesiones. */
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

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
  return ok && row ? { id: row.id, username: row.username } : null;
}

export function createSession(userId: number): string {
  const token = randomBytes(32).toString("base64url");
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

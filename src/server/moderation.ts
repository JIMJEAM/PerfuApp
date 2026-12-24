import type { DatabaseSync } from "node:sqlite";
import type { Ratings } from "./community.ts";
import { getDb, transaction } from "./db.ts";
import { isHidden, isLinked, knownTitle } from "./videos/store.ts";
import type { ShortVideo } from "./videos/types.ts";

/** Lo que escribe la gente no se ve hasta que alguien que modera lo publica. */
export type State = "espera" | "publicada" | "rechazada";
export type Verdict = Exclude<State, "espera">;

/**
 * Propone un video para una ficha. Lo que ya se rechazó solo vuelve a la espera si llega con otro título, y nadie cambia
 * el título de lo que propuso otra persona. Lo de quien modera se publica al enviarlo.
 */
export function suggestVideo(perfumeId: number, userId: number, video: ShortVideo, moderator = false): State | "quitado" {
  const db = getDb();
  return transaction(db, () => {
    if (isHidden(db, video)) return "quitado";
    if (isLinked(db, perfumeId, video)) return "publicada";
    const { platform, externalId } = video;
    // Si ya se conoce por otra ficha, vale su título y no el que escriba quien lo propone.
    const proposal = { ...video, title: knownTitle(db, video) ?? video.title };
    const now = Date.now();
    db.prepare(
      `INSERT INTO video_suggestions (perfume_id, user_id, platform, external_id, video, created_at, state, decided_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (perfume_id, platform, external_id) DO UPDATE SET user_id = excluded.user_id, video = excluded.video,
         created_at = excluded.created_at, state = excluded.state, decided_at = excluded.decided_at
         WHERE excluded.state = 'publicada' OR (video ->> 'title' <> excluded.video ->> 'title'
           AND (state = 'rechazada' OR (state = 'espera' AND user_id IS excluded.user_id)))`,
    ).run(
      perfumeId, userId, platform, externalId, JSON.stringify(proposal), now, moderator ? "publicada" : "espera", moderator ? now : null,
    );
    const { state } = db
      .prepare("SELECT state FROM video_suggestions WHERE perfume_id = ? AND platform = ? AND external_id = ?")
      .get(perfumeId, platform, externalId) as { state: State };
    return state;
  });
}

/** Pone a la espera los videos que publicó sin revisar una versión sin moderación (ver `LINKED` en `store.ts`). */
export function queueUnreviewed(db: DatabaseSync): void {
  db.exec(`
    INSERT OR IGNORE INTO video_suggestions (perfume_id, platform, external_id, video, created_at)
      SELECT pv.perfume_id, v.platform, v.external_id, json_object(
        'platform', v.platform, 'externalId', v.external_id, 'url', v.url, 'title', v.title, 'channel', v.channel,
        'thumbnail', v.thumbnail, 'durationS', v.duration_s, 'publishedAt', v.published_at, 'language', v.language
      ), pv.added_at
      FROM perfume_videos pv JOIN videos v ON v.id = pv.video_id WHERE pv.origin = 'comunidad';
    DELETE FROM perfume_videos WHERE origin = 'comunidad';`);
}

/**
 * «cambiada»: su autor la cambió, o alguien más la revisó, después de leerla; hay que leerla otra vez.
 * «oculta»: está en `HIDDEN` y no se puede publicar.
 */
export type Outcome = "hecho" | "cambiada" | "oculta";

/** Lo que se leyó: de cuándo es el texto y cómo estaba. */
interface Read {
  seen: number;
  state: State;
}
export type ReviewRead = Read & { userId: number; perfumeId: number };
export type VideoRead = Read & { id: number };

export function decideReview({ userId, perfumeId, seen, state }: ReviewRead, verdict: Verdict): Outcome {
  const { changes } = getDb()
    .prepare(
      `UPDATE reviews SET state = ?, decided_at = ?
       WHERE user_id = ? AND perfume_id = ? AND created_at = ? AND state = ? AND body <> ''`,
    )
    .run(verdict, Date.now(), userId, perfumeId, seen, state);
  return changes ? "hecho" : "cambiada";
}

export function decideVideo({ id, seen, state }: VideoRead, verdict: Verdict): Outcome {
  const db = getDb();
  return transaction(db, () => {
    const row = db
      .prepare("SELECT video FROM video_suggestions WHERE id = ? AND created_at = ? AND state = ?")
      .get(id, seen, state) as { video: string } | undefined;
    if (!row) return "cambiada";
    if (verdict === "publicada" && isHidden(db, JSON.parse(row.video) as ShortVideo)) return "oculta";
    db.prepare("UPDATE video_suggestions SET state = ?, decided_at = ? WHERE id = ?").run(verdict, Date.now(), id);
    return "hecho";
  });
}

export function countWaiting(): { reviews: number; videos: number } {
  const row = getDb()
    .prepare(
      `SELECT (SELECT COUNT(*) FROM reviews WHERE state = 'espera' AND body <> '') AS reviews,
         (SELECT COUNT(*) FROM video_suggestions WHERE state = 'espera') AS videos`,
    )
    .get() as { reviews: number; videos: number };
  return { ...row };
}

interface Item extends Read {
  slug: string;
  perfume: string;
  house: string;
  /** Null si la cuenta ya no existe o el video es de antes de que se apuntara. */
  username: string | null;
}
export type ReviewItem = Item & ReviewRead & Ratings & { body: string };
/** `linked`: también está en la ficha por otra vía, y rechazarlo no lo quita. */
export type VideoItem = Item & VideoRead & { video: ShortVideo; linked: boolean };

/** Lo que espera, de lo más antiguo a lo más nuevo; lo ya revisado, al revés. */
const WHICH = {
  waiting: "x.state = 'espera' ORDER BY x.created_at",
  decided: "x.state <> 'espera' ORDER BY x.decided_at DESC",
};

function list(db: DatabaseSync, table: string, columns: string, which: keyof typeof WHICH, limit: number, skip: number) {
  return db
    .prepare(
      `SELECT p.slug, p.name AS perfume, h.name AS house, u.username, x.created_at AS seen, x.state, ${columns}
       FROM ${table} x JOIN perfumes p ON p.id = x.perfume_id JOIN houses h ON h.id = p.house_id
       LEFT JOIN users u ON u.id = x.user_id WHERE ${WHICH[which]}, x.perfume_id, x.user_id LIMIT ? OFFSET ?`,
    )
    .all(limit, skip);
}

export function listReviews(which: keyof typeof WHICH, limit: number, skip = 0): ReviewItem[] {
  // Una puntuación sin texto no se revisa.
  const columns = "x.user_id AS userId, x.perfume_id AS perfumeId, x.body, x.scent, x.longevity, x.sillage, x.value";
  return list(getDb(), "(SELECT * FROM reviews WHERE body <> '')", columns, which, limit, skip).map((row) => ({ ...row }) as unknown as ReviewItem);
}

export function listSuggestions(which: keyof typeof WHICH, limit: number, skip = 0): VideoItem[] {
  const db = getDb();
  return list(db, "video_suggestions", "x.id, x.video, x.perfume_id", which, limit, skip).map(({ perfume_id, ...row }) => {
    const video = JSON.parse(row.video as string) as ShortVideo;
    return { ...row, video, linked: isLinked(db, perfume_id as number, video) } as unknown as VideoItem;
  });
}

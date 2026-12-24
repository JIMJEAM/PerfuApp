import { getCards, type PerfumeCard } from "./catalog.ts";
import { getDb } from "./db.ts";
import type { State } from "./moderation.ts";

export type CollectionStatus = "tengo" | "quiero" | "probe";
export const RATING_KEYS = ["scent", "longevity", "sillage", "value"] as const;
export type RatingKey = (typeof RATING_KEYS)[number];
export type Ratings = Record<RatingKey, number>;

export interface Review extends Ratings {
  username: string;
  body: string;
  createdAt: number;
}

/** Un texto nuevo espera a que lo revisen; el mismo sigue como estaba y con su fecha. Lo de quien modera se publica al guardarlo. */
export function saveReview(userId: number, perfumeId: number, ratings: Ratings, body: string, moderator = false): State {
  const now = Date.now();
  const { state } = getDb()
    .prepare(
      `INSERT INTO reviews (user_id, perfume_id, scent, longevity, sillage, value, body, created_at, state, decided_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT DO UPDATE SET scent = excluded.scent, longevity = excluded.longevity, sillage = excluded.sillage,
         value = excluded.value, body = excluded.body, decided_at = COALESCE(excluded.decided_at, decided_at),
         created_at = CASE WHEN body = excluded.body THEN created_at ELSE excluded.created_at END,
         state = CASE WHEN excluded.state = 'espera' AND body = excluded.body THEN state ELSE excluded.state END
       RETURNING state`,
    )
    .get(
      userId, perfumeId, ratings.scent, ratings.longevity, ratings.sillage, ratings.value, body, now,
      moderator ? "publicada" : "espera", moderator ? now : null,
    ) as { state: State };
  return state;
}

/** Las reseñas ya publicadas. El promedio y el total cuentan también las que solo puntúan: sin texto no hay nada que revisar. */
export function getReviews(perfumeId: number): { reviews: Review[]; average: Ratings | null; count: number } {
  const db = getDb();
  const reviews = db
    .prepare(
      `SELECT u.username, r.scent, r.longevity, r.sillage, r.value, r.body, r.created_at AS createdAt
       FROM reviews r JOIN users u ON u.id = r.user_id WHERE r.perfume_id = ? AND r.body <> '' AND r.state = 'publicada'
       ORDER BY r.created_at DESC LIMIT 30`,
    )
    .all(perfumeId) as unknown as Review[];
  const { count, ...average } = db
    .prepare(
      `SELECT COUNT(*) AS count, AVG(scent) AS scent, AVG(longevity) AS longevity, AVG(sillage) AS sillage, AVG(value) AS value
       FROM reviews WHERE perfume_id = ? AND (body = '' OR state = 'publicada')`,
    )
    .get(perfumeId) as unknown as Ratings & { count: number };
  return { reviews: reviews.map((r) => ({ ...r })), average: count > 0 ? average : null, count };
}

export type OwnReview = Ratings & { body: string; state: State };

export function ownReview(userId: number, perfumeId: number): OwnReview | null {
  const row = getDb()
    .prepare("SELECT scent, longevity, sillage, value, body, state FROM reviews WHERE user_id = ? AND perfume_id = ?")
    .get(userId, perfumeId) as OwnReview | undefined;
  return row ? { ...row } : null;
}

export function setCollection(userId: number, perfumeId: number, status: CollectionStatus | null): void {
  const db = getDb();
  if (status === null) {
    db.prepare("DELETE FROM collection WHERE user_id = ? AND perfume_id = ?").run(userId, perfumeId);
    return;
  }
  db.prepare(
    `INSERT INTO collection (user_id, perfume_id, status, added_at) VALUES (?, ?, ?, ?)
     ON CONFLICT DO UPDATE SET status = excluded.status`,
  ).run(userId, perfumeId, status, Date.now());
}

export function collectionStatus(userId: number, perfumeId: number): CollectionStatus | null {
  const row = getDb().prepare("SELECT status FROM collection WHERE user_id = ? AND perfume_id = ?").get(userId, perfumeId) as
    | { status: CollectionStatus }
    | undefined;
  return row?.status ?? null;
}

export function getCollection(userId: number): Record<CollectionStatus, PerfumeCard[]> {
  const rows = getDb()
    .prepare("SELECT perfume_id, status FROM collection WHERE user_id = ? ORDER BY added_at DESC")
    .all(userId) as { perfume_id: number; status: CollectionStatus }[];
  const cards = getCards(rows.map((r) => r.perfume_id));
  const groups: Record<CollectionStatus, PerfumeCard[]> = { tengo: [], quiero: [], probe: [] };
  for (const row of rows) groups[row.status].push(cards.get(row.perfume_id)!);
  return groups;
}

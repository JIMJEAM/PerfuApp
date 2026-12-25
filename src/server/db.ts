import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

/** Cada entrada se aplica una sola vez, en orden. Nunca edites una ya publicada: agrega otra. */
const MIGRATIONS = [
  `
  CREATE TABLE houses (
    id INTEGER PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
    country TEXT, is_arab INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE perfumes (
    id INTEGER PRIMARY KEY, slug TEXT NOT NULL UNIQUE,
    house_id INTEGER NOT NULL REFERENCES houses(id),
    name TEXT NOT NULL, name_ar TEXT, year INTEGER, concentration TEXT,
    gender TEXT NOT NULL CHECK (gender IN ('M','F','U')),
    notes_verified INTEGER NOT NULL DEFAULT 1,
    source TEXT NOT NULL
  );
  CREATE INDEX perfumes_house ON perfumes(house_id);
  CREATE TABLE notes (
    id INTEGER PRIMARY KEY, slug TEXT NOT NULL UNIQUE, label TEXT NOT NULL
  );
  CREATE TABLE perfume_notes (
    perfume_id INTEGER NOT NULL REFERENCES perfumes(id) ON DELETE CASCADE,
    note_id INTEGER NOT NULL REFERENCES notes(id),
    layer TEXT NOT NULL CHECK (layer IN ('top','heart','base')),
    position INTEGER NOT NULL,
    PRIMARY KEY (perfume_id, note_id, layer)
  ) WITHOUT ROWID;
  CREATE INDEX perfume_notes_note ON perfume_notes(note_id);
  CREATE TABLE perfume_accords (
    perfume_id INTEGER NOT NULL REFERENCES perfumes(id) ON DELETE CASCADE,
    accord TEXT NOT NULL, weight REAL NOT NULL,
    PRIMARY KEY (perfume_id, accord)
  ) WITHOUT ROWID;
  CREATE TABLE perfume_seasons (
    perfume_id INTEGER NOT NULL REFERENCES perfumes(id) ON DELETE CASCADE,
    season TEXT NOT NULL, PRIMARY KEY (perfume_id, season)
  ) WITHOUT ROWID;
  CREATE VIRTUAL TABLE perfume_search USING fts5(
    name, house, notes, tokenize = "unicode61 remove_diacritics 2", prefix = '2 3'
  );

  CREATE TABLE dupe_sources (
    original_id INTEGER NOT NULL REFERENCES perfumes(id) ON DELETE CASCADE,
    dupe_id INTEGER NOT NULL REFERENCES perfumes(id) ON DELETE CASCADE,
    source_name TEXT NOT NULL, source_url TEXT NOT NULL,
    PRIMARY KEY (original_id, dupe_id, source_url)
  ) WITHOUT ROWID;

  CREATE TABLE users (
    id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL, created_at INTEGER NOT NULL
  );
  CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  ) WITHOUT ROWID;
  CREATE TABLE dupe_votes (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    original_id INTEGER NOT NULL REFERENCES perfumes(id) ON DELETE CASCADE,
    dupe_id INTEGER NOT NULL REFERENCES perfumes(id) ON DELETE CASCADE,
    score INTEGER NOT NULL CHECK (score BETWEEN 0 AND 100),
    PRIMARY KEY (user_id, original_id, dupe_id)
  ) WITHOUT ROWID;
  CREATE TABLE reviews (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    perfume_id INTEGER NOT NULL REFERENCES perfumes(id) ON DELETE CASCADE,
    scent INTEGER NOT NULL CHECK (scent BETWEEN 1 AND 10),
    longevity INTEGER NOT NULL CHECK (longevity BETWEEN 1 AND 10),
    sillage INTEGER NOT NULL CHECK (sillage BETWEEN 1 AND 10),
    value INTEGER NOT NULL CHECK (value BETWEEN 1 AND 10),
    body TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, perfume_id)
  ) WITHOUT ROWID;
  CREATE INDEX reviews_perfume ON reviews(perfume_id);
  CREATE TABLE collection (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    perfume_id INTEGER NOT NULL REFERENCES perfumes(id) ON DELETE CASCADE,
    status TEXT NOT NULL CHECK (status IN ('tengo','quiero','probe')),
    added_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, perfume_id)
  ) WITHOUT ROWID;

  CREATE TABLE videos (
    id INTEGER PRIMARY KEY, platform TEXT NOT NULL, external_id TEXT NOT NULL,
    url TEXT NOT NULL, title TEXT NOT NULL, channel TEXT, thumbnail TEXT, duration_s INTEGER,
    UNIQUE (platform, external_id)
  );
  CREATE TABLE perfume_videos (
    perfume_id INTEGER NOT NULL REFERENCES perfumes(id) ON DELETE CASCADE,
    video_id INTEGER NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
    origin TEXT NOT NULL, position INTEGER NOT NULL, added_at INTEGER NOT NULL,
    PRIMARY KEY (perfume_id, video_id)
  ) WITHOUT ROWID;
  CREATE TABLE video_fetches (
    id INTEGER PRIMARY KEY, provider TEXT NOT NULL, perfume_id INTEGER NOT NULL,
    fetched_at INTEGER NOT NULL, ok INTEGER NOT NULL
  );
  CREATE INDEX video_fetches_lookup ON video_fetches(provider, perfume_id, fetched_at);
  `,
  `
  ALTER TABLE videos ADD COLUMN published_at INTEGER;
  ALTER TABLE videos ADD COLUMN language TEXT;
  CREATE TABLE channel_scans (
    channel_id TEXT NOT NULL, source TEXT NOT NULL,
    tried_at INTEGER NOT NULL, done_at INTEGER,
    PRIMARY KEY (channel_id, source)
  ) WITHOUT ROWID;
  `,
  `
  CREATE TABLE hidden_videos (
    platform TEXT NOT NULL, external_id TEXT NOT NULL,
    PRIMARY KEY (platform, external_id)
  ) WITHOUT ROWID;
  `,
  // El género pasa a ser opcional: no todas las fuentes lo dicen.
  `
  ALTER TABLE perfumes ADD COLUMN audience TEXT CHECK (audience IN ('M','F','U'));
  UPDATE perfumes SET audience = gender;
  ALTER TABLE perfumes DROP COLUMN gender;
  ALTER TABLE perfumes RENAME COLUMN audience TO gender;
  `,
  // Las fotos son enlaces a la página de quien las publica. El vector de cada una sirve para reconocer un frasco y se
  // guarda por dirección, para no recalcularlo al volver a cargar el catálogo.
  `
  CREATE TABLE perfume_photos (
    perfume_id INTEGER NOT NULL REFERENCES perfumes(id) ON DELETE CASCADE,
    position INTEGER NOT NULL, url TEXT NOT NULL, page TEXT NOT NULL,
    PRIMARY KEY (perfume_id, position)
  ) WITHOUT ROWID;
  CREATE TABLE photo_vectors (
    model TEXT NOT NULL, url TEXT NOT NULL, vector BLOB NOT NULL,
    PRIMARY KEY (model, url)
  ) WITHOUT ROWID;
  CREATE VIRTUAL TABLE perfume_words USING fts5vocab(perfume_search, col);
  `,
  // `vision_calls`: fotos enviadas cada día a un servicio de pago.
  `
  CREATE TABLE vision_calls (day TEXT PRIMARY KEY, calls INTEGER NOT NULL) WITHOUT ROWID;
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;
  `,
  // Moderación. Las reseñas que ya estaban publicadas también pasan a la espera.
  `
  ALTER TABLE reviews ADD COLUMN state TEXT NOT NULL DEFAULT 'espera' CHECK (state IN ('espera','publicada','rechazada'));
  ALTER TABLE reviews ADD COLUMN decided_at INTEGER;
  CREATE TABLE video_suggestions (
    id INTEGER PRIMARY KEY,
    perfume_id INTEGER NOT NULL REFERENCES perfumes(id) ON DELETE CASCADE,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    platform TEXT NOT NULL, external_id TEXT NOT NULL,
    video TEXT NOT NULL, created_at INTEGER NOT NULL,
    state TEXT NOT NULL DEFAULT 'espera' CHECK (state IN ('espera','publicada','rechazada')),
    decided_at INTEGER,
    UNIQUE (perfume_id, platform, external_id)
  );
  -- Si alguien cambia un texto ya publicado, vuelve a la espera. Aquí y no solo en el código, porque las versiones sin
  -- moderación también escriben en esta base: durante un despliegue o si se vuelve a una de ellas.
  CREATE TRIGGER reviews_edited AFTER UPDATE OF body ON reviews
    WHEN NEW.state = 'publicada' AND NEW.body <> OLD.body AND NEW.decided_at IS OLD.decided_at
    BEGIN UPDATE reviews SET state = 'espera' WHERE user_id = NEW.user_id AND perfume_id = NEW.perfume_id; END;
  `,
  // Recuperar la contraseña. `users.email` solo guarda correos confirmados; mientras tanto están en el enlace enviado.
  `
  ALTER TABLE users ADD COLUMN email TEXT;
  CREATE INDEX users_email ON users(email);
  CREATE TABLE email_links (
    token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('confirmar','recuperar')),
    email TEXT NOT NULL, expires_at INTEGER NOT NULL
  ) WITHOUT ROWID;
  CREATE INDEX email_links_user ON email_links(user_id);
  `,
  // Lo que agrega quien modera. Va aparte porque cargar el catálogo deja solo las fotos y las fuentes de `data/`: de aquí se
  // vuelve a poner. `data` es un `AddedPerfume`; `pair_id`, el perfume del que es dupe o que es dupe suyo; `in_data` dice si
  // el perfume viene también en `data/`.
  `
  CREATE TABLE added_perfumes (
    perfume_id INTEGER PRIMARY KEY REFERENCES perfumes(id) ON DELETE CASCADE,
    data TEXT NOT NULL,
    pair_id INTEGER REFERENCES perfumes(id) ON DELETE SET NULL, pair_url TEXT,
    in_data INTEGER NOT NULL DEFAULT 0
  );
  `,
];

export function openDatabase(path: string): DatabaseSync {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  // Durante un despliegue la abren dos versiones a la vez, y la nueva tarda unos segundos en cargar el catálogo.
  db.exec("PRAGMA busy_timeout = 30000; PRAGMA foreign_keys = ON;");
  useWal(db);
  migrate(db);
  return db;
}

const SQLITE_BUSY = 5;

/** Pasar a WAL no espera su turno aunque haya `busy_timeout`: si otra versión está abriendo la base, se repite. */
function useWal(db: DatabaseSync): void {
  for (let left = 100; ; left--) {
    try {
      db.exec("PRAGMA journal_mode = WAL");
      return;
    } catch (error) {
      if ((error as { errcode?: number }).errcode !== SQLITE_BUSY || left === 0) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    }
  }
}

function migrate(db: DatabaseSync): void {
  transaction(db, () => {
    const row = db.prepare("PRAGMA user_version").get() as { user_version: number };
    for (let v = row.user_version; v < MIGRATIONS.length; v++) {
      db.exec(MIGRATIONS[v]!);
      db.exec(`PRAGMA user_version = ${v + 1}`);
    }
  });
}

/** Todo o nada. Dentro de otra, forma parte de ella. */
export function transaction<T>(db: DatabaseSync, run: () => T): T {
  if (db.isTransaction) return run();
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = run();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

/**
 * Hostinger estrena una carpeta dentro de `hbuilds` en cada despliegue y borra las viejas: ahí la base se perdería, así
 * que va a su lado.
 */
export function databasePath(env: NodeJS.ProcessEnv = process.env, folder = process.cwd()): string {
  if (env.PERFUAPP_DB) return resolve(/* turbopackIgnore: true */ folder, env.PERFUAPP_DB);
  const site = /^(.+?)[\\/]hbuilds[\\/]/.exec(folder)?.[1];
  return resolve(/* turbopackIgnore: true */ site ?? folder, site ? "perfuapp-datos" : "var", "perfuapp.db");
}

const remembered = new WeakMap<DatabaseSync, Map<string, { version: string; value: unknown }>>();

/** Guarda un cálculo costoso mientras no cambie la base, la cambie este proceso u otro. */
export function rememberUntilChange<T>(key: string, compute: () => T): T {
  const db = getDb();
  const { data_version } = db.prepare("PRAGMA data_version").get() as { data_version: number };
  const { changes } = db.prepare("SELECT total_changes() AS changes").get() as { changes: number };
  return remember(db, key, `${data_version}:${changes}`, compute);
}

/** Lo mismo para lo que solo depende del catálogo y sus fotos: una reseña o una sesión nueva no obligan a repetirlo. */
export function rememberCatalog<T>(key: string, compute: () => T): T {
  const db = getDb();
  const row = db.prepare("SELECT value FROM settings WHERE key = 'cambio'").get() as { value: string } | undefined;
  return remember(db, key, row?.value ?? "", compute);
}

/** Quien cambia perfumes, casas, notas o fotos lo avisa aquí. */
export function catalogChanged(db: DatabaseSync): void {
  db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('cambio', ?)").run(randomUUID());
}

function remember<T>(db: DatabaseSync, key: string, version: string, compute: () => T): T {
  const saved = remembered.get(db) ?? new Map<string, { version: string; value: unknown }>();
  remembered.set(db, saved);
  const known = saved.get(key);
  if (known?.version === version) return known.value as T;
  const value = compute();
  saved.set(key, { version, value });
  return value;
}

const store = globalThis as { __perfuappDb?: DatabaseSync; __perfuappReload?: () => void };

/** Conexión única del proceso; sobrevive a la recarga en caliente de desarrollo. */
export function getDb(): DatabaseSync {
  return (store.__perfuappDb ??= openDatabase(databasePath()));
}

/** El arranque deja aquí cómo volver a cargar `data/`: las páginas compiladas no pueden abrir esos archivos. */
export const onReload = (reload: () => void) => void (store.__perfuappReload = reload);

export function reloadCatalog(): void {
  if (!store.__perfuappReload) throw new Error("La app todavía no ha arrancado.");
  store.__perfuappReload();
}

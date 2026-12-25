import { moderators } from "./auth.ts";
import { getDb, onReload, transaction } from "./db.ts";
import { mailServer } from "./mail.ts";
import { seedDatabase } from "./seed.ts";
import { lookAtAdded } from "./vision/added.ts";
import { downloadModel } from "./vision/fingerprint.ts";
import { loadFingerprints } from "./vision/gallery.ts";
import { visionProviders } from "./vision/index.ts";

const VERSION = "catalogo";
const RETRY = 10 * 60_000;

const why = (error: unknown) => (error instanceof Error ? error.message : error);
const later = (run: () => void) => void setTimeout(run, RETRY).unref();

/** Cuándo se compiló esta versión (lo escribe `next.config.ts`). En desarrollo, nada: el catálogo se carga siempre. */
const builtAt = () => (process.env.NODE_ENV === "production" && Number(process.env.BUILT_AT)) || null;

const loadedVersion = () =>
  Number((getDb().prepare("SELECT value FROM settings WHERE key = ?").get(VERSION) as { value: string } | undefined)?.value ?? 0);

function loadCatalog(): number {
  const { perfumes } = seedDatabase(getDb());
  loadFingerprints(getDb());
  return perfumes;
}

/** Para el panel, que al borrar un perfume que también está en `data/` necesita la ficha de ahí. */
export function reloadFiles(built = builtAt()): void {
  if (built !== null && loadedVersion() > built) throw new Error("Se está publicando una versión nueva: hay que repetirlo en un momento.");
  loadCatalog();
}

/**
 * Pone al día el catálogo al arrancar: el alojamiento enciende el servidor directamente, sin `npm run db:seed`. Cada
 * compilación lo hace una vez; así la app despierta rápido después de un rato sin visitas. Durante un despliegue puede
 * seguir encendida la versión vieja: nunca pone su catálogo encima de uno más nuevo.
 */
export function updateCatalog(built = builtAt()): void {
  const db = getDb();
  const isLoaded = () => built !== null && loadedVersion() >= built;
  if (isLoaded()) return;
  transaction(db, () => {
    // Otra versión pudo cargar el suyo mientras esta esperaba su turno.
    if (isLoaded()) return;
    const perfumes = loadCatalog();
    if (built !== null) db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)").run(VERSION, String(built));
    console.log(`Catálogo listo: ${perfumes} perfumes.`);
  });
}

function hasCatalog(): boolean {
  try {
    return getDb().prepare("SELECT 1 FROM perfumes LIMIT 1").get() !== undefined;
  } catch {
    return false;
  }
}

/**
 * Si el catálogo no se puede poner al día, la app sigue con el que tenía y prueba más tarde. Si no hay ninguno se apaga,
 * para que el alojamiento la encienda otra vez: Next.js no repite el arranque y se quedaría respondiendo errores.
 */
export function startCatalog(update: () => void = updateCatalog, quit: () => void = () => process.exit(1)): void {
  onReload(reloadFiles);
  try {
    update();
  } catch (error) {
    console.error("[catalogo] no se pudo poner al día:", why(error));
    if (hasCatalog()) later(() => startCatalog(update, quit));
    else quit();
  }
}

/** Avisa si nadie puede publicar lo que envía la gente. */
export function checkModerators(env: NodeJS.ProcessEnv = process.env): void {
  const names = moderators(env);
  if (names.length === 0) {
    console.warn("[moderacion] Sin MODERATORS nadie puede publicar las reseñas y los videos que envía la gente. Ver docs/DESPLIEGUE.md.");
  }
  const find = getDb().prepare("SELECT 1 FROM users WHERE username = ?");
  for (const name of names) {
    if (!find.get(name)) {
      console.warn(`[moderacion] No hay ninguna cuenta «${name}». Quita ese nombre de MODERATORS, crea la cuenta y vuelve a ponerlo.`);
    }
  }
}

/** Avisa si la app no puede enviar correos. */
export function checkMail(env: NodeJS.ProcessEnv = process.env): void {
  if (!mailServer(env)) console.warn("[correo] Sin SMTP_PASSWORD no hay formulario de contacto ni se puede recuperar la contraseña. Ver docs/DESPLIEGUE.md.");
}

/** Descarga el modelo de la búsqueda por foto si se va a usar y aún no está. Mientras tanto responde el respaldo, si hay clave. */
export async function prepareVision(env: NodeJS.ProcessEnv = process.env): Promise<void> {
  // Si algo está mal configurado, que se vea en el registro al arrancar y no con la primera foto.
  visionProviders(env);
  if (env.VISION_PROVIDER && env.VISION_PROVIDER !== "local") return;
  try {
    await downloadModel();
  } catch (error) {
    console.error("[vision] no se pudo descargar el modelo:", why(error));
    later(() => void prepareVision(env));
    return;
  }
  await lookAtAdded(env);
}

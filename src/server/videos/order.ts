import type { ShortVideo } from "./types.ts";

const YEAR = 365 * 86_400_000;

/** Va tomando uno de cada red mientras queden, sin cambiar el orden dentro de cada una. */
function alternate<T extends ShortVideo>(videos: T[]): T[] {
  const byPlatform = new Map<string, T[]>();
  for (const video of videos) {
    const queue = byPlatform.get(video.platform);
    if (queue) queue.push(video);
    else byPlatform.set(video.platform, [video]);
  }
  const queues = [...byPlatform.values()];
  const longest = Math.max(0, ...queues.map((q) => q.length));
  return Array.from({ length: longest }, (_, i) => queues.flatMap((q) => q[i] ?? [])).flat();
}

/**
 * El orden en que se ven: primero en español; dentro de eso, lo del último año de más nuevo a más viejo, luego lo que
 * no dice su fecha y al final lo antiguo. En cada grupo se alternan las redes.
 */
export function arrange<T extends ShortVideo>(videos: T[], now = Date.now()): T[] {
  const newest = (a: T, b: T) => b.publishedAt! - a.publishedAt!;
  return [true, false].flatMap((spanish) => {
    const group = videos.filter((v) => (v.language === "es") === spanish);
    const dated = group.filter((v) => v.publishedAt !== null).sort(newest);
    return [
      dated.filter((v) => now - v.publishedAt! < YEAR),
      group.filter((v) => v.publishedAt === null),
      dated.filter((v) => now - v.publishedAt! >= YEAR),
    ].flatMap(alternate);
  });
}

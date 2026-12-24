import { expect, it, vi } from "vitest";
import { getPerfume } from "../src/server/catalog.ts";
import { scanChannels } from "../src/server/videos/channels.ts";
import { importLinks } from "../src/server/videos/import.ts";
import { listVideos } from "../src/server/videos/store.ts";
import { useTestDatabase } from "./helpers.ts";

const CURATED = "https://www.youtube.com/shorts/KD0T_Nu3tY4";
const TIKTOK = "https://www.tiktok.com/@ana/video/7600000000000000001";

vi.mock("../data/videos.ts", async (original) => ({
  ...(await original<typeof import("../data/videos.ts")>()),
  HIDDEN: ["https://youtu.be/KD0T_Nu3tY4", "https://www.youtube.com/shorts/yaraoculto0", "https://www.tiktok.com/@ana/video/7600000000000000001"],
}));

it("un video oculto no sale por ninguna vía", async () => {
  const db = useTestDatabase();
  const shown = (slug: string) => listVideos(db, getPerfume(slug)!.id).map((v) => v.url);
  expect(shown("lattafa-asad").length).toBeGreaterThan(3);
  expect(shown("lattafa-asad")).not.toContain(CURATED);

  const details = vi.fn(async () => []);
  const uploads = async () => [{ externalId: "yaraoculto0", title: "Yara de Lattafa", publishedAt: null }];
  await scanChannels({ source: { id: "api", uploads, details }, channels: [["UCuno", "Uno"]] });
  expect(details).not.toHaveBeenCalled();

  expect(await importLinks(db, `${TIKTOK} | Reseña de Yara`)).toMatchObject({ added: 0, unavailable: [TIKTOK] });
  expect(shown("lattafa-yara")).not.toContain(TIKTOK);
});

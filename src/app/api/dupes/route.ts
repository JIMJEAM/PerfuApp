import { getPerfume } from "@/server/catalog.ts";
import { findDupes } from "@/server/dupes.ts";

/** GET /api/dupes?de=creed-aventus&min=70 */
export function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const perfume = getPerfume(params.get("de") ?? "");
  if (!perfume) return Response.json({ error: "No existe ese perfume." }, { status: 404 });
  const min = Number(params.get("min") ?? 0);
  if (!Number.isFinite(min) || min < 0 || min > 100) {
    return Response.json({ error: "«min» debe ir de 0 a 100." }, { status: 400 });
  }
  return Response.json({ perfume, matches: findDupes(perfume.id, { min }) });
}

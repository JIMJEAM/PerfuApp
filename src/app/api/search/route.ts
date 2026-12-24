import { searchPerfumes } from "@/server/catalog.ts";

export function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const q = (params.get("q") ?? "").slice(0, 100);
  const origin = params.get("origen");
  const found = searchPerfumes({
    q, limit: 8, origin: origin === "arabe" || origin === "otros" ? origin : undefined,
  });
  return Response.json(found);
}

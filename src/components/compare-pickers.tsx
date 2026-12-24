"use client";

import { useRouter } from "next/navigation";
import type { PerfumeCard } from "../server/catalog.ts";
import { PerfumePicker } from "./perfume-picker.tsx";

export function ComparePickers({ a, b }: { a: PerfumeCard | null; b: PerfumeCard | null }) {
  const router = useRouter();
  const go = (first?: string, second?: string) =>
    router.push(`/comparar?${new URLSearchParams({ ...(first ? { a: first } : {}), ...(second ? { b: second } : {}) })}`);
  return (
    <div className="compare-pickers">
      <PerfumePicker label="Primer perfume" value={a} onPick={(p) => go(p.slug, b?.slug)} />
      <PerfumePicker label="Segundo perfume" value={b} onPick={(p) => go(a?.slug, p.slug)} />
    </div>
  );
}

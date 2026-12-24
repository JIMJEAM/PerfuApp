import type { Metadata } from "next";
import { EnterForm } from "@/components/forms.tsx";
import { one, type SearchParams } from "../params.ts";

export const metadata: Metadata = { title: "Entrar", robots: { index: false } };

export default async function Enter({ searchParams }: { searchParams: SearchParams }) {
  return <div className="wrap section"><EnterForm next={one((await searchParams).volver) ?? "/coleccion"} /></div>;
}

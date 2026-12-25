import type { Metadata } from "next";
import { EnterForm } from "@/components/forms.tsx";
import { mailServer } from "@/server/mail.ts";
import { one, type SearchParams } from "../params.ts";

export const metadata: Metadata = { title: "Entrar", robots: { index: false } };

export default async function Enter({ searchParams }: { searchParams: SearchParams }) {
  const next = one((await searchParams).volver) ?? "/coleccion";
  return <div className="wrap section"><EnterForm next={next} canMail={mailServer() !== null} /></div>;
}

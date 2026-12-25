import type { Metadata } from "next";
import { NewPasswordForm, RecoverForm } from "@/components/forms.tsx";
import { CONTACT_EMAIL } from "@/core/contact.ts";
import { userToRecover } from "@/server/auth.ts";
import { mailServer } from "@/server/mail.ts";
import { one, type SearchParams } from "../params.ts";

export const metadata: Metadata = { title: "Recuperar contraseña", robots: { index: false } };

export default async function Recover({ searchParams }: { searchParams: SearchParams }) {
  const token = one((await searchParams).enlace);
  const username = token ? userToRecover(token) : null;
  return (
    <div className="wrap section stack">
      <h1>{username ? "Elige una contraseña nueva" : "Recuperar contraseña"}</h1>
      {token && username ? (
        <NewPasswordForm token={token} username={username} />
      ) : (
        <>
          {token && <p className="form-error">Ese enlace ya no vale: caducó o ya se usó. Pide otro aquí.</p>}
          {mailServer() ? (
            <RecoverForm />
          ) : (
            <p className="narrow">Por ahora no podemos enviar correos. Escríbenos a <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</p>
          )}
        </>
      )}
    </div>
  );
}

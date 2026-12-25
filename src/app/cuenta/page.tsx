import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ConfirmEmailForm, EmailForm } from "@/components/forms.tsx";
import { accountEmail, emailToConfirm } from "@/server/auth.ts";
import { mailServer } from "@/server/mail.ts";
import { one, safePath, type SearchParams } from "../params.ts";
import { currentUser } from "../session.ts";

export const metadata: Metadata = { title: "Mi cuenta", robots: { index: false } };

export default async function Account({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const [token, next] = [one(params.confirmar), one(params.volver)];
  const user = await currentUser();
  if (!user) redirect(`/entrar?volver=${encodeURIComponent(token ? `/cuenta?confirmar=${encodeURIComponent(token)}` : "/cuenta")}`);
  const { confirmed, waiting } = accountEmail(user.id);
  const toConfirm = token ? emailToConfirm(user.id, token) : null;
  return (
    <div className="wrap section stack">
      <h1>Mi cuenta</h1>
      {token && !toConfirm && (
        <p className="form-error narrow">Ese enlace ya no vale o es de otra cuenta.{!confirmed && " Guarda tu correo otra vez para recibir uno nuevo."}</p>
      )}
      {token && toConfirm ? (
        <ConfirmEmailForm token={token} email={toConfirm} />
      ) : (
        <>
          <h2>Correo para recuperar tu contraseña</h2>
          {confirmed && <p className="narrow">Si la olvidas, te enviaremos un enlace a <strong>{confirmed}</strong>.</p>}
          {waiting && (
            <p className="narrow">
              Te enviamos un enlace a <strong>{waiting}</strong>. Ábrelo para confirmar que es tuyo; vale un día. Si no llega, revisa el spam o
              guarda tu correo otra vez.
            </p>
          )}
          {!confirmed && !waiting && <p className="narrow">Todavía no tienes. Sin correo no podrás recuperar tu cuenta si olvidas la contraseña.</p>}
          {!mailServer() && <p className="muted">Por ahora no podemos enviar correos.</p>}
          {(mailServer() || confirmed) && <EmailForm username={user.username} current={waiting ?? confirmed ?? ""} />}
        </>
      )}
      {next && <p><Link href={safePath(next, "/coleccion")}>Continuar</Link></p>}
    </div>
  );
}

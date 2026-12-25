import type { Metadata } from "next";
import { ContactForm } from "@/components/forms.tsx";
import { CONTACT_EMAIL } from "@/core/contact.ts";
import { mailServer } from "@/server/mail.ts";

export const metadata: Metadata = {
  title: "Contacto",
  description: "Pide que quitemos una foto, avísanos de un error o cuéntanos qué perfume falta.",
};

export default function Contact() {
  const address = <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>;
  const hasForm = mailServer() !== null;
  return (
    <div className="wrap section stack">
      <h1>Contacto</h1>
      <p className="narrow">
        ¿Es tuya una foto y quieres que la quitemos? ¿Viste un error o falta un perfume?{" "}
        {hasForm ? "Escríbenos y te respondemos por correo." : <>Escríbenos a {address}.</>}
      </p>
      {hasForm && <ContactForm />}
      {hasForm && <p className="muted narrow">También puedes escribir a {address}.</p>}
    </div>
  );
}

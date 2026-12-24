"use client";

import { createContext, useActionState, useContext, useEffect, useRef, useState } from "react";
import type { FormState } from "../app/actions.ts";
import type { State } from "../server/moderation.ts";

const Say = createContext<(result: FormState) => void>(() => {});

/** La línea que dice cómo quedó lo último que se decidió. Va fuera de la lista porque la fila ya revisada se va de ella. */
export function Decisions({ children }: { children: React.ReactNode }) {
  const [said, setSaid] = useState<FormState>({});
  const line = useRef<HTMLParagraphElement>(null);
  // El botón que se pulsó desaparece: sin esto, quien usa el teclado vuelve al principio de la página.
  useEffect(() => {
    if (said.ok || said.error) line.current?.focus({ preventScroll: true });
  }, [said]);
  return (
    <Say value={setSaid}>
      <p ref={line} role="status" tabIndex={-1} className={`said ${said.error ? "form-error" : "form-ok"}`}>{said.error ?? said.ok}</p>
      {children}
    </Say>
  );
}

/** Los botones de quien modera. `about` dice de qué son: «la reseña de Ana sobre Asad». */
export function DecisionForm({ decide, state, about }: {
  decide: (prev: FormState, form: FormData) => Promise<FormState>; state: State; about: string;
}) {
  const say = useContext(Say);
  const [, action, pending] = useActionState(async (prev: FormState, form: FormData) => {
    const { ok, error } = await decide(prev, form);
    say(ok ? { ok: `${ok}: ${about}.` } : { error: `No se guardó ${about}. ${error}` });
    return {};
  }, {});
  const against = state === "publicada" ? "Quitar" : "Rechazar";
  return (
    <form action={action} className="decision">
      {state !== "publicada" && (
        <button name="verdict" value="publicada" className="primary" disabled={pending} aria-label={`Publicar ${about}`}>Publicar</button>
      )}
      {state !== "rechazada" && (
        <button name="verdict" value="rechazada" disabled={pending} aria-label={`${against} ${about}`}>{against}</button>
      )}
    </form>
  );
}

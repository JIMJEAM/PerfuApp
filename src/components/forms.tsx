"use client";

import Link from "next/link";
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import {
  choosePassword, collect, confirmAccountEmail, contact, enter, type FormState, recover, review, saveEmail, suggestVideo, voteDupe,
} from "../app/actions.ts";
import type { CollectionStatus, OwnReview, RatingKey } from "../server/community.ts";
import type { State } from "../server/moderation.ts";
import { parseVideoUrl } from "../server/videos/links.ts";

const EMPTY: FormState = {};

export function Result({ state }: { state: FormState }) {
  const message = useRef<HTMLParagraphElement>(null);
  // Con el teclado se envía desde cualquier campo, y el aviso puede quedar fuera de la pantalla.
  useEffect(() => {
    if (state.error) message.current?.scrollIntoView({ block: "nearest" });
  }, [state]);
  return (
    <p ref={message} className={state.error ? "form-error" : "form-ok"} role="status">
      {state.error ?? state.ok ?? ""}
    </p>
  );
}

export function LoginPrompt({ next, action }: { next: string; action: string }) {
  return (
    <p className="login-prompt">
      <Link href={`/entrar?volver=${encodeURIComponent(next)}`}>Entra a tu cuenta</Link> para {action}.
    </p>
  );
}

export function EnterForm({ next, canMail }: { next: string; canMail: boolean }) {
  const [state, action, pending] = useActionState(enter, EMPTY);
  const [creating, setCreating] = useState(false);
  // React vacía el formulario tras cada envío; así lo escrito no se pierde al fallar la contraseña.
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const switchMode = () => {
    setCreating(!creating);
    // Chrome suele rellenar el correo, que nunca vale: el usuario se ve en público.
    if (username.includes("@")) setUsername("");
  };
  return (
    <form action={action} className="stack narrow">
      <h1>{creating ? "Crear cuenta" : "Entrar"}</h1>
      <input type="hidden" name="volver" value={next} />
      <input type="hidden" name="mode" value={creating ? "crear" : "entrar"} />
      <label className="field">
        <span className="field-label">Usuario</span>
        <input
          name="username" autoComplete="username" required minLength={3} maxLength={24}
          value={username} onChange={(e) => setUsername(e.target.value)}
        />
        {creating && <span className="muted">No uses tu correo: este nombre se ve en público junto a tus reseñas.</span>}
      </label>
      <label className="field">
        <span className="field-label">Contraseña</span>
        <input
          name="password" type="password" required minLength={8}
          autoComplete={creating ? "new-password" : "current-password"}
        />
        {creating && <span className="muted">Al menos 8 caracteres.</span>}
      </label>
      {creating && canMail && (
        <EmailField label="Correo (opcional)" value={email} onChange={setEmail}>
          Solo para recuperar tu contraseña si la olvidas. Nadie más lo ve.
        </EmailField>
      )}
      <button className="primary" disabled={pending}>{creating ? "Crear cuenta" : "Entrar"}</button>
      <Result state={state} />
      {!creating && <Link href="/recuperar">¿Olvidaste tu contraseña?</Link>}
      <button type="button" className="link" onClick={switchMode}>
        {creating ? "Ya tengo cuenta" : "Crear una cuenta nueva"}
      </button>
    </form>
  );
}

function EmailField({ label, value, onChange, required, children }: {
  label: string; value: string; onChange: (value: string) => void; required?: boolean; children?: React.ReactNode;
}) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <input
        name="email" type="email" autoComplete="email" maxLength={254} required={required}
        value={value} onChange={(e) => onChange(e.target.value)}
      />
      {children && <span className="muted">{children}</span>}
    </label>
  );
}

/** Para que el navegador guarde la contraseña junto a este usuario y no junto al correo. */
function FixedUsername({ value }: { value: string }) {
  return (
    <label className="field">
      <span className="field-label">Usuario</span>
      <input name="username" autoComplete="username" value={value} readOnly />
    </label>
  );
}

export function EmailForm({ username, current }: { username: string; current: string }) {
  const [state, action, pending] = useActionState(saveEmail, EMPTY);
  const [email, setEmail] = useState(current);
  return (
    <form action={action} className="stack narrow">
      <FixedUsername value={username} />
      <EmailField label="Correo" value={email} onChange={setEmail}>
        Nadie más lo ve. {current && "Para quitarlo, déjalo vacío y guarda."}
      </EmailField>
      <label className="field">
        <span className="field-label">Tu contraseña actual</span>
        <input name="password" type="password" required autoComplete="current-password" />
      </label>
      <button className="primary" disabled={pending}>{pending ? "Guardando…" : "Guardar correo"}</button>
      <Result state={state} />
    </form>
  );
}

export function ConfirmEmailForm({ token, email }: { token: string; email: string }) {
  const [state, action, pending] = useActionState(confirmAccountEmail.bind(null, token), EMPTY);
  return (
    <form action={action} className="stack narrow">
      <p>¿Usamos <strong>{email}</strong> para recuperar tu contraseña?</p>
      <button className="primary" disabled={pending}>Confirmar correo</button>
      <Result state={state} />
    </form>
  );
}

export function RecoverForm() {
  const [state, action, pending] = useActionState(recover, EMPTY);
  const [email, setEmail] = useState("");
  return (
    <form action={action} className="stack narrow">
      <p>Escribe el correo de tu cuenta y te enviaremos un enlace para elegir otra contraseña.</p>
      <EmailField label="Correo" value={email} onChange={setEmail} required />
      <button className="primary" disabled={pending}>{pending ? "Enviando…" : "Enviar enlace"}</button>
      <Result state={state} />
      <p className="muted">Si nunca agregaste un correo a tu cuenta, no tenemos cómo comprobar que es tuya y no se puede recuperar.</p>
    </form>
  );
}

export function NewPasswordForm({ token, username }: { token: string; username: string }) {
  const [state, action, pending] = useActionState(choosePassword.bind(null, token), EMPTY);
  return (
    <form action={action} className="stack narrow">
      <FixedUsername value={username} />
      <label className="field">
        <span className="field-label">Contraseña nueva</span>
        <input name="password" type="password" required minLength={8} autoComplete="new-password" />
        <span className="muted">Al menos 8 caracteres. Se cerrará la sesión en tus otros dispositivos.</span>
      </label>
      <button className="primary" disabled={pending}>Guardar y entrar</button>
      <Result state={state} />
    </form>
  );
}

const STATUS: [CollectionStatus, string][] = [["tengo", "Lo tengo"], ["quiero", "Lo quiero"], ["probe", "Lo probé"]];

export function CollectionButtons({ slug, current }: { slug: string; current: CollectionStatus | null }) {
  const [state, action, pending] = useActionState(collect.bind(null, slug), EMPTY);
  return (
    <form action={action}>
      <div className="segmented" role="group" aria-label="Mi colección">
        {STATUS.map(([value, label]) => (
          <button
            key={value} name="status" disabled={pending} aria-pressed={current === value}
            value={current === value ? "quitar" : value}
          >
            {label}
          </button>
        ))}
      </div>
      <Result state={state} />
    </form>
  );
}

const QUESTIONS: [RatingKey, string, string, string][] = [
  ["scent", "Aroma", "no me gusta", "me encanta"],
  ["longevity", "Duración", "se va pronto", "todo el día"],
  ["sillage", "Estela", "pegado a la piel", "llena el cuarto"],
  ["value", "Relación calidad-precio", "caro", "una ganga"],
];

/** Cómo va la reseña de quien la mira. Si ya se publicó, se ve en la lista. */
const REVIEW_STATE: Record<State, string | null> = {
  espera: "Tu reseña está en espera. Se verá cuando la revisemos.",
  publicada: null,
  rechazada: "Tu reseña no se publicó. Puedes cambiar el texto y enviarla otra vez.",
};

/** `reviewed`: su texto pasa por moderación. */
export function ReviewForm({ slug, mine, reviewed }: { slug: string; mine: OwnReview | null; reviewed: boolean }) {
  const [state, action, pending] = useActionState(review.bind(null, slug), EMPTY);
  return (
    <form
      action={action}
      className="stack"
      // Enviarlo así evita que React vacíe el formulario: si algo falla, la reseña escrita sigue ahí.
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
    >
      {mine?.body && REVIEW_STATE[mine.state] && <p className="notice">{REVIEW_STATE[mine.state]}</p>}
      {QUESTIONS.map(([key, label, low, high]) => (
        <label key={key} className="rate">
          <span className="field-label">{label}</span>
          <input type="range" name={key} min={1} max={10} defaultValue={mine?.[key] ?? 5} />
          <span className="rate-ends"><span>{low}</span><span>{high}</span></span>
        </label>
      ))}
      <label className="field">
        <span className="field-label">Tu experiencia (opcional)</span>
        <textarea name="body" rows={4} maxLength={2000} defaultValue={mine?.body} />
        {reviewed && <span className="muted">El texto se revisa antes de publicarse.</span>}
      </label>
      <button className="primary" disabled={pending}>{mine ? "Actualizar reseña" : "Enviar reseña"}</button>
      <Result state={state} />
    </form>
  );
}

export function SuggestVideoForm({ slug }: { slug: string }) {
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [state, action, pending] = useActionState(async (prev: FormState, form: FormData) => {
    const next = await suggestVideo(slug, prev, form);
    if (next.ok) {
      setUrl("");
      setTitle("");
    }
    return next;
  }, EMPTY);
  // YouTube dice el título de sus videos; las otras redes no.
  const link = parseVideoUrl(url);
  const needsTitle = link !== null && link.platform !== "youtube";
  return (
    <form action={action} className="inline-form">
      <label className="field">
        <span className="field-label">Enlace de un video de YouTube, TikTok, Instagram o Facebook</span>
        <input
          name="url" type="url" required placeholder="https://www.youtube.com/shorts/…"
          value={url} onChange={(e) => setUrl(e.target.value)}
        />
      </label>
      {needsTitle && (
        <label className="field">
          <span className="field-label">Título del video, tal como aparece en la red</span>
          <input name="title" required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
      )}
      <button disabled={pending}>{pending ? "Comprobando…" : "Enviar video"}</button>
      <Result state={state} />
    </form>
  );
}

export function ContactForm() {
  const ref = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState(async (prev: FormState, form: FormData) => {
    // Sin conexión no hay respuesta: se avisa aquí para que lo escrito no se pierda.
    const next = await contact(prev, form).catch((): FormState => ({ error: "No se pudo enviar. Revisa tu conexión e inténtalo otra vez." }));
    if (next.ok) ref.current?.reset();
    return next;
  }, EMPTY);
  return (
    <form
      ref={ref}
      action={action}
      className="stack narrow"
      // Como en la reseña: si algo falla, el mensaje escrito sigue ahí.
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
    >
      <label className="field">
        <span className="field-label">Tu nombre</span>
        <input name="name" autoComplete="name" required maxLength={80} />
      </label>
      <label className="field">
        <span className="field-label">Tu correo</span>
        <input name="email" type="email" autoComplete="email" required maxLength={254} />
        <span className="muted">Solo lo usamos para responderte.</span>
      </label>
      <label className="field">
        <span className="field-label">Mensaje</span>
        <textarea name="text" rows={6} required maxLength={4000} />
        <span className="muted">Si es por una foto, pega el enlace de la página donde la viste.</span>
      </label>
      <label hidden>No llenes esta casilla <input name="extra" tabIndex={-1} autoComplete="off" /></label>
      <button className="primary" disabled={pending}>{pending ? "Enviando…" : "Enviar mensaje"}</button>
      <Result state={state} />
    </form>
  );
}

export function VoteForm({ a, b, start }: { a: string; b: string; start: number }) {
  const [state, action, pending] = useActionState(voteDupe.bind(null, a, b), EMPTY);
  const [score, setScore] = useState(start);
  return (
    <form action={action} className="stack">
      <label className="rate">
        <span className="field-label">Oliste los dos: ¿cuánto se parecen? <strong>{score} %</strong></span>
        <input type="range" name="score" min={0} max={100} step={5} value={score} onChange={(e) => setScore(Number(e.target.value))} />
        <span className="rate-ends"><span>nada</span><span>idénticos</span></span>
      </label>
      <button className="primary" disabled={pending}>Guardar mi voto</button>
      <Result state={state} />
    </form>
  );
}

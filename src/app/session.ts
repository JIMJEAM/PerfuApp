import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { isModerator, SESSION_COOKIE, type SessionUser, userForToken } from "../server/auth.ts";

export const currentUser = cache(async (): Promise<SessionUser | null> =>
  userForToken((await cookies()).get(SESSION_COOKIE)?.value),
);

/** Para las páginas de moderación. Quien no ha entrado va a hacerlo y vuelve a `path`; los demás no saben que existen. */
export async function onlyModerators(path: string): Promise<void> {
  const user = await currentUser();
  if (!user) redirect(`/entrar?volver=${encodeURIComponent(path)}`);
  if (!isModerator(user)) notFound();
}

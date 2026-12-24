import { cookies } from "next/headers";
import { cache } from "react";
import { SESSION_COOKIE, type SessionUser, userForToken } from "../server/auth.ts";

export const currentUser = cache(async (): Promise<SessionUser | null> =>
  userForToken((await cookies()).get(SESSION_COOKIE)?.value),
);

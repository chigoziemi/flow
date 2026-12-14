import { cookies } from "next/headers";
import { SET_PASSWORD_COOKIE } from "./set-password-cookie";

/**
 * Marks a session that came from a reset or invite link. The cookie holds that
 * session's id, so it applies to that session only: the proxy keeps it on
 * /reset-password until a new password is saved.
 */
export async function markMustSetPassword(sessionId: string) {
  (await cookies()).set(SET_PASSWORD_COOKIE, sessionId, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24,
  });
}

export async function clearMustSetPassword() {
  (await cookies()).delete(SET_PASSWORD_COOKIE);
}

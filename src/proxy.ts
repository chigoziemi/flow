import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PUBLIC_PATHS = ["/login", "/signup", "/forgot-password", "/verify", "/auth"];
/** The only paths a reset/invite-link session may use before it sets a password. */
const SET_PASSWORD_PATHS = ["/reset-password", "/verify", "/auth"];

/**
 * Refreshes the Supabase session cookie on every request and sends
 * signed-out visitors to the login page.
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // Do not run code between createServerClient and getClaims: it refreshes the session.
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);
  const path = request.nextUrl.pathname;
  const isPublic = PUBLIC_PATHS.some((p) => path === p || path.startsWith(`${p}/`));

  if (!signedIn && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = path === "/" ? "" : `?next=${encodeURIComponent(path)}`;
    return redirectWithCookies(url, response);
  }

  // A session from a reset or invite link only proves access to the inbox. Until a
  // new password is saved (which starts a fresh password session), the only page
  // it can use is /reset-password.
  if (signedIn && mustChoosePassword(data?.claims?.amr) && !SET_PASSWORD_PATHS.some((p) => path === p || path.startsWith(`${p}/`))) {
    const url = request.nextUrl.clone();
    url.pathname = "/reset-password";
    url.search = "";
    return redirectWithCookies(url, response);
  }

  if (signedIn && (path === "/login" || path === "/signup")) {
    const url = request.nextUrl.clone();
    url.pathname = "/home";
    url.search = "";
    return redirectWithCookies(url, response);
  }

  return response;
}

function mustChoosePassword(amr: unknown) {
  if (!Array.isArray(amr)) return false;
  const methods = amr.map((entry) => (typeof entry === "string" ? entry : entry?.method));
  return methods.some((m) => m === "recovery" || m === "invite") && !methods.includes("password");
}

function redirectWithCookies(url: URL, from: NextResponse) {
  const redirect = NextResponse.redirect(url);
  from.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
  return redirect;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon|apple-icon|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};

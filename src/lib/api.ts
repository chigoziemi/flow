import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "./supabase/database.types";

/**
 * The public REST API (/api/v1). Every route hands the caller's token to a public.api_*
 * database function, which checks it, applies the person's own board access and does the
 * work. No session or service key is involved: the token is the credential.
 */

type Fns = Database["public"]["Functions"];
type ApiFn = Extract<keyof Fns, `api_${string}`>;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A client that never carries anyone's session cookies. */
function anonClient() {
  return createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const HEADERS = { "Cache-Control": "no-store" };

export function apiError(status: number, code: string, message: string, extra?: HeadersInit) {
  return Response.json({ error: { code, message } }, { status, headers: { ...HEADERS, ...extra } });
}

/** The token from `Authorization: Bearer flow_…`, or null. */
function bearer(request: Request) {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match ? match[1] : null;
}

export function isUuid(value: string | null | undefined): value is string {
  return Boolean(value && UUID_RE.test(value));
}

/** Reads a JSON object body, or returns an error response. */
export async function readBody(request: Request): Promise<Record<string, unknown> | Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "invalid_json", "The request body must be JSON.");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return apiError(400, "invalid_json", "The request body must be a JSON object.");
  }
  return body as Record<string, unknown>;
}

/** Runs one api_* function with the caller's token and turns the result into a response. */
export async function callApi<F extends ApiFn>(
  request: Request,
  fn: F,
  args: Omit<Fns[F]["Args"], "p_token">,
  status = 200,
) {
  const token = bearer(request);
  if (!token) {
    return apiError(401, "unauthorized", "Send your API token as `Authorization: Bearer <token>`.", {
      "WWW-Authenticate": "Bearer",
    });
  }
  const { data, error } = await anonClient().rpc(fn, { ...args, p_token: token } as Fns[F]["Args"]);
  if (!error) return Response.json({ data }, { status, headers: HEADERS });

  const message = error.message ?? "";
  if (message === "invalid_token") {
    return apiError(401, "unauthorized", "This API token isn't valid. It may have been revoked.", {
      "WWW-Authenticate": "Bearer",
    });
  }
  if (message === "rate_limited") {
    return apiError(429, "rate_limited", "Too many requests: the limit is 120 a minute for each token.", {
      "Retry-After": "60",
    });
  }
  if (message === "not_found" || error.code === "22P02") {
    return apiError(404, "not_found", "Not found, or you don't have access to it.");
  }
  if (message === "plan_required") {
    return apiError(402, "plan_required", "The API works on boards in workspaces on the Business plan.");
  }
  if (message === "not_allowed") {
    return apiError(403, "forbidden", "You can view this board but not change it.");
  }
  if (message.startsWith("invalid: ")) {
    return apiError(400, "invalid", message.slice("invalid: ".length));
  }
  if (message.startsWith("invalid_") || message === "too_long") {
    return apiError(400, "invalid", message.replace(/_/g, " "));
  }
  console.error(`API ${fn} failed`, error);
  return apiError(500, "server_error", "Something went wrong. Please try again.");
}

export const notFound = () => apiError(404, "not_found", "Not found, or you don't have access to it.");

/** Optional string field: undefined when absent, an error message when the wrong type. */
export function optionalString(body: Record<string, unknown>, key: string): string | undefined | Error {
  const v = body[key];
  if (v === undefined || v === null) return undefined;
  if (typeof v !== "string") return new Error(`\`${key}\` must be a string.`);
  return v;
}

export function optionalId(body: Record<string, unknown>, key: string): string | undefined | Error {
  const v = optionalString(body, key);
  if (v instanceof Error || v === undefined) return v;
  return isUuid(v) ? v : new Error(`\`${key}\` must be an id.`);
}

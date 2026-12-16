import type { NextRequest } from "next/server";
import { apiError, callApi, isUuid, notFound, optionalId, optionalString, readBody } from "@/lib/api";
import type { Json } from "@/lib/supabase/database.types";

/**
 * GET /api/v1/boards/:id/items?group_id=&updated_since=&limit=&offset=
 * Items in board order, 100 at a time by default (up to 500).
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/v1/boards/[id]/items">) {
  const { id } = await ctx.params;
  if (!isUuid(id)) return notFound();
  const q = request.nextUrl.searchParams;

  const group = q.get("group_id");
  if (group !== null && !isUuid(group)) return apiError(400, "invalid", "`group_id` must be an id.");
  const since = q.get("updated_since");
  if (since !== null && Number.isNaN(Date.parse(since))) {
    return apiError(400, "invalid", "`updated_since` must be an ISO 8601 date and time.");
  }
  const limit = q.get("limit");
  const offset = q.get("offset");
  for (const [key, v] of [["limit", limit], ["offset", offset]] as const) {
    if (v !== null && !/^\d+$/.test(v)) return apiError(400, "invalid", `\`${key}\` must be a whole number.`);
  }

  return callApi(request, "api_items", {
    p_board: id,
    p_group: group ?? undefined,
    p_updated_since: since ? new Date(since).toISOString() : undefined,
    p_limit: limit ? Number(limit) : undefined,
    p_offset: offset ? Number(offset) : undefined,
  });
}

/** POST /api/v1/boards/:id/items {name, group_id?, parent_id?, values?} */
export async function POST(request: Request, ctx: RouteContext<"/api/v1/boards/[id]/items">) {
  const { id } = await ctx.params;
  if (!isUuid(id)) return notFound();
  const body = await readBody(request);
  if (body instanceof Response) return body;

  const name = optionalString(body, "name");
  const group = optionalId(body, "group_id");
  const parent = optionalId(body, "parent_id");
  for (const v of [name, group, parent]) if (v instanceof Error) return apiError(400, "invalid", v.message);
  if (!name) return apiError(400, "invalid", "`name` is required.");
  const values = body.values;
  if (values !== undefined && values !== null && (typeof values !== "object" || Array.isArray(values))) {
    return apiError(400, "invalid", "`values` must be an object of column id or title to value.");
  }

  return callApi(
    request,
    "api_create_item",
    {
      p_board: id,
      p_name: name as string,
      p_group: group as string | undefined,
      p_parent: parent as string | undefined,
      p_values: (values ?? undefined) as Json | undefined,
    },
    201,
  );
}

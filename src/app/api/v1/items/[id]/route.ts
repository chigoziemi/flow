import { apiError, callApi, isUuid, notFound, optionalId, optionalString, readBody } from "@/lib/api";
import type { Json } from "@/lib/supabase/database.types";

/** GET /api/v1/items/:id */
export async function GET(request: Request, ctx: RouteContext<"/api/v1/items/[id]">) {
  const { id } = await ctx.params;
  if (!isUuid(id)) return notFound();
  return callApi(request, "api_item", { p_item: id });
}

/** PATCH /api/v1/items/:id {name?, group_id?, values?}: only what's sent changes. */
export async function PATCH(request: Request, ctx: RouteContext<"/api/v1/items/[id]">) {
  const { id } = await ctx.params;
  if (!isUuid(id)) return notFound();
  const body = await readBody(request);
  if (body instanceof Response) return body;

  const name = optionalString(body, "name");
  const group = optionalId(body, "group_id");
  for (const v of [name, group]) if (v instanceof Error) return apiError(400, "invalid", v.message);
  const values = body.values;
  if (values !== undefined && values !== null && (typeof values !== "object" || Array.isArray(values))) {
    return apiError(400, "invalid", "`values` must be an object of column id or title to value.");
  }

  return callApi(request, "api_update_item", {
    p_item: id,
    p_name: name as string | undefined,
    p_group: group as string | undefined,
    p_values: (values ?? undefined) as Json | undefined,
  });
}

/** DELETE /api/v1/items/:id: moves it (and its subitems) to the trash for 30 days. */
export async function DELETE(request: Request, ctx: RouteContext<"/api/v1/items/[id]">) {
  const { id } = await ctx.params;
  if (!isUuid(id)) return notFound();
  return callApi(request, "api_trash_item", { p_item: id });
}

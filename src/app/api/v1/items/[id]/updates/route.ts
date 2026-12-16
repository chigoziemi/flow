import { apiError, callApi, isUuid, notFound, optionalString, readBody } from "@/lib/api";

/** GET /api/v1/items/:id/updates: the newest 100 updates, newest first. */
export async function GET(request: Request, ctx: RouteContext<"/api/v1/items/[id]/updates">) {
  const { id } = await ctx.params;
  if (!isUuid(id)) return notFound();
  return callApi(request, "api_item_updates", { p_item: id });
}

/** POST /api/v1/items/:id/updates {body}: posts an update as the token's owner. */
export async function POST(request: Request, ctx: RouteContext<"/api/v1/items/[id]/updates">) {
  const { id } = await ctx.params;
  if (!isUuid(id)) return notFound();
  const body = await readBody(request);
  if (body instanceof Response) return body;
  const text = optionalString(body, "body");
  if (text instanceof Error) return apiError(400, "invalid", text.message);
  if (!text?.trim()) return apiError(400, "invalid", "`body` is required.");
  return callApi(request, "api_post_update", { p_item: id, p_body: text }, 201);
}

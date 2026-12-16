import { callApi, isUuid, notFound } from "@/lib/api";

/** GET /api/v1/boards/:id: a board with its columns and groups. */
export async function GET(request: Request, ctx: RouteContext<"/api/v1/boards/[id]">) {
  const { id } = await ctx.params;
  if (!isUuid(id)) return notFound();
  return callApi(request, "api_board", { p_board: id });
}

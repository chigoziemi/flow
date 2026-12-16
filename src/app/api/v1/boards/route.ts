import { callApi } from "@/lib/api";

/** GET /api/v1/boards: every board the token's owner can open. */
export async function GET(request: Request) {
  return callApi(request, "api_boards", {});
}

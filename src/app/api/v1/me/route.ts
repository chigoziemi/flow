import { callApi } from "@/lib/api";

/** GET /api/v1/me: the person the token belongs to. */
export async function GET(request: Request) {
  return callApi(request, "api_me", {});
}

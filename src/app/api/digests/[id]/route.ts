import { api } from "@/server/api";
export async function GET(request: Request, ctx: RouteContext<"/api/digests/[id]">) {
  return api("digest", request, (await ctx.params).id);
}

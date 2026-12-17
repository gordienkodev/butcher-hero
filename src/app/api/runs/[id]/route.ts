import { api } from "@/server/api";
export async function GET(request: Request, ctx: RouteContext<"/api/runs/[id]">) {
  return api("run", request, (await ctx.params).id);
}

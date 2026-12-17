import { api } from "@/server/api";
export async function POST(request: Request) {
  return api("collect", request);
}

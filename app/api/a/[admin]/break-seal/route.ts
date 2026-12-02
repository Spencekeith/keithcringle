import type { NextRequest } from "next/server";
import { handle, json, readJson } from "@/lib/http";
import { breakSeal, resolveAdmin } from "@/lib/service";
import { getStore } from "@/lib/store";

export async function POST(req: NextRequest, ctx: RouteContext<"/api/a/[admin]/break-seal">) {
  return handle(async () => {
    const store = getStore();
    const drawId = await resolveAdmin(store, (await ctx.params).admin);
    const body = (await readJson(req)) as { confirm?: unknown };
    return json(await breakSeal(store, drawId, body?.confirm));
  });
}

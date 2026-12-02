import type { NextRequest } from "next/server";
import { handle, json } from "@/lib/http";
import { draw, resolveAdmin } from "@/lib/service";
import { getStore } from "@/lib/store";

/** Runs both draws. Returns [{ name, household, token }] only. 409 if already drawn. */
export async function POST(_req: NextRequest, ctx: RouteContext<"/api/a/[admin]/draw">) {
  return handle(async () => {
    const store = getStore();
    const { admin } = await ctx.params;
    return json(await draw(store, await resolveAdmin(store, admin), admin));
  });
}

import type { NextRequest } from "next/server";
import { handle, json } from "@/lib/http";
import { redraw, resolveAdmin } from "@/lib/service";
import { getStore } from "@/lib/store";

export async function POST(_req: NextRequest, ctx: RouteContext<"/api/a/[admin]/redraw">) {
  return handle(async () => {
    const store = getStore();
    await redraw(store, await resolveAdmin(store, (await ctx.params).admin));
    return json({ ok: true });
  });
}

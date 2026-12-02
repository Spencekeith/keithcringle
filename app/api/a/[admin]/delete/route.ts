import type { NextRequest } from "next/server";
import { handle, json, readJson } from "@/lib/http";
import { deleteDraw, resolveAdmin } from "@/lib/service";
import { getStore } from "@/lib/store";

export async function POST(req: NextRequest, ctx: RouteContext<"/api/a/[admin]/delete">) {
  return handle(async () => {
    const store = getStore();
    const { admin } = await ctx.params;
    const body = (await readJson(req)) as { confirm?: unknown };
    await deleteDraw(store, await resolveAdmin(store, admin), admin, body?.confirm);
    return json({ ok: true });
  });
}

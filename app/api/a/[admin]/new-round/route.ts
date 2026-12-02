import type { NextRequest } from "next/server";
import { handle, json, readJson } from "@/lib/http";
import { newRound, resolveAdmin } from "@/lib/service";
import { getStore } from "@/lib/store";

/** Starts the next round: this round's matches become "previous" for no-repeat. */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/a/[admin]/new-round">) {
  return handle(async () => {
    const store = getStore();
    const { admin } = await ctx.params;
    const body = (await readJson(req)) as { confirm?: unknown };
    await newRound(store, await resolveAdmin(store, admin), admin, body?.confirm);
    return json({ ok: true });
  });
}

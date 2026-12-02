import type { NextRequest } from "next/server";
import { handle, json, readJson } from "@/lib/http";
import { resolveAdmin, saveConfig, setupView } from "@/lib/service";
import { getStore } from "@/lib/store";

type Ctx = RouteContext<"/api/a/[admin]/config">;

export async function GET(_req: NextRequest, ctx: Ctx) {
  return handle(async () => {
    const store = getStore();
    return json(await setupView(store, await resolveAdmin(store, (await ctx.params).admin)));
  });
}

export async function PUT(req: NextRequest, ctx: Ctx) {
  return handle(async () => {
    const store = getStore();
    const drawId = await resolveAdmin(store, (await ctx.params).admin);
    return json({ config: await saveConfig(store, drawId, await readJson(req)) });
  });
}

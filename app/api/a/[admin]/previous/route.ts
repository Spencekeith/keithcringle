import type { NextRequest } from "next/server";
import { handle, json, readJson } from "@/lib/http";
import { resolveAdmin, savePrevious } from "@/lib/service";
import { getStore } from "@/lib/store";

/** The previous round's matches, entered by hand so no-repeat works the first time. */
export async function PUT(req: NextRequest, ctx: RouteContext<"/api/a/[admin]/previous">) {
  return handle(async () => {
    const store = getStore();
    const drawId = await resolveAdmin(store, (await ctx.params).admin);
    return json({ rows: await savePrevious(store, drawId, await readJson(req)) });
  });
}

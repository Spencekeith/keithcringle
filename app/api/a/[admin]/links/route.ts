import type { NextRequest } from "next/server";
import { handle, json } from "@/lib/http";
import { links, resolveAdmin } from "@/lib/service";
import { getStore } from "@/lib/store";

/** Tokens, opened status and wishlist status. No recipients unless the seal is broken. */
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/a/[admin]/links">) {
  return handle(async () => {
    const store = getStore();
    return json(await links(store, await resolveAdmin(store, (await ctx.params).admin)));
  });
}

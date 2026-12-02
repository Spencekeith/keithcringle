import type { NextRequest } from "next/server";
import { clientIp, handle, json, readJson } from "@/lib/http";
import { createDraw } from "@/lib/service";
import { getStore } from "@/lib/store";

/** Creates a draw. Returns the secret organizer token, once. */
export async function POST(req: NextRequest) {
  return handle(async () => json(await createDraw(getStore(), await readJson(req), clientIp(req))));
}

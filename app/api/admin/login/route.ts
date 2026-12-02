import type { NextRequest } from "next/server";
import { checkPassword } from "@/lib/auth";
import { handle, json, readJson } from "@/lib/http";
import { migrateLegacy } from "@/lib/service";
import { getStore } from "@/lib/store";

/**
 * Legacy sign-in for the draw that existed before Cringle. Checks ADMIN_PASSWORD,
 * moves that draw over (once), and returns its organizer token.
 */
export async function POST(req: NextRequest) {
  return handle(async () => {
    if (!process.env.ADMIN_PASSWORD) return json({ error: "There's no password sign-in on this site." }, 404);
    const body = (await readJson(req)) as { password?: unknown };
    const password = typeof body?.password === "string" ? body.password : "";
    if (!(await checkPassword(password))) {
      await new Promise((r) => setTimeout(r, 600)); // slow down guessing
      return json({ error: "That password isn't right." }, 401);
    }
    return json({ adminToken: await migrateLegacy(getStore()) });
  });
}

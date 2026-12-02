import { unstable_rethrow } from "next/navigation";
import { NextResponse, type NextRequest } from "next/server";
import { ServiceError } from "./service";

const NO_STORE = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: NO_STORE });
}

/** Runs a handler and turns errors into JSON. Never logs request or recipient data. */
export async function handle(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (e) {
    unstable_rethrow(e); // let Next's own control-flow errors (e.g. prerender bail-outs) through
    if (e instanceof ServiceError) return json({ error: e.message }, e.status);
    console.error("[cringle] request failed:", e instanceof Error ? e.name : "unknown error");
    return json({ error: "Something went wrong." }, 500);
  }
}

export async function readJson(req: NextRequest): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new ServiceError(400, "Expected a JSON body.");
  }
}

export function clientIp(req: NextRequest): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
}

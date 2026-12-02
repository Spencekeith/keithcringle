"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { input, primaryBtn } from "@/components/ui";

/**
 * Sign-in for the one draw that existed before Cringle had organizer links.
 * The password moves that draw over and lands you on its organizer page.
 */
export default function LegacyLoginPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <main className="flex min-h-dvh flex-col">
      <div className="candy-stripe" />
      <div className="flex flex-1 items-center justify-center bg-evergreen px-5 py-12">
        <form
          className="flex w-full max-w-sm flex-col gap-4 rounded-[14px] bg-cream p-6"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            const res = await fetch("/api/admin/login", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ password }),
            });
            const body = await res.json().catch(() => null);
            if (res.ok && body?.adminToken) return router.replace(`/a/${body.adminToken}`);
            setBusy(false);
            setError(body?.error ?? "Couldn't sign in.");
          }}
        >
          <p className="text-[13px] uppercase tracking-[0.12em] text-muted">Cringle</p>
          <h1 className="font-display text-3xl font-bold text-evergreen">Open your earlier draw</h1>
          <p className="text-sm leading-relaxed text-muted">
            Draws now open with a private organizer link instead of a password. Sign in once and you&apos;ll land on
            that link. Bookmark it.
          </p>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="pw" className="text-sm font-medium">Admin password</label>
            <input id="pw" type="password" autoComplete="current-password" className={input} value={password}
              onChange={(e) => setPassword(e.target.value)} />
          </div>
          {error && <p role="alert" className="text-sm text-cranberry">{error}</p>}
          <button type="submit" className={primaryBtn} disabled={busy || !password}>{busy ? "Checking…" : "Open my draw"}</button>
          <Link href="/" className="inline-flex min-h-11 items-center self-center px-2 text-sm text-muted underline">Start a new draw instead</Link>
        </form>
      </div>
    </main>
  );
}

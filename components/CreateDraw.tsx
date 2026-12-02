"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Preset, Theme } from "@/lib/types";
import { PRESETS } from "@/lib/words";
import { input, primaryBtn, readSavedDraws, type SavedDraw } from "./ui";

export default function CreateDraw() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [preset, setPreset] = useState<Preset>("family");
  const [theme, setTheme] = useState<Theme>("christmas");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<SavedDraw[]>([]);

  useEffect(() => {
    const id = setTimeout(() => setSaved(readSavedDraws()), 0);
    return () => clearTimeout(id);
  }, []);

  return (
    <div className="flex flex-col gap-5">
      <form
        className="flex flex-col gap-5 rounded-[14px] bg-cream p-6 text-ink"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          const res = await fetch("/api/draws", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ title, preset, theme }),
          });
          const body = await res.json().catch(() => null);
          if (res.ok && body?.adminToken) return router.push(`/a/${body.adminToken}`);
          setBusy(false);
          setError(body?.error ?? "Couldn't create the draw.");
        }}
      >
        <h2 className="font-display text-2xl font-medium text-evergreen">Start a draw</h2>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="new-title" className="text-sm font-medium">What&apos;s it called?</label>
          <input id="new-title" className={input} required maxLength={80} placeholder="e.g. Smith Family Christmas"
            value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">Who&apos;s in it?</legend>
          {PRESETS.map((p) => (
            <label
              key={p.id}
              className={`flex min-h-14 cursor-pointer items-start gap-3 rounded-[10px] border-[1.5px] bg-white px-3.5 py-3 ${
                preset === p.id ? "border-pine" : "border-field"
              }`}
            >
              <input type="radio" name="preset" className="mt-1 h-4 w-4 accent-pine" checked={preset === p.id} onChange={() => setPreset(p.id)} />
              <span className="flex flex-col gap-0.5">
                <span className="text-[15px] font-medium">{p.name}</span>
                <span className="text-[13px] leading-snug text-muted">{p.blurb}</span>
              </span>
            </label>
          ))}
          <p className="text-[13px] text-muted">This only sets the starting rules. You can change every rule afterwards.</p>
        </fieldset>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="new-theme" className="text-sm font-medium">Look</label>
          <select id="new-theme" className={`${input} pr-8`} value={theme} onChange={(e) => setTheme(e.target.value === "classic" ? "classic" : "christmas")}>
            <option value="christmas">Christmas</option>
            <option value="classic">Classic (any occasion)</option>
          </select>
        </div>

        {error && <p role="alert" className="text-sm text-cranberry">{error}</p>}
        <button type="submit" className={primaryBtn} disabled={busy || !title.trim()}>{busy ? "Creating…" : "Create the draw"}</button>
        <p className="text-[13px] leading-relaxed text-muted">
          No account needed. You&apos;ll get a private organizer link; keep it, because it&apos;s the only way back in.
        </p>
      </form>

      {saved.length > 0 && (
        <section className="flex flex-col gap-2 rounded-[14px] border border-sage/40 p-5">
          <h2 className="text-[13px] uppercase tracking-[0.12em] text-gold">Your draws on this device</h2>
          <ul className="flex flex-col">
            {saved.map((d) => (
              <li key={d.admin}>
                <Link href={`/a/${d.admin}`} className="flex min-h-11 items-center justify-between gap-3 text-[15px] text-cream underline-offset-4 hover:underline">
                  <span className="min-w-0 truncate">{d.title}</span>
                  <span aria-hidden="true">→</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

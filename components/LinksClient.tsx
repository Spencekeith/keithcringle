"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { FullListRow, LinksView } from "@/lib/service";
import { AdminHeader, TypedConfirm, card, dangerBtn, formatDate, secondaryBtn } from "./ui";

type Action = "break" | "redraw" | "next";

const CONFIRM: Record<Action, { title: string; body: string; word: string; action: string; path: string }> = {
  break: {
    title: "Break the seal?",
    body: "You'll see the full list, and everyone's private page will show a banner saying the organizer opened it. This can't be undone.",
    word: "BREAK",
    action: "Break the seal",
    path: "break-seal",
  },
  redraw: {
    title: "Redraw everything?",
    body: "Every link stops working. You'll go back to setup and draw again, then send everyone a new link. Wishlists and kid notes stay.",
    word: "REDRAW",
    action: "Wipe and start over",
    path: "redraw",
  },
  next: {
    title: "Start the next round?",
    body: "For next year or the next exchange. These matches are remembered for the no-repeat rule, then every link and wishlist is cleared. The people and rules stay.",
    word: "NEXT",
    action: "Start the next round",
    path: "new-round",
  },
};

export default function LinksClient() {
  const router = useRouter();
  const { admin } = useParams<{ admin: string }>();
  const api = `/api/a/${encodeURIComponent(admin)}`;
  const [view, setView] = useState<LinksView | null>(null);
  const [missing, setMissing] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [open, setOpen] = useState<Action | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    () =>
      fetch(`${api}/links`).then(async (res) => {
        if (res.status === 404) return setMissing(true);
        if (res.ok) setView(await res.json());
      }),
    [api],
  );

  useEffect(() => {
    load();
    const t = setInterval(load, 15_000);
    return () => clearInterval(t);
  }, [load]);

  async function copy(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied((c) => (c === key ? null : c)), 2000);
    } catch {
      window.prompt("Copy this:", text);
    }
  }

  async function run(action: Action) {
    const c = CONFIRM[action];
    setBusy(true);
    setError(null);
    const res = await fetch(`${api}/${c.path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ confirm: c.word }),
    });
    setBusy(false);
    if (!res.ok) return setError((await res.json().catch(() => null))?.error ?? "That didn't work.");
    setOpen(null);
    if (action === "break") return load();
    router.push(`/a/${admin}`);
  }

  if (missing) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-evergreen px-7 text-center text-cream">
        <h1 className="font-display text-3xl font-bold">This organizer link isn&apos;t valid</h1>
        <Link href="/" className="inline-flex min-h-11 items-center px-3 text-sm text-sage underline">Start a new draw</Link>
      </main>
    );
  }

  const origin = view?.baseUrl ?? (typeof window === "undefined" ? "" : window.location.origin);
  const linkHost = origin.replace(/^https?:\/\//, "");
  const total = view?.rows.length ?? 0;
  const pct = total ? Math.round(((view?.openedCount ?? 0) / total) * 100) : 0;
  const greeting = (name: string) => (view?.theme === "christmas" ? `Merry Christmas, ${name}!` : `Hi ${name}!`);
  const c = open ? CONFIRM[open] : null;

  return (
    <div className="themed min-h-dvh pb-16" data-theme={view?.theme ?? "christmas"}>
      <AdminHeader title={view?.title ?? null} step={3} admin={admin} />
      <main className="mx-auto flex max-w-[1160px] flex-col gap-6 px-4 py-8 sm:px-8">
        {!view ? (
          <p className="text-muted">Loading…</p>
        ) : !view.drawn ? (
          <section className={`${card} flex flex-col items-start gap-3 p-6`}>
            <h2 className="font-display text-2xl font-medium text-evergreen">Nothing drawn yet</h2>
            <p className="text-muted">Add the people and set the rules, then draw names.</p>
            <Link href={`/a/${admin}`} className={`${secondaryBtn} inline-flex items-center`}>← Back to setup</Link>
          </section>
        ) : (
          <>
            <section className={`${card} flex flex-wrap items-center justify-between gap-6 p-6`}>
              <div className="flex min-w-0 flex-[999_1_420px] items-center gap-4">
                <div className={`flex h-14 w-14 flex-none items-center justify-center rounded-full text-white ${view.sealBroken ? "bg-[#B9B09D]" : "bg-cranberry"}`}>
                  <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="4" y="11" width="16" height="10" rx="2" />
                    <path d={view.sealBroken ? "M8 11V7a4 4 0 0 1 7.5-2" : "M8 11V7a4 4 0 0 1 8 0v4"} />
                  </svg>
                </div>
                <div className="flex flex-col gap-1">
                  <h2 className="font-display text-[26px] font-medium text-evergreen">
                    {view.sealBroken ? "The seal is broken" : "Names are drawn and sealed"}
                  </h2>
                  <p className="text-sm leading-normal text-muted">
                    Drawn {formatDate(view.drawnAt, true)}{view.round > 1 ? ` · round ${view.round}` : ""}.{" "}
                    {view.sealBroken
                      ? `You opened the full list on ${formatDate(view.sealBrokenAt, true)}, and every private page now says so.`
                      : "The full list is saved and never shown here."}
                  </p>
                </div>
              </div>
              <div className="flex flex-[1_1_260px] flex-col gap-2">
                <div className="flex justify-between text-sm">
                  <span className="font-semibold">{view.openedCount} of {total} opened</span>
                  <span className="text-muted">Updates live</span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Links opened">
                  <div className="h-full bg-pine transition-all" style={{ width: `${pct}%` }} />
                </div>
              </div>
            </section>

            <section className={`${card} flex flex-col px-4 pb-4 pt-2 sm:px-6`}>
              <div className="flex flex-wrap items-baseline justify-between gap-3 pb-3 pt-4">
                <h2 className="font-display text-[22px] font-medium text-evergreen">Private links</h2>
                <p className="text-sm text-muted">
                  Links use <span className="font-mono text-ink">{linkHost}</span>. Send each one on its own, never in a group thread.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] border-collapse text-[15px]">
                  <thead>
                    <tr className="text-left text-[13px] text-muted">
                      <th scope="col" className="border-b border-line py-2.5 pr-2 font-medium">Person</th>
                      <th scope="col" className="border-b border-line px-2 py-2.5 font-medium">Link</th>
                      <th scope="col" className="border-b border-line px-2 py-2.5 font-medium">Status</th>
                      <th scope="col" className="border-b border-line px-2 py-2.5 font-medium">Wishlist</th>
                      <th scope="col" className="border-b border-line py-2.5 pl-2"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {view.rows.map((r) => {
                      const url = `${origin}/r/${r.token}`;
                      const message = `${greeting(r.name)} Your gift tag for ${view.title} is here: ${url}\n\nIt's just for you, so please don't forward it.`;
                      return (
                        <tr key={r.token}>
                          <td className="border-b border-line-soft py-3 pr-2">
                            <span className="flex flex-col gap-0.5">
                              <span className="font-semibold">{r.name}</span>
                              <span className="text-[13px] text-muted">{r.household}</span>
                            </span>
                          </td>
                          <td className="border-b border-line-soft px-2 py-3 font-mono text-sm text-ink">/r/{r.token}</td>
                          <td className="border-b border-line-soft px-2 py-3">
                            <span className={`inline-block rounded-full px-3 py-1 text-[13px] font-semibold ${r.openedAt ? "bg-mint text-pine" : "bg-line-soft text-muted"}`}>
                              {r.openedAt ? `Opened ${formatDate(r.openedAt)}` : "Not opened"}
                            </span>
                          </td>
                          <td className="border-b border-line-soft px-2 py-3 text-muted">{r.hasWishlist ? "Added" : "Not yet"}</td>
                          <td className="border-b border-line-soft py-3 pl-2 text-right">
                            <span className="inline-flex gap-2">
                              <button type="button" className={`${secondaryBtn} min-w-[112px]`} aria-label={`Copy ${r.name}'s link`} onClick={() => copy(url, `l-${r.token}`)}>
                                {copied === `l-${r.token}` ? "Copied" : "Copy link"}
                              </button>
                              <button type="button" className={`${secondaryBtn} min-w-[132px]`} aria-label={`Copy a message for ${r.name}`} onClick={() => copy(message, `m-${r.token}`)}>
                                {copied === `m-${r.token}` ? "Copied" : "Copy message"}
                              </button>
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            {view.sealBroken && view.fullList && <FullList rows={view.fullList} />}

            <section className={`${card} flex flex-wrap items-center justify-between gap-4 p-6`}>
              <div className="flex min-w-0 flex-1 basis-72 flex-col gap-1">
                <h2 className="font-display text-[22px] font-medium text-evergreen">Doing this again next time?</h2>
                <p className="text-sm leading-normal text-muted">
                  Start the next round when this exchange is over. The people and rules carry over, and these matches won&apos;t repeat.
                </p>
              </div>
              <button type="button" className={secondaryBtn} onClick={() => { setError(null); setOpen("next"); }}>Start the next round</button>
            </section>

            <section className="flex flex-col gap-4 rounded-[14px] border-[1.5px] border-[#E3B7B3] bg-[#FBF3F1] p-6">
              <h2 className="font-display text-[22px] font-medium text-[#7E1712]">If something goes wrong</h2>
              <div className="grid gap-5 sm:grid-cols-2">
                <div className="flex flex-col items-start gap-2.5">
                  <button type="button" disabled={view.sealBroken} onClick={() => { setError(null); setOpen("break"); }} className={dangerBtn}>
                    {view.sealBroken ? "Seal already broken" : "Break the seal"}
                  </button>
                  <p className="text-sm leading-normal text-[#5A5347]">
                    Shows the full list for troubleshooting. Every private page will then say the seal was broken, so nobody can peek quietly.
                  </p>
                </div>
                <div className="flex flex-col items-start gap-2.5">
                  <button type="button" disabled={!view.canRedraw} onClick={() => { setError(null); setOpen("redraw"); }} className={dangerBtn}>
                    Redraw everything
                  </button>
                  <p className="text-sm leading-normal text-[#5A5347]">
                    {view.canRedraw
                      ? "Throws away this draw and every link. Wishlists and kid notes are kept."
                      : `Locked because ${view.openedCount} ${view.openedCount === 1 ? "person has" : "people have"} already opened their link. Breaking the seal unlocks it.`}
                  </p>
                </div>
              </div>
            </section>
          </>
        )}
      </main>

      {c && open && (
        <TypedConfirm
          open
          onClose={() => setOpen(null)}
          title={c.title}
          body={c.body}
          word={c.word}
          action={c.action}
          busy={busy}
          error={error}
          onConfirm={() => run(open)}
        />
      )}
    </div>
  );
}

function FullList({ rows }: { rows: FullListRow[] }) {
  const anyKids = rows.some((r) => r.kids.length > 0);
  return (
    <section className={`${card} flex flex-col px-4 pb-4 pt-2 sm:px-6`}>
      <h2 className="pb-3 pt-4 font-display text-[22px] font-medium text-evergreen">The full list</h2>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] border-collapse text-[15px]">
          <thead>
            <tr className="text-left text-[13px] text-muted">
              <th scope="col" className="border-b border-line py-2.5 pr-2 font-medium">Giver</th>
              <th scope="col" className="border-b border-line px-2 py-2.5 font-medium">Buys for</th>
              {anyKids && <th scope="col" className="border-b border-line px-2 py-2.5 font-medium">Kid (shared with their group)</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.giver + r.household}>
                <td className="border-b border-line-soft py-3 pr-2">
                  <span className="font-semibold">{r.giver}</span> <span className="text-[13px] text-muted">· {r.household}</span>
                </td>
                <td className="border-b border-line-soft px-2 py-3">{r.buysFor}</td>
                {anyKids && <td className="border-b border-line-soft px-2 py-3 text-muted">{r.kids.length ? r.kids.join(", ") : "None"}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

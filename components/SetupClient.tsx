"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { kidGivers, readyCheck } from "@/lib/draw";
import { randomId } from "@/lib/random";
import type { SetupView } from "@/lib/service";
import type { Assignment, Config, Household } from "@/lib/types";
import { words } from "@/lib/words";
import { AdminHeader, Modal, Switch, TypedConfirm, card, forgetDraw, input, primaryBtn, rememberDraw, secondaryBtn } from "./ui";

type SaveState = "idle" | "saving" | "saved" | "error";
type Update = (fn: (c: Config) => void) => void;

function blankName(c: Config): string | null {
  if (!c.title.trim()) return "The draw needs a name.";
  for (const h of c.households) {
    if (!h.name.trim()) return "Every group needs a name.";
    for (const p of [...h.adults, ...h.kids]) if (!p.name.trim()) return `Fill in every name in ${h.name} to save.`;
  }
  return null;
}

export default function SetupClient() {
  const router = useRouter();
  const { admin } = useParams<{ admin: string }>();
  const api = `/api/a/${encodeURIComponent(admin)}`;
  const [view, setView] = useState<Omit<SetupView, "config" | "previous"> | null>(null);
  const [config, setConfig] = useState<Config | null>(null);
  const [history, setHistory] = useState<Assignment[]>([]);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [drawError, setDrawError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<"missing" | "failed" | null>(null);
  const [copied, setCopied] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const pending = useRef<Config | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inflight = useRef<Promise<boolean>>(Promise.resolve(true));

  useEffect(() => {
    fetch(`${api}/config`).then(async (res) => {
      if (res.status === 404) return setLoadError("missing");
      if (!res.ok) return setLoadError("failed");
      const { config: c, previous, ...rest } = (await res.json()) as SetupView;
      setView(rest);
      setConfig(c);
      setHistory(previous);
      rememberDraw(admin, c.title);
    });
  }, [api, admin]);

  const flush = useCallback(async (): Promise<boolean> => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const body = pending.current;
    if (!body) return inflight.current;
    pending.current = null;
    const run = (async () => {
      const res = await fetch(`${api}/config`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        setSaveState("error");
        setSaveMsg((await res.json().catch(() => null))?.error ?? "Couldn't save.");
        return false;
      }
      setSaveState("saved");
      setSaveMsg(null);
      rememberDraw(admin, body.title);
      return true;
    })();
    inflight.current = run;
    return run;
  }, [api, admin]);

  const update: Update = (fn) => {
    if (!config) return;
    const next = structuredClone(config);
    fn(next);
    setConfig(next);
    const blank = blankName(next);
    if (blank) {
      pending.current = null;
      if (timer.current) clearTimeout(timer.current);
      setSaveState("error");
      setSaveMsg(blank);
      return;
    }
    pending.current = next;
    setSaveState("saving");
    setSaveMsg(null);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 600);
  };

  const ready = useMemo(() => (config ? readyCheck(config, history) : null), [config, history]);
  const drawn = view?.drawn ?? false;
  const canDraw = !!ready?.ok && !drawn && saveState !== "error" && !drawing;

  async function doDraw() {
    setDrawing(true);
    setDrawError(null);
    const saved = await flush();
    if (!saved) {
      setDrawing(false);
      setConfirmOpen(false);
      return setDrawError("Fix the save error first.");
    }
    const res = await fetch(`${api}/draw`, { method: "POST" });
    if (res.ok || res.status === 409) return router.push(`/a/${admin}/links`);
    setDrawing(false);
    setConfirmOpen(false);
    setDrawError((await res.json().catch(() => null))?.error ?? "The draw failed.");
  }

  async function doDelete() {
    setDeleting(true);
    setDeleteError(null);
    const res = await fetch(`${api}/delete`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ confirm: "DELETE" }),
    });
    if (!res.ok) {
      setDeleting(false);
      return setDeleteError((await res.json().catch(() => null))?.error ?? "Couldn't delete the draw.");
    }
    forgetDraw(admin);
    router.replace("/");
  }

  if (loadError) {
    return (
      <main className="flex min-h-dvh flex-col bg-evergreen text-cream">
        <div className="candy-stripe" />
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-7 text-center">
          <h1 className="font-display text-3xl font-bold">
            {loadError === "missing" ? "This organizer link isn't valid" : "Something went wrong"}
          </h1>
          <p className="max-w-sm text-[15px] leading-relaxed text-sage">
            {loadError === "missing"
              ? "Check the link you saved. Draws are also removed about 13 months after their last round."
              : "Refresh to try again."}
          </p>
          <Link href="/" className="mt-2 inline-flex min-h-11 items-center px-3 text-sm text-sage underline">Start a new draw</Link>
        </div>
      </main>
    );
  }

  const w = config ? words(config) : null;
  const kidDraw = config?.rules.kidDraw ?? false;
  const adminUrl = `${view?.baseUrl ?? (typeof window === "undefined" ? "" : window.location.origin)}/a/${admin}`;

  return (
    <div className="themed min-h-dvh pb-16" data-theme={config?.theme ?? "christmas"}>
      <AdminHeader title={config?.title ?? null} step={1} admin={admin} />
      {!config || !ready || !w ? (
        <p className="mx-auto max-w-[1160px] px-8 py-10 text-muted">Loading…</p>
      ) : (
        <main className="mx-auto flex max-w-[1160px] flex-wrap items-start gap-7 px-4 py-8 sm:px-8">
          <section className="flex min-w-0 flex-[999_1_560px] flex-col gap-5">
            <div className={`${card} flex flex-wrap items-center justify-between gap-3 p-5`}>
              <p className="min-w-0 flex-1 basis-64 text-[15px] leading-relaxed">
                <strong className="font-semibold">This page&apos;s link is your key.</strong> Bookmark it. There&apos;s no
                account or password, so anyone with this link can manage the draw.
              </p>
              <button
                type="button"
                className={secondaryBtn}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(adminUrl);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  } catch {
                    window.prompt("Copy your organizer link:", adminUrl);
                  }
                }}
              >
                {copied ? "Copied" : "Copy organizer link"}
              </button>
            </div>

            {drawn && (
              <div className={`${card} flex flex-wrap items-center justify-between gap-3 p-5`}>
                <p className="text-[15px]">
                  <strong className="font-semibold">Names are drawn.</strong> People and rules are locked now.
                </p>
                <Link href={`/a/${admin}/links`} className={`${secondaryBtn} inline-flex items-center`}>
                  Go to the links →
                </Link>
              </div>
            )}
            <div className="flex flex-wrap items-baseline justify-between gap-4">
              <h2 className="font-display text-[28px] font-medium text-evergreen">{w.Units}</h2>
              <p className="text-sm text-muted">
                {drawn ? "Locked after the draw" : kidDraw ? "Tap a kid to sit them out" : `Add everyone who's taking part`}
              </p>
            </div>

            {config.households.map((h, hi) => (
              <HouseholdCard
                key={h.id}
                household={h}
                unit={w.unit}
                kidDraw={kidDraw}
                locked={drawn}
                editing={editing === h.id}
                onEdit={() => setEditing(editing === h.id ? null : h.id)}
                onChange={(fn) => update((c) => fn(c.households[hi]))}
                onRemove={() => {
                  if (!window.confirm(`Remove ${h.name || `this ${w.unit}`}?`)) return;
                  setEditing(null);
                  update((c) => void c.households.splice(hi, 1));
                }}
              />
            ))}

            {!drawn && (
              <button
                type="button"
                className="min-h-[52px] rounded-[14px] border-[1.5px] border-dashed border-[#9C9381] p-4 text-[15px] font-medium text-evergreen hover:bg-cream"
                onClick={() => {
                  const id = randomId("h-");
                  update((c) =>
                    void c.households.push({ id, name: `New ${w.unit}`, adults: [{ id: randomId("p-"), name: "" }], kids: [] }),
                  );
                  setEditing(id);
                }}
              >
                + Add a {w.unit}
              </button>
            )}

            <FixedMatches config={config} locked={drawn} update={update} />
            <Exclusions config={config} locked={drawn} update={update} />
            <LastRound key={JSON.stringify(history)} api={api} config={config} history={history} onSaved={setHistory} />

            <section className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <p className="text-sm text-muted">Done with this draw? Deleting removes everyone&apos;s links, wishlists and notes.</p>
              <button type="button" className="min-h-11 px-1 text-sm font-medium text-cranberry underline" onClick={() => setDeleteOpen(true)}>
                Delete this draw
              </button>
            </section>
          </section>

          <aside className="flex min-w-0 flex-[1_1_340px] flex-col gap-5">
            <section className={`${card} flex flex-col gap-3.5 p-[22px]`}>
              <h2 className="font-display text-[22px] font-medium text-evergreen">The details</h2>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="title" className="text-sm font-medium">Draw name</label>
                <input id="title" className={input} maxLength={80} value={config.title}
                  onChange={(e) => update((c) => void (c.title = e.target.value))} />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="date" className="text-sm font-medium">Gift exchange date</label>
                <input id="date" className={input} placeholder="e.g. Christmas Eve" value={config.exchangeDate}
                  onChange={(e) => update((c) => void (c.exchangeDate = e.target.value))} />
              </div>
              <div className={`grid gap-3 ${kidDraw ? "grid-cols-2" : ""}`}>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="ab" className="text-sm font-medium">{kidDraw ? "Adult budget" : "Budget"}</label>
                  <input id="ab" className={input} placeholder="$50" value={config.budgets.adult}
                    onChange={(e) => update((c) => void (c.budgets.adult = e.target.value))} />
                </div>
                {kidDraw && (
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="kb" className="text-sm font-medium">Kid budget</label>
                    <input id="kb" className={input} placeholder="$30" value={config.budgets.kid}
                      onChange={(e) => update((c) => void (c.budgets.kid = e.target.value))} />
                  </div>
                )}
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="theme" className="text-sm font-medium">Look</label>
                <select id="theme" className={`${input} pr-8`} value={config.theme}
                  onChange={(e) => update((c) => void (c.theme = e.target.value === "classic" ? "classic" : "christmas"))}>
                  <option value="christmas">Christmas</option>
                  <option value="classic">Classic (any occasion)</option>
                </select>
              </div>
              <p className="min-h-5 text-[13px] text-muted" aria-live="polite">
                {saveState === "saving" ? "Saving…" : saveState === "saved" ? "All changes saved" : ""}
                {saveState === "error" && <span className="text-cranberry">{saveMsg}</span>}
              </p>
            </section>

            <section className={`${card} flex flex-col gap-1.5 p-[22px]`}>
              <h2 className="mb-1.5 font-display text-[22px] font-medium text-evergreen">Rules</h2>
              <Switch label="Nobody draws themselves" sub="Always on" checked disabled />
              <Switch
                label={`Nobody draws their own ${w.unit}`}
                sub={config.rules.sameGroup ? `Partners and ${w.unit} members never get each other` : "Off: anyone can draw anyone"}
                checked={config.rules.sameGroup}
                disabled={drawn}
                onChange={(v) => update((c) => void (c.rules.sameGroup = v))}
              />
              <Switch
                label="No repeat of last time's match"
                sub={history.length ? "Checked against the last round" : "Nothing to check against yet"}
                checked={config.rules.noRepeat}
                disabled={drawn}
                onChange={(v) => update((c) => void (c.rules.noRepeat = v))}
              />
              <Switch
                label="Kid draw"
                sub={kidDraw ? `Each ${w.unit} also covers a kid` : "Off: one exchange, no kids"}
                checked={kidDraw}
                disabled={drawn}
                onChange={(v) => update((c) => void (c.rules.kidDraw = v))}
              />
              {kidDraw && (
                <Switch
                  label="Parents don't draw their own kids"
                  sub={`Kids always go to another ${w.unit}`}
                  checked={config.rules.ownKids}
                  disabled={drawn}
                  onChange={(v) => update((c) => void (c.rules.ownKids = v))}
                />
              )}
            </section>

            <section className="flex flex-col gap-4 rounded-[14px] bg-evergreen p-[22px] text-cream">
              <h2 className="font-display text-[22px] font-medium">Ready check</h2>
              <dl className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-0.5">
                  <dt className="text-[13px] text-sage">{kidDraw ? "Adults in exchange" : "People in exchange"}</dt>
                  <dd className="font-display text-[32px]">{ready.adultCount}</dd>
                </div>
                {kidDraw && (
                  <div className="flex flex-col gap-0.5">
                    <dt className="text-[13px] text-sage">Kids / {w.units}</dt>
                    <dd className="font-display text-[32px]">{ready.kidCount} / {ready.giverCount}</dd>
                  </div>
                )}
              </dl>
              <p
                role="status"
                className={`rounded-[10px] px-3.5 py-3 text-sm leading-[1.45] ${
                  ready.level === "ok" ? "bg-pine" : ready.level === "info" ? "bg-[#FCEFD6] text-[#5C3900]" : "bg-[#FBE3E1] text-[#7E1712]"
                }`}
              >
                {ready.level === "error" && ready.adultCount >= 2 && <strong className="font-semibold">Can&apos;t draw yet. </strong>}
                {ready.message}
              </p>
              {drawError && <p role="alert" className="rounded-[10px] bg-[#FBE3E1] px-3.5 py-3 text-sm text-[#7E1712]">{drawError}</p>}
              <button type="button" className={primaryBtn} disabled={!canDraw} onClick={() => setConfirmOpen(true)}>
                {drawn ? "Already drawn" : "Draw names"}
              </button>
              <p className="text-[13px] leading-normal text-sage">
                Results are sealed the moment they&apos;re drawn. Nobody sees the full list, including you.
              </p>
            </section>
          </aside>
        </main>
      )}

      <Modal open={confirmOpen} onClose={() => !drawing && setConfirmOpen(false)} label="Confirm the draw">
        <div className="flex flex-col gap-4">
          <h2 className="font-display text-2xl font-medium text-evergreen">Draw names?</h2>
          <p className="text-[15px] leading-relaxed">This seals the draw. You won&apos;t be able to see who has whom.</p>
          <div className="flex flex-wrap justify-end gap-3">
            <button type="button" className={secondaryBtn} disabled={drawing} onClick={() => setConfirmOpen(false)}>
              Cancel
            </button>
            <button type="button" className={`${primaryBtn} min-h-11 text-[15px]`} disabled={drawing} onClick={doDraw}>
              {drawing ? "Drawing…" : "Draw and seal"}
            </button>
          </div>
        </div>
      </Modal>

      <TypedConfirm
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Delete this draw?"
        body="Every private link stops working, and the people, wishlists and notes are removed. This can't be undone."
        word="DELETE"
        action="Delete the draw"
        busy={deleting}
        error={deleteError}
        onConfirm={doDelete}
      />
    </div>
  );
}

const chipIn =
  "min-h-11 rounded-full border-[1.5px] border-pine bg-white px-4 py-2 text-[15px] font-medium text-evergreen disabled:cursor-not-allowed";
const chipOut =
  "min-h-11 rounded-full border-[1.5px] border-dashed border-[#9C9381] bg-transparent px-4 py-2 text-[15px] font-medium text-[#6B6457] line-through disabled:cursor-not-allowed";

function HouseholdCard({
  household: h,
  unit,
  kidDraw,
  locked,
  editing,
  onEdit,
  onChange,
  onRemove,
}: {
  household: Household;
  unit: string;
  kidDraw: boolean;
  locked: boolean;
  editing: boolean;
  onEdit: () => void;
  onChange: (fn: (h: Household) => void) => void;
  onRemove: () => void;
}) {
  if (editing && !locked) {
    return (
      <article className={`${card} flex flex-col gap-4 px-[22px] py-5`}>
        <div className="flex flex-wrap gap-4">
          <div className="flex min-w-[180px] flex-[2] flex-col gap-1.5">
            <label htmlFor={`${h.id}-name`} className="text-sm font-medium">Name of this {unit}</label>
            <input id={`${h.id}-name`} className={input} value={h.name} onChange={(e) => onChange((x) => void (x.name = e.target.value))} />
          </div>
          <div className="flex min-w-[140px] flex-1 flex-col gap-1.5">
            <label htmlFor={`${h.id}-tag`} className="text-sm font-medium">Label (optional)</label>
            <input id={`${h.id}-tag`} className={input} placeholder="e.g. Grandparents" value={h.tag ?? ""}
              onChange={(e) => onChange((x) => void (x.tag = e.target.value))} />
          </div>
        </div>

        <PeopleEditor
          title={kidDraw ? "Adults" : "People"}
          one={kidDraw ? "Adult" : "Person"}
          people={h.adults}
          addLabel={kidDraw ? "+ Add adult" : "+ Add person"}
          onName={(i, v) => onChange((x) => void (x.adults[i].name = v))}
          onRemove={(i) => onChange((x) => void x.adults.splice(i, 1))}
          onAdd={() => onChange((x) => void x.adults.push({ id: randomId("p-"), name: "" }))}
        />
        {kidDraw && (
          <>
            <PeopleEditor
              title="Kids"
              one="Kid"
              people={h.kids}
              addLabel="+ Add kid"
              onName={(i, v) => onChange((x) => void (x.kids[i].name = v))}
              onRemove={(i) => onChange((x) => void x.kids.splice(i, 1))}
              onAdd={() => onChange((x) => void x.kids.push({ id: randomId("k-"), name: "", optedOut: false }))}
            />
            <label className="flex min-h-11 items-center gap-2.5 text-[15px]">
              <input
                type="checkbox"
                className="h-5 w-5 accent-pine"
                checked={!!h.skipKids}
                onChange={(e) =>
                  onChange((x) => {
                    if (e.target.checked) x.skipKids = true;
                    else delete x.skipKids;
                  })
                }
              />
              Sits out the kid draw (doesn&apos;t cover a kid)
            </label>
          </>
        )}

        <div className="flex flex-wrap justify-between gap-3 border-t border-dashed border-line pt-4">
          <button type="button" className="min-h-11 px-1 text-sm font-medium text-cranberry underline" onClick={onRemove}>
            Remove this {unit}
          </button>
          <button type="button" className={secondaryBtn} onClick={onEdit}>Done</button>
        </div>
      </article>
    );
  }

  return (
    <article className={`${card} flex flex-col gap-3.5 px-[22px] py-5`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h3 className="font-display text-[22px] font-medium text-evergreen">{h.name}</h3>
          {h.tag && (
            <span className="rounded-full bg-mint px-2.5 py-1 text-xs font-semibold uppercase tracking-[0.06em] text-pine">{h.tag}</span>
          )}
        </div>
        {!locked && (
          <button type="button" className="min-h-11 px-1 text-sm text-muted hover:text-ink" onClick={onEdit} aria-label={`Edit ${h.name}`}>
            Edit
          </button>
        )}
      </div>
      {h.adults.length === 0 ? (
        <p className="text-sm text-muted">Nobody here yet.{locked ? "" : " Choose Edit to add people."}</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {h.adults.map((a) => (
            <span key={a.id} className="inline-flex items-center rounded-full bg-evergreen px-3.5 py-2 text-[15px] font-medium text-cream">
              {a.name || "(no name)"}
            </span>
          ))}
        </div>
      )}
      {kidDraw && h.kids.length > 0 && (
        <div className="flex flex-col gap-2 border-t border-dashed border-line pt-3">
          <p className="text-[13px] text-muted">Kids</p>
          <div className="flex flex-wrap gap-2">
            {h.kids.map((k, ki) => (
              <button
                key={k.id}
                type="button"
                aria-pressed={k.optedOut}
                disabled={locked}
                className={k.optedOut ? chipOut : chipIn}
                onClick={() => onChange((x) => void (x.kids[ki].optedOut = !x.kids[ki].optedOut))}
              >
                {k.optedOut ? `${k.name || "(no name)"} · sitting out` : k.name || "(no name)"}
              </button>
            ))}
          </div>
        </div>
      )}
      {kidDraw && h.skipKids && <p className="text-sm text-muted">In the main exchange only. Not covering a kid.</p>}
    </article>
  );
}

function PeopleEditor({
  title,
  one,
  people,
  addLabel,
  onName,
  onRemove,
  onAdd,
}: {
  title: string;
  one: string;
  people: { id: string; name: string }[];
  addLabel: string;
  onName: (i: number, v: string) => void;
  onRemove: (i: number) => void;
  onAdd: () => void;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-medium">{title}</legend>
      {people.map((p, i) => (
        <div key={p.id} className="flex gap-2">
          <label htmlFor={p.id} className="sr-only">{`${one} ${i + 1} name`}</label>
          <input id={p.id} className={input} value={p.name} placeholder="Name" maxLength={40} onChange={(e) => onName(i, e.target.value)} />
          <button
            type="button"
            className="min-h-11 min-w-11 rounded-[10px] border border-field bg-white text-muted hover:text-cranberry"
            aria-label={`Remove ${p.name || `this ${one.toLowerCase()}`}`}
            onClick={() => onRemove(i)}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="mx-auto h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
      ))}
      <button type="button" className="min-h-11 self-start px-1 text-sm font-medium text-evergreen underline" onClick={onAdd}>
        {addLabel}
      </button>
    </fieldset>
  );
}

const select = `${input} pr-8`;
const summaryCls = "flex min-h-11 cursor-pointer list-none items-center justify-between gap-3";
const summaryTitle = "font-display text-[22px] font-medium text-evergreen";

function FixedMatches({ config, locked, update }: { config: Config; locked: boolean; update: Update }) {
  const pins = config.pins ?? { adults: {}, kids: {} };
  const w = words(config);
  const adults = config.households.flatMap((h) => h.adults.map((a) => ({ ...a, h })));
  const kids = config.rules.kidDraw
    ? config.households.flatMap((h) => h.kids.filter((k) => !k.optedOut).map((k) => ({ ...k, h })))
    : [];
  const givers = kidGivers(config);
  const count = Object.keys(pins.adults).length + (config.rules.kidDraw ? Object.keys(pins.kids).length : 0);
  const takenAdults = new Map(Object.entries(pins.adults).map(([g, r]) => [r, g]));
  const takenKids = new Map(Object.entries(pins.kids).map(([h, k]) => [k, h]));
  if (adults.length < 2) return null;

  const setPin = (kind: "adults" | "kids", key: string, value: string) =>
    update((c) => {
      c.pins ??= { adults: {}, kids: {} };
      if (value) c.pins[kind][key] = value;
      else delete c.pins[kind][key];
    });

  return (
    <details className={`${card} p-5`} open={count > 0 ? true : undefined}>
      <summary className={summaryCls}>
        <span className={summaryTitle}>Fixed matches</span>
        <span className="text-sm text-muted">{count ? `${count} fixed` : "Optional"}</span>
      </summary>
      <div className="mt-3 flex flex-col gap-5">
        <p className="text-sm leading-relaxed text-muted">
          Force a match and the rest is still drawn at random. A fixed match skips the no-repeat rule, but no other
          rule. You&apos;ll know these matches; everything else stays sealed.
        </p>
        <fieldset className="grid gap-3 sm:grid-cols-2" disabled={locked}>
          <legend className="mb-2 text-sm font-medium">Who each person buys for</legend>
          {adults.map((a) => (
            <div key={a.id} className="flex flex-col gap-1">
              <label htmlFor={`pin-${a.id}`} className="text-sm">{a.name}</label>
              <select id={`pin-${a.id}`} className={select} value={pins.adults[a.id] ?? ""}
                onChange={(e) => setPin("adults", a.id, e.target.value)}>
                <option value="">Random</option>
                {adults.filter((o) => o.id !== a.id && !(config.rules.sameGroup && o.h.id === a.h.id)).map((o) => {
                  const by = takenAdults.get(o.id);
                  return (
                    <option key={o.id} value={o.id} disabled={!!by && by !== a.id}>
                      {o.name}{by && by !== a.id ? " (taken)" : ""}
                    </option>
                  );
                })}
              </select>
            </div>
          ))}
        </fieldset>
        {kids.length > 0 && givers.length > 0 && (
          <fieldset className="grid gap-3 sm:grid-cols-2" disabled={locked}>
            <legend className="mb-2 text-sm font-medium">Which kid each {w.unit} covers</legend>
            {givers.map((h) => (
              <div key={h.id} className="flex flex-col gap-1">
                <label htmlFor={`pink-${h.id}`} className="text-sm">{h.name}</label>
                <select id={`pink-${h.id}`} className={select} value={pins.kids[h.id] ?? ""}
                  onChange={(e) => setPin("kids", h.id, e.target.value)}>
                  <option value="">Random</option>
                  {kids.filter((k) => !(config.rules.ownKids && k.h.id === h.id)).map((k) => {
                    const by = takenKids.get(k.id);
                    return (
                      <option key={k.id} value={k.id} disabled={!!by && by !== h.id}>
                        {k.name}{by && by !== h.id ? " (taken)" : ""}
                      </option>
                    );
                  })}
                </select>
              </div>
            ))}
          </fieldset>
        )}
      </div>
    </details>
  );
}

function Exclusions({ config, locked, update }: { config: Config; locked: boolean; update: Update }) {
  const adults = config.households.flatMap((h) => h.adults);
  const name = new Map(adults.map((a) => [a.id, a.name]));
  const [giver, setGiver] = useState("");
  const [recipient, setRecipient] = useState("");
  const [both, setBoth] = useState(true);
  const list = config.exclusions ?? [];
  if (adults.length < 3) return null;

  const add = () => {
    if (!giver || !recipient || giver === recipient) return;
    update((c) => {
      const has = (g: string, r: string) => c.exclusions.some((e) => e.giverId === g && e.recipientId === r);
      c.exclusions ??= [];
      if (!has(giver, recipient)) c.exclusions.push({ giverId: giver, recipientId: recipient });
      if (both && !has(recipient, giver)) c.exclusions.push({ giverId: recipient, recipientId: giver });
    });
    setRecipient("");
  };

  return (
    <details className={`${card} p-5`} open={list.length > 0 ? true : undefined}>
      <summary className={summaryCls}>
        <span className={summaryTitle}>Exclusions</span>
        <span className="text-sm text-muted">{list.length ? `${list.length} set` : "Optional"}</span>
      </summary>
      <div className="mt-3 flex flex-col gap-4">
        <p className="text-sm leading-relaxed text-muted">Keep specific people from drawing each other, on top of the rules.</p>
        {list.length > 0 && (
          <ul className="flex flex-col">
            {list.map((e) => (
              <li key={`${e.giverId}>${e.recipientId}`} className="flex items-center justify-between gap-3 border-b border-line-soft py-1">
                <span className="text-[15px]">
                  <strong className="font-semibold">{name.get(e.giverId)}</strong> can&apos;t draw{" "}
                  <strong className="font-semibold">{name.get(e.recipientId)}</strong>
                </span>
                {!locked && (
                  <button
                    type="button"
                    className="min-h-11 px-2 text-sm text-muted underline hover:text-cranberry"
                    aria-label={`Remove: ${name.get(e.giverId)} can't draw ${name.get(e.recipientId)}`}
                    onClick={() =>
                      update((c) => {
                        c.exclusions = c.exclusions.filter((x) => !(x.giverId === e.giverId && x.recipientId === e.recipientId));
                      })
                    }
                  >
                    Remove
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {!locked && (
          <div className="flex flex-col gap-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1">
                <label htmlFor="ex-giver" className="text-sm">This person</label>
                <select id="ex-giver" className={select} value={giver} onChange={(e) => setGiver(e.target.value)}>
                  <option value="">Choose…</option>
                  {adults.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="ex-recipient" className="text-sm">can&apos;t draw</label>
                <select id="ex-recipient" className={select} value={recipient} onChange={(e) => setRecipient(e.target.value)}>
                  <option value="">Choose…</option>
                  {adults.filter((a) => a.id !== giver).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex min-h-11 items-center gap-2.5 text-[15px]">
                <input type="checkbox" className="h-5 w-5 accent-pine" checked={both} onChange={(e) => setBoth(e.target.checked)} />
                And the other way round
              </label>
              <button type="button" className={secondaryBtn} disabled={!giver || !recipient} onClick={add}>Add exclusion</button>
            </div>
          </div>
        )}
      </div>
    </details>
  );
}

function LastRound({
  api,
  config,
  history,
  onSaved,
}: {
  api: string;
  config: Config;
  history: Assignment[];
  onSaved: (rows: Assignment[]) => void;
}) {
  const w = words(config);
  const householdOf = useMemo(() => {
    const m = new Map<string, Household>();
    for (const h of config.households) for (const a of h.adults) m.set(a.id, h);
    return m;
  }, [config]);
  const [adultPick, setAdultPick] = useState<Record<string, string>>(() =>
    Object.fromEntries(history.filter((r) => r.adultRecipientId).map((r) => [r.giverId, r.adultRecipientId])),
  );
  const [kidPick, setKidPick] = useState<Record<string, string>>(() => {
    const k: Record<string, string> = {};
    for (const row of history) {
      const h = householdOf.get(row.giverId);
      if (h && row.kidRecipientIds[0]) k[h.id] = row.kidRecipientIds[0];
    }
    return k;
  });
  const [status, setStatus] = useState<string | null>(null);

  const adults = config.households.flatMap((h) => h.adults.map((a) => ({ ...a, h })));
  const kids = config.rules.kidDraw ? config.households.flatMap((h) => h.kids.map((k) => ({ ...k, h }))) : [];
  if (adults.length < 2) return null;

  async function save() {
    const rows: Assignment[] = adults.map((a) => ({
      giverId: a.id,
      adultRecipientId: adultPick[a.id] ?? "",
      kidRecipientIds: kidPick[a.h.id] ? [kidPick[a.h.id]] : [],
    }));
    setStatus("Saving…");
    const res = await fetch(`${api}/previous`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(rows),
    });
    if (!res.ok) return setStatus("Couldn't save.");
    onSaved((await res.json()).rows);
    setStatus("Saved");
  }

  return (
    <details className={`${card} p-5`}>
      <summary className={summaryCls}>
        <span className={summaryTitle}>Last time&apos;s matches</span>
        <span className="text-sm text-muted">{history.length ? "Entered" : "Optional"}</span>
      </summary>
      <div className="mt-3 flex flex-col gap-5">
        <p className="text-sm leading-relaxed text-muted">
          Enter last time&apos;s matches by hand so the no-repeat rule has something to check. Once you&apos;ve run a
          round here, the next one remembers on its own.
        </p>
        <fieldset className="grid gap-3 sm:grid-cols-2">
          <legend className="mb-2 text-sm font-medium">Who each person bought for</legend>
          {adults.map((a) => (
            <div key={a.id} className="flex flex-col gap-1">
              <label htmlFor={`ly-${a.id}`} className="text-sm">{a.name}</label>
              <select id={`ly-${a.id}`} className={select} value={adultPick[a.id] ?? ""}
                onChange={(e) => setAdultPick({ ...adultPick, [a.id]: e.target.value })}>
                <option value="">Not sure</option>
                {adults.filter((o) => o.id !== a.id).map((o) => (
                  <option key={o.id} value={o.id}>{o.name}</option>
                ))}
              </select>
            </div>
          ))}
        </fieldset>
        {kids.length > 0 && (
          <fieldset className="grid gap-3 sm:grid-cols-2">
            <legend className="mb-2 text-sm font-medium">Which kid each {w.unit} covered</legend>
            {config.households.filter((h) => h.adults.length).map((h) => (
              <div key={h.id} className="flex flex-col gap-1">
                <label htmlFor={`lyk-${h.id}`} className="text-sm">{h.name}</label>
                <select id={`lyk-${h.id}`} className={select} value={kidPick[h.id] ?? ""}
                  onChange={(e) => setKidPick({ ...kidPick, [h.id]: e.target.value })}>
                  <option value="">None / not sure</option>
                  {kids.filter((k) => k.h.id !== h.id).map((k) => (
                    <option key={k.id} value={k.id}>{k.name}</option>
                  ))}
                </select>
              </div>
            ))}
          </fieldset>
        )}
        <div className="flex items-center gap-3">
          <button type="button" className={secondaryBtn} onClick={save}>Save these matches</button>
          <span className="text-sm text-muted" aria-live="polite">{status}</span>
        </div>
      </div>
    </details>
  );
}

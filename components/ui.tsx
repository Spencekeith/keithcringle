"use client";

import Link from "next/link";
import { useEffect, useId, useRef, type ReactNode } from "react";

export function AdminHeader({ title, step, admin }: { title: string | null; step: 1 | 2 | 3; admin: string }) {
  const steps = ["Set up", "Draw", "Share links"];
  return (
    <>
      <div className="candy-stripe" />
      <header className="bg-evergreen text-cream">
        <div className="mx-auto flex max-w-[1160px] flex-wrap items-end justify-between gap-6 px-4 pb-8 pt-9 sm:px-8">
          <div className="flex min-w-0 flex-col gap-1.5">
            <p className="text-[13px] uppercase tracking-[0.12em] text-gold">Cringle · Organizer</p>
            <h1 className="break-words font-display text-4xl font-bold leading-[1.05] sm:text-[44px]">{title ?? " "}</h1>
          </div>
          <ol className="flex flex-wrap gap-2 text-sm">
            {steps.map((label, i) => {
              const current = i + 1 === step;
              const cls = current
                ? "rounded-full bg-cream px-3.5 py-2 font-semibold text-evergreen"
                : "rounded-full border border-sage/50 px-3.5 py-2 text-sage";
              const href = i === 2 ? `/a/${admin}/links` : `/a/${admin}`;
              return (
                <li key={label} aria-current={current ? "step" : undefined}>
                  {current || i === 1 ? (
                    <span className={`inline-block ${cls}`}>{i + 1} · {label}</span>
                  ) : (
                    <Link href={href} className={`inline-block ${cls} hover:bg-white/10`}>{i + 1} · {label}</Link>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      </header>
    </>
  );
}

export function Switch({
  label,
  sub,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  sub: string;
  checked: boolean;
  disabled?: boolean;
  onChange?: (v: boolean) => void;
}) {
  const id = useId();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={`${id}-l`}
      aria-describedby={`${id}-d`}
      disabled={disabled}
      onClick={() => onChange?.(!checked)}
      className="flex min-h-14 w-full items-center justify-between gap-4 border-b border-line-soft py-2.5 text-left text-ink disabled:cursor-not-allowed"
    >
      <span className="flex flex-col gap-0.5">
        <span id={`${id}-l`} className="text-[15px] font-medium">{label}</span>
        <span id={`${id}-d`} className="text-[13px] text-muted">{sub}</span>
      </span>
      <span
        className={`flex h-[26px] w-[46px] flex-none items-center rounded-full p-[3px] transition-colors ${
          checked ? "justify-end bg-pine" : "justify-start bg-[#B9B09D]"
        } ${disabled ? "opacity-70" : ""}`}
      >
        <span className="block h-5 w-5 rounded-full bg-white" />
      </span>
    </button>
  );
}

/** Native <dialog> modal. */
export function Modal({ open, onClose, children, label }: { open: boolean; onClose: () => void; children: ReactNode; label: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-label={label}
      onClose={onClose}
      className="m-auto w-[min(92vw,460px)] rounded-[14px] border border-line bg-cream p-6 text-ink shadow-xl"
    >
      {open ? children : null}
    </dialog>
  );
}

/** A destructive action that needs a word typed to confirm. */
export function TypedConfirm({
  open,
  onClose,
  title,
  body,
  word,
  action,
  busy,
  error,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  body: string;
  word: string;
  action: string;
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
}) {
  const id = useId();
  const ref = useRef<HTMLInputElement>(null);
  return (
    <Modal open={open} onClose={() => !busy && onClose()} label={title}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (ref.current?.value.trim() === word) onConfirm();
        }}
      >
        <h2 className="font-display text-2xl font-medium text-evergreen">{title}</h2>
        <p className="text-[15px] leading-relaxed">{body}</p>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={id} className="text-sm font-medium">Type {word} to confirm</label>
          <input id={id} ref={ref} className={input} autoComplete="off" pattern={word} required />
        </div>
        {error && <p role="alert" className="text-sm text-cranberry">{error}</p>}
        <div className="flex flex-wrap justify-end gap-3">
          <button type="button" className={secondaryBtn} onClick={onClose}>Cancel</button>
          <button
            type="submit"
            disabled={busy}
            className="min-h-11 rounded-[10px] bg-cranberry px-4 text-[15px] font-semibold text-white disabled:cursor-not-allowed disabled:bg-[#B9B09D]"
          >
            {busy ? "Working…" : action}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export const card = "rounded-[14px] border border-line bg-cream";
export const input =
  "min-h-11 w-full rounded-[10px] border border-field bg-white px-3.5 py-3 text-[15px] text-ink disabled:bg-[#F6F1E6] disabled:text-muted";
export const primaryBtn =
  "min-h-14 rounded-xl bg-cranberry px-5 text-[17px] font-semibold text-white hover:bg-cranberry-dark disabled:cursor-not-allowed disabled:bg-[#B9B09D] disabled:text-white";
export const secondaryBtn =
  "min-h-11 rounded-[10px] border-[1.5px] border-evergreen bg-white px-3.5 text-sm font-medium text-evergreen hover:bg-mint disabled:cursor-not-allowed disabled:opacity-60";
export const dangerBtn =
  "min-h-12 rounded-[10px] border-[1.5px] border-cranberry bg-white px-[18px] text-[15px] font-semibold text-cranberry hover:bg-[#FBE3E1] disabled:cursor-not-allowed disabled:border-[#B9B09D] disabled:bg-[#EFE8DA] disabled:text-[#6B6457]";

export function formatDate(iso: string | null | undefined, withYear = false) {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", ...(withYear ? { year: "numeric" } : {}) });
}

// ---- "Your draws on this device": a convenience list, kept only in this browser.

export type SavedDraw = { admin: string; title: string };
const SAVED_KEY = "cringle:draws";

export function readSavedDraws(): SavedDraw[] {
  try {
    const v = JSON.parse(window.localStorage.getItem(SAVED_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((d) => typeof d?.admin === "string" && typeof d?.title === "string") : [];
  } catch {
    return [];
  }
}

export function rememberDraw(admin: string, title: string) {
  try {
    const rest = readSavedDraws().filter((d) => d.admin !== admin);
    window.localStorage.setItem(SAVED_KEY, JSON.stringify([{ admin, title }, ...rest].slice(0, 20)));
  } catch {
    /* private window or storage blocked: the bookmark is what matters */
  }
}

export function forgetDraw(admin: string) {
  try {
    window.localStorage.setItem(SAVED_KEY, JSON.stringify(readSavedDraws().filter((d) => d.admin !== admin)));
  } catch {
    /* nothing to forget */
  }
}

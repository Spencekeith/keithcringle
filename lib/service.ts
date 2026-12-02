// Everything the API does, in one place, against a Store. Route handlers stay thin.
import { presetConfig } from "./defaults";
import { DrawError, runDraw } from "./draw";
import { makeToken, randomBase32, randomId } from "./random";
import type { Store } from "./store";
import type {
  Assignment,
  Config,
  DrawInfo,
  DrawState,
  Exclusion,
  Household,
  KidNotes,
  LinkRecord,
  Preset,
  Theme,
  TokenRow,
  WishItem,
} from "./types";

export class ServiceError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Draws are deleted about 13 months after their last round started. */
export const TTL_SECONDS = 60 * 60 * 24 * 400;
const CREATE_LIMIT_PER_HOUR = 10;
const CREATE_LIMIT_PER_DAY_ALL = 2000;

export const keys = {
  admin: (token: string) => `admin:${token}`,
  info: (id: string) => `draw:${id}:info`,
  config: (id: string) => `draw:${id}:config`,
  state: (id: string) => `draw:${id}:state`,
  sealed: (id: string) => `draw:${id}:sealed`,
  tokens: (id: string) => `draw:${id}:tokens`,
  previous: (id: string) => `draw:${id}:previous`,
  wishlist: (id: string, personId: string) => `draw:${id}:wishlist:${personId}`,
  kidnotes: (id: string, kidId: string) => `draw:${id}:kidnotes:${kidId}`,
  link: (token: string) => `link:${token}`,
};

const put = (store: Store, key: string, value: unknown, opts?: { nx?: boolean }) =>
  store.set(key, value, { ...opts, ex: TTL_SECONDS });

const ADMIN_RE = /^[a-z2-7]{24}$/;
const TOKEN_RE = /^[a-z0-9]{1,40}-[a-z2-7]{10}$/;
const ID_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
const PRESET_IDS: Preset[] = ["family", "couples", "friends"];
const THEME_IDS: Theme[] = ["christmas", "classic"];

function str(v: unknown, max: number): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

/**
 * Where links should point. Vercel's per-deployment and branch URLs sit behind
 * Vercel Authentication, so links must use the public production domain, never the
 * address the organizer happens to be browsing. PUBLIC_BASE_URL overrides (e.g. a custom domain).
 */
export function publicBaseUrl(): string | null {
  // On a preview, the production domain runs different code, so use the address being browsed.
  if (process.env.VERCEL_ENV === "preview") return null;
  const explicit = process.env.PUBLIC_BASE_URL?.trim();
  const host = explicit || process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (!host) return null;
  try {
    return new URL(/^https?:\/\//i.test(host) ? host : `https://${host}`).origin;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- creating and finding draws

/** Creates a draw and returns its secret organizer token. The token is the only way back in. */
export async function createDraw(store: Store, input: unknown, ip: string): Promise<{ adminToken: string }> {
  const who = ip.replace(/[^a-fA-F0-9.:]/g, "").slice(0, 60) || "unknown";
  const now = Date.now();
  if ((await store.incr(`rl:create:${who}:${Math.floor(now / 3_600_000)}`, 3600)) > CREATE_LIMIT_PER_HOUR) {
    throw new ServiceError(429, "You've created a lot of draws. Try again in an hour.");
  }
  if ((await store.incr(`rl:create:all:${Math.floor(now / 86_400_000)}`, 86_400)) > CREATE_LIMIT_PER_DAY_ALL) {
    throw new ServiceError(429, "Cringle is busy today. Try again tomorrow.");
  }

  const body = (input ?? {}) as Record<string, unknown>;
  const title = str(body.title, 80);
  if (!title) throw new ServiceError(400, "Give your draw a name.");
  const preset = PRESET_IDS.includes(body.preset as Preset) ? (body.preset as Preset) : "family";
  const theme = THEME_IDS.includes(body.theme as Theme) ? (body.theme as Theme) : "christmas";

  const drawId = randomBase32(12);
  const adminToken = randomBase32(24); // 120 bits
  const info: DrawInfo = { createdAt: new Date(now).toISOString(), round: 1 };
  await put(store, keys.info(drawId), info);
  await put(store, keys.config(drawId), presetConfig(preset, title, theme));
  await put(store, keys.admin(adminToken), { drawId });
  return { adminToken };
}

/** Organizer token -> draw id. A plain 404 for anything else. */
export async function resolveAdmin(store: Store, token: string): Promise<string> {
  if (!ADMIN_RE.test(token)) throw new ServiceError(404, "Not found");
  const rec = await store.get<{ drawId: string }>(keys.admin(token));
  if (!rec?.drawId) throw new ServiceError(404, "Not found");
  return rec.drawId;
}

// ---------------------------------------------------------------- config

export function sanitizeConfig(input: unknown, current: Config): Config {
  const bad = (msg: string) => new ServiceError(400, msg);
  if (!input || typeof input !== "object") throw bad("Config is missing.");
  const c = input as Record<string, unknown>;
  if (!Array.isArray(c.households) || c.households.length > 40) throw bad("Groups must be a list of up to 40.");
  const seen = new Set<string>();
  const id = (v: unknown, what: string) => {
    const s = typeof v === "string" ? v : "";
    if (!ID_RE.test(s)) throw bad(`Bad id for ${what}.`);
    if (seen.has(s)) throw bad(`Duplicate id "${s}".`);
    seen.add(s);
    return s;
  };
  const households: Household[] = c.households.map((raw: unknown, i: number) => {
    const h = (raw ?? {}) as Record<string, unknown>;
    const name = str(h.name, 80) || `Group ${i + 1}`;
    const adults = Array.isArray(h.adults) ? h.adults : [];
    const kids = Array.isArray(h.kids) ? h.kids : [];
    if (adults.length > 60 || kids.length > 20) throw bad(`${name} has too many people.`);
    return {
      id: id(h.id, name),
      name,
      ...(str(h.tag, 40) ? { tag: str(h.tag, 40) } : {}),
      ...(h.skipKids === true ? { skipKids: true } : {}),
      adults: adults.map((a: Record<string, unknown>) => {
        const n = str(a?.name, 40);
        if (!n) throw bad(`Everyone in ${name} needs a name.`);
        return { id: id(a.id, n), name: n };
      }),
      kids: kids.map((k: Record<string, unknown>) => {
        const n = str(k?.name, 40);
        if (!n) throw bad(`Every kid in ${name} needs a name.`);
        return { id: id(k.id, n), name: n, optedOut: k.optedOut === true };
      }),
    };
  });
  if (households.reduce((n, h) => n + h.adults.length, 0) > 120) throw bad("A draw can hold up to 120 people.");

  const r = (c.rules ?? {}) as Record<string, unknown>;
  const b = (c.budgets ?? {}) as Record<string, unknown>;
  // Keep only pins and exclusions that point at people who still exist.
  const adultIds = new Set(households.flatMap((h) => h.adults.map((a) => a.id)));
  const kidIds = new Set(households.flatMap((h) => h.kids.map((k) => k.id)));
  const householdIds = new Set(households.map((h) => h.id));
  const pinsIn = (c.pins ?? {}) as Record<string, unknown>;
  const pinRecord = (v: unknown, keyOk: (k: string) => boolean, valOk: (v: string) => boolean) =>
    Object.fromEntries(
      Object.entries(v && typeof v === "object" ? (v as Record<string, unknown>) : {}).filter(
        (e): e is [string, string] => typeof e[1] === "string" && keyOk(e[0]) && valOk(e[1]),
      ),
    );
  const exclusions: Exclusion[] = [];
  const seenPairs = new Set<string>();
  for (const raw of Array.isArray(c.exclusions) ? (c.exclusions as Record<string, unknown>[]).slice(0, 400) : []) {
    const giverId = str(raw?.giverId, 40);
    const recipientId = str(raw?.recipientId, 40);
    const pair = `${giverId}>${recipientId}`;
    if (giverId === recipientId || !adultIds.has(giverId) || !adultIds.has(recipientId) || seenPairs.has(pair)) continue;
    seenPairs.add(pair);
    exclusions.push({ giverId, recipientId });
  }

  return {
    title: str(c.title, 80) || current.title,
    preset: current.preset,
    theme: THEME_IDS.includes(c.theme as Theme) ? (c.theme as Theme) : current.theme,
    households,
    rules: {
      sameGroup: r.sameGroup !== false,
      kidDraw: r.kidDraw === true,
      ownKids: r.ownKids !== false,
      noRepeat: r.noRepeat !== false,
    },
    exclusions,
    pins: {
      adults: pinRecord(pinsIn.adults, (k) => adultIds.has(k), (v) => adultIds.has(v)),
      kids: pinRecord(pinsIn.kids, (k) => householdIds.has(k), (v) => kidIds.has(v)),
    },
    budgets: { adult: str(b.adult, 30), kid: str(b.kid, 30) },
    exchangeDate: str(c.exchangeDate, 80),
  };
}

export async function getConfig(store: Store, drawId: string): Promise<Config> {
  const config = await store.get<Config>(keys.config(drawId));
  if (!config) throw new ServiceError(404, "Not found");
  return config;
}

async function getState(store: Store, drawId: string): Promise<DrawState | null> {
  return store.get<DrawState>(keys.state(drawId));
}

export type SetupView = {
  drawn: boolean;
  round: number;
  baseUrl: string | null;
  config: Config;
  previous: Assignment[];
};

export async function setupView(store: Store, drawId: string): Promise<SetupView> {
  const info = await store.get<DrawInfo>(keys.info(drawId));
  return {
    drawn: (await getState(store, drawId)) !== null,
    round: info?.round ?? 1,
    baseUrl: publicBaseUrl(),
    config: await getConfig(store, drawId),
    previous: await getPrevious(store, drawId),
  };
}

/** Saves config. After the draw, only the details (title, theme, date, budgets) can change. */
export async function saveConfig(store: Store, drawId: string, input: unknown): Promise<Config> {
  const current = await getConfig(store, drawId);
  const next = sanitizeConfig(input, current);
  const saved = (await getState(store, drawId))
    ? { ...current, title: next.title, theme: next.theme, budgets: next.budgets, exchangeDate: next.exchangeDate }
    : next;
  await put(store, keys.config(drawId), saved);
  return saved;
}

// ---------------------------------------------------------------- previous round's matches

export async function getPrevious(store: Store, drawId: string): Promise<Assignment[]> {
  return (await store.get<Assignment[]>(keys.previous(drawId))) ?? [];
}

/** Entered by hand so no-repeat works the first time. Later rounds carry over on their own. */
export async function savePrevious(store: Store, drawId: string, input: unknown): Promise<Assignment[]> {
  if (!Array.isArray(input) || input.length > 200) throw new ServiceError(400, "Expected a list of matches.");
  const rows: Assignment[] = input
    .map((raw: Record<string, unknown>) => ({
      giverId: str(raw?.giverId, 40),
      adultRecipientId: str(raw?.adultRecipientId, 40),
      kidRecipientIds: Array.isArray(raw?.kidRecipientIds)
        ? raw.kidRecipientIds.map((k: unknown) => str(k, 40)).filter(Boolean).slice(0, 10)
        : [],
    }))
    .filter((r) => r.giverId && (r.adultRecipientId || r.kidRecipientIds.length));
  await put(store, keys.previous(drawId), rows);
  return rows;
}

// ---------------------------------------------------------------- draw

function people(config: Config) {
  const adults = new Map<string, { name: string; household: Household }>();
  const kids = new Map<string, { name: string; household: Household; optedOut: boolean }>();
  for (const h of config.households) {
    for (const a of h.adults) adults.set(a.id, { name: a.name, household: h });
    for (const k of h.kids) kids.set(k.id, { name: k.name, household: h, optedOut: k.optedOut });
  }
  return { adults, kids };
}

export type DrawnLink = { name: string; household: string; token: string };

/** Runs both draws and writes everything. Returns names + tokens only, never recipients. */
export async function draw(store: Store, drawId: string, adminToken: string): Promise<DrawnLink[]> {
  const state: DrawState = { drawnAt: new Date().toISOString(), sealBroken: false, sealBrokenAt: null };
  // Claim the draw first so two clicks can't both draw.
  if (!(await put(store, keys.state(drawId), state, { nx: true }))) {
    throw new ServiceError(409, "Names have already been drawn.");
  }
  try {
    const config = await getConfig(store, drawId);
    const sealed = runDraw(config, await getPrevious(store, drawId));
    const { adults } = people(config);

    const used = new Set<string>();
    const tokens: TokenRow[] = sealed.map((row) => {
      let token = makeToken(adults.get(row.giverId)!.name);
      while (used.has(token)) token = makeToken(adults.get(row.giverId)!.name);
      used.add(token);
      return { personId: row.giverId, token };
    });

    // Rewrite the long-lived keys so the whole draw expires together, a TTL from now.
    await put(store, keys.config(drawId), config);
    await put(store, keys.admin(adminToken), { drawId });
    const info = await store.get<DrawInfo>(keys.info(drawId));
    await put(store, keys.info(drawId), info ?? { createdAt: state.drawnAt, round: 1 });
    await put(store, keys.sealed(drawId), sealed);
    await put(store, keys.tokens(drawId), tokens);
    for (const [i, row] of sealed.entries()) {
      const link: LinkRecord = {
        drawId,
        personId: row.giverId,
        adultRecipientId: row.adultRecipientId,
        kidRecipientIds: row.kidRecipientIds,
        openedAt: null,
      };
      await put(store, keys.link(tokens[i].token), link);
    }

    return tokens.map((t) => {
      const a = adults.get(t.personId)!;
      return { name: a.name, household: a.household.name, token: t.token };
    });
  } catch (e) {
    await wipeRound(store, drawId);
    if (e instanceof DrawError) throw new ServiceError(422, e.message);
    throw e;
  }
}

/** Removes the sealed list and every private link. Keeps config, wishlists and notes. */
async function wipeRound(store: Store, drawId: string) {
  const tokens = (await store.get<TokenRow[]>(keys.tokens(drawId))) ?? [];
  await store.del(...tokens.map((t) => keys.link(t.token)), keys.sealed(drawId), keys.tokens(drawId), keys.state(drawId));
}

export type LinkRow = {
  personId: string;
  name: string;
  household: string;
  token: string;
  openedAt: string | null;
  hasWishlist: boolean;
};

export type FullListRow = { giver: string; household: string; buysFor: string; kids: string[] };

export type LinksView = {
  title: string;
  theme: Theme;
  round: number;
  /** Base for private links (production domain). Null in local dev: use the browser's origin. */
  baseUrl: string | null;
  drawn: boolean;
  drawnAt: string | null;
  sealBroken: boolean;
  sealBrokenAt: string | null;
  openedCount: number;
  canRedraw: boolean;
  rows: LinkRow[];
  /** Only present once the seal is broken. */
  fullList?: FullListRow[];
};

/** Organizer's links view. Never includes recipients unless the seal is broken. */
export async function links(store: Store, drawId: string): Promise<LinksView> {
  const config = await getConfig(store, drawId);
  const info = await store.get<DrawInfo>(keys.info(drawId));
  const state = await getState(store, drawId);
  const head = { title: config.title, theme: config.theme, round: info?.round ?? 1, baseUrl: publicBaseUrl() };
  if (!state) {
    return { ...head, drawn: false, drawnAt: null, sealBroken: false, sealBrokenAt: null, openedCount: 0, canRedraw: false, rows: [] };
  }
  const { adults } = people(config);
  const tokens = (await store.get<TokenRow[]>(keys.tokens(drawId))) ?? [];
  const rows: LinkRow[] = [];
  for (const t of tokens) {
    const link = await store.get<LinkRecord>(keys.link(t.token));
    const wish = await store.get<WishItem[]>(keys.wishlist(drawId, t.personId));
    const a = adults.get(t.personId);
    // Build each row field by field so nothing from the link record leaks through.
    rows.push({
      personId: t.personId,
      name: a?.name ?? t.personId,
      household: a?.household.name ?? "",
      token: t.token,
      openedAt: link?.openedAt ?? null,
      hasWishlist: Array.isArray(wish) && wish.length > 0,
    });
  }
  const openedCount = rows.filter((r) => r.openedAt).length;
  const view: LinksView = {
    ...head,
    drawn: true,
    drawnAt: state.drawnAt,
    sealBroken: state.sealBroken,
    sealBrokenAt: state.sealBrokenAt,
    openedCount,
    canRedraw: openedCount === 0 || state.sealBroken,
    rows,
  };
  if (state.sealBroken) view.fullList = await fullList(store, drawId, config);
  return view;
}

async function fullList(store: Store, drawId: string, config: Config): Promise<FullListRow[]> {
  const { adults, kids } = people(config);
  const sealed = (await store.get<Assignment[]>(keys.sealed(drawId))) ?? [];
  return sealed.map((row) => ({
    giver: adults.get(row.giverId)?.name ?? row.giverId,
    household: adults.get(row.giverId)?.household.name ?? "",
    buysFor: adults.get(row.adultRecipientId)?.name ?? row.adultRecipientId,
    kids: row.kidRecipientIds.map((k) => kids.get(k)?.name ?? k),
  }));
}

export async function breakSeal(store: Store, drawId: string, confirm: unknown): Promise<FullListRow[]> {
  if (confirm !== "BREAK") throw new ServiceError(400, "Type BREAK to confirm.");
  const state = await getState(store, drawId);
  if (!state) throw new ServiceError(404, "Nothing has been drawn yet.");
  if (!state.sealBroken) {
    await put(store, keys.state(drawId), { ...state, sealBroken: true, sealBrokenAt: new Date().toISOString() });
  }
  return fullList(store, drawId, await getConfig(store, drawId));
}

/** Throws this round's draw away so it can be drawn again. Wishlists and kid notes are kept. */
export async function redraw(store: Store, drawId: string): Promise<void> {
  const view = await links(store, drawId);
  if (!view.drawn) throw new ServiceError(404, "Nothing has been drawn yet.");
  if (!view.canRedraw) {
    throw new ServiceError(409, "Someone has already opened their link. Break the seal first if you really need to redraw.");
  }
  await wipeRound(store, drawId);
}

/**
 * Starts the next round (e.g. next year): this round's matches become "previous" for
 * no-repeat, links and wishlists are cleared, and the people and rules stay.
 */
export async function newRound(store: Store, drawId: string, adminToken: string, confirm: unknown): Promise<void> {
  if (confirm !== "NEXT") throw new ServiceError(400, "Type NEXT to confirm.");
  if (!(await getState(store, drawId))) throw new ServiceError(404, "Nothing has been drawn yet.");
  const config = await getConfig(store, drawId);
  const sealed = (await store.get<Assignment[]>(keys.sealed(drawId))) ?? [];
  await put(store, keys.previous(drawId), sealed);
  await wipeRound(store, drawId);
  await store.del(...config.households.flatMap((h) => h.adults.map((a) => keys.wishlist(drawId, a.id))));
  const info = await store.get<DrawInfo>(keys.info(drawId));
  await put(store, keys.info(drawId), { createdAt: info?.createdAt ?? new Date().toISOString(), round: (info?.round ?? 1) + 1 });
  await put(store, keys.config(drawId), { ...config, pins: { adults: {}, kids: {} } });
  await put(store, keys.admin(adminToken), { drawId });
}

/** Deletes the draw and everything in it. */
export async function deleteDraw(store: Store, drawId: string, adminToken: string, confirm: unknown): Promise<void> {
  if (confirm !== "DELETE") throw new ServiceError(400, "Type DELETE to confirm.");
  const config = await getConfig(store, drawId);
  await wipeRound(store, drawId);
  await store.del(
    ...config.households.flatMap((h) => [
      ...h.adults.map((a) => keys.wishlist(drawId, a.id)),
      ...h.kids.map((k) => keys.kidnotes(drawId, k.id)),
    ]),
    keys.previous(drawId),
    keys.config(drawId),
    keys.info(drawId),
    keys.admin(adminToken),
  );
}

// ---------------------------------------------------------------- private reveal

async function getLink(store: Store, token: string): Promise<LinkRecord> {
  if (!TOKEN_RE.test(token)) throw new ServiceError(404, "Not found");
  let link = await store.get<LinkRecord & { year?: number }>(keys.link(token));
  if (link && !link.drawId && link.year) {
    // A link from before Cringle. Move that draw over, then read the link again.
    await migrateLegacy(store, link.year);
    link = await store.get<LinkRecord>(keys.link(token));
  }
  if (!link?.drawId) throw new ServiceError(404, "Not found");
  return link;
}

export type RevealView = {
  title: string;
  theme: Theme;
  kidDraw: boolean;
  me: { id: string; name: string };
  partners: string[];
  openedAt: string | null;
  sealBroken: boolean;
  sealBrokenAt: string | null;
  budgets: { adult: string; kid: string };
  exchangeDate: string;
  adultRecipient: { id: string; name: string; wishlist: WishItem[] };
  kids: { id: string; name: string; parents: string; notes: string | null }[];
  myWishlist: WishItem[];
  myKids: { id: string; name: string; notes: string }[];
};

export async function revealView(store: Store, token: string): Promise<RevealView> {
  const link = await getLink(store, token);
  const drawId = link.drawId;
  const config = await getConfig(store, drawId);
  const state = await getState(store, drawId);
  const { adults, kids } = people(config);
  const me = adults.get(link.personId);
  const myHousehold = me?.household;

  const recipient = adults.get(link.adultRecipientId);
  const kidViews = await Promise.all(
    link.kidRecipientIds.map(async (kidId) => {
      const k = kids.get(kidId);
      const notes = await store.get<KidNotes>(keys.kidnotes(drawId, kidId));
      return { id: kidId, name: k?.name ?? "A kid", parents: k?.household.name ?? "", notes: notes?.text || null };
    }),
  );
  const myKids = await Promise.all(
    (config.rules.kidDraw ? (myHousehold?.kids ?? []) : [])
      .filter((k) => !k.optedOut)
      .map(async (k) => ({ id: k.id, name: k.name, notes: (await store.get<KidNotes>(keys.kidnotes(drawId, k.id)))?.text ?? "" })),
  );

  return {
    title: config.title,
    theme: config.theme,
    kidDraw: config.rules.kidDraw,
    me: { id: link.personId, name: me?.name ?? "there" },
    // Only people who share your kid: with no kid, there's nobody to name.
    partners: link.kidRecipientIds.length
      ? (myHousehold?.adults ?? []).filter((a) => a.id !== link.personId).map((a) => a.name)
      : [],
    openedAt: link.openedAt,
    sealBroken: state?.sealBroken ?? false,
    sealBrokenAt: state?.sealBrokenAt ?? null,
    budgets: config.budgets,
    exchangeDate: config.exchangeDate,
    adultRecipient: {
      id: link.adultRecipientId,
      name: recipient?.name ?? "Someone",
      wishlist: (await store.get<WishItem[]>(keys.wishlist(drawId, link.adultRecipientId))) ?? [],
    },
    kids: kidViews,
    myWishlist: (await store.get<WishItem[]>(keys.wishlist(drawId, link.personId))) ?? [],
    myKids,
  };
}

export async function markOpened(store: Store, token: string): Promise<string> {
  const link = await getLink(store, token);
  if (link.openedAt) return link.openedAt;
  const openedAt = new Date().toISOString();
  await put(store, keys.link(token), { ...link, openedAt });
  return openedAt;
}

function sanitizeUrl(v: unknown): string | undefined {
  const s = str(v, 500);
  if (!s) return undefined;
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : undefined;
  } catch {
    return undefined;
  }
}

export async function putWishlist(store: Store, token: string, input: unknown): Promise<WishItem[]> {
  const link = await getLink(store, token);
  if (!Array.isArray(input) || input.length > 30) throw new ServiceError(400, "A wishlist can hold up to 30 items.");
  const items: WishItem[] = [];
  for (const raw of input as Record<string, unknown>[]) {
    const text = str(raw?.text, 200);
    if (!text) continue;
    const id = typeof raw.id === "string" && /^[a-z2-7]{1,20}$/.test(raw.id) ? raw.id : randomId();
    const url = sanitizeUrl(raw.url);
    items.push(url ? { id, text, url } : { id, text });
  }
  await put(store, keys.wishlist(link.drawId, link.personId), items);
  return items;
}

export async function putKidNotes(store: Store, token: string, kidId: string, input: unknown): Promise<KidNotes | null> {
  const link = await getLink(store, token);
  const config = await getConfig(store, link.drawId);
  const household = config.households.find((h) => h.adults.some((a) => a.id === link.personId));
  const kid = household?.kids.find((k) => k.id === kidId);
  if (!kid) throw new ServiceError(403, "You can only write notes for your own kids.");
  const text = str((input as Record<string, unknown>)?.text, 2000);
  if (!text) {
    await store.del(keys.kidnotes(link.drawId, kidId));
    return null;
  }
  const notes: KidNotes = { text, updatedAt: new Date().toISOString() };
  await put(store, keys.kidnotes(link.drawId, kidId), notes);
  return notes;
}

// ---------------------------------------------------------------- legacy migration

const LEGACY_DONE = "legacy:migrated";
const LEGACY_LOCK = "legacy:lock";

type LegacyConfig = {
  households: (Household & { isGrandparents?: boolean })[];
  rules: { ownKids?: boolean; noRepeat?: boolean; grandparentsSkipKids?: boolean };
  pins?: Config["pins"];
  budgets: Config["budgets"];
  exchangeDate: string;
};

/**
 * Moves the single pre-Cringle draw (keys like `config:2026`, `draw:2026:*`) into a normal
 * Cringle draw, once. Every existing `/r/...` link keeps working: link records are rewritten
 * in place under the same token. The old keys are left alone, so a rollback still works.
 * Returns the new organizer token.
 */
export async function migrateLegacy(store: Store, year?: number): Promise<string> {
  const done = await store.get<{ adminToken: string }>(LEGACY_DONE);
  if (done?.adminToken) return done.adminToken;

  const thisYear = new Date().getFullYear();
  let legacyYear = 0;
  let old: LegacyConfig | null = null;
  for (const y of year ? [year] : [thisYear, thisYear - 1]) {
    old = await store.get<LegacyConfig>(`config:${y}`);
    if (old) {
      legacyYear = y;
      break;
    }
  }
  if (!old) throw new ServiceError(404, "There's no earlier draw to move over.");
  // Preview deployments share the live database. Moving the draw from one would freeze a
  // copy while the live site keeps writing wishlists to the old keys, so only production moves it.
  if (process.env.VERCEL_ENV === "preview") {
    throw new ServiceError(409, "The earlier draw moves over when this version goes live. Nothing has changed yet.");
  }

  if (!(await store.set(LEGACY_LOCK, { at: Date.now() }, { nx: true, ex: 60 }))) {
    // Someone else is migrating right now. Give them a moment.
    await new Promise((r) => setTimeout(r, 1500));
    const after = await store.get<{ adminToken: string }>(LEGACY_DONE);
    if (after?.adminToken) return after.adminToken;
    throw new ServiceError(503, "Still setting things up. Try again in a moment.");
  }

  const drawId = randomBase32(12);
  const adminToken = randomBase32(24);
  const config: Config = {
    title: "Family Christmas Draw",
    preset: "family",
    theme: "christmas",
    households: old.households.map(({ isGrandparents, ...h }) => ({
      ...h,
      ...(isGrandparents && old.rules.grandparentsSkipKids ? { skipKids: true } : {}),
    })),
    rules: { sameGroup: true, kidDraw: true, ownKids: old.rules.ownKids !== false, noRepeat: old.rules.noRepeat !== false },
    exclusions: [],
    pins: old.pins ?? { adults: {}, kids: {} },
    budgets: old.budgets ?? { adult: "", kid: "" },
    exchangeDate: old.exchangeDate ?? "",
  };

  const meta = await store.get<DrawState>(`draw:${legacyYear}:meta`);
  const sealed = await store.get<Assignment[]>(`draw:${legacyYear}:sealed`);
  const tokens = (await store.get<TokenRow[]>(`draw:${legacyYear}:tokens`)) ?? [];
  const previous = await store.get<Assignment[]>(`history:${legacyYear - 1}`);

  await put(store, keys.config(drawId), config);
  await put(store, keys.info(drawId), { createdAt: meta?.drawnAt ?? new Date().toISOString(), round: 1 });
  if (previous) await put(store, keys.previous(drawId), previous);
  for (const h of config.households) {
    for (const a of h.adults) {
      const wish = await store.get<WishItem[]>(`wishlist:${legacyYear}:${a.id}`);
      if (wish) await put(store, keys.wishlist(drawId, a.id), wish);
    }
    for (const k of h.kids) {
      const notes = await store.get<KidNotes>(`kidnotes:${legacyYear}:${k.id}`);
      if (notes) await put(store, keys.kidnotes(drawId, k.id), notes);
    }
  }
  if (meta && sealed) {
    await put(store, keys.state(drawId), { drawnAt: meta.drawnAt, sealBroken: !!meta.sealBroken, sealBrokenAt: meta.sealBrokenAt ?? null });
    await put(store, keys.sealed(drawId), sealed);
    await put(store, keys.tokens(drawId), tokens);
    for (const t of tokens) {
      const link = await store.get<LinkRecord & { year?: number }>(keys.link(t.token));
      // Keep `year` so the old code could still read this record after a rollback.
      if (link) await put(store, keys.link(t.token), { ...link, drawId, year: legacyYear });
    }
  }
  await put(store, keys.admin(adminToken), { drawId });
  await store.set(LEGACY_DONE, { adminToken });
  await store.del(LEGACY_LOCK);
  return adminToken;
}

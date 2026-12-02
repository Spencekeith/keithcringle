import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it } from "vitest";
import { POST as breakSealPOST } from "@/app/api/a/[admin]/break-seal/route";
import { GET as configGET, PUT as configPUT } from "@/app/api/a/[admin]/config/route";
import { POST as deletePOST } from "@/app/api/a/[admin]/delete/route";
import { POST as drawPOST } from "@/app/api/a/[admin]/draw/route";
import { GET as linksGET } from "@/app/api/a/[admin]/links/route";
import { POST as newRoundPOST } from "@/app/api/a/[admin]/new-round/route";
import { POST as redrawPOST } from "@/app/api/a/[admin]/redraw/route";
import { POST as loginPOST } from "@/app/api/admin/login/route";
import { POST as drawsPOST } from "@/app/api/draws/route";
import { GET as revealGET } from "@/app/api/r/[token]/route";
import { POST as openPOST } from "@/app/api/r/[token]/open/route";
import { PUT as kidnotesPUT } from "@/app/api/r/[token]/kidnotes/[kidId]/route";
import { PUT as wishlistPUT } from "@/app/api/r/[token]/wishlist/route";
import { keys, resolveAdmin } from "@/lib/service";
import { MemoryStore, setStoreForTests } from "@/lib/store";
import type { Assignment, Config, TokenRow } from "@/lib/types";
import { defaultConfig, legacyConfig } from "./fixtures";

const KID_NAMES = ["Mae", "Sawyer", "Salem", "River", "Ellie", "Parker", "Shepherd"];
const LINK_ROW_KEYS = ["hasWishlist", "household", "name", "openedAt", "personId", "token"];

let store: MemoryStore;
let admin: string;
let drawId: string;

function req(path: string, init: { method?: string; body?: unknown; ip?: string } = {}) {
  return new NextRequest(`http://localhost${path}`, {
    method: init.method ?? "GET",
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    headers: { "content-type": "application/json", "x-forwarded-for": init.ip ?? "203.0.113.7" },
  });
}

// Next's generated RouteContext types pin the exact param names, so tests pass a loose one.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ctx = (params: Record<string, string>): any => ({ params: Promise.resolve(params) });
const a = () => ctx({ admin });
const post = (path: string, body?: unknown) => req(path, { method: "POST", body });

/** Fails if any recipient field or kid name shows up anywhere in the body. */
function expectRedacted(text: string) {
  expect(text).not.toMatch(/adultRecipientId|kidRecipientIds|recipient|buysFor|fullList/i);
  for (const kid of KID_NAMES) expect(text).not.toContain(kid);
}

async function create(body: unknown = { title: "Family Christmas Draw", preset: "family", theme: "christmas" }, ip?: string) {
  return drawsPOST(req("/api/draws", { method: "POST", body, ip }));
}

/** Creates a draw through the API and fills it with the five-household family. */
async function createFamily(patch: (c: Config) => void = () => {}) {
  const res = await create();
  expect(res.status).toBe(200);
  admin = (await res.json()).adminToken;
  drawId = await resolveAdmin(store, admin);
  const config = defaultConfig();
  patch(config);
  const put = await configPUT(req(`/api/a/${admin}/config`, { method: "PUT", body: config }), a());
  expect(put.status).toBe(200);
}

async function drawNow() {
  const res = await drawPOST(post(`/api/a/${admin}/draw`), a());
  expect(res.status).toBe(200);
  return res;
}

async function tokenFor(personId: string) {
  const tokens = (await store.get<TokenRow[]>(keys.tokens(drawId)))!;
  return tokens.find((t) => t.personId === personId)!.token;
}

const reveal = async (token: string) => (await revealGET(req(`/api/r/${token}`), ctx({ token }))).json();

beforeEach(() => {
  store = new MemoryStore();
  setStoreForTests(store);
  delete process.env.ADMIN_PASSWORD;
});

describe("creating draws", () => {
  it("returns a 24-character organizer token and starts from the preset", async () => {
    const res = await create({ title: "  Office Secret Santa ", preset: "friends", theme: "classic" });
    const body = await res.json();
    expect(Object.keys(body)).toEqual(["adminToken"]);
    expect(body.adminToken).toMatch(/^[a-z2-7]{24}$/);
    admin = body.adminToken;
    const view = await (await configGET(req(`/api/a/${admin}/config`), a())).json();
    expect(view).toMatchObject({ drawn: false, round: 1, previous: [] });
    expect(view.config).toMatchObject({ title: "Office Secret Santa", preset: "friends", theme: "classic" });
    expect(view.config.rules).toMatchObject({ sameGroup: false, kidDraw: false });
    expect(view.config.households).toHaveLength(1);
  });

  it("needs a name", async () => {
    expect((await create({ title: "   " })).status).toBe(400);
  });

  it("two draws never see each other", async () => {
    await createFamily();
    const first = admin;
    await drawNow();
    const other = (await (await create({ title: "Other", preset: "couples" })).json()).adminToken;
    const links = await (await linksGET(req(`/api/a/${other}/links`), ctx({ admin: other }))).json();
    expect(links).toMatchObject({ drawn: false, rows: [], title: "Other" });
    expect(other).not.toBe(first);
  });

  it("limits how many draws one address can create in an hour", async () => {
    for (let i = 0; i < 10; i++) expect((await create({ title: `Draw ${i}` }, "198.51.100.9")).status).toBe(200);
    expect((await create({ title: "One more" }, "198.51.100.9")).status).toBe(429);
    expect((await create({ title: "Someone else" }, "198.51.100.10")).status).toBe(200);
  });

  it("every stored key gets an expiry", async () => {
    const seen: { key: string; ex?: number }[] = [];
    const set = store.set.bind(store);
    store.set = async (key, value, opts) => {
      seen.push({ key, ex: opts?.ex });
      return set(key, value, opts);
    };
    await createFamily();
    await drawNow();
    const token = await tokenFor("spencer");
    await wishlistPUT(req(`/api/r/${token}/wishlist`, { method: "PUT", body: [{ text: "Socks" }] }), ctx({ token }));
    expect(seen.length).toBeGreaterThan(15);
    for (const s of seen) expect(s.ex, s.key).toBeGreaterThan(0);
  });
});

describe("organizer link", () => {
  it("a wrong or malformed organizer token is a plain 404 on every route", async () => {
    await createFamily();
    const wrong = admin.split("").reverse().join("") === admin ? "a".repeat(24) : admin.split("").reverse().join("");
    for (const t of [wrong, "short", "A".repeat(24), `${admin}x`]) {
      const c = ctx({ admin: t });
      const responses = [
        await configGET(req(`/api/a/${t}/config`), c),
        await configPUT(req(`/api/a/${t}/config`, { method: "PUT", body: defaultConfig() }), c),
        await drawPOST(post(`/api/a/${t}/draw`), c),
        await linksGET(req(`/api/a/${t}/links`), c),
        await breakSealPOST(post(`/api/a/${t}/break-seal`, { confirm: "BREAK" }), c),
        await redrawPOST(post(`/api/a/${t}/redraw`), c),
        await newRoundPOST(post(`/api/a/${t}/new-round`, { confirm: "NEXT" }), c),
        await deletePOST(post(`/api/a/${t}/delete`, { confirm: "DELETE" }), c),
      ];
      for (const res of responses) {
        expect(res.status).toBe(404);
        expect(await res.json()).toEqual({ error: "Not found" });
      }
    }
    expect((await store.get(keys.config(drawId)))).not.toBeNull();
  });

  it("a private link can't be used as an organizer token, or the other way round", async () => {
    await createFamily();
    await drawNow();
    const token = await tokenFor("sean");
    expect((await linksGET(req(`/api/a/${token}/links`), ctx({ admin: token }))).status).toBe(404);
    expect((await revealGET(req(`/api/r/${admin}`), ctx({ token: admin }))).status).toBe(404);
  });
});

describe("config", () => {
  it("drops pins and exclusions that point at people who no longer exist, and keeps the preset", async () => {
    await createFamily();
    const config = defaultConfig();
    const body = {
      ...config,
      preset: "friends",
      exclusions: [
        { giverId: "sean", recipientId: "aj" },
        { giverId: "sean", recipientId: "aj" },
        { giverId: "sean", recipientId: "sean" },
        { giverId: "ghost", recipientId: "aj" },
      ],
      pins: { adults: { elena: "sean", ghost: "aj" }, kids: { "aj-elena": "ellie", "aj-elena-x": "mae" } },
    };
    const res = await configPUT(req(`/api/a/${admin}/config`, { method: "PUT", body }), a());
    const saved = (await res.json()).config as Config;
    expect(saved.preset).toBe("family");
    expect(saved.exclusions).toEqual([{ giverId: "sean", recipientId: "aj" }]);
    expect(saved.pins).toEqual({ adults: { elena: "sean" }, kids: { "aj-elena": "ellie" } });
  });

  it("rejects duplicate ids and nameless people", async () => {
    await createFamily();
    const dup = defaultConfig();
    dup.households[1].adults[0].id = "sean";
    expect((await configPUT(req(`/api/a/${admin}/config`, { method: "PUT", body: dup }), a())).status).toBe(400);
    const blank = defaultConfig();
    blank.households[0].adults[0].name = " ";
    expect((await configPUT(req(`/api/a/${admin}/config`, { method: "PUT", body: blank }), a())).status).toBe(400);
  });

  it("after the draw only the details can change", async () => {
    await createFamily();
    await drawNow();
    const body = defaultConfig();
    body.households = body.households.slice(0, 2);
    body.rules.sameGroup = false;
    body.title = "Renamed";
    body.theme = "classic";
    body.budgets = { adult: "$40", kid: "$20" };
    const saved = (await (await configPUT(req(`/api/a/${admin}/config`, { method: "PUT", body }), a())).json()).config as Config;
    expect(saved).toMatchObject({ title: "Renamed", theme: "classic", budgets: { adult: "$40", kid: "$20" } });
    expect(saved.households).toHaveLength(5);
    expect(saved.rules.sameGroup).toBe(true);
  });
});

describe("redaction", () => {
  it("the draw response has names and tokens only", async () => {
    await createFamily();
    const res = await drawNow();
    const text = await res.text();
    expectRedacted(text);
    const rows = JSON.parse(text) as Record<string, unknown>[];
    expect(rows).toHaveLength(10);
    for (const row of rows) {
      expect(Object.keys(row).sort()).toEqual(["household", "name", "token"]);
      expect(row.token).toMatch(/^[a-z]+-[a-z2-7]{10}$/);
    }
  });

  it("the links view has no recipients while sealed, even with wishlists and opens", async () => {
    await createFamily();
    await drawNow();
    const token = await tokenFor("elena");
    await openPOST(post(`/api/r/${token}/open`), ctx({ token }));
    await wishlistPUT(req(`/api/r/${token}/wishlist`, { method: "PUT", body: [{ text: "A book" }] }), ctx({ token }));
    const res = await linksGET(req(`/api/a/${admin}/links`), a());
    const text = await res.text();
    expectRedacted(text);
    const view = JSON.parse(text);
    expect(view).toMatchObject({ drawn: true, sealBroken: false, openedCount: 1, canRedraw: false, round: 1 });
    for (const row of view.rows) expect(Object.keys(row).sort()).toEqual(LINK_ROW_KEYS);
    expect(view.rows.find((r: { personId: string }) => r.personId === "elena")).toMatchObject({ hasWishlist: true });
  });

  it("the setup view never includes this round's matches", async () => {
    await createFamily();
    await drawNow();
    const view = await (await configGET(req(`/api/a/${admin}/config`), a())).json();
    expect(view.drawn).toBe(true);
    expect(view.previous).toEqual([]);
    expect(Object.keys(view).sort()).toEqual(["baseUrl", "config", "drawn", "previous", "round"]);
  });

  it("a reveal shows only that person's own matches", async () => {
    await createFamily();
    await drawNow();
    const sealed = (await store.get<Assignment[]>(keys.sealed(drawId)))!;
    const mine = sealed.find((r) => r.giverId === "spencer")!;
    const view = await reveal(await tokenFor("spencer"));
    expect(view.me).toEqual({ id: "spencer", name: "Spencer" });
    expect(view.adultRecipient.id).toBe(mine.adultRecipientId);
    expect(view.kids.map((k: { id: string }) => k.id)).toEqual(mine.kidRecipientIds);
    expect(view).toMatchObject({ title: "Family Christmas Draw", theme: "christmas", kidDraw: true });
    const text = JSON.stringify(view);
    for (const row of sealed) {
      // Nobody else's id appears, other than the one person Spencer drew.
      if (row.giverId === "spencer" || row.giverId === mine.adultRecipientId) continue;
      expect(text).not.toContain(`"${row.giverId}"`);
    }
  });

  it("unknown and malformed private links are 404", async () => {
    await createFamily();
    await drawNow();
    for (const token of ["sean-aaaaaaaaaa", "nope", "sean-AAAAAAAAAA"]) {
      expect((await revealGET(req(`/api/r/${token}`), ctx({ token }))).status).toBe(404);
    }
  });
});

describe("lifecycle", () => {
  it("drawing twice is a 409 and leaves the first draw alone", async () => {
    await createFamily();
    await drawNow();
    const before = await store.get(keys.sealed(drawId));
    const res = await drawPOST(post(`/api/a/${admin}/draw`), a());
    expect(res.status).toBe(409);
    expect(await store.get(keys.sealed(drawId))).toEqual(before);
  });

  it("an impossible draw is a 422 with the reason, and nothing is left behind", async () => {
    await createFamily((c) => {
      c.households = c.households.slice(0, 1);
    });
    const res = await drawPOST(post(`/api/a/${admin}/draw`), a());
    expect(res.status).toBe(422);
    expect((await res.json()).error).toMatch(/same-household rule/);
    expect(await store.get(keys.state(drawId))).toBeNull();
    expect([...store.data.keys()].filter((k) => k.startsWith("link:"))).toEqual([]);
  });

  it("redraw works until someone opens, then needs the seal broken", async () => {
    await createFamily();
    await drawNow();
    const firstTokens = (await store.get<TokenRow[]>(keys.tokens(drawId)))!.map((t) => t.token);
    expect((await redrawPOST(post(`/api/a/${admin}/redraw`), a())).status).toBe(200);
    for (const token of firstTokens) expect((await revealGET(req(`/api/r/${token}`), ctx({ token }))).status).toBe(404);

    await drawNow();
    const token = await tokenFor("lauren");
    const opened = await (await openPOST(post(`/api/r/${token}/open`), ctx({ token }))).json();
    expect(opened.openedAt).toBeTruthy();
    expect((await (await openPOST(post(`/api/r/${token}/open`), ctx({ token }))).json()).openedAt).toBe(opened.openedAt);
    expect((await redrawPOST(post(`/api/a/${admin}/redraw`), a())).status).toBe(409);

    expect((await breakSealPOST(post(`/api/a/${admin}/break-seal`, { confirm: "break" }), a())).status).toBe(400);
    const broken = await breakSealPOST(post(`/api/a/${admin}/break-seal`, { confirm: "BREAK" }), a());
    expect(broken.status).toBe(200);
    expect(await broken.json()).toHaveLength(10);
    const view = await (await linksGET(req(`/api/a/${admin}/links`), a())).json();
    expect(view).toMatchObject({ sealBroken: true, canRedraw: true });
    expect(view.fullList).toHaveLength(10);
    expect((await reveal(token)).sealBroken).toBe(true);
    expect((await redrawPOST(post(`/api/a/${admin}/redraw`), a())).status).toBe(200);
  });

  it("wishlists reach the giver, and kid notes are parents-only", async () => {
    await createFamily((c) => {
      c.pins = { adults: { elena: "sean" }, kids: { "spencer-mandy": "ellie" } };
    });
    await drawNow();
    const sean = await tokenFor("sean");
    const saved = await (
      await wishlistPUT(
        req(`/api/r/${sean}/wishlist`, {
          method: "PUT",
          body: [{ text: " Wool socks " }, { text: "" }, { text: "Mug", url: "example.com/mug" }, { text: "Bad", url: "javascript:alert(1)" }],
        }),
        ctx({ token: sean }),
      )
    ).json();
    expect(saved.map((i: { text: string }) => i.text)).toEqual(["Wool socks", "Mug", "Bad"]);
    expect(saved[1].url).toBe("https://example.com/mug");
    expect(saved[2].url ?? "").not.toMatch(/^javascript:/i);
    const elena = await reveal(await tokenFor("elena"));
    expect(elena.adultRecipient.name).toBe("Sean");
    expect(elena.adultRecipient.wishlist.map((i: { text: string }) => i.text)).toEqual(["Wool socks", "Mug", "Bad"]);

    const megan = await tokenFor("megan");
    const spencer = await tokenFor("spencer");
    const notOurs = await kidnotesPUT(
      req(`/api/r/${spencer}/kidnotes/ellie`, { method: "PUT", body: { text: "hi" } }),
      ctx({ token: spencer, kidId: "ellie" }),
    );
    expect(notOurs.status).toBe(403);
    const ours = await kidnotesPUT(
      req(`/api/r/${megan}/kidnotes/ellie`, { method: "PUT", body: { text: "Size 6, loves horses" } }),
      ctx({ token: megan, kidId: "ellie" }),
    );
    expect(ours.status).toBe(200);
    const view = await reveal(spencer);
    expect(view.kids).toEqual([{ id: "ellie", name: "Ellie", parents: "Maxwell & Megan", notes: "Size 6, loves horses" }]);
    expect(view.partners).toEqual(["Mandy"]);
  });

  it("with the kid draw off, reveals have no kids at all", async () => {
    await createFamily((c) => {
      c.rules.kidDraw = false;
    });
    await drawNow();
    const view = await reveal(await tokenFor("aj"));
    expect(view).toMatchObject({ kidDraw: false, kids: [], myKids: [], partners: [] });
  });

  it("the next round remembers this one for no-repeat and clears links and wishlists", async () => {
    await createFamily((c) => {
      c.pins = { adults: { elena: "sean" }, kids: {} };
    });
    await drawNow();
    const sealed = (await store.get<Assignment[]>(keys.sealed(drawId)))!;
    const token = await tokenFor("sean");
    await wishlistPUT(req(`/api/r/${token}/wishlist`, { method: "PUT", body: [{ text: "Socks" }] }), ctx({ token }));

    expect((await newRoundPOST(post(`/api/a/${admin}/new-round`, { confirm: "nope" }), a())).status).toBe(400);
    expect((await newRoundPOST(post(`/api/a/${admin}/new-round`, { confirm: "NEXT" }), a())).status).toBe(200);

    const view = await (await configGET(req(`/api/a/${admin}/config`), a())).json();
    expect(view).toMatchObject({ drawn: false, round: 2 });
    expect(view.previous).toEqual(sealed);
    expect(view.config.pins).toEqual({ adults: {}, kids: {} });
    expect(view.config.households).toHaveLength(5);
    expect((await revealGET(req(`/api/r/${token}`), ctx({ token }))).status).toBe(404);
    expect(await store.get(keys.wishlist(drawId, "sean"))).toBeNull();

    await drawNow();
    const next = (await store.get<Assignment[]>(keys.sealed(drawId)))!;
    const last = new Map(sealed.map((r) => [r.giverId, r.adultRecipientId]));
    for (const row of next) expect(row.adultRecipientId).not.toBe(last.get(row.giverId));
    expect((await newRoundPOST(post(`/api/a/${admin}/new-round`, { confirm: "NEXT" }), a())).status).toBe(200);
    expect((await newRoundPOST(post(`/api/a/${admin}/new-round`, { confirm: "NEXT" }), a())).status).toBe(404);
  });

  it("deleting a draw removes every trace of it", async () => {
    await createFamily();
    await drawNow();
    const token = await tokenFor("mandy");
    await wishlistPUT(req(`/api/r/${token}/wishlist`, { method: "PUT", body: [{ text: "Tea" }] }), ctx({ token }));
    const megan = await tokenFor("megan");
    await kidnotesPUT(req(`/api/r/${megan}/kidnotes/parker`, { method: "PUT", body: { text: "Lego" } }), ctx({ token: megan, kidId: "parker" }));

    expect((await deletePOST(post(`/api/a/${admin}/delete`, { confirm: "delete" }), a())).status).toBe(400);
    expect((await deletePOST(post(`/api/a/${admin}/delete`, { confirm: "DELETE" }), a())).status).toBe(200);
    expect([...store.data.keys()].filter((k) => !k.startsWith("rl:"))).toEqual([]);
    expect((await configGET(req(`/api/a/${admin}/config`), a())).status).toBe(404);
    expect((await revealGET(req(`/api/r/${token}`), ctx({ token }))).status).toBe(404);
  });
});

describe("moving the earlier single-family draw over", () => {
  const YEAR = new Date().getFullYear();
  const TOKENS: TokenRow[] = [
    { personId: "sean", token: "sean-aaaaaaaaaa" },
    { personId: "elena", token: "elena-bbbbbbbbbb" },
    { personId: "spencer", token: "spencer-cccccccccc" },
  ];
  const SEALED: Assignment[] = [
    { giverId: "sean", adultRecipientId: "aj", kidRecipientIds: ["parker"] },
    { giverId: "elena", adultRecipientId: "sean", kidRecipientIds: ["ellie"] },
    { giverId: "spencer", adultRecipientId: "megan", kidRecipientIds: ["mae"] },
  ];

  /** Writes the store the way the app left it before Cringle. */
  async function seedLegacy(opts: { drawn?: boolean; skipKids?: boolean } = {}) {
    const config = legacyConfig();
    if (opts.skipKids) config.rules.grandparentsSkipKids = true;
    await store.set(`config:${YEAR}`, config);
    await store.set(`history:${YEAR - 1}`, [{ giverId: "sean", adultRecipientId: "megan", kidRecipientIds: [] }]);
    await store.set(`wishlist:${YEAR}:sean`, [{ id: "abc", text: "Fishing line" }]);
    await store.set(`kidnotes:${YEAR}:ellie`, { text: "Size 6", updatedAt: "2026-11-26T00:00:00.000Z" });
    if (opts.drawn === false) return;
    await store.set(`draw:${YEAR}:meta`, { drawnAt: "2026-11-26T01:00:00.000Z", sealBroken: false, sealBrokenAt: null });
    await store.set(`draw:${YEAR}:sealed`, SEALED);
    await store.set(`draw:${YEAR}:tokens`, TOKENS);
    for (const [i, t] of TOKENS.entries()) {
      await store.set(`link:${t.token}`, {
        year: YEAR,
        personId: t.personId,
        adultRecipientId: SEALED[i].adultRecipientId,
        kidRecipientIds: SEALED[i].kidRecipientIds,
        openedAt: t.personId === "sean" ? "2026-11-27T00:00:00.000Z" : null,
      });
    }
  }

  const login = (password: string) => loginPOST(post("/api/admin/login", { password }));

  it("an old link opens straight away, before the organizer has signed in", async () => {
    await seedLegacy();
    const before = new Map(store.data);
    const view = await reveal("elena-bbbbbbbbbb");
    expect(view.me.name).toBe("Elena");
    expect(view.adultRecipient).toMatchObject({ name: "Sean", wishlist: [{ id: "abc", text: "Fishing line" }] });
    expect(view.kids).toEqual([{ id: "ellie", name: "Ellie", parents: "Maxwell & Megan", notes: "Size 6" }]);
    expect(view).toMatchObject({ title: "Family Christmas Draw", theme: "christmas", budgets: { adult: "$50", kid: "$30" }, exchangeDate: "Christmas Eve" });
    expect((await reveal("sean-aaaaaaaaaa")).openedAt).toBe("2026-11-27T00:00:00.000Z");

    // Old keys are untouched, and old link records keep the fields the old code read.
    for (const [key, value] of before) {
      if (key.startsWith("link:")) {
        expect(JSON.parse(store.data.get(key)!)).toMatchObject(JSON.parse(value));
      } else {
        expect(store.data.get(key)).toBe(value);
      }
    }
  });

  it("the old password hands back the organizer link, and it's the same one every time", async () => {
    process.env.ADMIN_PASSWORD = "a-test-password";
    await seedLegacy();
    await reveal("spencer-cccccccccc"); // migrated by a family member first
    expect((await login("wrong")).status).toBe(401);
    const first = await login("a-test-password");
    expect(first.status).toBe(200);
    admin = (await first.json()).adminToken;
    expect(admin).toMatch(/^[a-z2-7]{24}$/);
    expect((await (await login("a-test-password")).json()).adminToken).toBe(admin);
    expect([...store.data.keys()].filter((k) => k.startsWith("admin:"))).toHaveLength(1);

    const links = await (await linksGET(req(`/api/a/${admin}/links`), a())).json();
    expect(links).toMatchObject({ drawn: true, sealBroken: false, openedCount: 1, round: 1 });
    expect(links.rows.map((r: { token: string }) => r.token)).toEqual(TOKENS.map((t) => t.token));
    expect(links.rows[0]).toMatchObject({ name: "Sean", hasWishlist: true });

    const setup = await (await configGET(req(`/api/a/${admin}/config`), a())).json();
    expect(setup.previous).toEqual([{ giverId: "sean", adultRecipientId: "megan", kidRecipientIds: [] }]);
    expect(setup.config.pins).toEqual({ adults: { elena: "sean" }, kids: { "aj-elena": "ellie" } });
    expect(setup.config.households[0]).toMatchObject({ id: "sean-lauren", tag: "Grandparents" });
    expect(setup.config.households[0]).not.toHaveProperty("isGrandparents");
    expect(setup.config.households[0]).not.toHaveProperty("skipKids");
    expect(setup.config.rules).toEqual({ sameGroup: true, kidDraw: true, ownKids: true, noRepeat: true });
  });

  it("carries the grandparents-sit-out rule over as a per-household setting", async () => {
    process.env.ADMIN_PASSWORD = "a-test-password";
    await seedLegacy({ drawn: false, skipKids: true });
    admin = (await (await login("a-test-password")).json()).adminToken;
    const setup = await (await configGET(req(`/api/a/${admin}/config`), a())).json();
    expect(setup.drawn).toBe(false);
    expect(setup.config.households[0].skipKids).toBe(true);
    expect(setup.config.households[1].skipKids).toBeUndefined();
  });

  it("family members can keep editing wishlists and notes on the moved draw", async () => {
    await seedLegacy();
    const token = "sean-aaaaaaaaaa";
    const res = await wishlistPUT(req(`/api/r/${token}/wishlist`, { method: "PUT", body: [{ text: "New reel" }] }), ctx({ token }));
    expect(res.status).toBe(200);
    expect((await reveal("elena-bbbbbbbbbb")).adultRecipient.wishlist.map((i: { text: string }) => i.text)).toEqual(["New reel"]);
  });

  it("a preview deployment never moves the live draw", async () => {
    process.env.ADMIN_PASSWORD = "a-test-password";
    process.env.VERCEL_ENV = "preview";
    try {
      await seedLegacy();
      const before = new Map(store.data);
      expect((await revealGET(req("/api/r/elena-bbbbbbbbbb"), ctx({ token: "elena-bbbbbbbbbb" }))).status).toBe(409);
      expect((await login("a-test-password")).status).toBe(409);
      expect(new Map(store.data)).toEqual(before);
    } finally {
      delete process.env.VERCEL_ENV;
    }
  });

  it("password sign-in is off when no password is set, and 404s when there's nothing to move", async () => {
    expect((await login("anything")).status).toBe(404);
    process.env.ADMIN_PASSWORD = "a-test-password";
    expect((await login("a-test-password")).status).toBe(404);
    expect([...store.data.keys()].filter((k) => !k.startsWith("legacy:lock"))).toEqual([]);
  });
});

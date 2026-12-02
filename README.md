# Cringle

A private gift draw nobody can peek at. Start a draw, add the people, click **Draw names** once, and send each person their own link. A link shows only that person's match. Nobody, including the organizer, sees the full list unless they **break the seal**, and if they do, every private page says so.

It works for a family with kids, a group of couples, or one big group of friends or coworkers. There are no accounts: whoever starts a draw gets a secret organizer link, and that link is the key.

Built with Next.js 16 (App Router), TypeScript, Tailwind and Upstash Redis, for Vercel.

## Pages

| Path | What it is |
|---|---|
| `/` | Start a draw: name it, pick a starting point and a look |
| `/a/[organizer token]` | Set up: groups and people, rules, exclusions, fixed matches, details, ready check, **Draw names** |
| `/a/[organizer token]/links` | After the draw: one private link per person, opened status, copy link / copy message, start the next round, break the seal, redraw |
| `/r/[token]` | The private gift tag: who you're buying for, their wishlist, your own wishlist, and (with the kid draw on) your household's kid and notes for your own kids |

## Rules you can switch

| Rule | What it does |
|---|---|
| Nobody draws their own household / partner / group | People in the same group never get each other |
| No repeat of last time's match | Checked against the previous round, which carries over when you start the next round |
| Kid draw | Each household also covers a kid from another household. Kids can sit out, and so can a household (grandparents, say) |
| Parents don't draw their own kids | Only with the kid draw on |
| Exclusions | "A can't draw B", one direction or both, on top of the rules |
| Fixed matches | Force a giver → person or a household → kid. The rest stays random |

The three starting points (**Family with kids**, **Couples**, **Friends or office**) only set the wording and the starting rules. Every rule can be changed afterwards.

## How access works

- Creating a draw returns a random 24-character organizer token (120 bits). The organizer's page is `/a/{token}`. There's no password and no recovery: lose the link and the draw can't be managed.
- Each person's link is `/r/{firstname}-{10 random characters}`.
- Creating draws is rate limited per address (10 an hour) and overall.
- A draw and everything in it expires about 13 months after its last round started, or straight away when the organizer deletes it.
- What's stored: first names, group names, wishlists and kid notes. No emails, no phone numbers.

## Host your own

1. Import this repo into Vercel.
2. In the Vercel project → **Storage** → add **Upstash Redis** from the Marketplace and connect it. That sets `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
3. Deploy and open the site.

Optional env vars:

| Name | For |
|---|---|
| `PUBLIC_BASE_URL` | The address private links should use, e.g. a custom domain. Defaults to the Vercel production domain |
| `ADMIN_PASSWORD` | Only for sites that ran the earlier single-family version. See below |

Send each person their own link, one at a time. Never in a group thread: anyone who sees a link can open it.

### Coming from the single-family version

The earlier version held one draw behind an admin password. Cringle moves that draw over by itself, once, the first time someone opens one of its links or the organizer signs in at `/admin` with the old `ADMIN_PASSWORD`. Every link that was already sent keeps working. Signing in at `/admin` lands on the draw's new organizer link, which is the one to bookmark. The old keys are left in Redis, and preview deployments never run the move.

## Run locally

```bash
npm install
npm run dev
```

Without Redis env vars, local dev uses an in-memory store (data is lost on restart). On Vercel it refuses to run without Redis.

## Tests

```bash
npm test
```

Vitest covers the draw logic (1,000-run checks for self, same-group, no-repeat and own-kids rules, kid splits when kids and households don't match, exclusions, fixed matches, named errors for impossible setups) and the API: the draw and links endpoints never return recipients while the seal is intact, organizer tokens are isolated per draw, every stored key expires, and the single-family move keeps old links working.

## How it works

- **Randomness** comes only from `crypto.getRandomValues` (unbiased `randomInt`, Fisher-Yates shuffle).
- **Main draw:** shuffle and reject up to 10,000 times, which is uniform over valid draws. If that fails, randomized backtracking either finds a draw or proves none exists, and the error names the rule responsible.
- **Kid draw:** every giving household gets ⌊kids/households⌋ or ⌈kids/households⌉ kids, so nobody gets three before everyone has two, and when there are fewer kids than households, random households sit out.
- **Redis keys:** `admin:{token}` → draw id, `draw:{id}:info|config|state|sealed|tokens|previous`, `draw:{id}:wishlist:{personId}`, `draw:{id}:kidnotes:{kidId}`, `link:{token}`.
- **Privacy:** organizer and private pages send `Cache-Control: no-store`, `Referrer-Policy: no-referrer` and `noindex`, and metadata is generic so link previews never show a name. Links are marked opened on the first tap of **Open your tag**, not on page load, so preview bots don't count.
- People and rules lock after the draw; the name, look, date and budgets stay editable.

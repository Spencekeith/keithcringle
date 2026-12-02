export type Person = { id: string; name: string };
export type Kid = Person & { optedOut: boolean };

/**
 * A group of people who count as "together": a household, a couple, a team.
 * `adults` give and receive in the main exchange. `kids` only receive, in the optional kid draw.
 */
export type Household = {
  id: string;
  name: string;
  tag?: string;
  /** This group doesn't take a kid in the kid draw. */
  skipKids?: boolean;
  adults: Person[];
  kids: Kid[];
};

export type Preset = "family" | "couples" | "friends";
export type Theme = "christmas" | "classic";

export type Rules = {
  /** Nobody draws someone in their own group (spouse, housemate, teammate). */
  sameGroup: boolean;
  /** Each group also covers a kid. */
  kidDraw: boolean;
  /** Groups don't draw their own kids. */
  ownKids: boolean;
  /** No repeat of the previous round's match. */
  noRepeat: boolean;
};

/** "giver can't draw recipient". One direction only. */
export type Exclusion = { giverId: string; recipientId: string };

/**
 * Fixed matches the organizer forces into the draw. Everything else stays random.
 * adults: giverId -> recipientId. kids: householdId -> kidId (the whole group shares the kid).
 */
export type Pins = {
  adults: Record<string, string>;
  kids: Record<string, string>;
};

export type Config = {
  title: string;
  preset: Preset;
  theme: Theme;
  households: Household[];
  rules: Rules;
  exclusions: Exclusion[];
  pins: Pins;
  budgets: { adult: string; kid: string };
  exchangeDate: string;
};

/** One row of the sealed list, and of the previous round. */
export type Assignment = {
  giverId: string;
  adultRecipientId: string;
  kidRecipientIds: string[];
};

export type DrawInfo = { createdAt: string; round: number };

/** Exists only once names are drawn. */
export type DrawState = {
  drawnAt: string;
  sealBroken: boolean;
  sealBrokenAt: string | null;
};

export type TokenRow = { personId: string; token: string };

export type LinkRecord = {
  drawId: string;
  personId: string;
  adultRecipientId: string;
  kidRecipientIds: string[];
  openedAt: string | null;
};

export type WishItem = { id: string; text: string; url?: string };

export type KidNotes = { text: string; updatedAt: string };

export type ReadyStatus = {
  adultCount: number;
  kidCount: number;
  giverCount: number;
  ok: boolean;
  /** "ok": simple case; "info": some take two / sit out; "error": can't draw. */
  level: "ok" | "info" | "error";
  message: string;
};

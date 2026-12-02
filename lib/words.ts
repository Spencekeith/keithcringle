import type { Config, Preset } from "./types";

type Words = { unit: string; units: string; Units: string };

const BY_PRESET: Record<Preset, Words> = {
  family: { unit: "household", units: "households", Units: "Households" },
  couples: { unit: "couple", units: "couples", Units: "Couples" },
  friends: { unit: "group", units: "groups", Units: "Groups" },
};

/** What this draw calls its groups. */
export function words(config: Pick<Config, "preset">): Words {
  return BY_PRESET[config.preset] ?? BY_PRESET.family;
}

export const PRESETS: { id: Preset; name: string; blurb: string }[] = [
  { id: "family", name: "Family with kids", blurb: "Households swap names, and each household also covers a kid." },
  { id: "couples", name: "Couples", blurb: "Everyone draws one name, never their own partner." },
  { id: "friends", name: "Friends or office", blurb: "One big group. Anyone can draw anyone." },
];

import type { Config, Preset, Theme } from "./types";

/** A fresh draw. The preset only picks the starting rules; every rule can be changed later. */
export function presetConfig(preset: Preset, title: string, theme: Theme = "christmas"): Config {
  const base: Config = {
    title,
    preset,
    theme,
    households: [],
    rules: { sameGroup: true, kidDraw: false, ownKids: true, noRepeat: true },
    exclusions: [],
    pins: { adults: {}, kids: {} },
    budgets: { adult: "", kid: "" },
    exchangeDate: "",
  };
  if (preset === "family") base.rules.kidDraw = true;
  if (preset === "friends") {
    base.rules.sameGroup = false;
    base.households = [{ id: "everyone", name: "Everyone", adults: [], kids: [] }];
  }
  return base;
}

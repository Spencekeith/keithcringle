import type { Config } from "@/lib/types";

/** A five-household family: 10 adults, 5 kids in the draw, 2 kids sitting out. */
export function defaultConfig(): Config {
  return {
    title: "Family Christmas Draw",
    preset: "family",
    theme: "christmas",
    households: [
      {
        id: "sean-lauren",
        name: "Sean & Lauren",
        tag: "Grandparents",
        adults: [
          { id: "sean", name: "Sean" },
          { id: "lauren", name: "Lauren" },
        ],
        kids: [],
      },
      {
        id: "aj-elena",
        name: "AJ & Elena",
        adults: [
          { id: "aj", name: "AJ" },
          { id: "elena", name: "Elena" },
        ],
        kids: [
          { id: "mae", name: "Mae", optedOut: false },
          { id: "sawyer", name: "Sawyer", optedOut: false },
          { id: "salem", name: "Salem", optedOut: false },
          { id: "river", name: "River", optedOut: true },
        ],
      },
      {
        id: "spencer-mandy",
        name: "Spencer & Mandy",
        adults: [
          { id: "spencer", name: "Spencer" },
          { id: "mandy", name: "Mandy" },
        ],
        kids: [],
      },
      {
        id: "maxwell-megan",
        name: "Maxwell & Megan",
        adults: [
          { id: "maxwell", name: "Maxwell" },
          { id: "megan", name: "Megan" },
        ],
        kids: [
          { id: "ellie", name: "Ellie", optedOut: false },
          { id: "parker", name: "Parker", optedOut: false },
          { id: "shepherd", name: "Shepherd", optedOut: true },
        ],
      },
      {
        id: "seth-elizabeth",
        name: "Seth & Elizabeth",
        adults: [
          { id: "seth", name: "Seth" },
          { id: "elizabeth", name: "Elizabeth" },
        ],
        kids: [],
      },
    ],
    rules: { sameGroup: true, kidDraw: true, ownKids: true, noRepeat: true },
    exclusions: [],
    pins: { adults: {}, kids: {} },
    budgets: { adult: "", kid: "" },
    exchangeDate: "",
  };
}

/** The same family in the shape the app stored before Cringle (keys like `config:2026`). */
export function legacyConfig() {
  const c = defaultConfig();
  return {
    households: c.households.map((h) => (h.id === "sean-lauren" ? { ...h, isGrandparents: true } : h)),
    rules: { ownKids: true, noRepeat: true, grandparentsSkipKids: false },
    pins: { adults: { elena: "sean" }, kids: { "aj-elena": "ellie" } },
    budgets: { adult: "$50", kid: "$30" },
    exchangeDate: "Christmas Eve",
  };
}

// Invented builds in the shape of Path of Exile 2's game events, for the
// unit tests: no name, author or image of the game.

export const SERVICE = "gameEvents.poe2.subscribe";
export const FOLDER = "gameEvents.poe2.openBuildsFolder";
export const PAGE = "gameEvents.poe2.openBuildPage";

export const passive = (id, name = id, kind = "small", more = {}) => ({
  id,
  name,
  kind,
  stats: [],
  note: null,
  levels: null,
  weaponSet: null,
  icon: `asset:icon-${id}`,
  frame: { allocated: "asset:on", canAllocate: "asset:can", unallocated: "asset:off" },
  ...more,
});

/** A step: `small` passives on the way, then the named one (`null`: the small ones left). */
export const step = (name, small, more = {}) => ({
  passive: name === null ? null : passive(name, name, "notable", more),
  path: small.map((id) => passive(id)),
});

export const segment = (text, colour = null, bold = false, italic = false) => ({ text, colour, bold, italic });
export const note = (...lines) => ({ lines: lines.map((line) => (typeof line === "string" ? [segment(line)] : line)), truncated: false });

export const gem = (id, name, more = {}) => ({
  id,
  name,
  hint: `hint ${id}`,
  icon: `asset:gem-${id}`,
  iconPending: false,
  levels: null,
  note: null,
  supports: [],
  ...more,
});
export const support = (id, name, more = {}) => {
  const { supports: _, ...rest } = gem(id, name, more);
  return rest;
};

export const slot = (name, index = 1, more = {}) => ({ slot: name, index, x: 0, y: 0, levels: null, unique: null, note: null, ...more });

export const ascendancy = (name = "Starseer") => ({ id: "Nova1", name, class: "Nova", portrait: "asset:portrait", portraitPending: false });

export const build = (id, name, more = {}) => {
  const steps = more.steps ?? [];
  return {
    id,
    name,
    author: "Nova",
    ascendancy: ascendancy(),
    updatedAt: 0,
    description: null,
    tree: "ready",
    points: steps.reduce((sum, each) => sum + each.path.length + (each.passive === null ? 0 : 1), 0),
    unknown: 0,
    truncated: false,
    steps,
    gems: [],
    slots: [],
    ...more,
  };
};

export const summary = ({ id, name, author, ascendancy: face, updatedAt }) => ({ id, name, author, ascendancy: face, updatedAt });

/** A whole update: the builds, the one shown and the passives the log shows taken. */
export const events = (shown, taken = [], more = {}) => ({
  playing: true,
  features: { builds: "available", passives: "available", ...more.features },
  info: {
    builds: { list: (more.list ?? (shown === null ? [] : [shown])).map(summary), more: 0, unreadable: 0, ...more.builds },
    build: shown,
    taken: taken === null ? null : { passives: taken.map((each) => (typeof each === "string" ? { id: each, allocations: 1 } : each)), more: more.logMore ?? 0 },
  },
});

/** Three steps of 3, 2 and 1 passives, then two small passives left: 8 passives. */
export const PLUME = build("plume", "Plume Tide Dusk", {
  steps: [
    step("Sable Spark", ["a1", "a2"], { stats: ["Gain 30% of Edge as Extra Damage", "40% reduced Edge Cost", "A third line"] }),
    step("Hollow Tide", ["b1"]),
    step("Glint Mire", []),
    step(null, ["r1", "r2"]),
  ],
  gems: [
    gem("ward", "Ward Tide", { levels: { min: 10, max: 100 }, supports: [support("rift", "Rift Gale")] }),
    gem("bloom", "Bloom Edge", { supports: [support("rift", "Rift Gale"), support("rift", "Rift Gale")] }),
    gem("haze", null, { icon: null }),
  ],
  slots: [
    slot("weapon", 1, { note: note("Any two handed quill", "-----", "Highest edge first") }),
    slot("weapon", 2),
    slot("ring", 1, { unique: "Umber Kestrel Loop", note: note("Until the last act") }),
    slot("ring", 2, { levels: { min: 12, max: 40 } }),
    slot("flask", 1),
    slot("flask", 1, { x: 1 }),
    slot("belt"),
  ],
});

/** Another build of the folder. */
export const WILLOW = build("willow", "Willow Edge Vigil", { steps: [step("Far Star", [])] });

export const flush = () => new Promise((resolve) => setImmediate(resolve));

/** Answers the calls of a service still waiting, then lets the widget run. */
export const settleCalls = async (vm, service, value = null) => {
  await flush();
  for (const call of vm.calls.filter((each) => each.service === service && !each.settled)) call.resolve(value);
  await flush();
};

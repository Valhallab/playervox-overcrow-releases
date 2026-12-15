// A Path of Exile 2 build checklist: the first build of the game's builds
// folder, the next notable passive to take and how many are taken. It
// follows two features of Path of Exile 2's game events, `poe2.builds` and
// `poe2.passives`, and needs nothing else: no network, no storage.
import { gameEvents, initState, t } from "@overcrow/sdk";

declare module "@overcrow/sdk" {
  interface WidgetState {
    /** `loading`, `absent`, `unavailable`, `empty` or `ready`. */
    status: string;
    name: string;
    next: string;
    taken: number;
    total: number;
  }
}

const state = initState({ status: "loading", name: "", next: "", taken: 0, total: 0 });

gameEvents.poe2.subscribe({}, (update) => {
  if (!update.ok) return; // not declared or not granted
  const { features, info } = update.value;
  if (features.builds !== "available") {
    state.status = features.builds === "absent" ? "absent" : "unavailable";
    return;
  }
  const build = info.build;
  if (build === null) {
    state.status = "empty";
    return;
  }
  // The log mixes every character: a widget that keeps the player's own
  // corrections compares `allocations` too (see the guide).
  const taken = new Set(info.taken?.passives.map((passive) => passive.id));
  const named = build.steps.flatMap((step) => (step.passive === null ? [] : [step.passive]));
  state.name = build.name;
  state.total = named.length;
  state.taken = named.filter((passive) => taken.has(passive.id)).length;
  state.next = named.find((passive) => !taken.has(passive.id))?.name ?? "";
  state.status = "ready";
});

/** "Next: Heavy Blade", or "All taken". */
export function nextText(next: string): string {
  return next === "" ? t("all-taken") : t("next", { next });
}

// The button's click: OverCrow opens the game's builds folder in the file
// manager; the widget never learns where it is.
export function openFolder(): void {
  gameEvents.poe2.openBuildsFolder().catch(() => {
    // unavailable until the game's first launch: the status says so.
  });
}

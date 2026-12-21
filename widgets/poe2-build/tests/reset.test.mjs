// The Build widget's reset to the game log on the running widget: the row
// of the options menu and the button under the passives set the build on
// screen back to what the log shows, and the reset can be undone. A process
// of its own: the logic starts once per process.
import assert from "node:assert/strict";
import { test } from "node:test";
import { installRuntime } from "@overcrow/sdk/testing";

import { build, events, PLUME, SERVICE, settleCalls, step } from "./fixtures.mjs";
import { loadLogic } from "./load-logic.mjs";

const vm = installRuntime({
  host: { mode: "interactive", viewport: { width: 320, height: 500 }, grants: ["storage", "gameEvents"] },
});
const logic = await loadLogic();
const { state } = await import("@overcrow/sdk");

const WILLOW = build("willow", "Willow Edge Vigil", { steps: [step("Far Star", ["f1"]), step("Low Star", [])] });
const BOTH = { list: [PLUME, WILLOW] };
// The log shows Plume's steps 0 and 2 whole, and Willow's two steps.
const WHOLE = ["a1", "a2", "Sable Spark", "Glint Mire", "f1", "Far Star", "Low Star"];
const TRACKED = "Tracked from the game log. Tick a step to correct it.";
const IN_STEP = "Passives already match the game log.";
const NO_LOG = "The game log cannot be read: nothing was reset.";

const settle = (service, value) => settleCalls(vm, service, value);
/** The writes and removals of the storage, as "set build.plume". */
const writes = () => vm.calls.filter((call) => call.service !== "storage.get" && call.service.startsWith("storage.")).map((call) => `${call.service.slice(8)} ${call.params.key}`);
const written = (key) => vm.calls.findLast((call) => call.service === "storage.set" && call.params.key === key)?.params.value;
const subscriptions = () => vm.subscriptions.filter((each) => each.service === SERVICE);
/** The last line under the passives: the progress, the corrections, the reset to undo, the message. */
const shows = () => [state.model.progress, state.model.byHand, state.model.undo, state.model.message];
const menu = () => vm.menu(logic.RESET_ROW);
/** A click on "Undo", once it cannot be the end of a double click on the reset. */
const undo = () => {
  vm.advance(logic.UNDO_GUARD_MS);
  logic.undoReset();
};

test("the row of the options menu is the one the manifest declares", async () => {
  const { readFileSync } = await import("node:fs");
  const manifest = JSON.parse(readFileSync(new URL("../manifest.json", import.meta.url), "utf8"));
  const rows = manifest.wrapper.menu;
  assert.deepEqual(rows.map((row) => [row.type, row.id, row.closesMenu]), [["action", logic.RESET_ROW, true]]);
  // The widget speaks English: the action has one name, in the menu and in both languages.
  assert.deepEqual(rows[0].label, { en: "Reset passives to the game log", fr: "Reset passives to the game log" });
});

test("nothing corrected: the reset says so, changes nothing shown and asks the host where the log stands", async () => {
  await settle("storage.get");
  vm.push(SERVICE, events(PLUME, WHOLE, BOTH));
  await settle("storage.get");
  assert.deepEqual([...shows(), state.model.hint], ["4 / 8", "", "", "", TRACKED]);
  const before = subscriptions().length;
  menu();
  // The build stays on screen while the host answers: nothing blinks.
  assert.deepEqual([state.model.screen, state.model.name, ...shows()], ["build", "Plume Tide Dusk", "4 / 8", "", "", IN_STEP]);
  assert.equal(state.model.messageCls, "notice");
  assert.deepEqual(writes(), []);
  const now = subscriptions();
  assert.equal(now.length, before + 1);
  assert.deepEqual([now.at(-2).cancelled, now.at(-1).cancelled, now.at(-1).params], [true, false, {}]);
  // What the host answers is shown: a passive taken meanwhile.
  vm.push(SERVICE, events(PLUME, [...WHOLE, "b1"], BOTH));
  assert.equal(state.model.progress, "5 / 8");
  vm.push(SERVICE, events(PLUME, WHOLE, BOTH));
  // The sentence leaves after a moment.
  vm.advance(6_000);
  assert.deepEqual(shows(), ["4 / 8", "", "", ""]);
  // A row of another name is not the widget's.
  vm.menu("something-else");
  assert.deepEqual([shows(), subscriptions().length], [["4 / 8", "", "", ""], before + 1]);
});

test("two steps unticked by hand, a click each: the footer counts them, one click resets them, one click undoes it", async () => {
  // The sentence of a reset with nothing to do goes as soon as a tick makes it untrue.
  menu();
  assert.equal(state.model.message, IN_STEP);
  // A click unticks its step, not the steps after it.
  logic.tick(0, false);
  assert.deepEqual(shows(), ["1 / 8", "1 step corrected by hand", "", ""]);
  logic.tick(2, false);
  assert.deepEqual(shows(), ["0 / 8", "2 steps corrected by hand", "", ""]);
  const slip = { a1: [0, 1], a2: [0, 1], "Sable Spark": [0, 1], "Glint Mire": [0, 1] };
  assert.deepEqual(written("build.plume").fixes, slip);
  await settle("storage.set");
  logic.resetPassives();
  assert.deepEqual(shows(), ["4 / 8", "", "2 steps reset to the game log", ""]);
  // Nothing by hand is left: the build keeps nothing.
  assert.deepEqual(writes().slice(-2), ["remove build.plume", "set index"]);
  assert.deepEqual(written("index"), { chosen: "", builds: [] });
  await settle("storage.remove");
  await settle("storage.set");
  // "Undo" is where the button was: the second click of a double click is not an undo.
  const stray = writes().length;
  logic.undoReset();
  vm.advance(logic.UNDO_GUARD_MS - 1);
  logic.undoReset();
  assert.deepEqual([writes().length, ...shows()], [stray, "4 / 8", "", "2 steps reset to the game log", ""]);
  vm.advance(1);
  logic.undoReset();
  assert.deepEqual(shows(), ["0 / 8", "2 steps corrected by hand", "", ""]);
  assert.deepEqual(written("build.plume").fixes, slip);
  await settle("storage.set");
  // Undone once: a second click has nothing to give back.
  const before = writes().length;
  undo();
  assert.equal(writes().length, before);
  menu();
  assert.deepEqual(shows(), ["4 / 8", "", "2 steps reset to the game log", ""]);
  await settle("storage.remove");
  await settle("storage.set");
});

test("the corrections go both ways, the gems stay: the passives are the log's exactly", async () => {
  // Step 1 is not in the log: ticked by hand. Then step 2, which the log shows, is unticked.
  logic.tick(1, true);
  assert.equal(state.model.undo, "");
  logic.tickGem("ward", true);
  logic.tick(2, false);
  assert.deepEqual(shows(), ["5 / 8", "2 steps corrected by hand", "", ""]);
  assert.deepEqual(written("build.plume"), { fixes: { b1: [1, 0], "Hollow Tide": [1, 0], "Glint Mire": [0, 1] }, gems: ["ward"], pins: [] });
  menu();
  assert.deepEqual(shows(), ["4 / 8", "", "2 steps reset to the game log", ""]);
  assert.deepEqual(written("build.plume"), { fixes: {}, gems: ["ward"], pins: [] });
  undo();
  assert.deepEqual(shows(), ["5 / 8", "2 steps corrected by hand", "", ""]);
  assert.deepEqual(written("build.plume"), { fixes: { b1: [1, 0], "Hollow Tide": [1, 0], "Glint Mire": [0, 1] }, gems: ["ward"], pins: [] });
  await settle("storage.set");
});

test("the reset is undone until the next tick; a gem ticked meanwhile is kept", async () => {
  logic.resetPassives();
  assert.equal(state.model.undo, "2 steps reset to the game log");
  // On another tab the reset is still the last line.
  logic.pickTab("gems");
  assert.equal(state.model.undo, "2 steps reset to the game log");
  logic.tickGem("bloom", true);
  logic.pickTab("passives");
  undo();
  assert.deepEqual(shows(), ["5 / 8", "2 steps corrected by hand", "", ""]);
  assert.deepEqual(written("build.plume").gems, ["ward", "bloom"]);
  logic.resetPassives();
  logic.tick(1, true);
  assert.deepEqual(shows(), ["6 / 8", "1 step corrected by hand", "", ""]);
  const before = writes().length;
  undo();
  assert.equal(writes().length, before);
  assert.deepEqual(shows(), ["6 / 8", "1 step corrected by hand", "", ""]);
  await settle("storage.set");
});

test("the log moved on between the reset and its undo: what it overtook is not corrected again", async () => {
  // Step 1 ticked by hand; reset; the game then takes it for real.
  logic.resetPassives();
  assert.deepEqual(shows(), ["4 / 8", "", "1 step reset to the game log", ""]);
  vm.push(SERVICE, events(PLUME, [...WHOLE, "b1", "Hollow Tide"], BOTH));
  assert.deepEqual(shows(), ["6 / 8", "", "1 step reset to the game log", ""]);
  undo();
  assert.deepEqual(shows(), ["6 / 8", "", "", ""]);
  // Only the gems are left to keep.
  assert.deepEqual(written("build.plume"), { fixes: {}, gems: ["ward", "bloom"], pins: [] });
  vm.push(SERVICE, events(PLUME, WHOLE, BOTH));
  await settle("storage.set");
});

test("while the log cannot be read nothing is reset, and the widget says why", async () => {
  logic.tick(2, false);
  assert.deepEqual(shows(), ["3 / 8", "1 step corrected by hand", "", ""]);
  await settle("storage.set");
  vm.push(SERVICE, events(PLUME, null, { ...BOTH, features: { passives: "unavailable" } }));
  // The last passives read still tick, and the footer offers nothing.
  assert.deepEqual([...shows(), state.model.hint], ["3 / 8", "", "", "", "Automatic tracking unavailable. Tick the steps you took."]);
  const before = [writes().length, subscriptions().length];
  menu();
  assert.deepEqual([...shows(), state.model.messageCls, state.model.messageIcon], ["3 / 8", "", "", NO_LOG, "notice warn", "triangle-alert"]);
  logic.resetPassives();
  assert.deepEqual([writes().length, subscriptions().length], before);
  vm.advance(6_000);
  vm.push(SERVICE, events(PLUME, WHOLE, BOTH));
  assert.deepEqual(shows(), ["3 / 8", "1 step corrected by hand", "", ""]);
});

test("in the game there is nothing to click, and a reset is not undone from there", async () => {
  vm.setHost({ mode: "passive" });
  assert.deepEqual(shows(), ["3 / 8", "", "", ""]);
  const before = [writes().length, subscriptions().length];
  menu();
  logic.resetPassives();
  assert.deepEqual([writes().length, subscriptions().length, state.model.message], [...before, ""]);
  vm.setHost({ mode: "interactive" });
  assert.deepEqual(shows(), ["3 / 8", "1 step corrected by hand", "", ""]);
  logic.resetPassives();
  assert.equal(state.model.undo, "1 step reset to the game log");
  // A host message that leaves the mode as it is changes nothing.
  vm.setHost({ theme: "light" });
  vm.setHost({ mode: "interactive", theme: "dark" });
  assert.equal(state.model.undo, "1 step reset to the game log");
  vm.setHost({ mode: "passive" });
  vm.setHost({ mode: "interactive" });
  assert.deepEqual(shows(), ["4 / 8", "", "", ""]);
  const after = writes().length;
  undo();
  assert.equal(writes().length, after);
  await settle("storage.remove");
  await settle("storage.set");
});

test("another build chosen: its own passives are reset, the first build's ticks are left alone, its reset is not undone from there", async () => {
  logic.tick(2, false);
  await settle("storage.set");
  const plume = written("build.plume");
  logic.choose("willow");
  vm.push(SERVICE, events(WILLOW, WHOLE, BOTH));
  await settle("storage.get", { fixes: { f1: [0, 1], "Far Star": [0, 1], "Low Star": [0, 1] }, gems: [] });
  assert.deepEqual([state.model.name, ...shows()], ["Willow Edge Vigil", "0 / 3", "2 steps corrected by hand", "", ""]);
  await settle("storage.set");
  const before = writes().length;
  menu();
  assert.deepEqual(shows(), ["3 / 3", "", "2 steps reset to the game log", ""]);
  assert.deepEqual(writes().slice(before), ["remove build.willow"]);
  assert.deepEqual(subscriptions().at(-1).params, { build: "willow" });
  // Back to the first build: its step corrected is still so, and Willow's reset is past undoing.
  logic.choose("plume");
  vm.push(SERVICE, events(PLUME, WHOLE, BOTH));
  await settle("storage.get", plume);
  assert.deepEqual([state.model.name, ...shows()], ["Plume Tide Dusk", "3 / 8", "1 step corrected by hand", "", ""]);
  const after = writes().length;
  undo();
  assert.equal(writes().filter((each) => each.endsWith("build.willow")).length, writes().slice(0, after).filter((each) => each.endsWith("build.willow")).length);
  assert.deepEqual(shows(), ["3 / 8", "1 step corrected by hand", "", ""]);
});

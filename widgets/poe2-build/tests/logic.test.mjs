// Unit tests of the Build widget's logic on @overcrow/sdk/testing: the
// corrections by hand against the log, the steps, the gems, the notes and
// what each view shows. The builds are invented, in the shape of Path of
// Exile 2's game events.
import assert from "node:assert/strict";
import { test } from "node:test";
import { installRuntime } from "@overcrow/sdk/testing";

import { readFileSync } from "node:fs";

import { build, events, flush, FOLDER, gem, note, PAGE, passive, PLUME, segment, SERVICE, settleCalls, slot, step, support, WILLOW } from "./fixtures.mjs";
import { loadLogic } from "./load-logic.mjs";

const vm = installRuntime({
  host: { mode: "interactive", viewport: { width: 320, height: 500 }, grants: ["storage", "gameEvents"] },
});
const logic = await loadLogic();
const { state } = await import("@overcrow/sdk");

const bytes = (text) => new TextEncoder().encode(text).length;
/** 2026-12-15, 15:00 UTC. */
const NOW = Date.UTC(2026, 11, 15, 15);
const DAY = 86_400_000;
const log = (...taken) => new Map(taken.map((each) => (typeof each === "string" ? [each, 1] : each)));
const inputs = (over = {}) => ({
  status: "build",
  build: PLUME,
  builds: events(PLUME).info.builds,
  tracking: "available",
  log: log(),
  logMore: 0,
  kept: { fixes: {}, gems: [], pins: [] },
  undone: 0,
  ui: logic.freshUi(),
  interactive: true,
  width: 320,
  height: 500,
  now: NOW,
  offsetMinutes: 0,
  pageSite: "",
  ...over,
});
const model = (over) => logic.buildModel(inputs(over));
const names = (rows) => rows.map((row) => row.name);
/** The steps done unfolded: the earlier ones, then the latest. */
const doneOf = (shown) => [...shown.doneEarly, ...shown.doneLate];

// Texts.

test("a text is cut within its bytes, between characters", () => {
  assert.equal(logic.cut("short"), "short");
  const long = logic.cut("é".repeat(300));
  assert.ok(bytes(long) <= 256, `${bytes(long)} bytes`);
  assert.ok(long.endsWith("…"));
  assert.equal(long.replace("…", "").replaceAll("é", ""), "");
  // An emoji is two UTF-16 units: never cut in the middle.
  const faces = logic.cut("😀".repeat(100), 21);
  assert.equal(faces, "😀😀😀😀…");
  assert.equal(logic.cut("abcdef", 6), "abcdef");
  assert.equal(logic.cut("abcdefg", 6), "abc…");
});

test("a note's colours: a soft tint for a name, the exact colour for an rgb, none for the text's own", () => {
  assert.equal(logic.colourOf(null), "");
  assert.equal(logic.colourOf("red"), "#d98a7a");
  assert.equal(logic.colourOf("black"), "#a1a1aa");
  assert.equal(logic.colourOf({ r: 0, g: 128, b: 255 }), "#0080ff");
  assert.equal(logic.colourOf({ r: -4, g: 300, b: 12.6 }), "#00ff0d");
});

test("a note's line joins the runs of one style and keeps a bounded number", () => {
  const spans = logic.spansOf([segment("Take "), segment("it "), segment("AFTER", "red", true), segment(""), segment(" the totem", null, false, true)]);
  assert.deepEqual(
    spans.map((span) => [span.text, span.color, span.cls]),
    [
      ["Take it ", "", "run"],
      ["AFTER", "#d98a7a", "run b"],
      [" the totem", "", "run i"],
    ],
  );
  const many = logic.spansOf(Array.from({ length: 40 }, (_, index) => segment(`w${index} `, index % 2 === 0 ? "red" : "blue")));
  assert.equal(many.length, 8);
  assert.ok(logic.plain(many).includes("w39"));
  assert.equal(new Set(many.map((span) => span.id)).size, 8);
});

test("a note's lines leave out the empty ones and the rules of dashes", () => {
  const lines = logic.linesOf(note("Stat priority", "", "-----", "  ", "1. Edge"));
  assert.deepEqual(lines.map(logic.plain), ["Stat priority", "1. Edge"]);
  assert.deepEqual(logic.linesOf(null), []);
});

test("levels and slot names read as the game's", () => {
  assert.equal(logic.levelsText(null), "");
  assert.equal(logic.levelsText({ min: 1, max: 100 }), "");
  assert.equal(logic.levelsText({ min: 12, max: 40 }), "12–40");
  assert.equal(logic.levelsText({ min: 12, max: 100 }), "level 12");
  assert.equal(logic.levelsText({ min: 1, max: 40 }), "1–40");
  assert.deepEqual(logic.slotLabels(PLUME.slots), ["Weapon", "Weapon 2", "Ring 1", "Ring 2", "Flask 1", "Flask 2", "Belt"]);
  assert.deepEqual(logic.slotLabels([slot("ring"), slot("other"), slot("other"), slot("offhand", 2)]), ["Ring", "Other", "Other", "Off hand 2"]);
});

// The corrections by hand.

test("without a correction, the log says what is taken", () => {
  assert.equal(logic.isTaken("a1", log("a1"), {}), true);
  assert.equal(logic.isTaken("a2", log("a1"), {}), false);
  assert.equal(logic.isTaken("a1", null, {}), false);
});

test("a passive unticked by hand stays so while the log shows the same allocations", () => {
  const fixes = {};
  logic.setTaken(fixes, "a1", false, log(["a1", 2]));
  assert.deepEqual(fixes, { a1: [0, 2] });
  assert.equal(logic.isTaken("a1", log(["a1", 2]), fixes), false);
  // The log read again, the same: the correction holds.
  assert.equal(logic.settle(fixes, log(["a1", 2]), null), false);
  assert.equal(logic.isTaken("a1", log(["a1", 2]), fixes), false);
});

test("when the allocations rise, the correction falls and the log rules again", () => {
  const fixes = { a1: [0, 2] };
  assert.equal(logic.isTaken("a1", log(["a1", 3]), fixes), true);
  assert.equal(logic.settle(fixes, log(["a1", 3]), null), true);
  assert.deepEqual(fixes, {});
});

test("a refund is not a rise: the passive unticked by hand and then refunded stays not taken, and comes back with the log", () => {
  const fixes = { a1: [0, 2] };
  // Refunded: the log no longer lists it.
  assert.equal(logic.isTaken("a1", log(), fixes), false);
  // The log agrees: nothing to keep.
  assert.equal(logic.settle(fixes, log(), null), true);
  assert.deepEqual(fixes, {});
  // Taken again later: the log shows it.
  assert.equal(logic.isTaken("a1", log(["a1", 3]), fixes), true);
});

test("a passive ticked by hand that the log does not know holds until unticked", () => {
  const fixes = {};
  logic.setTaken(fixes, "a1", true, log("b1"));
  assert.deepEqual(fixes, { a1: [1, 0] });
  for (const now of [log("b1"), log("b1", "r1"), log(), null]) {
    assert.equal(logic.settle(fixes, now, null), false);
    assert.equal(logic.isTaken("a1", now, fixes), true);
  }
  logic.setTaken(fixes, "a1", false, log("b1"));
  assert.deepEqual(fixes, {});
  assert.equal(logic.isTaken("a1", log("b1"), fixes), false);
});

test("a passive ticked by hand that the log then shows taken needs no correction", () => {
  const fixes = { a1: [1, 0] };
  assert.equal(logic.isTaken("a1", log("a1"), fixes), true);
  assert.equal(logic.settle(fixes, log("a1"), null), true);
  assert.deepEqual(fixes, {});
});

test("a hand that says what the log says keeps nothing", () => {
  const fixes = { a1: [0, 1] };
  logic.setTaken(fixes, "a1", true, log("a1"));
  logic.setTaken(fixes, "a2", false, log("a1"));
  assert.deepEqual(fixes, {});
});

test("without the log, a tick is kept and an untick goes back to nothing", () => {
  const fixes = {};
  logic.setTaken(fixes, "a1", true, null);
  assert.deepEqual(fixes, { a1: [1, 0] });
  logic.setTaken(fixes, "a1", false, null);
  assert.deepEqual(fixes, {});
  // A correction made with the log holds while it cannot be read.
  assert.equal(logic.isTaken("a1", null, { a1: [0, 2] }), false);
  assert.equal(logic.settle({ a1: [0, 2] }, null, null), false);
});

test("the corrections of passives the build no longer has go", () => {
  const fixes = { a1: [0, 1], gone: [1, 0] };
  assert.equal(logic.settle(fixes, log("a1"), new Set(["a1"])), true);
  assert.deepEqual(fixes, { a1: [0, 1] });
});

test("ticking a step takes that step and no other; unticking gives back that step and no other", () => {
  const fixes = {};
  const seen = log("a1", ["r1", 2]);
  const steps = () => logic.progressOf(PLUME, seen, fixes).steps.map((each) => each.taken);
  logic.tickStep(PLUME, 2, true, seen, fixes);
  // Step 2 alone: the steps before it stay as the log shows them, and the step to take does not move.
  assert.deepEqual(fixes, { "Glint Mire": [1, 0] });
  assert.deepEqual([steps(), logic.progressOf(PLUME, seen, fixes).current], [[1, 0, 1, 1], 0]);
  assert.equal(logic.corrected(PLUME, seen, fixes), 1);

  logic.tickStep(PLUME, 1, true, seen, fixes);
  assert.deepEqual(fixes, { "Glint Mire": [1, 0], b1: [1, 0], "Hollow Tide": [1, 0] });
  assert.deepEqual([steps(), logic.progressOf(PLUME, seen, fixes).current], [[1, 2, 1, 1], 0]);

  logic.tickStep(PLUME, 1, false, seen, fixes);
  // Step 1 is given back; step 2, after it, stays ticked. What the log shows of a step not finished (a1, r1) is left alone.
  assert.deepEqual(fixes, { "Glint Mire": [1, 0] });
  assert.deepEqual(steps(), [1, 0, 1, 1]);
  // A step that is not finished has nothing to give back.
  logic.tickStep(PLUME, 3, false, seen, fixes);
  logic.tickStep(PLUME, 0, false, seen, fixes);
  assert.deepEqual(fixes, { "Glint Mire": [1, 0] });
  // No such step: nothing.
  logic.tickStep(PLUME, 9, true, seen, fixes);
  assert.deepEqual(fixes, { "Glint Mire": [1, 0] });
});

test("a tick undone leaves what the log said; a step the log shows whole is given back whole, and alone", () => {
  const seen = log("a1", ["b1", 3], "Hollow Tide", "Glint Mire");
  const fixes = {};
  const steps = () => logic.progressOf(PLUME, seen, fixes).steps.map((each) => each.taken);
  logic.tickStep(PLUME, 0, true, seen, fixes);
  assert.deepEqual(fixes, { a2: [1, 0], "Sable Spark": [1, 0] });
  logic.tickStep(PLUME, 0, false, seen, fixes);
  // Step 0 is back to a1 alone, from the log; the steps after it, whole in the log, stay done.
  assert.deepEqual(fixes, {});
  assert.deepEqual(steps(), [1, 2, 1, 0]);
  // A step the log shows whole is given back whole: the one unticked, not the one after it.
  logic.tickStep(PLUME, 1, false, seen, fixes);
  assert.deepEqual(fixes, { b1: [0, 3], "Hollow Tide": [0, 1] });
  assert.deepEqual(steps(), [1, 0, 1, 0]);
  assert.equal(logic.corrected(PLUME, seen, fixes), 1);
  // Ticked again: nothing by hand is left for what the log shows.
  logic.tickStep(PLUME, 1, true, seen, fixes);
  assert.deepEqual(fixes, {});
});

test("the player's click: a step of \"Next\" ticked out of order joins the steps done, and nothing else moves", () => {
  // One step done, one under way, four to come.
  const trail = build("trail", "Trail Ash Loft", {
    steps: [step("Ash Vale", ["t1"]), step("Brine Loft", ["t2", "t3"]), step("Cinder Wake", []), step("Dune Harp", ["t4", "t5"]), step("Elm Gate", ["t6"]), step("Fen Crown", [])],
  });
  const seen = log("t1", "Ash Vale", "t2");
  const kept = { fixes: {}, gems: [], pins: [] };
  const ui = { ...logic.freshUi(), doneOpen: true };
  const shown = () => {
    const now = model({ build: trail, builds: events(trail).info.builds, log: seen, kept, ui });
    return {
      progress: now.progress,
      done: names(doneOf(now)),
      cur: now.cur.map((each) => [each.name, each.points]),
      next: now.next.map((row) => [row.name, row.cost]),
      byHand: now.byHand,
    };
  };
  const before = {
    progress: "3 / 12",
    done: ["Ash Vale"],
    cur: [["Brine Loft", "1 / 3 pts"]],
    next: [["Cinder Wake", "1 pt"], ["Dune Harp", "3 pts"], ["Elm Gate", "2 pts"], ["Fen Crown", "1 pt"]],
    byHand: "",
  };
  assert.deepEqual(shown(), before);
  // The third row of "Next": its two passives, and nothing else.
  logic.tickStep(trail, 4, true, seen, kept.fixes);
  assert.deepEqual(kept.fixes, { t6: [1, 0], "Elm Gate": [1, 0] });
  const ticked = {
    progress: "5 / 12",
    done: ["Ash Vale", "Elm Gate"],
    cur: before.cur,
    next: [["Cinder Wake", "1 pt"], ["Dune Harp", "3 pts"], ["Fen Crown", "1 pt"]],
    byHand: "1 step corrected by hand",
  };
  assert.deepEqual(shown(), ticked);
  // One more, then the step in the middle of the steps done is unticked: it alone comes back.
  logic.tickStep(trail, 2, true, seen, kept.fixes);
  const both = shown();
  assert.deepEqual([both.progress, both.done, both.byHand], ["6 / 12", ["Ash Vale", "Cinder Wake", "Elm Gate"], "2 steps corrected by hand"]);
  logic.tickStep(trail, 2, false, seen, kept.fixes);
  assert.deepEqual(shown(), ticked);
  // A step done before the step to take, unticked: it is the first one not finished, so the one to take.
  logic.tickStep(trail, 0, false, seen, kept.fixes);
  assert.deepEqual(shown(), {
    progress: "3 / 12",
    done: ["Elm Gate"],
    cur: [["Ash Vale", "0 / 2 pts"]],
    next: [["Brine Loft", "2 pts"], ["Cinder Wake", "1 pt"], ["Dune Harp", "3 pts"], ["Fen Crown", "1 pt"]],
    byHand: "2 steps corrected by hand",
  });
  logic.tickStep(trail, 0, true, seen, kept.fixes);
  logic.tickStep(trail, 4, false, seen, kept.fixes);
  assert.deepEqual([kept.fixes, shown()], [{}, before]);
});

test("a passive two steps would share is taken or not for both: the game events give each passive one step", () => {
  // PlayerVox OverCrow gives each passive of a build in one step only. Were one in two, it follows the last click.
  const fork = build("fork", "Fork Tide", { steps: [step("North Arm", ["s1"]), step("South Arm", ["s1", "s2"])] });
  const fixes = {};
  const steps = () => logic.progressOf(fork, null, fixes).steps.map((each) => each.taken);
  logic.tickStep(fork, 0, true, null, fixes);
  assert.deepEqual(steps(), [2, 1]);
  logic.tickStep(fork, 1, true, null, fixes);
  logic.tickStep(fork, 0, false, null, fixes);
  assert.deepEqual([fixes, steps()], [{ s2: [1, 0], "South Arm": [1, 0] }, [0, 2]]);
});

test("the steps corrected by hand are the ones that differ from the log, whichever way", () => {
  // The log shows steps 0 and 2 whole. The hand ticks step 1, then unticks step 2.
  const seen = log("a1", "a2", "Sable Spark", "Glint Mire", "r1");
  const fixes = {};
  assert.equal(logic.corrected(PLUME, seen, fixes), 0);
  logic.tickStep(PLUME, 1, true, seen, fixes);
  assert.equal(logic.corrected(PLUME, seen, fixes), 1);
  logic.tickStep(PLUME, 2, false, seen, fixes);
  assert.deepEqual(fixes, { b1: [1, 0], "Hollow Tide": [1, 0], "Glint Mire": [0, 1] });
  assert.equal(logic.corrected(PLUME, seen, fixes), 2);
  assert.equal(logic.progressOf(PLUME, seen, fixes).taken, 6);
  // Without them, the passives are the log's.
  assert.equal(logic.progressOf(PLUME, seen, {}).taken, 5);
});

test("a step corrected counts once, one passive being enough; a correction the log overtook counts no more", () => {
  const seen = log("a1", "a2", "Sable Spark", "b1", "Hollow Tide", "Glint Mire");
  const fixes = {};
  // One click, one step corrected. Then the two other steps the log shows whole are unticked too.
  logic.tickStep(PLUME, 0, false, seen, fixes);
  assert.deepEqual([logic.progressOf(PLUME, seen, fixes).taken, logic.corrected(PLUME, seen, fixes)], [3, 1]);
  logic.tickStep(PLUME, 1, false, seen, fixes);
  logic.tickStep(PLUME, 2, false, seen, fixes);
  assert.equal(logic.progressOf(PLUME, seen, fixes).taken, 0);
  assert.equal(logic.corrected(PLUME, seen, fixes), 3);
  // a2 refunded, a1 taken again: both say what the log says. The first step still has one passive corrected.
  const later = log(["a1", 2], "Sable Spark", "b1", "Hollow Tide", "Glint Mire");
  assert.equal(logic.corrected(PLUME, later, fixes), 3);
  // Every passive of the first step taken again in the game: the step is the log's.
  assert.equal(logic.corrected(PLUME, log(["a1", 2], ["a2", 2], ["Sable Spark", 2], "b1", "Hollow Tide", "Glint Mire"), fixes), 2);
  // A tick by hand is a correction too, with or without the log.
  assert.equal(logic.corrected(PLUME, log("a1"), { b1: [1, 0], "Hollow Tide": [1, 0] }), 1);
  assert.equal(logic.corrected(PLUME, null, { a1: [1, 0] }), 1);
  assert.equal(logic.corrected(PLUME, null, {}), 0);
});

test("what is kept is read back whatever its state", () => {
  assert.deepEqual(logic.parseKept(null), { fixes: {}, gems: [], pins: [] });
  assert.deepEqual(logic.parseKept("x"), { fixes: {}, gems: [], pins: [] });
  assert.deepEqual(logic.parseKept({ fixes: { a: [1, 2.9], b: [2, 1], c: "x", d: [0, -3], e: [0] }, gems: ["k", 3, null] }), {
    fixes: { a: [1, 2], d: [0, 0], e: [0, 0] },
    gems: ["k"],
    pins: [],
  });
  // Pins: strings, each once, in their order, within their bound. A build
  // kept before pins existed reads with none.
  assert.deepEqual(logic.parseKept({ pins: ["gear:ring.2", 4, "gem:ward", "", "gear:ring.2", null] }).pins, ["gear:ring.2", "gem:ward"]);
  const lots = Array.from({ length: 400 }, (_, index) => `step:n${index}`);
  assert.deepEqual(logic.parseKept({ pins: lots }).pins, lots.slice(0, logic.MAX_PINS));
  assert.deepEqual(logic.parseKept({ fixes: {}, gems: [] }).pins, []);
  assert.deepEqual(logic.parseIndex(undefined), { chosen: "", builds: [] });
  assert.deepEqual(logic.parseIndex({ chosen: 3, builds: ["a", 1, "b"] }), { chosen: "", builds: ["a", "b"] });
  assert.equal(logic.parseIndex({ builds: Array.from({ length: 80 }, (_, index) => `b${index}`) }).builds.length, logic.MAX_KEPT_BUILDS);
});

// The steps.

test("the step to take is the first one not finished; the steps done fold, the others wait", () => {
  const seen = log("a1", "a2", "Sable Spark", "Glint Mire", "b1");
  const shown = model({ log: seen, ui: { ...logic.freshUi(), doneOpen: true } });
  assert.equal(shown.screen, "build");
  assert.equal(shown.progress, "5 / 8");
  assert.deepEqual([shown.tabs[0].label, shown.tabs[0].count, shown.tabs[0].cls], ["Passives", "5/8", "tab on"]);
  assert.equal(shown.cur.length, 1);
  assert.deepEqual([shown.cur[0].name, shown.cur[0].points, shown.cur[0].index], ["Hollow Tide", "1 / 2 pts", 1]);
  // A step done later than the one to take is done all the same.
  assert.equal(shown.doneLabel, "2 steps done");
  assert.deepEqual(names(doneOf(shown)), ["Sable Spark", "Glint Mire"]);
  assert.ok(doneOf(shown).every((row) => row.done && row.cost === ""));
  assert.deepEqual(
    shown.next.map((row) => [row.name, row.cost, row.done]),
    [["Remaining small passives", "2 pts", false]],
  );
  assert.equal(shown.hint, "Tracked from the game log. Tick a step to correct it.");
});

test("the path draws what is taken lit, the next one ringed, the rest dimmed, the named passive last", () => {
  const cur = model({ log: log("a1") }).cur[0];
  assert.deepEqual(
    cur.path.map((node) => [node.name, node.frame, node.ring, node.cls]),
    [
      ["a1", "asset:on", false, "node n22"],
      ["a2", "asset:can", true, "node n22"],
      ["Sable Spark", "asset:off", false, "node n34 dim"],
    ],
  );
  assert.equal(cur.points, "1 / 3 pts");
  assert.deepEqual(
    cur.stats.map((stat) => stat.text),
    ["Gain 30% of Edge as Extra Damage", "40% reduced Edge Cost"],
  );
});

test("the small passives left are a step of their own, named so", () => {
  const all = ["a1", "a2", "Sable Spark", "b1", "Hollow Tide", "Glint Mire"];
  const cur = model({ log: log(...all, "r1") }).cur[0];
  assert.deepEqual([cur.name, cur.points], ["Remaining small passives", "1 / 2 pts"]);
  assert.deepEqual(
    cur.path.map((node) => [node.name, node.ring]),
    [
      ["r1", false],
      ["r2", true],
    ],
  );
  const finished = model({ log: log(...all, "r1", "r2") });
  assert.deepEqual([finished.cur.length, finished.line, finished.lineCls, finished.lineIcon], [0, "Every passive is taken.", "line all", "check"]);
  assert.equal(finished.next.length, 0);
  assert.equal(finished.doneLabel, "4 steps done");
});

test("small passives left in any order show the taken ones first", () => {
  const all = ["a1", "a2", "Sable Spark", "b1", "Hollow Tide", "Glint Mire"];
  const cur = model({ log: log(...all, "r2") }).cur[0];
  assert.deepEqual(
    cur.path.map((node) => [node.name, node.ring]),
    [
      ["r2", false],
      ["r1", true],
    ],
  );
  // A path to a named passive keeps the author's order.
  const path = model({ log: log("a2") }).cur[0].path;
  assert.deepEqual(
    path.map((node) => [node.name, node.ring]),
    [
      ["a1", true],
      ["a2", false],
      ["Sable Spark", false],
    ],
  );
});

test("a named passive taken before its path leaves the block to the passive still to take", () => {
  const early = build("e", "Early", {
    steps: [step("Sable Spark", [], { stats: ["The named one"] }), step("Hollow Tide", ["b1"], { stats: ["Another"] })],
  });
  early.steps[0].path = [passive("a1", "Quill Reach", "small", { stats: ["8% increased Reach"] }), passive("a2")];
  const cur = model({ build: early, log: log("Sable Spark") }).cur[0];
  assert.deepEqual([cur.name, cur.points], ["Quill Reach", "1 / 3 pts"]);
  assert.deepEqual(cur.stats.map((stat) => stat.text), ["8% increased Reach"]);
  // The step keeps its place and its path: the named passive lit, last.
  assert.deepEqual(
    cur.path.map((node) => [node.name, node.ring]),
    [
      ["Quill Reach", true],
      ["a2", false],
      ["Sable Spark", false],
    ],
  );
  // Nothing taken: the step is named after the passive it leads to.
  assert.equal(model({ build: early }).cur[0].name, "Sable Spark");
});

test("a very long path keeps the part around the next passive, and says how many it leaves out", () => {
  const small = Array.from({ length: 120 }, (_, index) => `s${index}`);
  const long = build("long", "Long", { steps: [step("Far Star", small)] });
  const from = (taken) => model({ build: long, log: log(...small.slice(0, taken)) }).cur[0];
  for (const taken of [0, 60, 119, 120]) {
    const cur = from(taken);
    assert.equal(cur.path.length, logic.MAX_PATH_NODES + 1, `${taken}`);
    assert.equal(cur.pathMore, `+ ${120 - logic.MAX_PATH_NODES}`);
    assert.equal(cur.path.at(-1).name, "Far Star");
    assert.equal(cur.path.filter((node) => node.ring).length, 1, `one ring with ${taken} taken`);
  }
  assert.equal(from(60).path[2].name, "s60");
});

test("a passive without its images keeps its place", () => {
  const bare = passive("bare", "Bare", "notable", { icon: null, frame: { allocated: null, canAllocate: null, unallocated: null } });
  const jewel = passive("jewel", "Jewel Socket", "jewel", { icon: null });
  const waiting = build("w", "Waiting", { steps: [{ passive: bare, path: [jewel] }] });
  const [socket, named] = model({ build: waiting }).cur[0].path;
  assert.deepEqual([socket.icon, socket.frame, socket.cls], ["", "asset:can", "node n22"]);
  assert.deepEqual([named.icon, named.frame, named.cls], ["", "", "node n34 dim bare"]);
});

test("the steps done unfold whole, in the build's order; the steps to come show a page, and more on demand", () => {
  const many = build("many", "Many", { steps: Array.from({ length: 200 }, (_, index) => step(`N${index}`, [])) });
  const seen = log(...Array.from({ length: 100 }, (_, index) => `N${index}`));
  const folded = model({ build: many, log: seen });
  assert.deepEqual([folded.doneLabel, folded.doneOpen, doneOf(folded).length], ["100 steps done", false, 0]);
  const first = model({ build: many, log: seen, ui: { ...logic.freshUi(), doneOpen: true } });
  assert.deepEqual([first.doneLabel, first.doneOpen, doneOf(first).length, first.doneRest], ["100 steps done", true, 100, ""]);
  // The latest ones apart: a small view keeps them in sight.
  assert.deepEqual([first.doneEarly.length, names(first.doneLate)], [100 - logic.DONE_IN_SIGHT, ["N97", "N98", "N99"]]);
  assert.deepEqual([doneOf(first)[0].name, doneOf(first).at(-1).name], ["N0", "N99"]);
  assert.equal(first.next.length, logic.STEP_PAGE);
  assert.equal(first.next[0].name, "N101");
  assert.equal(first.nextMore, "Show 48 more steps");
  const more = model({ build: many, log: seen, ui: { ...logic.freshUi(), doneOpen: true, nextShown: 96 } });
  assert.equal(more.next.length, 96);
  assert.equal(more.nextMore, "Show 3 more steps");
  assert.equal(doneOf(more).length, 100);
});

test("the list just unfolded holds on the step to take, in the overlay only", () => {
  const seen = log("a1", "a2", "Sable Spark");
  const held = { ...logic.freshUi(), doneOpen: true, doneHeld: true };
  assert.equal(model({ log: seen, ui: held }).doneHeld, true);
  assert.equal(model({ log: seen, ui: { ...held, doneHeld: false } }).doneHeld, false);
  // Nothing done: nothing unfolds, nothing holds.
  assert.deepEqual([model({ ui: held }).doneOpen, model({ ui: held }).doneHeld], [false, false]);
  assert.equal(model({ log: seen, ui: held, interactive: false }).doneHeld, false);
});

test("a list never grows past its bound: one line counts the rest", () => {
  const steps = Array.from({ length: 512 }, (_, index) => step(`N${index}`, []));
  const huge = build("huge", "Huge", { steps });
  const all = { ...logic.freshUi(), doneOpen: true, nextShown: 9999 };
  const none = model({ build: huge, ui: all });
  assert.deepEqual([none.next.length, none.nextMore, none.nextRest], [logic.MAX_STEP_ROWS, "", "+ 319 more steps"]);
  assert.equal(none.next[0].name, "N1");
  const half = model({ build: huge, log: log(...steps.slice(0, 300).map((each) => each.passive.id)), ui: all });
  assert.deepEqual([doneOf(half).length, half.doneRest], [logic.MAX_STEP_ROWS, "+ 108 earlier steps"]);
  // The latest steps done are the ones kept, next to the step to take.
  assert.deepEqual([doneOf(half)[0].name, doneOf(half).at(-1).name], ["N108", "N299"]);
  assert.deepEqual([half.next.length, half.nextMore, half.nextRest], [logic.MAX_STEP_ROWS, "", "+ 19 more steps"]);
  // At the bound exactly, nothing is left to count.
  const edge = model({ build: build("edge", "Edge", { steps: steps.slice(0, logic.MAX_STEP_ROWS + 1) }), ui: all });
  assert.deepEqual([edge.next.length, edge.nextMore, edge.nextRest], [logic.MAX_STEP_ROWS, "", ""]);
  const full = model({ build: build("full", "Full", { steps: steps.slice(0, logic.MAX_STEP_ROWS) }), log: log(...steps.slice(0, logic.MAX_STEP_ROWS).map((each) => each.passive.id)), ui: all });
  assert.deepEqual([doneOf(full).length, full.doneRest], [logic.MAX_STEP_ROWS, ""]);
});

test("the tree's state takes the place of the step to take", () => {
  const pending = model({ build: { ...PLUME, tree: "pending", steps: [], points: 0 } });
  assert.deepEqual([pending.cur.length, pending.line, pending.tabs[0].count, pending.hint], [0, "Loading the passive tree…", "", ""]);
  assert.equal(pending.tabs[1].count, "0/3");
  const missing = model({ build: { ...PLUME, tree: "unavailable", steps: [], points: 0 } });
  assert.deepEqual([missing.line, missing.lineIcon], ["Passive tree unavailable. Check your connection.", "wifi-off"]);
  assert.equal(model({ build: { ...PLUME, steps: [] } }).line, "This build lists no passives.");
});

test("the footer says how the passives are tracked", () => {
  assert.equal(model({ tracking: "unavailable" }).hint, "Automatic tracking unavailable. Tick the steps you took.");
  assert.equal(model({ tracking: "undeclared" }).hint, "Automatic tracking unavailable. Tick the steps you took.");
  assert.equal(model({ log: null }).hint, "Automatic tracking unavailable. Tick the steps you took.");
  assert.equal(model({ logMore: 4 }).hint, "Game log read in part. Tick the steps it missed.");
});

test("the footer counts the steps corrected by hand, overlay open and log read", () => {
  const seen = log("a1", "a2", "Sable Spark", "Glint Mire");
  const one = { fixes: { "Glint Mire": [0, 1] }, gems: [], pins: [] };
  const two = { fixes: { a1: [0, 1], a2: [0, 1], "Sable Spark": [0, 1], "Glint Mire": [0, 1] }, gems: [], pins: [] };
  const ticked = { fixes: { b1: [1, 0], "Hollow Tide": [1, 0] }, gems: [], pins: [] };
  assert.equal(model({ log: seen }).byHand, "");
  assert.equal(model({ log: seen, kept: one }).byHand, "1 step corrected by hand");
  assert.equal(model({ log: seen, kept: two }).byHand, "2 steps corrected by hand");
  assert.equal(model({ log: seen, kept: ticked }).byHand, "1 step corrected by hand");
  // A log read in part is completed by hand: the footer keeps its sentence, and offers no reset.
  const part = model({ log: seen, kept: two, logMore: 4 });
  assert.deepEqual([part.byHand, part.hint], ["", "Game log read in part. Tick the steps it missed."]);
  // The log kept through a gap still ticks, and there is nothing to reset to.
  const gap = model({ log: seen, kept: two, tracking: "unavailable" });
  assert.deepEqual([gap.byHand, gap.hint, gap.progress], ["", "Automatic tracking unavailable. Tick the steps you took.", "0 / 8"]);
  assert.equal(model({ log: seen, kept: two, tracking: "absent" }).byHand, "");
  // Nothing to click in the game, and the other tabs keep their own last line.
  assert.equal(model({ log: seen, kept: two, interactive: false }).byHand, "");
  assert.equal(model({ log: seen, kept: two, ui: { ...logic.freshUi(), tab: "gems" } }).byHand, "");
});

test("a reset that can be undone says how many steps it changed, on every tab of the overlay", () => {
  assert.equal(model().undo, "");
  assert.equal(model({ undone: 1 }).undo, "1 step reset to the game log");
  assert.equal(model({ undone: 3 }).undo, "3 steps reset to the game log");
  assert.equal(model({ undone: 3, ui: { ...logic.freshUi(), tab: "gems" } }).undo, "3 steps reset to the game log");
  assert.equal(model({ undone: 3, interactive: false }).undo, "");
});

test("an old build and a build cut short each say so in one line", () => {
  const old = model({ build: { ...PLUME, unknown: 9, truncated: true } });
  assert.deepEqual(
    old.notices.map((notice) => [notice.cls, notice.text]),
    [
      ["notice warn", "9 passives of this build are no longer in the game."],
      ["notice", "This build is too long: some notes are left out."],
    ],
  );
  assert.equal(model({ build: { ...PLUME, unknown: 1 } }).notices[0].text, "1 passive of this build is no longer in the game.");
  // The old passives matter on the Passives tab only.
  assert.deepEqual(names(model({ build: { ...PLUME, unknown: 9 }, ui: { ...logic.freshUi(), tab: "gear" } }).notices), [undefined].slice(1));
});

// The gems.

test("each gem and support has its own tick, numbered when listed twice", () => {
  assert.deepEqual(logic.gemKeys(PLUME.gems), [
    { gem: "ward", supports: ["ward/rift"] },
    { gem: "bloom", supports: ["bloom/rift", "bloom/rift~1"] },
    { gem: "haze", supports: [] },
  ]);
  assert.deepEqual(
    logic.gemKeys([gem("x", "X"), gem("x", "X")]).map((each) => each.gem),
    ["x", "x~1"],
  );
});

test("the gems come by level, the complete skills fold, an owned gem is ticked", () => {
  const ui = { ...logic.freshUi(), tab: "gems" };
  const shown = model({ ui, kept: { fixes: {}, gems: ["haze", "bloom/rift~1"], pins: [] } });
  assert.deepEqual([shown.tab, shown.tabs[1].count, shown.gemsLabel], ["gems", "1/3", "1 done"]);
  // Level 1 first (Bloom Edge), then level 10 (Ward Tide); the complete one (haze) is folded.
  assert.deepEqual(
    shown.gemRows.map((row) => [row.kind, row.name, row.checked, row.level]),
    [
      ["gem", "Bloom Edge", false, ""],
      ["support", "Rift Gale", false, ""],
      ["support", "Rift Gale", true, ""],
      ["gem", "Ward Tide", false, "from level 10"],
      ["support", "Rift Gale", false, ""],
    ],
  );
  assert.deepEqual(
    shown.gemRows.map((row) => row.cls),
    ["gem-hd top", "sup", "sup has", "gem-hd", "sup"],
  );
  assert.equal(shown.gemsDone.length, 0);
  assert.equal(shown.hint, "Gem names and images: RePoE, from the game's files");
  const open = model({ ui: { ...ui, gemsOpen: true }, kept: { fixes: {}, gems: ["haze"], pins: [] } });
  assert.deepEqual(
    open.gemsDone.map((row) => [row.name, row.cls, row.tip, row.icon, row.checked]),
    [["hint haze", "gem-hd top has unknown", "Name not available", "", true]],
  );
});

test("a gem's note is one line, with its colours", () => {
  const noted = build("n", "Noted", { gems: [gem("g", "Gale", { note: note([segment("Take it "), segment("AFTER", "red")], "the totem") })] });
  const rows = model({ build: noted, ui: { ...logic.freshUi(), tab: "gems" } }).gemRows;
  assert.deepEqual(
    rows.map((row) => row.kind),
    ["gem", "note"],
  );
  assert.deepEqual(
    rows[1].note.map((span) => [span.text, span.color]),
    [
      ["Take it ", ""],
      ["AFTER", "#d98a7a"],
      [" ", ""],
      ["the totem", ""],
    ],
  );
  assert.equal(rows[1].tip, "Take it AFTER the totem");
});

test("many gems show a page, and more on demand", () => {
  const many = build("g", "Gems", { gems: Array.from({ length: 32 }, (_, index) => gem(`g${index}`, `Gem ${index}`, { supports: Array.from({ length: 12 }, (_, s) => support(`s${s}`, `Support ${s}`)) })) });
  const ui = { ...logic.freshUi(), tab: "gems" };
  const first = model({ build: many, ui });
  assert.equal(first.gemRows.filter((row) => row.kind === "gem").length, logic.GEM_PAGE);
  assert.equal(first.gemsMore, "Show 16 more gems");
  const all = model({ build: many, ui: { ...ui, gemsShown: 32 } });
  assert.equal(all.gemRows.length, 32 * 13);
  assert.equal(all.gemsMore, "");
});

test("in the game, every gem to find shows, in order, and nothing counts the rest", () => {
  const few = model({ interactive: false, kept: { fixes: {}, gems: ["haze", "bloom", "bloom/rift", "ward"], pins: [] } });
  assert.deepEqual(
    few.finds.map((row) => [row.name, row.context]),
    [
      ["Rift Gale", "for Bloom Edge"],
      ["Rift Gale", "for Ward Tide"],
    ],
  );
  const many = model({ interactive: false });
  // By the level they come at: the gem, then its supports still missing.
  assert.deepEqual(
    many.finds.map((row) => [row.name, row.context, row.cls]),
    [
      ["Bloom Edge", "", "find-nm"],
      ["Rift Gale", "for Bloom Edge", "find-nm"],
      ["Rift Gale", "for Bloom Edge", "find-nm"],
      ["hint haze", "", "find-nm unknown"],
      ["Ward Tide", "level 10", "find-nm"],
      ["Rift Gale", "for Ward Tide", "find-nm"],
    ],
  );
  assert.equal("findsMore" in many, false);
  // The frame cuts what it cannot show: the lines beyond it are not even given, never fewer than it shows.
  // Under the step: the build's line and its gap (30), a gap (8), the title (19), then 26 a gem.
  const under = (room) => model({ interactive: false, height: 30 + many.cur[0].height + 8 + room });
  // One gem more than the room holds: the frame stays filled to its edge.
  assert.equal(under(19 + 60).finds.length, 4);
  // A title never shows without its first gem: a small frame keeps the step alone.
  assert.deepEqual([under(19 + 26).finds.length, under(19 + 25).finds.length], [2, 0]);
  // The hint comes after every gem, and whole: under the six gems, their end (8), then its 16.
  assert.deepEqual([under(19 + 6 * 26 + 8 + 16).pinHint, under(19 + 6 * 26 + 8 + 15).pinHint], [many.pinHint, ""]);
  assert.equal(under(19 + 60).pinHint, "");
  // With no gem to find, the hint alone under the step.
  const found = { fixes: {}, gems: [...logic.gemKeys(PLUME.gems).flatMap((each) => [each.gem, ...each.supports])], pins: [] };
  const bare = (room) => model({ interactive: false, kept: found, height: 30 + many.cur[0].height + 8 + room });
  assert.deepEqual([bare(16).finds.length, bare(16).pinHint, bare(15).pinHint], [0, many.pinHint, ""]);
  const small = model({ interactive: false, height: 96 });
  assert.deepEqual([small.finds.length, small.pinHint], [0, ""]);
  // Without a step to take, the line said in its place.
  const lost = model({ interactive: false, build: { ...PLUME, tree: "unavailable" } });
  assert.equal(lost.finds.length, 6);
  // No pin yet: where they come from, under the gems. Nothing of the overlay's: no tab, no list of builds, no footer, nothing to come.
  assert.equal(many.pinHint, "Pin items in the overlay to show them here.");
  assert.deepEqual([many.tabs.length, many.builds.length, many.hint, doneOf(many).length, many.next.length, many.pins.length], [0, 0, "", 0, 0, 0]);
});

// The gear.

test("a slot shows the unique the author names, or the first line of the note; the rest opens", () => {
  const ui = { ...logic.freshUi(), tab: "gear" };
  const closed = model({ ui }).slots;
  assert.deepEqual(
    closed.map((row) => [row.label, logic.plain(row.base), row.levels, row.more, row.open]),
    [
      ["Weapon", "Any two handed quill", "", true, false],
      ["Weapon 2", "", "", false, false],
      ["Ring 1", "Umber Kestrel Loop", "", true, false],
      ["Ring 2", "", "12–40", false, false],
      ["Flask 1", "", "", false, false],
      ["Flask 2", "", "", false, false],
      ["Belt", "", "", false, false],
    ],
  );
  assert.equal(closed[2].base[0].color, "#d99a6c");
  assert.equal(new Set(closed.map((row) => row.id)).size, closed.length);
  const open = model({ ui: { ...ui, slots: [closed[0].id, closed[2].id, closed[6].id] } }).slots;
  assert.deepEqual(open[0].lines.map((line) => logic.plain(line.spans)), ["Highest edge first"]);
  assert.deepEqual([closed[0].cls, open[0].cls, open[1].cls], ["slot top", "slot top open", "slot"]);
  assert.deepEqual(open[2].lines.map((line) => logic.plain(line.spans)), ["Until the last act"]);
  // Nothing to open: stays closed.
  assert.equal(open[6].open, false);
  assert.equal(model({ build: { ...PLUME, slots: [] }, ui }).empty, "This build gives no item advice.");
});

test("the advice opened stays within a bound: the rows opened first close", () => {
  const lines = Array.from({ length: 32 }, (_, line) => [segment(`a${line}`, "red"), segment(" b")]);
  const wordy = build("wordy", "Wordy", { slots: Array.from({ length: 64 }, () => slot("ring", 1, { note: note(...lines) })) });
  const ids = wordy.slots.map((_, index) => `ring.${index}`);
  const open = (slots) => model({ build: wordy, ui: { ...logic.freshUi(), tab: "gear", slots } }).slots.filter((row) => row.open);
  assert.deepEqual(open(ids.slice(0, 3)).map((row) => row.id), ids.slice(0, 3));
  const most = open(ids);
  const cost = most.reduce((sum, row) => sum + row.lines.reduce((nodes, line) => nodes + 1 + line.spans.length, 0), 0);
  assert.ok(most.length >= 8 && cost <= logic.MAX_OPEN_ADVICE, `${most.length} rows, ${cost}`);
  // The last one opened is among them, the first one is not.
  assert.equal(most.at(-1).id, ids.at(-1));
  assert.notEqual(most[0].id, ids[0]);
});

// In the game.

test("in the game, a small frame keeps the step's name and path: the effects go first, then the note", () => {
  const noted = build("f", "Fit", {
    steps: [step("Sable Spark", ["a1", "a2"], { stats: ["One effect", "Another effect"], note: note("Wisp +5 is recommended") }), step("Hollow Tide", [])],
  });
  const at = (height) => model({ build: noted, interactive: false, height }).cur[0];
  const shape = (cur) => [cur.stats.length, cur.note.length > 0, cur.note.length > 0 ? cur.noteCls : ""];
  // Chrome 30, less what the block gives up of its padding (3); block 19 + 14 + 6 + 16 + 6 + path 34 = 95;
  // effects 6 + 30; note 6 + 28.
  assert.deepEqual(shape(at(500)), [2, true, "cur-note"]);
  assert.deepEqual(shape(at(27 + 95 + 36 + 34)), [2, true, "cur-note"]);
  assert.deepEqual(shape(at(27 + 95 + 36 + 33)), [1, true, "cur-note one"]);
  assert.deepEqual(shape(at(27 + 95 + 21 + 20)), [1, true, "cur-note one"]);
  assert.deepEqual(shape(at(27 + 95 + 21 + 19)), [0, true, "cur-note one"]);
  assert.deepEqual(shape(at(27 + 95 + 19)), [0, false, ""]);
  assert.deepEqual(shape(at(96)), [0, false, ""]);
  // Nothing comes next in the game: what matters now is the step and the pins.
  assert.equal(model({ build: noted, interactive: false, height: 500 }).next.length, 0);
});

test("the path's height follows its wrapping", () => {
  const nodes = (count, ring = -1) => Array.from({ length: count }, (_, index) => ({ size: 22, ring: index === ring }));
  assert.equal(logic.pathHeight([], false, 284), 0);
  assert.equal(logic.pathHeight(nodes(3), false, 284), 22);
  // 11 nodes of 22 with 3 between: 272; a 12th wraps.
  assert.equal(logic.pathHeight(nodes(11), false, 284), 22);
  assert.equal(logic.pathHeight(nodes(12), false, 284), 22 + 6 + 22);
  assert.equal(logic.pathHeight(nodes(3, 1), false, 284), 26);
  assert.equal(logic.pathHeight([...nodes(2), { size: 34, ring: true }], false, 284), 38);
  assert.equal(logic.pathHeight(nodes(11), true, 284), 22 + 6 + 24);
});

// The states without a build.

test("each state without a build has its title and its sentence; only an empty folder offers to open it", () => {
  const of = (status, interactive = true) => {
    const shown = model({ status, build: null, interactive });
    return [shown.screen, shown.title, shown.text, shown.button];
  };
  assert.deepEqual(of("loading"), ["wait", "", "Reading your builds…", false]);
  assert.deepEqual(of("empty"), ["note", "No build found", "Add a build in the game, or drop a build file in the folder. It will show up here.", true]);
  assert.deepEqual(of("empty", false).at(-1), false);
  assert.deepEqual(of("absent"), ["note", "Path of Exile 2 not found", "Start the game once. Your builds will show up here.", false]);
  assert.deepEqual(of("unavailable"), ["note", "Builds unavailable", "The builds could not be read. PlayerVox OverCrow tries again on its own.", false]);
  assert.deepEqual(of("denied"), ["note", "Access denied", "Allow “Path of Exile 2: build files” in the Control Center.", false]);
});

test("the list of builds marks the one shown and says what it leaves out", () => {
  const other = build("other", "Willow Edge Vigil", { ascendancy: null });
  const shown = model({ builds: { ...events(PLUME, [], { list: [other, PLUME] }).info.builds, more: 3, unreadable: 1 } });
  assert.deepEqual(
    shown.builds.map((row) => [row.name, row.detail, row.portrait, row.current, row.cls]),
    [
      ["Willow Edge Vigil", "", "", false, "opt"],
      ["Plume Tide Dusk", "Starseer", "asset:portrait", true, "opt on"],
    ],
  );
  assert.deepEqual(shown.buildsNotes, ["+ 3 more builds", "1 file could not be read"]);
  assert.equal(shown.detail, "Starseer · Nova");
  assert.equal(model({ build: { ...PLUME, author: null, ascendancy: null } }).detail, "");
});

test("a file's date is its day on the PC's calendar, with the year when it is another one", () => {
  // Written on the 12th at 23:30 where the player lives, five hours behind UTC: the 13th in UTC.
  const late = Date.UTC(2026, 11, 13, 4, 30);
  assert.equal(logic.fileDate(late, NOW, -300), "Dec 12");
  assert.equal(logic.fileDate(late, NOW, 0), "Dec 13");
  // And at 00:30 an hour ahead of UTC: still the 12th in UTC.
  assert.equal(logic.fileDate(Date.UTC(2026, 11, 12, 23, 30), NOW, 60), "Dec 13");
  assert.equal(logic.fileDate(Date.UTC(2026, 0, 2, 12), NOW, 0), "Jan 2");
  assert.equal(logic.fileDate(Date.UTC(2025, 11, 9, 12), NOW, 0), "Dec 9, 2025");
  // The year is the PC's too: ten minutes into 2027 there, a file of the evening before is last year's.
  const eve = Date.UTC(2026, 11, 31, 22, 30);
  const midnight = Date.UTC(2026, 11, 31, 23, 10);
  assert.equal(logic.fileDate(eve, midnight, 60), "Dec 31, 2026");
  assert.equal(logic.fileDate(eve, midnight, 0), "Dec 31");
});

test("a date that says nothing is not shown: none, before the game, later than tomorrow", () => {
  for (const ms of [0, -1, Number.NaN, Date.UTC(2023, 11, 31, 23, 59), NOW + DAY + 1, NOW + 400 * DAY, 8.64e15, Infinity]) {
    assert.equal(logic.fileDate(ms, NOW, 0), "", String(ms));
  }
  assert.equal(logic.fileDate(Date.UTC(2024, 0, 1), NOW, 0), "Jan 1, 2024");
  // A clock a little ahead is no reason to hide the date.
  assert.equal(logic.fileDate(NOW + DAY / 2, NOW, 0), "Dec 16");
});

test("the list of builds dates each file; one without a date has a dash", () => {
  const dated = (id, name, updatedAt) => build(id, name, { updatedAt });
  const list = [dated("a", "Aster Shard Glint", NOW - 12 * DAY), PLUME, dated("q", "Quill Ward Spark", NOW - 371 * DAY), dated("f", "Far Star", NOW + 30 * DAY)];
  const shown = model({ builds: events(PLUME, [], { list }).info.builds });
  assert.deepEqual(
    shown.builds.map((row) => [row.name, row.date]),
    [
      ["Aster Shard Glint", "Dec 3"],
      ["Plume Tide Dusk", "–"],
      ["Quill Ward Spark", "Dec 9, 2025"],
      ["Far Star", "–"],
    ],
  );
  // In the player's zone, as everything dated.
  assert.equal(model({ builds: events(PLUME, [], { list }).info.builds, offsetMinutes: -16 * 60 }).builds[0].date, "Dec 2");
});

test("a build with a page names its site, whole, and the day of the copy under it", () => {
  const copy = { ...PLUME, updatedAt: NOW - 17 * DAY };
  const shown = model({ build: copy, pageSite: "builds.example" });
  assert.deepEqual([shown.pageSite, shown.pageCopy, shown.pageLabel], ["builds.example", "Your copy: Nov 28", "Open build page on builds.example"]);
  // The longest site the host gives is shown as it is: it is where the click leads.
  const long = `${"a".repeat(55)}.example`;
  assert.equal(bytes(long), 63);
  assert.equal(model({ build: copy, pageSite: long }).pageSite, long);
  assert.ok(bytes(model({ build: copy, pageSite: long }).pageLabel) <= 256);
  // A file without a date keeps the site alone; a build without a page has nothing.
  assert.deepEqual([model({ pageSite: "builds.example" }).pageSite, model({ pageSite: "builds.example" }).pageCopy], ["builds.example", ""]);
  assert.deepEqual([model({ build: copy }).pageSite, model({ build: copy }).pageCopy, model({ build: copy }).pageLabel], ["", "", ""]);
});

test("in the game, nothing of the list of builds: no date, no page", () => {
  const shown = model({ build: { ...PLUME, updatedAt: NOW - DAY }, pageSite: "builds.example", interactive: false });
  assert.deepEqual([shown.builds, shown.pageSite, shown.pageCopy, shown.pageLabel, shown.menuCls], [[], "", "", "", "menu"]);
});

test("the list of builds fits a frame smaller than it: its width, and its height under the header", () => {
  const wide = (width) => model({ width }).menuCls;
  assert.deepEqual([640, 320, 319, 300, 299, 240, 221, 220, 200].map(wide), ["menu", "menu", "menu w300", "menu w300", "menu w280", "menu w240", "menu w220", "menu w220", "menu w220"]);
  const high = (height) => model({ height }).menuCls;
  assert.deepEqual([1200, 500, 452, 451, 448, 447, 320, 208, 207, 96].map(high), ["menu", "menu", "menu", "menu h400", "menu h400", "menu h380", "menu h260", "menu h160", "menu h160", "menu h160"]);
  assert.equal(model({ width: 220, height: 320 }).menuCls, "menu w220 h260");
  // The style has a rule for every size the logic names, of that size, and no other.
  const { sizing } = JSON.parse(readFileSync(new URL("../manifest.json", import.meta.url), "utf8"));
  const named = new Set();
  for (let width = sizing.min.width; width <= sizing.max.width; width += 1) named.add(wide(width).split(" ")[1]);
  for (let height = sizing.min.height; height <= sizing.max.height; height += 1) named.add(high(height).split(" ")[1]);
  named.delete(undefined);
  const style = readFileSync(new URL("../style.ocss", import.meta.url), "utf8");
  const rules = [...style.matchAll(/^\.menu\.([wh])(\d+) \{ (width|max-height): (\d+)px; \}$/gm)];
  assert.deepEqual(rules.map(([, side, size]) => side + size).sort(), [...named].sort());
  for (const [rule, side, size, property, px] of rules) assert.deepEqual([property, px], [side === "w" ? "width" : "max-height", size], rule);
});

// The pins.

/** What is kept, with these pins. */
const pinned = (...pins) => ({ fixes: {}, gems: [], pins });

test("a pin is added last, taken out again, and never past its bound", () => {
  assert.deepEqual(logic.setPin([], "gem:ward", true), ["gem:ward"]);
  assert.deepEqual(logic.setPin(["gem:ward"], "gear:ring.2", true), ["gem:ward", "gear:ring.2"]);
  // Pinned again: once, in its place among the last.
  assert.deepEqual(logic.setPin(["gem:ward", "gear:ring.2"], "gem:ward", true), ["gear:ring.2", "gem:ward"]);
  assert.deepEqual(logic.setPin(["gem:ward", "gear:ring.2"], "gem:ward", false), ["gear:ring.2"]);
  const full = Array.from({ length: logic.MAX_PINS }, (_, index) => `step:n${index}`);
  assert.equal(logic.setPin(full, "gem:ward", true).length, logic.MAX_PINS);
  assert.deepEqual(logic.pinKey("gear", "ring.2"), "gear:ring.2");
});

test("the pins of what the build no longer has go; a step's stays while the tree is not known", () => {
  const pins = ["step:Sable Spark", "step:gone", "gem:ward", "gem:bloom", "gem:rift", "gem:haze", "gear:weapon.0", "gear:belt.6", "gear:belt.7", "odd"];
  assert.deepEqual(logic.livePins(PLUME, pins), ["step:Sable Spark", "gem:ward", "gem:bloom", "gem:haze", "gear:weapon.0", "gear:belt.6"]);
  const pending = { ...PLUME, tree: "pending", steps: [] };
  assert.deepEqual(logic.livePins(pending, pins), ["step:Sable Spark", "step:gone", "gem:ward", "gem:bloom", "gem:haze", "gear:weapon.0", "gear:belt.6"]);
});

test("in the overlay, a pin on each step, skill and slot; the small passives left and the supports have none", () => {
  const kept = pinned("step:Hollow Tide", "gem:ward", "gear:ring.2");
  const steps = model({ kept });
  assert.deepEqual(
    steps.next.map((row) => [row.name, row.pin.key, row.pin.cls, row.pin.label, row.pin.tip]),
    [
      ["Hollow Tide", "step:Hollow Tide", "pin on", "Unpin Hollow Tide", "Unpin"],
      ["Glint Mire", "step:Glint Mire", "pin", "Pin Glint Mire", "Pin to show in game"],
      ["Remaining small passives", "", "", "", ""],
    ],
  );
  // A step done keeps its pin: the overlay is where it is unpinned.
  const done = model({ kept, log: log("b1", "Hollow Tide"), ui: { ...logic.freshUi(), doneOpen: true } });
  assert.deepEqual(doneOf(done).map((row) => [row.name, row.pin.cls]), [["Hollow Tide", "pin on"]]);
  const gems = model({ kept, ui: { ...logic.freshUi(), tab: "gems" } }).gemRows;
  assert.deepEqual(
    gems.filter((row) => row.kind !== "note").map((row) => [row.name, row.kind, row.pin.key, row.pin.cls]),
    [
      ["Bloom Edge", "gem", "gem:bloom", "pin"],
      ["Rift Gale", "support", "", ""],
      ["Rift Gale", "support", "", ""],
      ["hint haze", "gem", "gem:haze", "pin"],
      ["Ward Tide", "gem", "gem:ward", "pin on"],
      ["Rift Gale", "support", "", ""],
    ],
  );
  // A gem without a name is pinned by the words read from its ID.
  assert.equal(gems[3].pin.label, "Pin hint haze");
  const slots = model({ kept, ui: { ...logic.freshUi(), tab: "gear" } }).slots;
  assert.deepEqual(
    slots.map((row) => [row.label, row.pin.key, row.pin.cls]),
    [
      ["Weapon", "gear:weapon.0", "pin"],
      ["Weapon 2", "gear:weapon.1", "pin"],
      ["Ring 1", "gear:ring.2", "pin on"],
      ["Ring 2", "gear:ring.3", "pin"],
      ["Flask 1", "gear:flask.4", "pin"],
      ["Flask 2", "gear:flask.5", "pin"],
      ["Belt", "gear:belt.6", "pin"],
    ],
  );
  // A slot is pinned by its place: two slots of one item stay apart.
  assert.deepEqual([slots[2].pin.label, slots[3].pin.label], ["Unpin Ring 1", "Pin Ring 2"]);
});

test("under 300 pixels the tabs leave out their counts, under 280 the overlay's rows their levels and points", () => {
  const counts = (width) => {
    const m = model({ width });
    return [m.levelCols, m.tabs.map((tab) => tab.count)];
  };
  assert.deepEqual(counts(300), [true, ["0/8", "0/3", ""]]);
  assert.deepEqual(counts(299), [true, ["", "", ""]]);
  assert.deepEqual(counts(280), [true, ["", "", ""]]);
  assert.deepEqual(counts(279), [false, ["", "", ""]]);
  // In the game, nothing changes but the step's name, on its own line.
  assert.equal(model({ width: 220, interactive: false }).levelCols, true);
});

test("in the game, the step to take turns compact, then the pins, in the order pinned", () => {
  const seen = log("a1");
  const shown = model({ interactive: false, log: seen, kept: pinned("gear:ring.2", "gem:ward", "step:Hollow Tide", "gear:weapon.0") });
  assert.deepEqual(
    shown.cur.map((cur) => [cur.name, cur.cls, cur.inline, cur.nameCls, cur.stats.length, cur.note.length]),
    [["Sable Spark", "cur compact", true, "cur-nm in", 0, 0]],
  );
  assert.deepEqual(
    shown.pins.map((block) => [block.id, block.kind, block.cls, block.headCls, logic.plain(block.name), block.right]),
    [
      ["gear:ring.2", "gear", "pinned top", "ph", "Umber Kestrel Loop", "Ring 1"],
      ["gem:ward", "skill", "pinned", "ph sk", "Ward Tide", "level 10"],
      ["step:Hollow Tide", "step", "pinned", "ph nd", "Hollow Tide", "0 / 2 pts"],
      ["gear:weapon.0", "gear", "pinned", "ph", "Any two handed quill", "Weapon"],
    ],
  );
  // An item: its advice whole, its colours kept; the unique the author names leads it.
  assert.equal(shown.pins[0].name[0].color, "#d99a6c");
  assert.deepEqual(shown.pins[0].lines.map((line) => logic.plain(line.spans)), ["Until the last act"]);
  assert.deepEqual(shown.pins[3].lines.map((line) => logic.plain(line.spans)), ["Highest edge first"]);
  // A skill and every support, the ones owned ticked; a passive and its effects.
  assert.deepEqual(shown.pins[1].supports.map((each) => [each.name, each.cls, each.owned]), [["Rift Gale", "psup", false]]);
  assert.deepEqual([shown.pins[2].node.length, shown.pins[2].node[0].name, shown.pins[2].linesCls], [1, "", "affs ind"]);
  // Nothing else: no gem to find, no hint.
  assert.deepEqual([shown.finds.length, shown.pinHint, shown.next.length], [0, "", 0]);
  // A slot without advice is named by its place; its levels stay.
  const bare = model({ interactive: false, kept: pinned("gear:ring.3", "gear:weapon.1") }).pins;
  assert.deepEqual(bare.map((block) => [logic.plain(block.name), block.right, block.lines.length]), [["Ring 2", "12–40", 0], ["Weapon 2", "", 0]]);
});

test("in the game, a step taken, the step to take and a skill complete leave the pins; their pin stays", () => {
  const kept = { fixes: {}, gems: ["ward", "ward/rift", "bloom"], pins: ["step:Sable Spark", "step:Hollow Tide", "gem:ward", "gem:bloom", "step:Glint Mire"] };
  // Sable Spark is the step to take: shown once, in its own block.
  const now = model({ interactive: false, kept });
  assert.deepEqual(now.pins.map((block) => block.id), ["step:Hollow Tide", "gem:bloom", "step:Glint Mire"]);
  assert.equal(now.cur[0].name, "Sable Spark");
  // A skill whose gem is owned shows its supports still missing, the gem ticked.
  const bloom = now.pins[1];
  assert.deepEqual([bloom.owned, bloom.headCls, bloom.supports.map((each) => each.owned)], [true, "ph sk has", [false, false]]);
  // Hollow Tide taken: Glint Mire's turn comes, and the pins left are the skill's.
  const later = model({ interactive: false, kept, log: log("a1", "a2", "Sable Spark", "b1", "Hollow Tide") });
  assert.deepEqual(later.pins.map((block) => block.id), ["gem:bloom"]);
  assert.equal(later.cur[0].name, "Glint Mire");
  // Every pin hidden: the gems to find come back, and no hint, since pins there are.
  const none = model({ interactive: false, kept: { ...kept, pins: ["gem:ward", "step:Sable Spark"] } });
  assert.deepEqual([none.pins.length, none.finds.length > 0, none.pinHint, none.cur[0].cls], [0, true, "", "cur"]);
  // A pin of something gone shows nothing.
  assert.equal(model({ interactive: false, kept: pinned("gear:belt.9", "gem:gone", "step:gone", "odd") }).pins.length, 0);
});

test("in the game, the frame cuts the pins: what lies beyond it is not given, never less than it shows", () => {
  const lines = Array.from({ length: 200 }, (_, line) => `Line ${line}`);
  const wordy = build("wordy", "Wordy", {
    steps: PLUME.steps,
    gems: [gem("g", "Many", { supports: Array.from({ length: 60 }, (_, index) => support(`s${index}`, `Support ${index}`)) })],
    slots: Array.from({ length: 40 }, (_, index) => slot("ring", index + 1, { note: note(`Ring ${index}`, ...lines) })),
  });
  const pins = [...wordy.slots.map((_, index) => `gear:ring.${index}`), "gem:g"];
  const at = (height) => model({ build: wordy, interactive: false, height, kept: pinned(...pins) }).pins;
  const small = at(300);
  // One item's advice already fills the frame: its lines as far as 300 pixels show, at 15 pixels a line at least.
  assert.equal(small.length, 1);
  assert.ok(small[0].lines.length >= 300 / 15 - 3 && small[0].lines.length <= 300 / 15, `${small[0].lines.length} lines`);
  // The frame at its tallest: every line it can hold, the first line of the block aside.
  assert.equal(at(1200)[0].lines.length, Math.ceil((1200 - 37) / 15));
  const skill = model({ build: wordy, interactive: false, height: 400, kept: pinned("gem:g") }).pins[0];
  assert.ok(skill.supports.length >= 400 / 22 - 2 && skill.supports.length <= Math.ceil(400 / 22), `${skill.supports.length} supports`);
});

test("in a narrow game frame, the step's name takes its own line above the path", () => {
  const narrow = model({ interactive: false, width: 279, kept: pinned("gem:ward") }).cur[0];
  assert.deepEqual([narrow.cls, narrow.inline, narrow.nameCls], ["cur compact", false, "cur-nm sm"]);
  const wide = model({ interactive: false, width: 280, kept: pinned("gem:ward") }).cur[0];
  assert.deepEqual([wide.inline, wide.nameCls], [true, "cur-nm in"]);
});

test("every label and tooltip stays within the host's bound", () => {
  const long = "Ünïcödé ".repeat(120);
  const wordy = build("wordy", long, {
    author: long,
    steps: [
      { passive: passive("n1", long, "notable", { stats: [long, long], note: note(long) }), path: [passive("a1", long)] },
      { passive: passive("n2", long, "keystone"), path: [] },
    ],
    gems: [gem("g", long, { note: note(long), supports: [support("s", long)] })],
    slots: [slot("ring", 1, { unique: long, note: note(long) })],
  });
  const check = (value, path) => {
    if (Array.isArray(value)) value.forEach((each, index) => check(each, `${path}[${index}]`));
    else if (value !== null && typeof value === "object") {
      for (const [key, each] of Object.entries(value)) {
        if (typeof each === "string" && ["tip", "noteTip", "label"].includes(key)) assert.ok(bytes(each) <= 256, `${path}.${key}: ${bytes(each)} bytes`);
        else if (typeof each === "string") assert.ok(bytes(each) <= 1024, `${path}.${key}: ${bytes(each)} bytes`);
        else check(each, `${path}.${key}`);
      }
    }
  };
  for (const tab of ["passives", "gems", "gear"]) {
    check(model({ build: wordy, builds: events(wordy).info.builds, ui: { ...logic.freshUi(), tab, slots: ["ring.0"] } }), tab);
  }
  check(model({ build: wordy, interactive: false }), "game");
  check(model({ build: wordy, interactive: false, kept: pinned("gear:ring.0", "gem:g", "step:n2") }), "pins");
  for (const tab of ["passives", "gems", "gear"]) {
    const shown = model({ build: wordy, ui: { ...logic.freshUi(), tab } });
    for (const row of [...shown.next, ...shown.gemRows, ...shown.slots]) assert.ok(bytes(row.pin.label) <= 256, `${tab} pin: ${bytes(row.pin.label)} bytes`);
  }
  // The node of a path names its passive: a label and a tooltip.
  assert.ok(bytes(model({ build: wordy }).cur[0].path.at(-1).name) <= 256);
});

// The widget running.

const calls = (service) => vm.calls.filter((call) => call.service === service);
const subscriptions = () => vm.subscriptions.filter((each) => each.service === SERVICE);
const settle = (service, value) => settleCalls(vm, service, value);
/** The message in place of the footer: its text, whether it warns, its icon. */
const said = () => [state.model.message, state.model.messageCls, state.model.messageIcon];

test("the widget reads what it kept, then follows the game: the first build, its ticks", async () => {
  assert.equal(state.model.screen, "wait");
  assert.equal(subscriptions().length, 0, "nothing asked before the storage answered");
  await settle("storage.get");
  assert.deepEqual(subscriptions().map((each) => each.params), [{}]);
  vm.push(SERVICE, events(PLUME, ["a1"]));
  // The build's ticks are read before it shows: never a frame of wrong boxes.
  assert.equal(state.model.screen, "wait");
  assert.deepEqual(vm.lastCall("storage.get").params, { key: "build.plume" });
  await settle("storage.get");
  assert.equal(state.model.screen, "build");
  assert.deepEqual([state.model.name, state.model.progress, state.model.cur[0].name], ["Plume Tide Dusk", "1 / 8", "Sable Spark"]);
});

test("a box ticked is kept at once, by build", async () => {
  logic.tick(0, true);
  assert.equal(state.model.cur[0].name, "Hollow Tide");
  // The build's ticks, and the build among the builds kept.
  assert.deepEqual(
    calls("storage.set").map((call) => call.params),
    [
      { key: "build.plume", value: { fixes: { a2: [1, 0], "Sable Spark": [1, 0] }, gems: [], pins: [] } },
      { key: "index", value: { chosen: "", builds: ["plume"] } },
    ],
  );
  await settle("storage.set");
  logic.tickGem("ward", true);
  assert.deepEqual(vm.lastCall("storage.set").params, { key: "build.plume", value: { fixes: { a2: [1, 0], "Sable Spark": [1, 0] }, gems: ["ward"], pins: [] } });
  // A gem's box is its own: its support is ticked apart, and stays when the gem is unticked.
  logic.tickGem("ward/rift", true);
  logic.tickGem("ward", false);
  assert.deepEqual(vm.lastCall("storage.set").params.value.gems, ["ward/rift"]);
  logic.tickGem("ward/rift", false);
  logic.tick(0, false);
  // Back to what the log says: nothing left to keep, and the build leaves the builds kept.
  assert.equal(state.model.progress, "1 / 8");
  assert.deepEqual(vm.lastCall("storage.remove").params, { key: "build.plume" });
  assert.deepEqual(vm.lastCall("storage.set").params, { key: "index", value: { chosen: "", builds: [] } });
  await settle("storage.set");
  await settle("storage.remove");
});

test("the log read again overtakes a correction", async () => {
  // The whole first step is in the log, then unticked by hand.
  vm.push(SERVICE, events(PLUME, ["a1", "a2", "Sable Spark"]));
  logic.tick(0, false);
  assert.equal(state.model.progress, "0 / 8");
  assert.deepEqual(vm.lastCall("storage.set").params, { key: "index", value: { chosen: "", builds: ["plume"] } });
  await settle("storage.set");
  // The same log: the correction holds. Then a1 is taken again in the game.
  vm.push(SERVICE, events(PLUME, ["a1", "a2", "Sable Spark"]));
  assert.equal(state.model.progress, "0 / 8");
  vm.push(SERVICE, events(PLUME, [{ id: "a1", allocations: 2 }, "a2", "Sable Spark"]));
  assert.equal(state.model.progress, "1 / 8");
  assert.deepEqual(calls("storage.set").at(-1).params, { key: "build.plume", value: { fixes: { a2: [0, 1], "Sable Spark": [0, 1] }, gems: [], pins: [] } });
  // The step ticked again: the log and the hand agree, nothing is kept.
  logic.tick(0, true);
  assert.equal(state.model.progress, "3 / 8");
  assert.deepEqual(vm.lastCall("storage.remove").params, { key: "build.plume" });
  await settle("storage.set");
  await settle("storage.remove");
  vm.push(SERVICE, events(PLUME, ["a1", "a2"]));
});

test("a pin is kept at once, by build, in the order pinned; pins alone keep the build", async () => {
  vm.push(SERVICE, events(PLUME, ["a1"]));
  logic.togglePin("gear:ring.2");
  assert.deepEqual(
    calls("storage.set").slice(-2).map((call) => call.params),
    [
      { key: "build.plume", value: { fixes: {}, gems: [], pins: ["gear:ring.2"] } },
      { key: "index", value: { chosen: "", builds: ["plume"] } },
    ],
  );
  await settle("storage.set");
  logic.togglePin("step:Hollow Tide");
  assert.deepEqual(vm.lastCall("storage.set").params.value.pins, ["gear:ring.2", "step:Hollow Tide"]);
  assert.equal(state.model.next[0].pin.cls, "pin on");
  // In the game: the step to take, compact, then the pins.
  vm.setHost({ mode: "passive" });
  assert.deepEqual(state.model.pins.map((block) => logic.plain(block.name)), ["Umber Kestrel Loop", "Hollow Tide"]);
  assert.equal(state.model.cur[0].cls, "cur compact");
  vm.setHost({ mode: "interactive" });
  logic.togglePin("gear:ring.2");
  logic.togglePin("step:Hollow Tide");
  // Nothing left to keep: the build leaves the builds kept.
  assert.deepEqual(vm.lastCall("storage.remove").params, { key: "build.plume" });
  await settle("storage.set");
  await settle("storage.remove");
});

test("a pin of something the build no longer has goes", async () => {
  logic.togglePin("gear:belt.6");
  logic.togglePin("gem:bloom");
  await settle("storage.set");
  // The build's file changed: the belt is gone.
  vm.push(SERVICE, events({ ...PLUME, slots: PLUME.slots.slice(0, 6) }, ["a1"]));
  assert.deepEqual(vm.lastCall("storage.set").params, { key: "build.plume", value: { fixes: {}, gems: [], pins: ["gem:bloom"] } });
  logic.togglePin("gem:bloom");
  await settle("storage.set");
  await settle("storage.remove");
  vm.push(SERVICE, events(PLUME, ["a1", "a2"]));
});

test("while the log cannot be read, the last passives stay", () => {
  vm.push(SERVICE, events(PLUME, null, { features: { passives: "unavailable" } }));
  assert.equal(state.model.progress, "2 / 8");
  assert.equal(state.model.hint, "Automatic tracking unavailable. Tick the steps you took.");
  vm.push(SERVICE, events(PLUME, ["a1", "a2"]));
});

test("the tabs, the folds and the rows open and close", () => {
  logic.pickTab("gear");
  assert.equal(state.model.tab, "gear");
  logic.toggleSlot("weapon.0");
  assert.equal(state.model.slots[0].open, true);
  logic.toggleSlot("weapon.0");
  assert.equal(state.model.slots[0].open, false);
  logic.pickTab("gems");
  logic.tickGem("haze", true);
  logic.toggleGemsDone();
  assert.equal(state.model.gemsDone.length, 1);
  logic.tickGem("haze", false);
  assert.deepEqual([state.model.gemsLabel, state.model.gemsDone.length], ["", 0]);
  logic.pickTab("passives");
  logic.tick(0, true);
  logic.toggleDone();
  assert.deepEqual(names(doneOf(state.model)), ["Sable Spark"]);
  logic.toggleDone();
  assert.equal(doneOf(state.model).length, 0);
  logic.tick(0, false);
  assert.equal(state.model.progress, "2 / 8");
});

test("the steps done unfolded hold for a moment, each time they come into view", () => {
  const held = () => [state.model.doneOpen, state.model.doneHeld];
  logic.tick(0, true);
  logic.toggleDone();
  assert.deepEqual(held(), [true, true]);
  // The host has drawn the list: it scrolls freely.
  assert.equal(vm.advance(logic.HOLD_MS), 1);
  assert.deepEqual(held(), [true, false]);
  // Folded and unfolded again, it holds again; the player scrolling ends it at once.
  logic.toggleDone();
  assert.deepEqual(held(), [false, false]);
  assert.equal(vm.advance(logic.HOLD_MS), 0);
  logic.toggleDone();
  assert.deepEqual(held(), [true, true]);
  logic.releaseDone();
  assert.deepEqual(held(), [true, false]);
  assert.equal(vm.advance(logic.HOLD_MS), 0);
  // Back on the tab, and back from the game, the list is drawn anew.
  logic.pickTab("gear");
  logic.pickTab("passives");
  assert.deepEqual(held(), [true, true]);
  vm.advance(logic.HOLD_MS);
  logic.pickTab("passives");
  assert.deepEqual(held(), [true, false]);
  vm.setHost({ mode: "passive" });
  vm.setHost({ mode: "interactive" });
  assert.deepEqual(held(), [true, true]);
  vm.advance(logic.HOLD_MS);
  // A host message that changes nothing of the mode leaves the list where the player put it.
  vm.setHost({ theme: "light" });
  vm.setHost({ mode: "interactive", theme: "dark" });
  assert.deepEqual(held(), [true, false]);
  logic.toggleDone();
  logic.tick(0, false);
  assert.equal(state.model.progress, "2 / 8");
});

test("choosing a build cancels and subscribes again in the same turn, and remembers the choice", async () => {
  vm.push(SERVICE, events(PLUME, ["a1", "a2"], { list: [PLUME, WILLOW] }));
  logic.openMenu();
  assert.equal(state.menu, true);
  const before = subscriptions().length;
  logic.choose("willow");
  assert.equal(state.menu, false);
  const now = subscriptions();
  assert.equal(now.length, before + 1);
  assert.equal(now.at(-2).cancelled, true);
  assert.deepEqual([now.at(-1).params, now.at(-1).cancelled], [{ build: "willow" }, false]);
  assert.deepEqual(vm.lastCall("storage.set").params, { key: "index", value: { chosen: "willow", builds: [] } });
  // The build on screen stays until the other one is ready: never an empty screen.
  assert.equal(state.model.name, "Plume Tide Dusk");
  vm.push(SERVICE, events(WILLOW, ["a1"], { list: [PLUME, WILLOW] }));
  assert.equal(state.model.name, "Plume Tide Dusk");
  await settle("storage.get", { fixes: { "Far Star": [1, 0] }, gems: [] });
  assert.deepEqual([state.model.name, state.model.line], ["Willow Edge Vigil", "Every passive is taken."]);
  assert.deepEqual(state.model.builds.map((row) => [row.name, row.current]), [
    ["Plume Tide Dusk", false],
    ["Willow Edge Vigil", true],
  ]);
  await settle("storage.set");
});

test("a tab left opens on its first page again", async () => {
  const long = build("long", "Long", { steps: Array.from({ length: 120 }, (_, index) => step(`N${index}`, [])) });
  vm.push(SERVICE, events(long, [], { list: [long] }));
  await settle("storage.get");
  assert.equal(state.model.next.length, logic.STEP_PAGE);
  logic.moreNext();
  assert.equal(state.model.next.length, 2 * logic.STEP_PAGE);
  logic.pickTab("passives");
  assert.equal(state.model.next.length, 2 * logic.STEP_PAGE);
  logic.pickTab("gear");
  logic.pickTab("passives");
  assert.deepEqual([state.model.next.length, state.model.nextMore], [logic.STEP_PAGE, "Show 48 more steps"]);
});

test("a build that disappears gives way to the one the host falls back to; an empty folder says so", async () => {
  vm.push(SERVICE, events(PLUME, ["a1"]));
  await settle("storage.get");
  assert.equal(state.model.name, "Plume Tide Dusk");
  vm.push(SERVICE, events(null, ["a1"]));
  assert.deepEqual([state.model.screen, state.model.title, state.model.button], ["note", "No build found", true]);
  vm.setHost({ mode: "passive" });
  assert.equal(state.model.button, false);
  vm.setHost({ mode: "interactive" });
  vm.push(SERVICE, events(PLUME, ["a1"]));
  assert.equal(state.model.screen, "build");
});

test("the game not found, and builds that cannot be read", () => {
  vm.push(SERVICE, events(null, null, { features: { builds: "absent", passives: "absent" }, builds: null }));
  assert.deepEqual([state.model.screen, state.model.title, state.model.button], ["note", "Path of Exile 2 not found", false]);
  // Found again: the build comes back.
  vm.push(SERVICE, events(PLUME, ["a1"]));
  assert.equal(state.model.screen, "build");
  // A gap keeps the build on screen.
  const gap = events(null, null, { features: { builds: "unavailable" } });
  vm.push(SERVICE, { ...gap, info: { ...gap.info, builds: null } });
  assert.deepEqual([state.model.screen, state.model.name], ["build", "Plume Tide Dusk"]);
  vm.push(SERVICE, events(PLUME, ["a1"]));
});

test("the folder opens from the click itself; a refusal says so for a moment", async () => {
  logic.openMenu();
  logic.openFolder();
  assert.equal(state.menu, false);
  vm.lastCall(FOLDER).resolve(null);
  await flush();
  assert.equal(state.model.message, "");
  logic.openFolder();
  vm.lastCall(FOLDER).reject("unavailable");
  await flush();
  // A failure warns; a folder already opening only says so.
  assert.deepEqual(said(), ["The builds folder could not be opened.", "notice warn", "folder-x"]);
  logic.openFolder();
  vm.lastCall(FOLDER).reject("busy");
  await flush();
  assert.deepEqual(said(), ["The builds folder is already opening.", "notice", "info"]);
  vm.advance(6_000);
  assert.equal(state.model.message, "");
  assert.equal(calls(FOLDER).length, 3);
});

test("going back to the game closes the list of builds", () => {
  logic.openMenu();
  assert.equal(state.menu, true);
  vm.setHost({ mode: "passive" });
  assert.equal(state.menu, false);
  assert.deepEqual([state.model.tabs.length, state.model.builds.length], [0, 0]);
  assert.equal(logic.rootClass(), "build game");
  vm.setHost({ mode: "interactive" });
  assert.equal(logic.rootClass(), "build live");
});

test("an update of a subscription replaced is ignored; one that ends is tried again", async () => {
  const stale = subscriptions().at(-1).id;
  logic.choose("plume");
  await settle("storage.set");
  assert.equal(subscriptions().find((each) => each.id === stale).cancelled, true);
  const live = subscriptions().at(-1);
  assert.deepEqual([live.params, live.cancelled], [{ build: "plume" }, false]);
  assert.equal(subscriptions().filter((each) => !each.cancelled).length, 1, "one subscription at a time");
  vm.push(SERVICE, events(PLUME, ["a1"]));
  assert.equal(state.model.progress, "1 / 8");

  vm.fail(SERVICE, "unavailable");
  // The build stays on screen meanwhile.
  assert.equal(state.model.screen, "build");
  const before = subscriptions().length;
  vm.advance(4_999);
  assert.equal(subscriptions().length, before);
  vm.advance(1);
  assert.equal(subscriptions().length, before + 1);
  assert.deepEqual(subscriptions().at(-1).params, { build: "plume" });
  vm.push(SERVICE, events(PLUME, ["a1", "a2"]));
  assert.equal(state.model.progress, "2 / 8");
});

// The build's page.

const paged = (site = "builds.example") => ({ ...PLUME, pageSite: site });
const give = (shown) => vm.push(SERVICE, events(shown, ["a1", "a2"], { list: [PLUME, WILLOW] }));

test("a build's page opens from the click itself: the build and the site sent are the ones on screen", async () => {
  give(paged());
  assert.deepEqual([state.model.pageSite, state.model.pageLabel], ["builds.example", "Open build page on builds.example"]);
  logic.openMenu();
  logic.openPage();
  assert.equal(state.menu, false);
  const onScreen = () => ({ build: state.model.builds.find((row) => row.current).id, site: state.model.pageSite });
  assert.deepEqual(vm.lastCall(PAGE).params, { build: "plume", site: "builds.example" });
  assert.deepEqual(vm.lastCall(PAGE).params, onScreen());
  vm.lastCall(PAGE).resolve(null);
  await flush();
  assert.equal(state.model.message, "");
  // The page moved to another site: the site sent follows the one shown.
  give(paged("guides.example"));
  logic.openPage();
  assert.deepEqual(vm.lastCall(PAGE).params, { build: "plume", site: "guides.example" });
  assert.deepEqual(vm.lastCall(PAGE).params, onScreen());
  vm.lastCall(PAGE).resolve(null);
  await flush();
  // A build without a page has no row, and nothing to ask.
  for (const none of [PLUME, paged(null), paged(""), paged(7)]) {
    give(none);
    assert.deepEqual([state.model.pageSite, state.model.pageLabel], ["", ""]);
    logic.openPage();
  }
  assert.equal(calls(PAGE).length, 2);
});

test("a page that did not open blames the browser only while that page is still the one offered", async () => {
  const refuse = async (code, meanwhile = () => {}) => {
    give(paged());
    logic.openPage();
    meanwhile();
    vm.lastCall(PAGE).reject(code);
    await flush();
    return said();
  };
  assert.deepEqual(await refuse("unavailable"), ["The build page did not open. Check your default browser.", "notice warn", "globe-x"]);
  vm.advance(6_000);
  assert.equal(state.model.message, "");
  // "unavailable" also answers for a page that changed meanwhile: the view follows, and says nothing false.
  assert.equal((await refuse("unavailable", () => give(paged("guides.example"))))[0], "");
  assert.equal((await refuse("unavailable", () => give(PLUME)))[0], "");
  assert.equal((await refuse("unavailable", () => give(null)))[0], "");
  assert.equal((await refuse("unavailable", () => vm.fail(SERVICE, "unavailable")))[0], "");
  vm.advance(5_000);
  // The file changed: the next value has the new site. Other refusals are not the browser's either.
  for (const code of ["stale_context", "gesture_required", "permission_denied", "internal"]) assert.equal((await refuse(code))[0], "", code);
  assert.deepEqual(await refuse("busy"), ["The build page is already opening.", "notice", "info"]);
  vm.advance(6_000);
  assert.equal(state.model.message, "");
});

test("no page is offered for a build the host no longer gives: a gap, a subscription that ended or changed", async () => {
  const asked = calls(PAGE).length;
  const offered = () => {
    logic.openPage();
    return [state.model.pageSite, calls(PAGE).length - asked];
  };
  give(paged());
  assert.equal(state.model.pageSite, "builds.example");
  // A gap: the build stays on screen, its page is not the host's to open.
  give(null);
  assert.deepEqual([state.model.name, ...offered()], ["Plume Tide Dusk", "", 0]);
  give(paged());
  assert.equal(state.model.pageSite, "builds.example");
  vm.fail(SERVICE, "unavailable");
  assert.deepEqual([state.model.screen, ...offered()], ["build", "", 0]);
  vm.advance(5_000);
  assert.deepEqual(offered(), ["", 0], "not before the new subscription gives the build");
  give(paged());
  assert.equal(state.model.pageSite, "builds.example");
  // Another build chosen: at once, the page of the one still on screen is not offered.
  logic.choose("willow");
  assert.deepEqual([state.model.name, ...offered()], ["Plume Tide Dusk", "", 0]);
  await settle("storage.set");
  give({ ...WILLOW, pageSite: "guides.example" });
  assert.deepEqual([state.model.name, ...offered()], ["Plume Tide Dusk", "", 0], "the build given is not on screen yet");
  await settle("storage.get");
  logic.openPage();
  assert.deepEqual([state.model.name, state.model.pageSite], ["Willow Edge Vigil", "guides.example"]);
  assert.deepEqual(vm.lastCall(PAGE).params, { build: "willow", site: "guides.example" });
  vm.lastCall(PAGE).resolve(null);
  await flush();
});

test("a refusal of the game events says where to allow them, and is not tried again", () => {
  const before = subscriptions().length;
  vm.fail(SERVICE, "permission_denied");
  assert.deepEqual([state.model.screen, state.model.title], ["note", "Access denied"]);
  vm.advance(60_000);
  assert.equal(subscriptions().length, before);
});

// The Build widget after a restart: the build chosen last comes first, its
// ticks are read back, and the storage stays bounded. A process of its own:
// the logic starts once per process.
import assert from "node:assert/strict";
import { test } from "node:test";
import { installRuntime } from "@overcrow/sdk/testing";

import { build, events, flush, PLUME, SERVICE, step } from "./fixtures.mjs";
import { loadLogic } from "./load-logic.mjs";

const vm = installRuntime({
  host: { mode: "passive", viewport: { width: 320, height: 500 }, grants: ["storage", "gameEvents"] },
});
const logic = await loadLogic();
const { state } = await import("@overcrow/sdk");

const pending = (service) => vm.calls.filter((call) => call.service === service && !call.settled);
const WILLOW = build("willow", "Willow Edge Vigil", { steps: [step("Far Star", ["f1"])] });
const kept = Array.from({ length: logic.MAX_KEPT_BUILDS }, (_, index) => `old${index}`);

test("the build chosen last is asked for at the start", async () => {
  assert.equal(vm.subscriptions.length, 0);
  const [index] = pending("storage.get");
  assert.deepEqual(index.params, { key: "index" });
  index.resolve({ chosen: "willow", builds: kept });
  await flush();
  assert.deepEqual(vm.subscriptions.map((each) => each.params), [{ build: "willow" }]);
});

test("its ticks are read back: a correction holds across the restart", async () => {
  vm.push(SERVICE, events(WILLOW, ["f1", "Far Star"], { list: [PLUME, WILLOW] }));
  const [record] = pending("storage.get");
  assert.deepEqual(record.params, { key: "build.willow" });
  record.resolve({ fixes: { f1: [0, 1] }, gems: [] });
  await flush();
  assert.deepEqual([state.model.name, state.model.progress, state.model.cur[0].points], ["Willow Edge Vigil", "1 / 2", "1 / 2 pts"]);
  // In the game: nothing to click, nothing of the overlay.
  assert.deepEqual([state.model.tabs.length, state.model.builds.length], [0, 0]);
});

test("the choice stays when the build is gone for a while: the host's first build shows, the choice is not rewritten", async () => {
  vm.push(SERVICE, events(PLUME, ["a1"], { list: [PLUME] }));
  pending("storage.get")[0].resolve(null);
  await flush();
  assert.equal(state.model.name, "Plume Tide Dusk");
  assert.equal(vm.calls.filter((call) => call.service === "storage.set").length, 0);
  assert.deepEqual(vm.subscriptions.filter((each) => !each.cancelled).map((each) => each.params), [{ build: "willow" }]);
});

test("the builds kept are bounded: the one used longest ago goes", async () => {
  vm.setHost({ mode: "interactive" });
  logic.tick(0, true);
  const sets = vm.calls.filter((call) => call.service === "storage.set").map((call) => call.params);
  assert.deepEqual(sets[0].key, "build.plume");
  assert.deepEqual(sets[1], { key: "index", value: { chosen: "willow", builds: ["plume", ...kept.slice(0, -1)] } });
  assert.deepEqual(
    vm.calls.filter((call) => call.service === "storage.remove").map((call) => call.params),
    [{ key: `build.${kept.at(-1)}` }],
  );
  for (const call of [...pending("storage.set"), ...pending("storage.remove")]) call.resolve(null);
  await flush();
});

test("without room, the oldest build kept gives its place, once", async () => {
  logic.tickGem("ward", true);
  const [write] = pending("storage.set");
  assert.equal(write.params.key, "build.plume");
  write.reject("quota_exceeded");
  await flush();
  const [index] = pending("storage.set");
  assert.deepEqual(index.params, { key: "index", value: { chosen: "willow", builds: ["plume", ...kept.slice(0, -2)] } });
  const [removed] = pending("storage.remove");
  assert.deepEqual(removed.params, { key: `build.${kept.at(-2)}` });
  index.resolve(null);
  removed.resolve(null);
  await flush();
  const [again] = pending("storage.set");
  assert.deepEqual(again.params, write.params);
  again.reject("quota_exceeded");
  await flush();
  // Once only: no loop on a storage that stays full.
  assert.deepEqual([pending("storage.set").length, pending("storage.remove").length], [0, 0]);
  // What the player ticked still shows.
  assert.equal(state.model.cur[0].name, "Hollow Tide");
});

test("a storage that answers nothing useful still lets the widget run", async () => {
  logic.tick(1, true);
  for (const call of pending("storage.set")) call.reject("unavailable");
  await flush();
  assert.equal(state.model.cur[0].name, "Glint Mire");
  assert.deepEqual([pending("storage.set").length, pending("storage.remove").length], [0, 0]);
});

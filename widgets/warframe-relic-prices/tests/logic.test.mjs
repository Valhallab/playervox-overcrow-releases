// Unit tests of the Relic prices logic on @overcrow/sdk/testing. The data
// is synthetic, in the shapes of warframe.market's v2 API and of the relic
// reward screen; no request reaches the network.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { installRuntime } from "@overcrow/sdk/testing";

import { loadLogic } from "./load-logic.mjs";

const MESSAGES = JSON.parse(readFileSync(new URL("../locales/en.json", import.meta.url), "utf8"));
const NOW = Date.UTC(2026, 11, 16, 20);
const vm = installRuntime({
  now: NOW,
  host: { messages: MESSAGES, mode: "passive", grants: ["network", "storage", "gameEvents"] },
});
const SERVICE = "gameEvents.warframe.subscribe";
const logic = await loadLogic();
const { state } = await import("@overcrow/sdk");

const API = "https://api.warframe.market";
const PLATINUM = "https://wiki.warframe.com/images/PlatinumLarge.png";
const DUCATS = "https://wiki.warframe.com/images/OrokinDucats.png";

/** Items of the reward screen as PlayerVox OverCrow gives them: keys as the game's log writes them. */
const ITEMS = {
  grip: { id: "paris_prime_grip", uniqueName: "/Lotus/StoreItems/Types/Recipes/Weapons/WeaponParts/PrimeBowGrip", name: "Paris Prime Grip" },
  forma: { id: "forma_blueprint", uniqueName: "/Lotus/StoreItems/Types/Recipes/Components/FormaBlueprint", name: "Forma Blueprint" },
  blade: { id: "cobra_crane_prime_blade", uniqueName: "/Lotus/StoreItems/Types/Recipes/Weapons/WeaponParts/CobraCranePrimeBlade", name: "Cobra & Crane Prime Blade" },
  systems: { id: "wukong_prime_systems_blueprint", uniqueName: "/Lotus/StoreItems/Types/Recipes/WarframeRecipes/WukongPrimeSystemsBlueprint", name: "Wukong Prime Systems Blueprint" },
  chassis: { id: "mirage_prime_chassis_blueprint", uniqueName: "/Lotus/StoreItems/Types/Recipes/WarframeRecipes/MiragePrimeChassisBlueprint", name: "Mirage Prime Chassis Blueprint" },
};
const key = (item) => item.uniqueName.replace("/Lotus/StoreItems/", "/Lotus/");
const read = (item, mine = false) => ({ status: "read", item, mine });
const READING = { status: "reading", item: null, mine: false };
const UNREADABLE = { status: "unreadable", item: null, mine: false };
const ROW = { cardWidth: 238, gap: 4 };
const screen = (openedAt, cards, more = {}) => ({
  state: "open", openedAt, endsAt: openedAt + 15_000, closedAt: null, cards, row: ROW, ...more,
});
const events = (relicRewards) => ({ playing: true, info: { relicRewards }, events: [] });

const flush = async () => {
  for (let turn = 0; turn < 4; turn += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }
};
const open = (service) => vm.calls.filter((call) => call.service === service && !call.settled);
const json = (status, body) => ({ status, contentType: "application/json", headers: {}, body });
const sell = (platinum, status = "ingame", more = {}) => ({ platinum, perTrade: 1, visible: true, user: { status }, ...more });
const top = (...prices) => json(200, { apiVersion: "0.25.0", data: { sell: prices.map((price) => sell(price)), buy: [] }, error: null });
const item = (slug, gameRef, ducats) => json(200, { apiVersion: "0.25.0", data: { slug, gameRef, ducats, tradable: true }, error: null });
const NOT_FOUND = json(404, { apiVersion: "0.25.0", data: null, error: { request: ["app.item.notFound"] } });
/** The market's catalog: its `data` items, each opening with its `id`, as the real one. */
const catalog = (...items) => ({
  status: 200,
  contentType: "application/json",
  headers: {},
  body: JSON.stringify({
    apiVersion: "0.25.0",
    data: items.map(([slug, gameRef, name], index) => ({
      id: `6000000000000000000000${String(index).padStart(2, "0")}`,
      slug,
      gameRef,
      tags: ["prime"],
      i18n: { en: { name: `${name} "quoted" {braced}`, icon: "items/images/en/x.png" } },
    })),
    error: null,
  }),
});
const CATALOG = catalog(
  ["paris_prime_grip", key(ITEMS.grip), "Paris Prime Grip"],
  ["cobra_and_crane_prime_blade", key(ITEMS.blade), "Cobra & Crane Prime Blade"],
  ["wukong_prime_systems_blueprint", key(ITEMS.systems), "Wukong Prime Systems Blueprint"],
);

/** When each call was first seen, virtual time. */
const seenAt = new Map();
const note = () => {
  for (const call of vm.calls) {
    if (!seenAt.has(call.id)) {
      seenAt.set(call.id, vm.now);
    }
  }
};
/** What a request reserves of the host's 4 MiB, as the widget counts it. */
const bytesOf = (url) =>
  url.endsWith("/top") ? 65_536 : url.endsWith("/v2/items") ? 3_145_728 : url.startsWith(`${API}/v2/item/`) ? 16_384 : 131_072;
/** Checks the bounds of the requests in flight: three to the market, 4 MiB reserved. */
const bounds = () => {
  note();
  const flying = open("http.fetch");
  assert.ok(flying.filter((call) => call.params.url.startsWith(API)).length <= logic.MAX_IN_FLIGHT, "three at most to the market");
  assert.ok(flying.length <= 4, "four at most in all");
  assert.ok(flying.reduce((sum, call) => sum + bytesOf(call.params.url), 0) <= 4 * 1024 * 1024, "4 MiB reserved at most");
};
/** Answers the open requests the table knows (URL → response, or an error code), `rounds` times a window. */
async function serve(table, rounds = 1) {
  for (let round = 0; round < rounds; round += 1) {
    await flush();
    bounds();
    for (const call of open("http.fetch")) {
      const answer = table[call.params.url];
      if (answer === undefined) {
        continue;
      }
      if (typeof answer === "string") {
        call.reject(answer);
      } else {
        call.resolve(answer);
      }
    }
    await flush();
    bounds();
    if (rounds > 1) {
      vm.advance(logic.REQUEST_WINDOW_MS);
    }
  }
  await flush();
}
const kinds = () => state.cells.map((cell) => cell.kind);
const marketCalls = () => vm.calls.filter((call) => call.service === "http.fetch" && call.params.url.startsWith(API));

// ---------------------------------------------------------------------------
// The rules.

const known = (price, ducats = null, more = {}) => ({ slug: "x", linkedAt: NOW, ducats, price, pricedAt: NOW, ...more });
const cards = (...names) => names.map((name) => (name === null ? UNREADABLE : read(ITEMS[name])));
/** The cells of `items` with these quotes and kept rows, landed unless said. */
const cellsOf = (items, quotes, kept = {}, more = {}) =>
  logic.cellsOf({
    cards: cards(...items),
    quotes: new Map(Object.entries(quotes).map(([name, quote]) => [key(ITEMS[name]), quote])),
    kept: new Map(Object.entries(kept).map(([name, row]) => [key(ITEMS[name]), row])),
    now: NOW,
    seenAt: NOW - 1000,
    landed: true,
    late: false,
    id: "1",
    ...more,
  });
const priced = (price) => ({ phase: "priced", price });
const PENDING = { phase: "pending" };
const UNTRADABLE = { phase: "untradable" };
const FAILED = { phase: "failed" };

test("the price is the median of the five cheapest sellers in game or on the site", () => {
  assert.equal(logic.priceOf(top(20, 10, 15, 18, 12, 400).body), 15);
  // Two sellers: their mean, rounded.
  assert.equal(logic.priceOf(top(15, 20).body), 18);
  // An offline seller, a hidden order and a bad price do not count.
  const rows = { data: { sell: [sell(1, "offline"), sell(2, "ingame", { visible: false }), sell(-4), sell(30, "online")] } };
  assert.equal(logic.priceOf(rows), 30);
  // A lot: the price of one.
  assert.equal(logic.priceOf({ data: { sell: [sell(40, "ingame", { perTrade: 4 })] } }), 10);
  assert.equal(logic.priceOf(top().body), null);
  assert.equal(logic.priceOf({ data: null }), null);
  assert.equal(logic.priceOf("x"), null);
});

test("an item of the market: its game key, its ducats within bounds, whether it trades", () => {
  assert.deepEqual(logic.itemOf(item("a", "/Lotus/Types/A", 45).body), { gameRef: "/Lotus/Types/A", ducats: 45, tradable: true });
  assert.deepEqual(logic.itemOf({ data: { ducats: 0, tradable: false } }), { gameRef: "", ducats: null, tradable: false });
  assert.equal(logic.itemOf({ data: { ducats: "45" } }).ducats, null);
  assert.equal(logic.itemOf({ data: null }), null);
});

test("the game's log key loses StoreItems, as the market writes it", () => {
  assert.equal(logic.gameKey(ITEMS.grip.uniqueName), "/Lotus/Types/Recipes/Weapons/WeaponParts/PrimeBowGrip");
  assert.equal(logic.gameKey("/Lotus/Types/Recipes/Components/FormaBlueprint"), "/Lotus/Types/Recipes/Components/FormaBlueprint");
});

test("the catalog gives the slug of a game key, says when it has none, and refuses what is not a catalog", () => {
  const text = CATALOG.body;
  assert.equal(logic.slugInCatalog(text, key(ITEMS.blade)), "cobra_and_crane_prime_blade");
  assert.equal(logic.slugInCatalog(text, key(ITEMS.systems)), "wukong_prime_systems_blueprint");
  assert.equal(logic.slugInCatalog(text, key(ITEMS.forma)), null);
  // Not a catalog: it cannot tell, and nothing is called untradable.
  assert.equal(logic.slugInCatalog("<html>", key(ITEMS.forma)), undefined);
  assert.equal(logic.slugInCatalog(text.slice(0, text.length / 2), key(ITEMS.forma)), undefined);
  // A key quoted in another item's text is not that item.
  const tricky = catalog(["decoy", "/Lotus/Types/Other", `x","gameRef":"${key(ITEMS.forma)}`]).body;
  assert.equal(logic.slugInCatalog(tricky, key(ITEMS.forma)), null);
});

test("a best offer is named once landed, with every card priced or not tradable", () => {
  const cells = cellsOf(
    ["grip", "forma", "systems", "chassis"],
    { grip: priced(15), forma: UNTRADABLE, systems: priced(17), chassis: priced(7) },
    { grip: known(15, 45), systems: known(17, 65), chassis: known(7, 25) },
  );
  assert.deepEqual(cells.map((cell) => cell.kind), ["price", "untradable", "price", "price"]);
  assert.deepEqual(cells.map((cell) => cell.price), ["15", "", "17", "7"]);
  assert.deepEqual(cells.map((cell) => cell.best), [false, false, true, false]);
  assert.deepEqual(cells.map((cell) => cell.share), [88, 0, 100, 41]);
  // Not tradable: no ducats, no gauge.
  assert.deepEqual(cells.map((cell) => cell.ducats), ["45", "", "65", "25"]);
  assert.deepEqual(cells.map((cell) => cell.topDucats), [false, false, true, false]);
  assert.deepEqual(cells.map((cell) => cell.divider), [false, true, true, true]);
  assert.deepEqual(cells.map((cell) => cell.label), ["Paris Prime Grip", "Forma Blueprint", "Wukong Prime Systems Blueprint", "Mirage Prime Chassis Blueprint"]);
});

test("equal best prices are all named", () => {
  const cells = cellsOf(["grip", "systems", "chassis"], { grip: priced(15), systems: priced(15), chassis: priced(7) });
  assert.deepEqual(cells.map((cell) => cell.best), [true, true, false]);
});

test("one card: neither gauge nor best offer nor ducats standing out", () => {
  const [cell] = cellsOf(["systems"], { systems: priced(17) }, { systems: known(17, 45) });
  assert.equal(cell.kind, "price");
  assert.equal(cell.share, 0);
  assert.equal(cell.best, false);
  assert.equal(cell.topDucats, false);
  assert.equal(cell.ducats, "45");
});

test("not tradable does not block the best offer, even beside a single price", () => {
  const cells = cellsOf(["forma", "systems"], { forma: UNTRADABLE, systems: priced(17) });
  assert.deepEqual(cells.map((cell) => cell.best), [false, true]);
  assert.deepEqual(cellsOf(["forma", "forma"], { forma: UNTRADABLE }).map((cell) => cell.best), [false, false]);
});

test("no price blocks the best offer; its ducats stay and count", () => {
  const cells = cellsOf(
    ["grip", "systems", "chassis"],
    { grip: priced(15), systems: priced(null), chassis: priced(7) },
    { grip: known(15, 15), systems: known(null, 65), chassis: known(7, 15) },
  );
  assert.deepEqual(cells.map((cell) => cell.kind), ["price", "no-price", "price"]);
  assert.deepEqual(cells.map((cell) => cell.best), [false, false, false]);
  assert.deepEqual(cells.map((cell) => cell.share), [100, 0, 47]);
  assert.deepEqual(cells.map((cell) => cell.ducats), ["15", "65", "15"]);
  assert.deepEqual(cells.map((cell) => cell.topDucats), [false, true, false]);
});

test("an unreadable card blocks the best offer; the other gauges compare what shows", () => {
  const cells = cellsOf(["grip", null, "systems"], { grip: priced(15), systems: priced(17) });
  assert.deepEqual(cells.map((cell) => cell.kind), ["price", "unread", "price"]);
  assert.deepEqual(cells.map((cell) => cell.best), [false, false, false]);
  assert.deepEqual(cells.map((cell) => cell.share), [88, 0, 100]);
  assert.equal(cells[1].label, "");
});

test("a card still read or priced blocks the best offer", () => {
  const reading = logic.cellsOf({
    cards: [read(ITEMS.grip), READING],
    quotes: new Map([[key(ITEMS.grip), priced(15)]]),
    kept: new Map(),
    now: NOW,
    seenAt: NOW - 1000,
    landed: true,
    late: true,
    id: "1",
  });
  assert.deepEqual(reading.map((cell) => cell.kind), ["price", "wait"]);
  assert.deepEqual(reading.map((cell) => cell.best), [false, false]);
  const pending = cellsOf(["grip", "systems"], { grip: priced(15), systems: PENDING });
  assert.deepEqual(pending.map((cell) => cell.best), [false, false]);
});

test("the ducats stand out on the most, unless all are equal; unknown ducats do not count", () => {
  const equal = cellsOf(["grip", "systems", "forma"], { grip: priced(7), systems: priced(15), forma: UNTRADABLE },
    { grip: known(7, 15), systems: known(15, 15) });
  assert.deepEqual(equal.map((cell) => cell.topDucats), [false, false, false]);
  const unknown = cellsOf(["grip", "systems"], { grip: priced(7), systems: priced(15) }, { grip: known(7, 45), systems: known(15, null) });
  assert.deepEqual(unknown.map((cell) => cell.topDucats), [false, false]);
});

test("before landing: prices show as they come, without gauge, best offer or ducats standing out", () => {
  const cells = cellsOf(
    ["grip", "systems"],
    { grip: priced(15), systems: priced(17) },
    { grip: known(15, 45), systems: known(17, 65) },
    { landed: false },
  );
  assert.deepEqual(cells.map((cell) => cell.price), ["15", "17"]);
  assert.deepEqual(cells.map((cell) => [cell.share, cell.best, cell.topDucats]), [[0, false, false], [0, false, false]]);
});

test("a late price breathes after 0.15 s, never shows an older price, its ducats at once", () => {
  const before = cellsOf(["grip"], { grip: PENDING }, { grip: known(15, 45) }, { seenAt: NOW - 100, landed: false });
  assert.deepEqual([before[0].kind, before[0].price, before[0].ducats], ["empty", "", "45"]);
  const after = cellsOf(["grip"], { grip: PENDING }, { grip: known(15, 45) }, { seenAt: NOW - logic.BAR_AFTER_MS, landed: false });
  assert.deepEqual([after[0].kind, after[0].price], ["wait", ""]);
});

test("the market out of reach: the last price kept, old, with its age, and no best offer", () => {
  const threeHours = { pricedAt: NOW - 3 * 3_600_000 };
  const cells = cellsOf(
    ["grip", "systems"],
    { grip: FAILED, systems: FAILED },
    { grip: known(9, 65, threeHours), systems: known(2, 15, threeHours) },
  );
  assert.deepEqual(cells.map((cell) => [cell.kind, cell.price, cell.old, cell.age]), [["price", "9", true, "3 h"], ["price", "2", true, "3 h"]]);
  assert.deepEqual(cells.map((cell) => cell.best), [false, false]);
  assert.deepEqual(cells.map((cell) => cell.share), [100, 22]);
  assert.deepEqual(cells.map((cell) => cell.topDucats), [true, false]);
  // Nothing kept: no price.
  assert.equal(cellsOf(["grip"], { grip: FAILED })[0].kind, "no-price");
});

test("a silent market: past the landing time, a price waited for shows its kept price, old", () => {
  const cells = cellsOf(["grip", "systems"], { grip: PENDING, systems: priced(17) }, { grip: known(15, 45, { pricedAt: NOW - 20 * 60_000 }) }, { late: true });
  assert.deepEqual(cells.map((cell) => [cell.kind, cell.old, cell.age]), [["price", true, "20 min"], ["price", false, ""]]);
  assert.deepEqual(cells.map((cell) => cell.best), [false, false]);
});

test("ages: minutes, hours, days, never zero", () => {
  assert.equal(logic.ageText(NOW - 10_000, NOW), "1 min");
  assert.equal(logic.ageText(NOW - 45 * 60_000, NOW), "45 min");
  assert.equal(logic.ageText(NOW - 3 * 3_600_000, NOW), "3 h");
  assert.equal(logic.ageText(NOW - 50 * 3_600_000, NOW), "2 d");
});

test("four-digit prices have their separator; gauges keep a sliver", () => {
  const cells = cellsOf(["grip", "systems"], { grip: priced(1250), systems: priced(12) });
  assert.deepEqual(cells.map((cell) => cell.price), ["1,250", "12"]);
  assert.deepEqual(cells.map((cell) => cell.share), [100, 1]);
});

test("classes: the band's gap and accent, the cell's state, the gauge's share", () => {
  assert.equal(logic.stripClass(4, false), "strip g4");
  assert.equal(logic.stripClass(4, true), "strip g4 neutral");
  assert.equal(logic.cellClass({ best: true, old: false }), "cell best");
  assert.equal(logic.cellClass({ best: false, old: true }), "cell old");
  assert.equal(logic.sizeClass(88), "size w-88");
});

test("three requests start at once, the fourth a window later", () => {
  const starts = [];
  assert.deepEqual([0, 0, 0].map(() => logic.reserveStart(starts, 1000)), [0, 0, 0]);
  assert.equal(logic.reserveStart(starts, 1000), logic.REQUEST_WINDOW_MS);
  assert.equal(logic.reserveStart(starts, 1000), logic.REQUEST_WINDOW_MS);
  assert.equal(logic.reserveStart(starts, 1000 + 5 * logic.REQUEST_WINDOW_MS), 0);
});

test("what is kept is read back only when well formed, and stored within bounds", () => {
  assert.deepEqual(logic.keptOf({ s: "a_b", l: 1, d: 45, p: 12, a: 2 }), { slug: "a_b", linkedAt: 1, ducats: 45, price: 12, pricedAt: 2 });
  assert.deepEqual(logic.keptOf({ s: null, l: 1, d: null, p: null, a: 0 }), { slug: null, linkedAt: 1, ducats: null, price: null, pricedAt: 0 });
  for (const row of [{ s: "A", l: 1, d: 1, p: 1, a: 1 }, { s: "a", l: -1, d: 1, p: 1, a: 1 }, { s: "a", l: 1, d: 0, p: 1, a: 1 }, [], null, "x"]) {
    assert.equal(logic.keptOf(row), null, JSON.stringify(row));
  }
  const many = new Map(Array.from({ length: 300 }, (_, index) => [`/Lotus/Types/Item${index}`, known(index + 1, 15, { linkedAt: index, pricedAt: index })]));
  const rows = logic.keptRows(many);
  assert.equal(Object.keys(rows).length, logic.MAX_KEPT);
  assert.ok("/Lotus/Types/Item299" in rows && !("/Lotus/Types/Item0" in rows), "the latest first");
  // An item the market does not sell is never priced again: kept however old.
  many.set("/Lotus/Types/Forma", { slug: null, linkedAt: 1, ducats: null, price: null, pricedAt: 0 });
  const withForma = logic.keptRows(many);
  assert.equal(Object.keys(withForma).length, logic.MAX_KEPT);
  assert.ok("/Lotus/Types/Forma" in withForma && !("/Lotus/Types/Item100" in withForma), "not sold, then the latest");
  const long = new Map(Array.from({ length: 200 }, (_, index) => [`/Lotus/${"x".repeat(240)}${index}`, known(1)]));
  assert.ok(JSON.stringify(logic.keptRows(long)).length <= 60_000);
});

// ---------------------------------------------------------------------------
// A screen, end to end: the services as the VM gives them.

const MARKET = {
  [`${API}/v2/orders/item/paris_prime_grip/top`]: top(14, 15, 15, 18, 20),
  [`${API}/v2/item/paris_prime_grip`]: item("paris_prime_grip", key(ITEMS.grip), 45),
  [`${API}/v2/orders/item/forma_blueprint/top`]: NOT_FOUND,
  [`${API}/v2/orders/item/cobra_crane_prime_blade/top`]: NOT_FOUND,
  [`${API}/v2/orders/item/cobra_and_crane_prime_blade/top`]: top(5, 6, 7, 8, 9),
  [`${API}/v2/item/cobra_and_crane_prime_blade`]: item("cobra_and_crane_prime_blade", key(ITEMS.blade), 15),
  [`${API}/v2/orders/item/wukong_prime_systems_blueprint/top`]: top(15, 16, 17, 20, 25),
  [`${API}/v2/item/wukong_prime_systems_blueprint`]: item("wukong_prime_systems_blueprint", key(ITEMS.systems), 65),
  [`${API}/v2/items`]: CATALOG,
};
const FIRST = [read(ITEMS.grip, true), read(ITEMS.forma), read(ITEMS.blade), read(ITEMS.systems)];

test("a first screen: prices first, three at once; slugs found by game key; the catalog once; the best offer lands", async () => {
  assert.deepEqual(state.cells, []);
  // At start: the kept items, then the currency images, one at a time.
  assert.equal(open("storage.get").length, 1);
  assert.deepEqual(open("http.fetch").map((call) => call.params.url), [PLATINUM]);
  vm.push(SERVICE, events(null));
  assert.deepEqual(state.cells, []);

  vm.push(SERVICE, events(screen(1, FIRST)));
  assert.deepEqual(kinds(), ["empty", "empty", "empty", "empty"]);
  open("storage.get")[0].resolve(null);
  await flush();
  // Prices first, in card order: three now, the fourth waits for a place.
  assert.deepEqual(marketCalls().map((call) => call.params.url), [
    `${API}/v2/orders/item/paris_prime_grip/top`,
    `${API}/v2/orders/item/forma_blueprint/top`,
    `${API}/v2/orders/item/cobra_crane_prime_blade/top`,
  ]);
  vm.advance(logic.BAR_AFTER_MS);
  assert.deepEqual(kinds(), ["wait", "wait", "wait", "wait"]);
  // The image answers; the prices come round by round.
  open("http.fetch").find((call) => call.params.url === PLATINUM).resolve({ status: 200, asset: "asset:1", headers: {} });
  await serve(MARKET);
  assert.equal(state.platinumImage, "asset:1");
  assert.deepEqual(kinds(), ["price", "wait", "wait", "wait"]);
  assert.equal(state.cells[0].share, 0, "no gauge before the last price");
  await serve({ ...MARKET, [DUCATS]: { status: 200, asset: "asset:2", headers: {} } }, 8);
  assert.equal(state.ducatsImage, "asset:2");
  assert.deepEqual(kinds(), ["price", "untradable", "price", "price"]);
  assert.deepEqual(state.cells.map((cell) => cell.price), ["15", "", "7", "17"]);
  assert.deepEqual(state.cells.map((cell) => cell.ducats), ["45", "", "15", "65"]);
  assert.deepEqual(state.cells.map((cell) => cell.best), [false, false, false, true]);
  assert.deepEqual(state.cells.map((cell) => cell.share), [88, 0, 41, 100]);
  assert.deepEqual(state.cells.map((cell) => cell.topDucats), [false, false, false, true]);
  // The catalog was read once, for both items it was needed for.
  assert.equal(marketCalls().filter((call) => call.params.url === `${API}/v2/items`).length, 1);
  // Never more than three requests started in a window of 1.1 s.
  const times = marketCalls().map((call) => seenAt.get(call.id)).sort((a, b) => a - b);
  times.forEach((time, index) => {
    const later = times[index + logic.REQUESTS_PER_WINDOW];
    assert.ok(later === undefined || later - time >= logic.REQUEST_WINDOW_MS, `request ${index + 3} too soon`);
  });
  // Kept by game key: the slug, its ducats; the item the market does not sell.
  const kept = vm.calls.filter((call) => call.service === "storage.set").at(-1).params.value;
  assert.deepEqual(kept[key(ITEMS.blade)].s, "cobra_and_crane_prime_blade");
  assert.deepEqual(kept[key(ITEMS.systems)].d, 65);
  assert.equal(kept[key(ITEMS.forma)].s, null);
  assert.ok(!(ITEMS.forma.uniqueName in kept), "keys as the market writes them");
});

test("the same screen sent again asks nothing again; a card read later gets its price", async () => {
  const asked = marketCalls().length;
  vm.push(SERVICE, events(screen(1, FIRST)));
  await flush();
  assert.equal(marketCalls().length, asked);
  assert.deepEqual(state.cells.map((cell) => cell.best), [false, false, false, true]);
});

test("a new screen asks the prices again, live: kept links skip the item and the catalog", async () => {
  const before = marketCalls().length;
  vm.advance(10 * logic.REQUEST_WINDOW_MS);
  vm.push(SERVICE, events(screen(2, [read(ITEMS.systems), READING, read(ITEMS.forma)])));
  // Never an older price while the live one is asked; the ducats at once.
  assert.deepEqual(kinds(), ["empty", "empty", "untradable"]);
  assert.equal(state.cells[0].ducats, "65");
  await flush();
  assert.deepEqual(marketCalls().slice(before).map((call) => call.params.url), [`${API}/v2/orders/item/wukong_prime_systems_blueprint/top`]);
  await serve(MARKET);
  assert.deepEqual(kinds(), ["price", "empty", "untradable"]);
  assert.equal(state.cells[0].share, 0, "the reading card holds the gauges");
  vm.push(SERVICE, events(screen(2, [read(ITEMS.systems), read(ITEMS.chassis), read(ITEMS.forma)])));
  await flush();
  assert.equal(marketCalls().at(-1).params.url, `${API}/v2/orders/item/mirage_prime_chassis_blueprint/top`);
  await serve({
    [`${API}/v2/orders/item/mirage_prime_chassis_blueprint/top`]: top(4, 5, 6, 7, 8),
    [`${API}/v2/item/mirage_prime_chassis_blueprint`]: item("mirage_prime_chassis_blueprint", key(ITEMS.chassis), 25),
  }, 2);
  assert.deepEqual(kinds(), ["price", "price", "untradable"]);
  assert.deepEqual(state.cells.map((cell) => cell.best), [true, false, false]);
  assert.deepEqual(state.cells.map((cell) => cell.ducats), ["65", "25", ""]);
});

test("the market out of reach: the prices kept show old, with their age, without a best offer", async () => {
  vm.advance(3 * 3_600_000);
  vm.push(SERVICE, events(screen(3, [read(ITEMS.systems), read(ITEMS.chassis)])));
  await serve({
    [`${API}/v2/orders/item/wukong_prime_systems_blueprint/top`]: "transport_failed",
    [`${API}/v2/orders/item/mirage_prime_chassis_blueprint/top`]: json(503, null),
  });
  assert.deepEqual(state.cells.map((cell) => [cell.kind, cell.price, cell.old, cell.age]), [
    ["price", "17", true, "3 h"],
    ["price", "6", true, "3 h"],
  ]);
  assert.deepEqual(state.cells.map((cell) => cell.best), [false, false]);
  assert.deepEqual(state.cells.map((cell) => cell.share), [100, 35]);
});

test("a silent market never holds the band: at 4 s the kept price shows old, then the live one replaces it", async () => {
  vm.advance(60_000);
  vm.push(SERVICE, events(screen(4, [read(ITEMS.systems), read(ITEMS.chassis)])));
  await flush();
  const chassis = `${API}/v2/orders/item/mirage_prime_chassis_blueprint/top`;
  await serve({ [`${API}/v2/orders/item/wukong_prime_systems_blueprint/top`]: top(18) });
  assert.deepEqual(kinds(), ["price", "empty"]);
  vm.advance(logic.BAR_AFTER_MS);
  assert.deepEqual(kinds(), ["price", "wait"]);
  vm.advance(logic.LAND_AFTER_MS);
  assert.deepEqual(state.cells.map((cell) => [cell.kind, cell.old]), [["price", false], ["price", true]]);
  assert.deepEqual(state.cells.map((cell) => cell.share), [100, 33]);
  assert.deepEqual(state.cells.map((cell) => cell.best), [false, false]);
  await serve({ [chassis]: top(30) });
  assert.deepEqual(state.cells.map((cell) => [cell.price, cell.old]), [["18", false], ["30", false]]);
  assert.deepEqual(state.cells.map((cell) => cell.share), [60, 100]);
  assert.deepEqual(state.cells.map((cell) => cell.best), [false, true]);
});

test("a catalog that cannot be read calls nothing untradable", async () => {
  const unknown = { id: "lex_prime_barrel", uniqueName: "/Lotus/Types/Recipes/Weapons/WeaponParts/LexPrimeBarrel", name: "Lex Prime Barrel" };
  vm.advance(60_000);
  vm.push(SERVICE, events(screen(5, [read(unknown), read(ITEMS.systems)])));
  await serve({
    [`${API}/v2/orders/item/lex_prime_barrel/top`]: NOT_FOUND,
    [`${API}/v2/orders/item/wukong_prime_systems_blueprint/top`]: top(18),
    [`${API}/v2/items`]: "timeout",
  }, 3);
  assert.deepEqual(kinds(), ["no-price", "price"]);
  const kept = vm.calls.filter((call) => call.service === "storage.set").at(-1).params.value;
  assert.notEqual(kept[unknown.uniqueName]?.s, null);
});

test("the gap of the cards, the screen closing and a failed subscription", async () => {
  vm.push(SERVICE, events(screen(6, [read(ITEMS.systems)], { row: { cardWidth: 286, gap: 5 } })));
  assert.equal(state.gap, 5);
  vm.push(SERVICE, events({ ...screen(6, [read(ITEMS.systems)]), state: "closed", closedAt: vm.now }));
  assert.deepEqual(state.cells, []);
  vm.push(SERVICE, events(screen(7, [read(ITEMS.systems)])));
  assert.equal(state.cells.length, 1);
  vm.fail(SERVICE, "unavailable");
  assert.deepEqual(state.cells, []);
  await flush();
});

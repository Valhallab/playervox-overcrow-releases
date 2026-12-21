// Relic prices: above the cards of Warframe's relic reward screen, a thin
// band with the trade price and the ducats of each card, and the best offer.
//
// PlayerVox OverCrow draws the widget on demand (`onDemand` in the
// manifest): only while the screen is open, in a frame as wide as the row of
// cards, just above it. The cards come from `info.relicRewards`; each cell
// of the band takes a card's width (`row.cardWidth`), with the cards' gap
// (`row.gap`) between cells.
//
// Prices are the public offers of warframe.market, read live for each
// screen: the median of the five cheapest sellers in game or on the site.
// The ducats are warframe.market's too. An item is found on the market by
// the game's key (`uniqueName`, the market's `gameRef`); the market's own
// name for it (its slug) is tried first, as it is the item's English name
// in snake_case, our `id`.
import {
  formatNumber,
  gameEvents,
  host,
  http,
  initState,
  onHost,
  storage,
  t,
  timers,
  type JsonValue,
  type Timer,
  type WarframeRelicCard,
  type WarframeRelicRewards,
} from "@overcrow/sdk";

const API = "https://api.warframe.market";
/** The game's own images of both currencies, on the official wiki: never packaged. */
const PLATINUM_IMAGE = "https://wiki.warframe.com/images/PlatinumLarge.png";
const DUCATS_IMAGE = "https://wiki.warframe.com/images/OrokinDucats.png";

/** The provider allows three requests a second: at most this many start in any window. */
export const REQUESTS_PER_WINDOW = 3;
/** The window, with a margin over the provider's second. */
export const REQUEST_WINDOW_MS = 1100;
/** Requests to the market in flight, at most: the host allows four, one is left to an image. */
export const MAX_IN_FLIGHT = 3;
/** Response bytes a widget's requests in flight may reserve (the host's `busy` beyond). */
const RESPONSE_BUDGET = 4 * 1024 * 1024;
/**
 * Each kind of request: its turn in the queue (prices first, then items,
 * then the catalog), the response bytes it reserves (its network rule's
 * `maxResponseBytes`; for an image, the larger of the two) and whether it
 * goes to the market, paced.
 */
const KIND = {
  price: { rank: 0, bytes: 65_536, market: true },
  item: { rank: 1, bytes: 16_384, market: true },
  catalog: { rank: 2, bytes: 3_145_728, market: true },
  image: { rank: 0, bytes: 131_072, market: false },
} as const;
type Kind = (typeof KIND)[keyof typeof KIND];

/** Cheapest sellers the price is the median of. */
const PRICE_SELLERS = 5;
/** A price shows its loading bar only once it is this late. */
export const BAR_AFTER_MS = 150;
/** The gauges land at the last price, or this long after the screen showed. */
export const LAND_AFTER_MS = 4000;
/** A link between an item and the market is checked again after this long. */
const RECHECK_MS = 30 * 24 * 3_600_000;
/** Items kept in storage, and their size at most. */
export const MAX_KEPT = 200;
const MAX_KEPT_BYTES = 60_000;
const MAX_PLATINUM = 900_000;
const MAX_DUCATS = 1000;
const SLUG = /^[a-z0-9_]{1,96}$/;
/** A game key as the public export and the market write it (`/Lotus/Types/…`). */
const GAME_KEY = /^\/Lotus\/[\x21-\x7e]{1,250}$/;
const KEPT_KEY = "items";
/** The contract's bounds: at most four cards, a gap of at most 32 units. */
const MAX_CARDS = 4;
const MAX_GAP = 32;

/** What is known of an item, by its game key. */
export interface Kept {
  /** Its slug on the market; `null` when the market does not sell it. */
  slug: string | null;
  /** When the slug was found or confirmed, Unix ms. */
  linkedAt: number;
  /** Its ducats; `null` when not known. */
  ducats: number | null;
  /** The last price read, platinum; `null` without a seller. */
  price: number | null;
  /** When it was read, Unix ms; 0 before any read. */
  pricedAt: number;
}

/** Where the price of an item stands on the screen shown. */
export type Quote =
  | { phase: "pending" }
  | { phase: "priced"; price: number | null }
  | { phase: "untradable" }
  | { phase: "failed" };

/** A cell of the band: plain data, as the view reads it. */
export interface Cell {
  key: string;
  /** The item's name in the game's language, as the cell's accessible name. */
  label: string;
  /** `empty`: waiting, not late yet. `wait`: the loading bar. */
  kind: "empty" | "wait" | "price" | "untradable" | "unread" | "no-price";
  price: string;
  ducats: string;
  /** The price against the best one shown, 1 to 100, once the gauges landed; 0 for no gauge. */
  share: number;
  best: boolean;
  topDucats: boolean;
  /** A price kept from before: the market could not be reached. */
  old: boolean;
  /** Its age, for an old price; empty otherwise. */
  age: string;
  /** A separator on its left, in the gap between two cards. */
  divider: boolean;
}

declare module "@overcrow/sdk" {
  interface WidgetState {
    cells: Cell[];
    gap: number;
    /** The user's accent is the neutral one, of the old prices' grey. */
    neutral: boolean;
    platinumImage: string;
    ducatsImage: string;
  }
}

const state = initState({
  cells: [] as Cell[],
  gap: 4,
  neutral: host.userAccent === "steel",
  platinumImage: "",
  ducatsImage: "",
});

// ---------------------------------------------------------------------------
// The rules, without any service.

/** The game key as the market writes it: the log's `/Lotus/StoreItems/…` loses `StoreItems/`. */
export function gameKey(uniqueName: string): string {
  return uniqueName.startsWith("/Lotus/StoreItems/")
    ? `/Lotus/${uniqueName.slice("/Lotus/StoreItems/".length)}`
    : uniqueName;
}

/** The price of an item from the answer of the `top` route; `null` without a seller. */
export function priceOf(payload: unknown): number | null {
  const sells = (payload as { data?: { sell?: unknown } } | null)?.data?.sell;
  if (!Array.isArray(sells)) {
    return null;
  }
  const units: number[] = [];
  for (const row of sells as unknown[]) {
    const order = row as {
      platinum?: unknown;
      perTrade?: unknown;
      visible?: unknown;
      user?: { status?: unknown };
    } | null;
    const platinum = order?.platinum;
    const perTrade = typeof order?.perTrade === "number" && order.perTrade >= 1 ? order.perTrade : 1;
    const status = order?.user?.status;
    if (
      typeof platinum !== "number" || !Number.isFinite(platinum) || platinum < 1 || platinum > MAX_PLATINUM
      || order?.visible === false || (status !== "ingame" && status !== "online")
    ) {
      continue;
    }
    units.push(platinum / perTrade);
  }
  if (units.length === 0) {
    return null;
  }
  units.sort((a, b) => a - b);
  const cheapest = units.slice(0, PRICE_SELLERS);
  const middle = Math.floor(cheapest.length / 2);
  const median = cheapest.length % 2 === 1
    ? cheapest[middle] as number
    : ((cheapest[middle - 1] as number) + (cheapest[middle] as number)) / 2;
  return Math.max(1, Math.round(median));
}

const isCount = (value: unknown, max: number): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= max;
const isTime = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

/** What the `item` route says of an item: its game key, ducats and whether it trades. */
export function itemOf(payload: unknown): { gameRef: string; ducats: number | null; tradable: boolean } | null {
  const data = (payload as { data?: unknown } | null)?.data;
  if (typeof data !== "object" || data === null) {
    return null;
  }
  const { gameRef, ducats, tradable } = data as { gameRef?: unknown; ducats?: unknown; tradable?: unknown };
  return {
    gameRef: typeof gameRef === "string" ? gameRef : "",
    ducats: isCount(ducats, MAX_DUCATS) ? ducats : null,
    tradable: tradable !== false,
  };
}

/** The index of the `}` that closes the object opening at `start`, or -1. */
function objectEnd(text: string, start: number): number {
  let depth = 0;
  for (let at = start; at < text.length; at += 1) {
    const code = text.charCodeAt(at);
    if (code === 0x22) {
      // A string: skip to its closing quote.
      for (at += 1; at < text.length && text.charCodeAt(at) !== 0x22; at += 1) {
        if (text.charCodeAt(at) === 0x5c) {
          at += 1;
        }
      }
    } else if (code === 0x7b || code === 0x5b) {
      depth += 1;
    } else if (code === 0x7d || code === 0x5d) {
      depth -= 1;
      if (depth === 0) {
        return code === 0x7d ? at : -1;
      }
    }
  }
  return -1;
}

/** Whether the last character of `text` that is not white space is `}`, without copying it. */
function closesObject(text: string): boolean {
  let at = text.length - 1;
  for (let code = text.charCodeAt(at); code === 0x20 || code === 0x0a || code === 0x0d || code === 0x09; code = text.charCodeAt(at)) {
    at -= 1;
  }
  return text.charCodeAt(at) === 0x7d;
}

/**
 * The slug of the item of game key `key` in the text of `GET /v2/items`:
 * `null` when the catalog does not have it, `undefined` when the text is
 * not a catalog that can tell. Only that item is parsed: the whole
 * catalog (1.7 MB) would take more than a turn of the logic.
 */
export function slugInCatalog(text: string, key: string): string | null | undefined {
  if (!/^\{"apiVersion":"[^"]{0,32}","data":\[/.test(text.slice(0, 64)) || !closesObject(text)) {
    return undefined;
  }
  const at = text.indexOf(`"gameRef":${JSON.stringify(key)}`);
  if (at < 0) {
    return null;
  }
  const start = text.lastIndexOf('{"id":', at);
  const end = start < 0 ? -1 : objectEnd(text, start);
  if (end < at) {
    return undefined;
  }
  try {
    const item = JSON.parse(text.slice(start, end + 1)) as { slug?: unknown; gameRef?: unknown };
    return item.gameRef === key && typeof item.slug === "string" && SLUG.test(item.slug) ? item.slug : undefined;
  } catch {
    return undefined;
  }
}

/** "12 min", "3 h", "2 d": how old a kept price is. */
export function ageText(at: number, now: number): string {
  const minutes = Math.max(1, Math.floor((now - at) / 60_000));
  if (minutes < 60) {
    return t("age-minutes", { count: minutes });
  }
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? t("age-hours", { count: hours }) : t("age-days", { count: Math.floor(hours / 24) });
}

/** What the cells are computed from. */
export interface Screen {
  /** The cards, left to right. */
  cards: readonly WarframeRelicCard[];
  /** Where each item's price stands, by game key. */
  quotes: ReadonlyMap<string, Quote>;
  /** What is kept of each item, by game key. */
  kept: ReadonlyMap<string, Kept>;
  now: number;
  /** When the widget saw the screen open. */
  seenAt: number;
  /** The gauges, the best offer and the ducats' emphasis may show. */
  landed: boolean;
  /** `LAND_AFTER_MS` passed: a price still waited for shows its kept price, old. */
  late: boolean;
  /** Distinguishes the cells of two screens. */
  id: string;
}

/**
 * The cells of the cards, left to right.
 *
 * - A price shows as soon as it is read; a late one shows a loading bar,
 *   never an older price, unless the market cannot be reached (or is still
 *   silent after `LAND_AFTER_MS`): then the last price kept shows, old.
 * - Once landed: the gauge of a price is its share of the best price shown;
 *   with two cards or more and every card either priced live or not
 *   tradable, the best prices are named, all of them when equal; the most
 *   ducats stand out, unless all ducats shown are equal.
 */
export function cellsOf(screen: Screen): Cell[] {
  const rows = screen.cards.slice(0, MAX_CARDS).map((card, index) => cellOf(screen, card, index));
  const cells = rows.map((row) => row.cell);
  if (!screen.landed) {
    return cells;
  }
  const top = Math.max(0, ...rows.map((row) => row.amount ?? 0));
  const several = cells.length >= 2;
  const complete = several
    && cells.every((cell) => cell.kind === "untradable" || (cell.kind === "price" && !cell.old))
    && cells.some((cell) => cell.kind === "price");
  const known = rows.flatMap((row) => (row.ducats === null ? [] : [row.ducats]));
  const mostDucats = Math.max(0, ...known);
  const ducatsDiffer = known.length >= 2 && known.some((value) => value !== mostDucats);
  for (const { cell, amount, ducats } of rows) {
    if (several && amount !== null && top > 0) {
      cell.share = Math.min(100, Math.max(1, Math.round((amount / top) * 100)));
      cell.best = complete && amount === top;
    }
    cell.topDucats = ducatsDiffer && ducats === mostDucats;
  }
  return cells;
}

/** A card's cell, with the price and the ducats it shows as numbers. */
function cellOf(
  screen: Screen,
  card: WarframeRelicCard,
  index: number,
): { cell: Cell; amount: number | null; ducats: number | null } {
  const cell: Cell = {
    key: `${screen.id}-${index}`,
    label: card.item?.name ?? "",
    kind: "empty",
    price: "",
    ducats: "",
    share: 0,
    best: false,
    topDucats: false,
    old: false,
    age: "",
    divider: index > 0,
  };
  if (card.status === "unreadable") {
    cell.kind = "unread";
    return { cell, amount: null, ducats: null };
  }
  const key = card.item === null ? null : gameKey(card.item.uniqueName);
  const kept = key === null ? undefined : screen.kept.get(key);
  const quote = key === null ? undefined : screen.quotes.get(key);
  const before = kept !== undefined && kept.pricedAt > 0 && kept.price !== null
    ? { price: kept.price, at: kept.pricedAt }
    : null;
  const waiting = quote === undefined || quote.phase === "pending";
  let amount: number | null = null;
  let ducats = kept?.ducats != null && kept.slug !== null ? kept.ducats : null;
  if (quote?.phase === "untradable") {
    cell.kind = "untradable";
    ducats = null;
  } else if (quote?.phase === "priced" && quote.price !== null) {
    cell.kind = "price";
    amount = quote.price;
  } else if (before !== null && (quote?.phase === "failed" || (waiting && screen.late))) {
    // Out of reach, or still silent once late: the last price kept, old.
    cell.kind = "price";
    amount = before.price;
    cell.old = true;
    cell.age = ageText(before.at, screen.now);
  } else if (!waiting) {
    cell.kind = "no-price";
  } else {
    cell.kind = screen.now - screen.seenAt >= BAR_AFTER_MS ? "wait" : "empty";
  }
  cell.price = amount === null ? "" : formatNumber(amount);
  cell.ducats = ducats === null ? "" : formatNumber(ducats);
  return { cell, amount, ducats };
}

/** Whether every card is settled: nothing is read or priced any more. */
function settled(cards: readonly WarframeRelicCard[], quotes: ReadonlyMap<string, Quote>): boolean {
  return cards.every((card) => {
    if (card.status === "unreadable") {
      return true;
    }
    if (card.item === null) {
      return false;
    }
    const phase = quotes.get(gameKey(card.item.uniqueName))?.phase;
    return phase !== undefined && phase !== "pending";
  });
}

/** The band's class: its gap is the cards' gap, `g0` to `g32`; `neutral` under the steel accent. */
export function stripClass(gap: number, neutral: boolean): string {
  return `strip g${gap}${neutral ? " neutral" : ""}`;
}

/** A cell's class. */
export function cellClass(cell: Cell): string {
  return `cell${cell.best ? " best" : ""}${cell.old ? " old" : ""}`;
}

/** The gauge's size class: `w-1` to `w-100`. */
export function sizeClass(share: number): string {
  return `size w-${share}`;
}

// ---------------------------------------------------------------------------
// Requests, paced for the provider and within the host's budgets.

/** When the latest requests started, or will: the newest last. */
const starts: number[] = [];

/**
 * Milliseconds before a new request may start, given the latest starts (at
 * most `REQUESTS_PER_WINDOW`, the oldest first); that start is then the newest.
 */
export function reserveStart(latest: number[], now: number): number {
  const start = latest.length < REQUESTS_PER_WINDOW ? now : Math.max(now, (latest[0] as number) + REQUEST_WINDOW_MS);
  latest.push(start);
  if (latest.length > REQUESTS_PER_WINDOW) {
    latest.shift();
  }
  return start - now;
}

/** Waits for this request's turn: the four prices of a screen go three at once, then one. */
function paced(): Promise<void> {
  const delay = reserveStart(starts, Date.now());
  return delay <= 0
    ? Promise.resolve()
    : new Promise((resolve) => {
        timers.after(delay, () => resolve());
      });
}

/** A request waiting for its place: prices first, then items, then the catalog. */
interface Waiting {
  kind: Kind;
  go: () => void;
}

const waiting: Waiting[] = [];
let marketInFlight = 0;
let reserved = 0;

function pump(): void {
  for (;;) {
    const next = waiting
      .filter(({ kind }) => reserved + kind.bytes <= RESPONSE_BUDGET && (!kind.market || marketInFlight < MAX_IN_FLIGHT))
      .sort((a, b) => a.kind.rank - b.kind.rank)[0];
    if (next === undefined) {
      return;
    }
    waiting.splice(waiting.indexOf(next), 1);
    reserved += next.kind.bytes;
    if (next.kind.market) {
      marketInFlight += 1;
    }
    next.go();
  }
}

/** Runs `send` once it has its place, then frees it. */
async function placed<T>(name: keyof typeof KIND, send: () => Promise<T>): Promise<T> {
  const kind = KIND[name];
  await new Promise<void>((go) => {
    waiting.push({ kind, go });
    pump();
  });
  try {
    if (kind.market) {
      await paced();
    }
    return await send();
  } finally {
    reserved -= kind.bytes;
    if (kind.market) {
      marketInFlight -= 1;
    }
    pump();
  }
}

function market(kind: "price" | "item", path: string) {
  return placed(kind, () => http.fetch(`${API}${path}`, { as: "json" }));
}

// ---------------------------------------------------------------------------
// What is kept of the market, in memory and in storage.

const kept = new Map<string, Kept>();
let loaded: Promise<void> | null = null;

/** A kept row read back, if it is well formed. */
export function keptOf(row: JsonValue | undefined): Kept | null {
  if (typeof row !== "object" || row === null || Array.isArray(row)) {
    return null;
  }
  const { s, l, d, p, a } = row as { readonly [key: string]: JsonValue };
  if (
    !(s === null || (typeof s === "string" && SLUG.test(s))) || !isTime(l) || !(d === null || isCount(d, MAX_DUCATS))
    || !(p === null || isCount(p, MAX_PLATINUM)) || !isTime(a)
  ) {
    return null;
  }
  return { slug: s, linkedAt: l, ducats: d, price: p, pricedAt: a };
}

function load(): Promise<void> {
  loaded ??= storage.get({ key: KEPT_KEY }).then(
    (value) => {
      if (typeof value !== "object" || value === null || Array.isArray(value)) {
        return;
      }
      for (const [key, row] of Object.entries(value).slice(0, MAX_KEPT)) {
        const item = keptOf(row);
        if (GAME_KEY.test(key) && item !== null) {
          kept.set(key, item);
        }
      }
    },
    () => undefined,
  );
  return loaded;
}

/**
 * The kept rows to store, within `MAX_KEPT` and `MAX_KEPT_BYTES`: first the
 * items the market does not sell (a few, among the commonest rewards, and
 * never priced again to be the latest used), then the latest used.
 */
export function keptRows(items: ReadonlyMap<string, Kept>): Record<string, JsonValue> {
  const used = (item: Kept) => Math.max(item.linkedAt, item.pricedAt);
  const latest = [...items.entries()]
    .sort(([, a], [, b]) => Number(a.slug !== null) - Number(b.slug !== null) || used(b) - used(a))
    .slice(0, MAX_KEPT);
  const rows: Record<string, JsonValue> = {};
  let bytes = 2;
  for (const [key, item] of latest) {
    const row = { s: item.slug, l: item.linkedAt, d: item.ducats, p: item.price, a: item.pricedAt };
    bytes += JSON.stringify(key).length + JSON.stringify(row).length + 2;
    if (bytes > MAX_KEPT_BYTES) {
      break;
    }
    rows[key] = row;
  }
  return rows;
}

function save(): void {
  storage.set({ key: KEPT_KEY, value: keptRows(kept) }).catch(() => undefined);
}

function keep(key: string, change: Partial<Kept>): Kept {
  const item = { ...(kept.get(key) ?? { slug: null, linkedAt: 0, ducats: null, price: null, pricedAt: 0 }), ...change };
  kept.set(key, item);
  return item;
}

// ---------------------------------------------------------------------------
// The screen shown, and how each card's price is found.

interface Shown {
  openedAt: number;
  cards: WarframeRelicCard[];
  quotes: Map<string, Quote>;
  seenAt: number;
  landed: boolean;
  late: boolean;
  timers: Timer[];
  /** The market's catalog, fetched once when an item of the screen needs it. */
  catalog: Promise<string> | null;
}

let shown: Shown | null = null;

function render(): void {
  if (shown === null) {
    state.cells = [];
    return;
  }
  if (!shown.landed && (shown.late || settled(shown.cards, shown.quotes))) {
    shown.landed = true;
  }
  state.cells = cellsOf({
    cards: shown.cards,
    quotes: shown.quotes,
    kept,
    now: Date.now(),
    seenAt: shown.seenAt,
    landed: shown.landed,
    late: shown.late,
    id: `${shown.openedAt}`,
  });
}

/** Sets the price of an item on the screen it was asked for. */
function quote(screen: Shown, key: string, value: Quote): void {
  screen.quotes.set(key, value);
  if (shown === screen) {
    render();
  }
}

/** The slug of `key` from the catalog: `null` when the market does not sell it, `undefined` when unknown. */
async function lookUp(screen: Shown, key: string): Promise<string | null | undefined> {
  screen.catalog ??= placed("catalog", () => http.fetch(`${API}/v2/items`, { as: "text" })).then(
    (response) => (response.status === 200 ? response.body : Promise.reject(new Error("catalog"))),
  );
  try {
    return slugInCatalog(await screen.catalog, key);
  } catch {
    // Asked again by the next item that needs it.
    screen.catalog = null;
    return undefined;
  }
}

/** Reads the price of `slug` for `key`: `true` when the market has the item. */
async function readPrice(screen: Shown, key: string, slug: string): Promise<boolean> {
  const top = await market("price", `/v2/orders/item/${slug}/top`);
  if (top.status === 404) {
    return false;
  }
  if (top.status !== 200) {
    throw new Error("unreachable");
  }
  const price = priceOf(top.body);
  // The market has an item of this slug: kept, linked once its game key is checked.
  keep(key, { slug, price, pricedAt: Date.now() });
  quote(screen, key, { phase: "priced", price });
  return true;
}

/** Reads an item's ducats, and checks its game key: `false` when the slug names another item. */
async function readItem(key: string, slug: string): Promise<boolean> {
  const response = await market("item", `/v2/item/${slug}`);
  if (response.status !== 200) {
    return true;
  }
  const item = itemOf(response.body);
  if (item === null) {
    return true;
  }
  if (item.gameRef !== "" && gameKey(item.gameRef) !== key) {
    return false;
  }
  // The same game key, or none to compare: the slug is the item's English name.
  keep(key, { slug: item.tradable ? slug : null, linkedAt: Date.now(), ducats: item.ducats });
  return true;
}

/**
 * Finds the price of the item of `key` (our ID `id`) for `screen`, its
 * slug and ducats when not known yet.
 */
async function price(screen: Shown, key: string, id: string): Promise<void> {
  try {
    await load();
    if (knownUntradable(key)) {
      quote(screen, key, { phase: "untradable" });
      return;
    }
    const known = kept.get(key);
    const fresh = known !== undefined && Date.now() - known.linkedAt < RECHECK_MS;
    let slug = known?.slug ?? (SLUG.test(id) ? id : null);
    if (slug !== null && (await readPrice(screen, key, slug))) {
      if (fresh && known?.slug === slug && known.ducats !== null) {
        return;
      }
      if (await readItem(key, slug)) {
        render();
        return;
      }
    }
    // The slug is not the item's: look for its game key in the catalog.
    const found = await lookUp(screen, key);
    if (found === undefined) {
      throw new Error("unknown");
    }
    if (found === null) {
      if (screen.quotes.get(key)?.phase === "priced") {
        // Priced by its English name, the catalog does not know its key.
        return;
      }
      keep(key, { slug: null, linkedAt: Date.now() });
      quote(screen, key, { phase: "untradable" });
      return;
    }
    slug = found;
    keep(key, { slug, linkedAt: Date.now() });
    if (!(await readPrice(screen, key, slug))) {
      throw new Error("unknown");
    }
    await readItem(key, slug);
    render();
  } catch {
    // The market is out of reach: the last price kept shows, old.
    if (screen.quotes.get(key)?.phase === "pending") {
      quote(screen, key, { phase: "failed" });
    }
  } finally {
    save();
  }
}

/** Whether the market is known not to sell the item of `key`, recently enough. */
function knownUntradable(key: string): boolean {
  const known = kept.get(key);
  return known !== undefined && known.slug === null && Date.now() - known.linkedAt < RECHECK_MS;
}

/** Starts the price of every read card not asked for yet; an item known not to trade shows at once. */
function ask(screen: Shown): void {
  for (const card of screen.cards) {
    if (card.status !== "read" || card.item === null) {
      continue;
    }
    const key = gameKey(card.item.uniqueName);
    if (!GAME_KEY.test(key) || screen.quotes.has(key)) {
      continue;
    }
    if (knownUntradable(key)) {
      screen.quotes.set(key, { phase: "untradable" });
      continue;
    }
    screen.quotes.set(key, { phase: "pending" });
    void price(screen, key, card.item.id);
  }
}

/** The currencies' images still to load, one at a time; the unit's word shows meanwhile. */
let imagesLoading = false;

async function loadImages(): Promise<void> {
  if (imagesLoading) {
    return;
  }
  imagesLoading = true;
  try {
    for (const [name, url] of [["platinumImage", PLATINUM_IMAGE], ["ducatsImage", DUCATS_IMAGE]] as const) {
      if (state[name] === "") {
        const response = await placed("image", () => http.fetch(url, { as: "image" }));
        if (response.status === 200) {
          state[name] = response.asset;
        }
      }
    }
  } catch {
    // Asked again with the next screen.
  } finally {
    imagesLoading = false;
  }
}

/** Shows the screen of `rewards` while it is open; nothing otherwise. */
function show(rewards: WarframeRelicRewards | null): void {
  if (rewards === null || rewards.state !== "open") {
    if (shown !== null) {
      for (const timer of shown.timers) {
        timer.cancel();
      }
      shown = null;
    }
    render();
    return;
  }
  if (shown === null || shown.openedAt !== rewards.openedAt) {
    show(null);
    const screen: Shown = {
      openedAt: rewards.openedAt,
      cards: [],
      quotes: new Map(),
      seenAt: Date.now(),
      landed: false,
      late: false,
      timers: [],
      catalog: null,
    };
    screen.timers.push(
      timers.after(BAR_AFTER_MS, render),
      timers.after(LAND_AFTER_MS, () => {
        screen.late = true;
        render();
      }),
    );
    shown = screen;
    void loadImages();
  }
  shown.cards = rewards.cards.slice(0, MAX_CARDS);
  const gap = rewards.row.gap;
  state.gap = Number.isInteger(gap) ? Math.min(MAX_GAP, Math.max(0, gap)) : 4;
  ask(shown);
  render();
}

gameEvents.warframe.subscribe((update) => {
  show(update.ok ? update.value.info.relicRewards : null);
});

onHost((changed) => {
  if (changed.includes("userAccent")) {
    state.neutral = host.userAccent === "steel";
  }
  if (changed.includes("locale") || changed.includes("region")) {
    render();
  }
});

void load();
void loadImages();
render();

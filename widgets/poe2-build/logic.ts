// A Path of Exile 2 build, step by step: what to take now with its path
// drawn as the game draws it, what comes next, the gems to find and the
// author's item advice. In the game, the step to take, then what the player
// pinned in the overlay: items with their advice unfolded, skills with their
// supports, passives with their effects. The builds come from the game's builds folder and
// the passives taken from its log, both read by PlayerVox OverCrow; the
// widget makes no request of its own. The log mixes every character and
// cannot see everything, so every step stays tickable by hand: a
// correction holds until the log shows the passive taken again, or until
// the player resets the passives to the log.
import {
  gameEvents,
  host,
  initState,
  localTime,
  MAX_LABEL_BYTES,
  onHost,
  onMenu,
  storage,
  timers,
  type JsonValue,
  type Poe2Build,
  type Poe2Builds,
  type Poe2BuildSummary,
  type Poe2Events,
  type Poe2Features,
  type Poe2Gem,
  type Poe2Levels,
  type Poe2Note,
  type Poe2Passive,
  type Poe2Segment,
  type Poe2Slot,
  type Poe2Step,
  type Poe2Support,
  type Subscription,
  type Timer,
} from "@overcrow/sdk";

/** The storage key of the builds kept and of the build chosen. */
const INDEX_KEY = "index";
/** The storage key of a build's ticks is this, then its ID. */
const BUILD_KEY = "build.";
/** Builds whose ticks are kept, the latest used first; the oldest goes. */
export const MAX_KEPT_BUILDS = 24;
/** A subscription that ended is tried again after this long. */
const RETRY_MS = 5_000;
/** A message about the builds folder or a build's page stays this long. */
const MESSAGE_MS = 6_000;
/** Steps to come a list shows at first, and each "show more" adds. */
export const STEP_PAGE = 48;
/** The steps done unfolded open with the step to take at the bottom of the
 *  view, and hold there this long, the time for the host to draw them; then
 *  the list scrolls freely. */
export const HOLD_MS = 100;
/** "Undo" takes the place of the reset's button: a second click meant for
 *  that button, as of a double click, is not an undo. */
export const UNDO_GUARD_MS = 500;
/** Steps done that stay in sight when the list unfolds in a view too small
 *  for them and the step to take: the latest, and the step's start. */
export const DONE_IN_SIGHT = 3;
/** Steps a list shows at most, several times what a build of the game
 *  has. Beyond, one line counts the rest: ticking a step in sight brings
 *  the next one. The view stays within the host's bounds whatever the
 *  build. */
export const MAX_STEP_ROWS = 192;
/** The row of the options menu that resets the passives to the game's log. */
export const RESET_ROW = "reset-passives";
/** Lines of item advice opened at once, counted with their styled runs.
 *  Beyond, the rows opened first close. */
export const MAX_OPEN_ADVICE = 1_600;
/** Gems the list shows at first, and each "show more" adds. */
export const GEM_PAGE = 16;
/** Small passives drawn on the path of the step to take. */
export const MAX_PATH_NODES = 40;
/** Styled runs of one line of a note; the rest joins the last one. */
const MAX_SPANS = 8;
/** The longest text given to the view, in bytes. */
const MAX_TEXT_BYTES = 600;
/** Items pinned for the game, by build: far more than a build lists. */
export const MAX_PINS = 256;
/** Under this width, the overlay's rows leave out their column of levels or
 *  points: the names keep their room. */
export const NARROW_WIDTH = 280;
/** Under this width, the tabs leave out their counts: "Passives 123/123"
 *  and "Gems 12/14" leave "Gear" in reach. */
export const NARROW_TABS = 300;

// What the logic knows of the view's sizes, to give the game's frame only
// what fits in it. Each one mirrors style.ocss: they change together.

/** In the game, the gap under the build's line (`.pn`'s margin) and above the rows (`.z`). */
const PART_GAP = 8;
/** `.build`'s padding, above and under. */
const BUILD_PAD = 3;
/** In the game, around the step to take: `.build`'s padding, the build's line (16) and a gap. */
const GAME_CHROME = 2 * BUILD_PAD + 16 + PART_GAP;
/** `.game .cur` gives up this much of its padding under (10) before a line of the step goes. */
const BLOCK_SQUEEZE = 3;
/** `.line`, the status line in place of the step to take. */
const LINE_HEIGHT = 24;
/** `.cur` is this much narrower than the frame: its margins (2 + 2) and padding (8 + 8). */
const BLOCK_INSET = 2 + 2 + 8 + 8;
/** `.cur` down to its path: padding (9 + 10), "Take now" (14), a gap, the name (16), a gap. */
const BLOCK_GAP = 6;
const BLOCK_HEAD = 9 + 10 + 14 + BLOCK_GAP + 16 + BLOCK_GAP;
/** Compact, the name on the line of "Take now": padding (8 + 9), that line (18), a gap. */
const INLINE_HEAD = 8 + 9 + 18 + 7;
/** A line of `.stat`, and one of `.cur-note`. */
const STAT_LINE = 15;
const NOTE_LINE = 14;
/** `.path`: the gap between two passives, and between two of its rows. */
const PATH_GAP = 3;
const PATH_ROW_GAP = 6;
/** `.ring` around the next passive: its border and padding, on both sides. */
const RING = 4;
/** The room kept for the path's "+ 80". */
const PATH_MORE = 24;
/** `.find`: a gem to find (24 + 2). */
const FIND_ROW = 24 + 2;
/** `.finds .lab`, "Gems to find": its line (14), its margin (3), the gap under it (2). */
const FINDS_TITLE = 14 + 3 + 2;
/** `.finds` under its last gem: its padding (10), less the gap a gem's row counts (2). */
const FINDS_END = 10 - 2;
/** `.pin-hint`: its margin (2) and its line (14). */
const HINT_LINE = 2 + 14;
/** The least a pinned block draws: `.pinned`'s padding (9 + 10) and its first line
 *  (18); a line of advice or effect (15); a support (22). Wrapped lines draw
 *  taller: the game's frame is given at least what it can show. */
const PIN_HEAD = 9 + 10 + 18;
const PIN_LINE = 15;
const PIN_SUPPORT = 22;
/** The list of builds: the width and the greatest height of `.menu`, and
 *  where it opens, under the header. A popover takes no size from the
 *  frame, so the style has the smaller ones: `.menu.w220` to `.menu.w300`,
 *  `.menu.h160` to `.menu.h400`. */
const MENU_WIDTH = 320;
const MENU_HEIGHT = 404;
const MENU_TOP = 48;

// Texts. The widget is in English only, as the game's builds are. The
// labels that never change are the view's.

const TEXT = {
  passives: "Passives",
  gems: "Gems",
  gear: "Gear",
  rest: "Remaining small passives",
  allTaken: "Every passive is taken.",
  treePending: "Loading the passive tree…",
  treeUnavailable: "Passive tree unavailable. Check your connection.",
  noPassives: "This build lists no passives.",
  noGems: "This build lists no gems.",
  noGear: "This build gives no item advice.",
  tracked: "Tracked from the game log. Tick a step to correct it.",
  untracked: "Automatic tracking unavailable. Tick the steps you took.",
  partlyTracked: "Game log read in part. Tick the steps it missed.",
  gemSource: "Gem names and images: RePoE, from the game's files",
  unknownGem: "Name not available",
  truncated: "This build is too long: some notes are left out.",
  loading: "Reading your builds…",
  emptyTitle: "No build found",
  emptyText: "Add a build in the game, or drop a build file in the folder. It will show up here.",
  absentTitle: "Path of Exile 2 not found",
  absentText: "Start the game once. Your builds will show up here.",
  unavailableTitle: "Builds unavailable",
  unavailableText: "The builds could not be read. PlayerVox OverCrow tries again on its own.",
  deniedTitle: "Access denied",
  deniedText: "Allow “Path of Exile 2: build files” in the Control Center.",
  folderUnavailable: "The builds folder could not be opened.",
  folderBusy: "The builds folder is already opening.",
  pageUnavailable: "The build page did not open. Check your default browser.",
  pageBusy: "The build page is already opening.",
  inStep: "Passives already match the game log.",
  noLog: "The game log cannot be read: nothing was reset.",
  pin: "Pin to show in game",
  unpin: "Unpin",
  pinHint: "Pin items in the overlay to show them here.",
} as const;

/** "3 steps", "1 step": `one` for 1, `many` otherwise, `{n}` the number. */
function count(n: number, one: string, many: string): string {
  return (n === 1 ? one : many).replace("{n}", String(n));
}

/** The same, and nothing to say of none. */
function some(n: number, one: string, many: string): string {
  return n > 0 ? count(n, one, many) : "";
}

const SLOT_NAMES: Record<Poe2Slot["slot"], string> = {
  weapon: "Weapon",
  offhand: "Off hand",
  helmet: "Helmet",
  body: "Body",
  gloves: "Gloves",
  boots: "Boots",
  amulet: "Amulet",
  ring: "Ring",
  belt: "Belt",
  flask: "Flask",
  charm: "Charm",
  other: "Other",
};

/** The game's named colours, softened to read as text on the panel. The
 *  host still raises any colour that would not reach 4.5:1. */
const TINTS: Record<string, string> = {
  red: "#d98a7a",
  orange: "#d9a37a",
  yellow: "#d8c77a",
  green: "#9bbf8f",
  blue: "#8fb0e0",
  indigo: "#a9add8",
  violet: "#b9a8d8",
  black: "#a1a1aa",
  white: "#f7f7f8",
  grey: "#a1a1aa",
  bronze: "#c9a27e",
  silver: "#d4d4d8",
  gold: "#d8c486",
  unique: "#d99a6c",
};

// Small tools.

/** `text` within `max` UTF-8 bytes, cut between characters, with an ellipsis. */
export function cut(text: string, max: number = MAX_LABEL_BYTES): string {
  // A UTF-16 unit is three bytes at most: most texts fit without a look.
  if (text.length * 3 <= max) return text;
  let bytes = 0;
  let end = 0;
  let fit = 0;
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
    if (bytes > max) return `${text.slice(0, fit).trimEnd()}…`;
    end += char.length;
    if (bytes <= max - 3) fit = end;
  }
  return text;
}

/** A colour of a note as `#rrggbb`, or "" for the text's own. */
export function colourOf(colour: Poe2Segment["colour"]): string {
  if (colour === null) return "";
  if (typeof colour === "string") return TINTS[colour] ?? "";
  const hex = (value: number): string =>
    Math.min(255, Math.max(0, Math.round(value)))
      .toString(16)
      .padStart(2, "0");
  return `#${hex(colour.r)}${hex(colour.g)}${hex(colour.b)}`;
}

/** A styled run of a note. */
export interface Span {
  id: string;
  text: string;
  /** `#rrggbb`, or "" for the text's own colour. */
  color: string;
  cls: string;
}

/** A line of a note as runs: same styles joined, at most `MAX_SPANS`. */
export function spansOf(line: readonly Poe2Segment[]): Span[] {
  const spans: Span[] = [];
  let room = MAX_TEXT_BYTES;
  for (const segment of line) {
    if (segment.text === "" || room <= 0) continue;
    const text = cut(segment.text, room);
    room -= text.length;
    const color = colourOf(segment.colour);
    const cls = `run${segment.bold ? " b" : ""}${segment.italic ? " i" : ""}`;
    const last = spans.at(-1);
    if (last !== undefined && ((last.color === color && last.cls === cls) || spans.length === MAX_SPANS)) {
      last.text += text;
    } else {
      spans.push({ id: String(spans.length), text, color, cls });
    }
  }
  return spans;
}

/** The text of runs, without their styles. */
export function plain(spans: readonly Span[]): string {
  return spans.map((span) => span.text).join("");
}

/** The lines of a note worth showing: not the empty ones, nor a rule of dashes. */
export function linesOf(note: Poe2Note | null): Span[][] {
  if (note === null) return [];
  return note.lines.map(spansOf).filter((spans) => {
    const text = plain(spans).trim();
    return text !== "" && !/^[-–—_=]+$/.test(text);
  });
}

/** A note on one line: its lines, a space between them. */
function oneLine(note: Poe2Note | null): Span[] {
  const spans: Span[] = [];
  for (const line of linesOf(note)) {
    if (spans.length > 0) spans.push({ id: "", text: " ", color: "", cls: "run" });
    spans.push(...line);
  }
  return spans.slice(0, 2 * MAX_SPANS).map((span, index) => ({ ...span, id: String(index) }));
}

/** "12–40", "level 12", "1–40", or "" when the levels say nothing. */
export function levelsText(levels: Poe2Levels | null): string {
  if (levels === null) return "";
  if (levels.min > 1) return levels.max < 100 ? `${levels.min}–${levels.max}` : `level ${levels.min}`;
  return levels.max < 100 ? `1–${levels.max}` : "";
}

/** The name of each slot: "Ring 1" and "Ring 2" when the build has two,
 *  "Weapon 2" for the second weapon set. */
export function slotLabels(slots: readonly Poe2Slot[]): string[] {
  const total = new Map<string, number>();
  for (const slot of slots) total.set(slot.slot, (total.get(slot.slot) ?? 0) + 1);
  const seen = new Map<string, number>();
  return slots.map((slot) => {
    const name = SLOT_NAMES[slot.slot];
    if (slot.slot === "weapon" || slot.slot === "offhand") return slot.index > 1 ? `${name} ${slot.index}` : name;
    const rank = (seen.get(slot.slot) ?? 0) + 1;
    seen.set(slot.slot, rank);
    return (total.get(slot.slot) ?? 0) > 1 && slot.slot !== "other" ? `${name} ${rank}` : name;
  });
}

// What the widget keeps.

/** A passive set by hand: taken (1) or not (0), and the `allocations` the
 *  log showed then (0 when it did not list the passive). It holds until
 *  the log shows more: the passive was taken again. */
export type Fix = [taken: 0 | 1, allocations: number];

/** What is kept for one build. */
export interface Kept {
  /** The passives set by hand, by ID. */
  fixes: Record<string, Fix>;
  /** The gems and supports ticked, by key (see `gemKeys`). */
  gems: string[];
  /** What the game shows under the step to take, in the order pinned (see `pinKey`). */
  pins: string[];
}

/** The build chosen, and the builds something is kept for, latest used first. */
export interface Index {
  chosen: string;
  builds: string[];
}

/** The passives the log shows taken: `allocations` by ID. */
export type Log = ReadonlyMap<string, number>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseKept(value: unknown): Kept {
  const kept: Kept = { fixes: {}, gems: [], pins: [] };
  if (!isRecord(value)) return kept;
  if (isRecord(value["fixes"])) {
    for (const [id, fix] of Object.entries(value["fixes"])) {
      if (!Array.isArray(fix) || (fix[0] !== 0 && fix[0] !== 1)) continue;
      const seen: unknown = fix[1];
      kept.fixes[id] = [fix[0], typeof seen === "number" && seen > 0 ? Math.floor(seen) : 0];
    }
  }
  if (Array.isArray(value["gems"])) {
    kept.gems = value["gems"].filter((key): key is string => typeof key === "string");
  }
  if (Array.isArray(value["pins"])) {
    const pins = value["pins"].filter((key): key is string => typeof key === "string" && key !== "");
    kept.pins = [...new Set(pins)].slice(0, MAX_PINS);
  }
  return kept;
}

export function parseIndex(value: unknown): Index {
  if (!isRecord(value)) return { chosen: "", builds: [] };
  const builds = Array.isArray(value["builds"]) ? value["builds"] : [];
  return {
    chosen: typeof value["chosen"] === "string" ? value["chosen"] : "",
    builds: builds.filter((id): id is string => typeof id === "string").slice(0, MAX_KEPT_BUILDS),
  };
}

function isEmpty(kept: Kept): boolean {
  return kept.gems.length === 0 && kept.pins.length === 0 && Object.keys(kept.fixes).length === 0;
}

/** Whether a passive is taken: by hand while the correction holds, else as the log says. */
export function isTaken(id: string, log: Log | null, fixes: Readonly<Record<string, Fix>>): boolean {
  const fix = fixes[id];
  if (fix !== undefined && (log?.get(id) ?? 0) <= fix[1]) return fix[0] === 1;
  return log?.has(id) ?? false;
}

/** Sets a passive by hand. Nothing is kept when the log says the same. */
export function setTaken(fixes: Record<string, Fix>, id: string, taken: boolean, log: Log | null): void {
  if ((log?.has(id) ?? false) === taken) delete fixes[id];
  else fixes[id] = [taken ? 1 : 0, log?.get(id) ?? 0];
}

/**
 * Drops the corrections that no longer count: those the log overtook or
 * now agrees with, and those of passives the build no longer has (`ids`,
 * `null` while the build's passives are not known). True when one went.
 */
export function settle(fixes: Record<string, Fix>, log: Log | null, ids: ReadonlySet<string> | null): boolean {
  let changed = false;
  for (const [id, fix] of Object.entries(fixes)) {
    const gone = ids !== null && !ids.has(id);
    const settled = log !== null && ((log.get(id) ?? 0) > fix[1] || log.has(id) === (fix[0] === 1));
    if (gone || settled) {
      delete fixes[id];
      changed = true;
    }
  }
  return changed;
}

/** The passives of a step, in the order to take them. */
function passivesOf(step: Poe2Step): readonly Poe2Passive[] {
  return step.passive === null ? step.path : [...step.path, step.passive];
}

/**
 * Ticks a step by hand: that step, and no other. The player takes the
 * steps in the order they like, not the build's. Giving one back first
 * drops what the hand took of it, so that a tick undone leaves what the
 * log said; a step the log shows whole is then given back whole.
 */
export function tickStep(build: Poe2Build, index: number, taken: boolean, log: Log | null, fixes: Record<string, Fix>): void {
  const step = build.steps[index];
  if (step === undefined) return;
  const passives = passivesOf(step);
  if (taken) {
    for (const passive of passives) setTaken(fixes, passive.id, true, log);
    return;
  }
  for (const passive of passives) {
    if (fixes[passive.id]?.[0] === 1) delete fixes[passive.id];
  }
  if (passives.every((passive) => isTaken(passive.id, log, fixes))) {
    for (const passive of passives) setTaken(fixes, passive.id, false, log);
  }
}

/** The steps set by hand: those with a passive the hand ticked or unticked
 *  against what the log shows. */
export function corrected(build: Poe2Build, log: Log | null, fixes: Readonly<Record<string, Fix>>): number {
  const byHand = (passive: Poe2Passive): boolean => isTaken(passive.id, log, fixes) !== (log?.has(passive.id) ?? false);
  return build.steps.filter((step) => passivesOf(step).some(byHand)).length;
}

/** The tick key of each gem and of its supports: the game's ID, numbered
 *  when the build lists it twice. */
export function gemKeys(gems: readonly Poe2Gem[]): { gem: string; supports: string[] }[] {
  const numbered = (seen: Map<string, number>, id: string): string => {
    const rank = seen.get(id) ?? 0;
    seen.set(id, rank + 1);
    return rank === 0 ? id : `${id}~${rank}`;
  };
  const seen = new Map<string, number>();
  return gems.map((gem) => {
    const key = numbered(seen, gem.id);
    const within = new Map<string, number>();
    return { gem: key, supports: gem.supports.map((support) => `${key}/${numbered(within, support.id)}`) };
  });
}

/** What can be pinned: a step by its named passive (the small passives
 *  left have none), a skill by its tick key, a slot by its row. */
export type PinKind = "step" | "gem" | "gear";

/** The key of what is pinned: its kind, then its ID. */
export function pinKey(kind: PinKind, id: string): string {
  return `${kind}:${id}`;
}

/** The ID of each slot: its place among the build's, as its row says. */
function slotIds(slots: readonly Poe2Slot[]): string[] {
  return slots.map((slot, index) => `${slot.slot}.${index}`);
}

/** The pins after a click: added last, or taken out. Never more than `MAX_PINS`. */
export function setPin(pins: readonly string[], key: string, pinned: boolean): string[] {
  const rest = pins.filter((each) => each !== key);
  return pinned && rest.length < MAX_PINS ? [...rest, key] : rest;
}

/**
 * The pins that still name something of the build: the others go. A step
 * is known once the tree is ready; until then its pin stays. A step taken
 * or a skill complete keeps its pin: the game leaves them out, the overlay
 * still offers to unpin them.
 */
export function livePins(build: Poe2Build, pins: readonly string[]): string[] {
  const known = new Set([
    ...gemKeys(build.gems).map((each) => pinKey("gem", each.gem)),
    ...slotIds(build.slots).map((id) => pinKey("gear", id)),
    ...build.steps.flatMap((step) => (step.passive === null ? [] : [pinKey("step", step.passive.id)])),
  ]);
  return pins.filter((key) => known.has(key) || (build.tree !== "ready" && key.startsWith("step:")));
}

// What the view shows.

/** A pin of a row in the overlay; `key` "" for a row that has none. */
export interface PinView {
  key: string;
  cls: string;
  label: string;
  tip: string;
}

const NO_PIN: PinView = { key: "", cls: "", label: "", tip: "" };

/** The pin of a row, quiet until pinned; `name` says what it pins. */
function pinView(key: string, name: string, pinned: ReadonlySet<string>): PinView {
  const on = pinned.has(key);
  return { key, cls: on ? "pin on" : "pin", label: cut(`${on ? "Unpin" : "Pin"} ${name}`), tip: on ? TEXT.unpin : TEXT.pin };
}

/** A passive as the game draws it: its icon in its frame. */
export interface NodeView {
  id: string;
  cls: string;
  icon: string;
  iconCls: string;
  frame: string;
  /** The next one to take: ringed. */
  ring: boolean;
  name: string;
  /** Its side, in pixels. */
  size: number;
}

export interface StepRow {
  id: string;
  /** Its place in the build's steps. */
  index: number;
  cls: string;
  node: NodeView;
  name: string;
  tip: string;
  /** "3 pts" still to take, "" once done. */
  cost: string;
  done: boolean;
  pin: PinView;
}

export interface CurView {
  index: number;
  /** `cur`, or `cur compact` above the pins: no effects, no note. */
  cls: string;
  /** The name on the line of "Take now", compact in a frame wide enough. */
  inline: boolean;
  nameCls: string;
  name: string;
  /** "2 / 6 pts". */
  points: string;
  /** The effects of the named passive: two lines at most. */
  stats: { id: string; text: string; tip: string; cls: string }[];
  path: NodeView[];
  /** "+ 12" when the path is longer than what is drawn. */
  pathMore: string;
  note: Span[];
  noteCls: string;
  noteTip: string;
  /** How tall the block draws, in the game. */
  height: number;
}

export interface GemRow {
  id: string;
  /** `gem`, `support` or `note`. */
  kind: string;
  /** Its tick key. */
  key: string;
  cls: string;
  icon: string;
  name: string;
  tip: string;
  level: string;
  checked: boolean;
  note: Span[];
  /** A skill's pin; a support has none. */
  pin: PinView;
}

export interface FindRow {
  id: string;
  icon: string;
  name: string;
  cls: string;
  context: string;
}

export interface SlotRow {
  id: string;
  cls: string;
  label: string;
  base: Span[];
  tip: string;
  levels: string;
  /** Has more lines to open. */
  more: boolean;
  open: boolean;
  lines: { id: string; spans: Span[] }[];
  pin: PinView;
}

/** A line of a block pinned, in the game. */
export interface PinLine {
  id: string;
  spans: Span[];
}

/** A support of a skill pinned, in the game. */
export interface PinSupport {
  id: string;
  cls: string;
  icon: string;
  name: string;
  owned: boolean;
}

/** In the game, what the player pinned: an item with its advice, a skill
 *  with its supports, a passive with its effects. */
export interface PinBlock {
  id: string;
  /** `gear`, `skill` or `step`. */
  kind: string;
  cls: string;
  headCls: string;
  /** A skill's image. */
  icon: string;
  /** A step's passive, as the game draws it: one, or none. */
  node: NodeView[];
  name: Span[];
  tip: string;
  /** "Weapon · level 73", "level 41", "0 / 4 pts". */
  right: string;
  /** A skill's gem owned: ticked. */
  owned: boolean;
  linesCls: string;
  lines: PinLine[];
  supports: PinSupport[];
}

export interface BuildRow {
  id: string;
  cls: string;
  portrait: string;
  name: string;
  detail: string;
  /** The day the build's file was last written, "–" when it says nothing. */
  date: string;
  current: boolean;
}

export interface TabView {
  id: string;
  cls: string;
  label: string;
  count: string;
}

export interface Notice {
  id: string;
  cls: string;
  icon: string;
  text: string;
}

export interface Model {
  /** `wait` (one quiet line), `note` (a title and a sentence) or `build`. */
  screen: string;
  title: string;
  text: string;
  /** The note offers to open the builds folder. */
  button: boolean;
  /** A short message about the builds folder, "" for none. */
  message: string;
  messageCls: string;
  messageIcon: string;

  name: string;
  detail: string;
  portrait: string;
  /** "17 / 34", "" while the passives are not known. */
  progress: string;
  builds: BuildRow[];
  buildsNotes: string[];
  /** The list of builds fits a frame smaller than it, its last rows in sight. */
  menuCls: string;
  /** The site the page of the build on screen is on, whole: where a click
   *  on "Open build page" leads. "" for a build without a page. */
  pageSite: string;
  /** "Your copy: Dec 12": the day of the file on this PC, under the site. */
  pageCopy: string;
  pageLabel: string;
  tabs: TabView[];
  tab: string;
  notices: Notice[];

  /** "3 steps done", "" for none. */
  doneLabel: string;
  doneOpen: boolean;
  /** "+ 12 earlier steps": the ones the list cannot show. */
  doneRest: string;
  /** The steps done unfolded, in the build's order: the earlier ones, then
   *  the latest, which a small view keeps in sight (`DONE_IN_SIGHT`). */
  doneEarly: StepRow[];
  doneLate: StepRow[];
  /** The list has just unfolded: it holds with the step to take at the
   *  bottom of the view, as many steps done above it as the view shows. */
  doneHeld: boolean;
  /** The step to take: one, or none. A list, so that each step is its own block. */
  cur: CurView[];
  /** In place of the step to take: the tree is finished, loading or missing. */
  line: string;
  lineCls: string;
  lineIcon: string;
  next: StepRow[];
  nextMore: string;
  nextRest: string;
  hint: string;
  /** "3 steps corrected by hand": what a reset to the log would change, "" for none. */
  byHand: string;
  /** "3 steps reset to the game log": the reset that can still be undone, "" for none. */
  undo: string;

  gemsLabel: string;
  gemsOpen: boolean;
  gemsDone: GemRow[];
  gemRows: GemRow[];
  gemsMore: string;
  finds: FindRow[];
  /** In the game, what the player pinned, in the order pinned. */
  pins: PinBlock[];
  /** In the game, without a pin: where pins come from. */
  pinHint: string;

  slots: SlotRow[];
  /** The rows of the overlay have their column of levels or points, and the
   *  tabs their counts: a frame wide enough. */
  levelCols: boolean;
  /** A tab with nothing to list says so. */
  empty: string;
}

/** What the player opened and unfolded. */
export interface Ui {
  tab: string;
  doneOpen: boolean;
  /** The steps done have just unfolded: see `Model.doneHeld`. */
  doneHeld: boolean;
  gemsOpen: boolean;
  /** The slots opened, by row ID. */
  slots: string[];
  /** Steps and gems shown beyond the first page. */
  nextShown: number;
  gemsShown: number;
  message: string;
  /** The icon of a message that says something failed, "" for one that only tells. */
  warn: string;
}

/** Each list on its first page. */
function firstPages(): Pick<Ui, "nextShown" | "gemsShown"> {
  return { nextShown: STEP_PAGE, gemsShown: GEM_PAGE };
}

export function freshUi(): Ui {
  return { tab: "passives", doneOpen: false, doneHeld: false, gemsOpen: false, slots: [], ...firstPages(), message: "", warn: "" };
}

/** Of `length` rows, how many a list shows, how many its next page brings, and how many stay beyond `cap`. */
function pageOf(length: number, shown: number, next: number, cap = Infinity): { shown: number; more: number; rest: number } {
  const now = Math.min(length, shown, cap);
  const more = Math.min(length, next, cap) - now;
  return { shown: now, more, rest: more > 0 ? 0 : length - now };
}

export interface Inputs {
  /** `loading`, `denied`, `absent`, `unavailable`, `empty` or `build`. */
  status: string;
  build: Poe2Build | null;
  builds: Poe2Builds | null;
  /** Whether the passives are tracked: `features.passives`. */
  tracking: Poe2Features["passives"];
  log: Log | null;
  /** Passives the log holds beyond what it gives. */
  logMore: number;
  kept: Kept;
  /** Steps the last reset to the log changed, while it can be undone; 0 for none. */
  undone: number;
  ui: Ui;
  interactive: boolean;
  width: number;
  height: number;
  /** The PC's time and zone: a file's date is read as the player's day. */
  now: number;
  offsetMinutes: number;
  /** The site of the page the host would open for the build, "" for none. */
  pageSite: string;
}

const NOTES: Record<string, [title: string, text: string]> = {
  denied: [TEXT.deniedTitle, TEXT.deniedText],
  absent: [TEXT.absentTitle, TEXT.absentText],
  unavailable: [TEXT.unavailableTitle, TEXT.unavailableText],
  empty: [TEXT.emptyTitle, TEXT.emptyText],
};

function emptyModel(): Model {
  return {
    screen: "wait",
    title: "",
    text: TEXT.loading,
    button: false,
    message: "",
    messageCls: "notice",
    messageIcon: "info",
    name: "",
    detail: "",
    portrait: "",
    progress: "",
    builds: [],
    buildsNotes: [],
    menuCls: "menu",
    pageSite: "",
    pageCopy: "",
    pageLabel: "",
    tabs: [],
    tab: "",
    notices: [],
    doneLabel: "",
    doneOpen: false,
    doneRest: "",
    doneEarly: [],
    doneLate: [],
    doneHeld: false,
    cur: [],
    line: "",
    lineCls: "line",
    lineIcon: "",
    next: [],
    nextMore: "",
    nextRest: "",
    hint: "",
    byHand: "",
    undo: "",
    gemsLabel: "",
    gemsOpen: false,
    gemsDone: [],
    gemRows: [],
    gemsMore: "",
    finds: [],
    pins: [],
    pinHint: "",
    slots: [],
    levelCols: true,
    empty: "",
  };
}

/** Icon share of the frame, by kind: the game's own proportions. */
const ICON_CLASS: Record<Poe2Passive["kind"], string> = {
  small: "ni k64",
  attribute: "ni k64",
  notable: "ni k64",
  keystone: "ni k60",
  jewel: "ni k64",
  ascendancy_small: "ni k40",
  ascendancy_notable: "ni k46",
};

/** `look`: `done` is lit, `next` lit and ringed, `todo` dimmed, `plain`
 *  (a row of a list) the icon at full strength in the frame not taken. */
function nodeView(passive: Poe2Passive, look: string, size: number, id: string): NodeView {
  const { allocated, canAllocate, unallocated } = passive.frame;
  const frame = (look === "done" ? allocated : look === "next" ? canAllocate : unallocated) ?? unallocated ?? allocated ?? "";
  const icon = passive.icon ?? "";
  let cls = `node n${size}`;
  if (look === "todo") cls += " dim";
  if (passive.kind === "ascendancy_small") cls += " asc-small";
  if (passive.kind === "ascendancy_notable") cls += " asc-notable";
  // Nothing to draw yet: a quiet disc keeps the place, and no jump when the image comes.
  if (icon === "" && frame === "") cls += " bare";
  return { id, cls, icon, iconCls: ICON_CLASS[passive.kind], frame, ring: look === "next", name: cut(passive.name), size };
}

interface Progress {
  /** Each step: its passives taken, and its passives. */
  steps: { taken: number; total: number }[];
  /** The first step not finished, -1 when every step is. */
  current: number;
  taken: number;
  total: number;
}

export function progressOf(build: Poe2Build, log: Log | null, fixes: Readonly<Record<string, Fix>>): Progress {
  const progress: Progress = { steps: [], current: -1, taken: 0, total: 0 };
  build.steps.forEach((step, index) => {
    const passives = passivesOf(step);
    const taken = passives.filter((passive) => isTaken(passive.id, log, fixes)).length;
    progress.steps.push({ taken, total: passives.length });
    progress.taken += taken;
    progress.total += passives.length;
    if (progress.current < 0 && taken < passives.length) progress.current = index;
  });
  return progress;
}

/** The passive that names a step: its named one, or the first of the small ones left. */
function named(step: Poe2Step): { passive: Poe2Passive | undefined; name: string } {
  if (step.passive !== null) return { passive: step.passive, name: step.passive.name };
  return { passive: step.path[0], name: TEXT.rest };
}

function stepRow(step: Poe2Step, index: number, left: number, done: boolean, pinned: ReadonlySet<string>): StepRow | null {
  const { passive, name } = named(step);
  if (passive === undefined) return null;
  return {
    id: String(index),
    index,
    cls: done ? "step done" : "step",
    // The row names it already: its image says nothing more.
    node: { ...nodeView(passive, done ? "done" : "plain", 26, "n"), name: "" },
    name: cut(name, MAX_TEXT_BYTES),
    tip: cut(name),
    cost: done ? "" : count(left, "1 pt", "{n} pts"),
    done,
    // The small passives left have no passive of their own to pin.
    pin: step.passive === null ? NO_PIN : pinView(pinKey("step", step.passive.id), name, pinned),
  };
}

/** How tall the path draws in `width` pixels: its rows wrap as the view's do. */
export function pathHeight(nodes: readonly NodeView[], more: boolean, width: number): number {
  const sizes = nodes.map((node) => node.size + (node.ring ? RING : 0));
  if (more) sizes.push(PATH_MORE);
  let height = 0;
  let row = 0;
  let left = 0;
  for (const size of sizes) {
    if (row > 0 && size > left) {
      height += row + PATH_ROW_GAP;
      row = 0;
    }
    if (row === 0) left = width + PATH_GAP;
    left -= size + PATH_GAP;
    row = Math.max(row, size);
  }
  return height + row;
}

/**
 * The step to take. `room`, in the game, is the block's width and the
 * height left for it: what does not fit goes, the second line of effects
 * first, then the effects, then the note. The name and the path stay.
 */
function curView(
  step: Poe2Step,
  index: number,
  taken: (id: string) => boolean,
  room: { width: number; height: number } | null,
  compact = false,
): CurView {
  const passives = passivesOf(step);
  const got = passives.filter((passive) => taken(passive.id)).length;
  // Small passives first, the named one last. Passives that lead nowhere
  // have no order of their own: the taken ones come first.
  const path = step.passive !== null ? step.path : [...step.path.filter((passive) => taken(passive.id)), ...step.path.filter((passive) => !taken(passive.id))];
  const ahead = step.passive !== null ? passives.find((passive) => !taken(passive.id)) : path[got];
  // A path too long to draw keeps the part around the next passive to take.
  const next = ahead === undefined ? -1 : path.indexOf(ahead);
  const start = Math.max(0, Math.min((next < 0 ? path.length : next) - 2, path.length - MAX_PATH_NODES));
  const shown = path.slice(start, start + MAX_PATH_NODES);
  const hidden = path.length - shown.length;
  const look = (passive: Poe2Passive): string => (taken(passive.id) ? "done" : passive === ahead ? "next" : "todo");
  const nodes = shown.map((passive, place) => nodeView(passive, look(passive), 22, `p${place}`));
  if (step.passive !== null) nodes.push(nodeView(step.passive, look(step.passive), 34, "named"));
  // The first note of what is left to take.
  const noted = passives.find((passive) => !taken(passive.id) && linesOf(passive.note).length > 0);
  const note = oneLine(noted?.note ?? null);
  // The block names what is left to take: once the named passive is taken,
  // the small passive of its path still missing.
  const head = step.passive !== null && ahead !== undefined && taken(step.passive.id) ? ahead : step.passive;
  const effects = (head?.stats ?? []).filter((stat) => stat !== "");

  // Compact, above the pins: the name and the path only, the name on the
  // line of "Take now" where the frame is wide enough for both.
  const inline = compact && (room === null || room.width + BLOCK_INSET >= NARROW_WIDTH);
  let lines = compact ? 0 : Math.min(2, effects.length);
  let noteLines = !compact && note.length > 0 ? 2 : 0;
  let tight = false;
  // The path, then the effects and the note, a gap before each.
  const fixed = (inline ? INLINE_HEAD : BLOCK_HEAD) + pathHeight(nodes, hidden > 0, room?.width ?? Infinity);
  const height = (): number =>
    fixed + (lines > 0 ? BLOCK_GAP + STAT_LINE * (tight ? lines : 2) : 0) + (noteLines > 0 ? BLOCK_GAP + NOTE_LINE * noteLines : 0);
  if (room !== null && height() > room.height) {
    tight = true;
    lines = Math.min(lines, 1);
    noteLines = Math.min(noteLines, 1);
    if (height() > room.height) lines = 0;
    if (height() > room.height) noteLines = 0;
  }
  // With room, one effect may take both lines; two take one each.
  const wide = effects.length === 1 && !tight;
  return {
    index,
    cls: compact ? "cur compact" : "cur",
    inline,
    nameCls: inline ? "cur-nm in" : compact ? "cur-nm sm" : "cur-nm",
    name: cut(head?.name ?? TEXT.rest, MAX_TEXT_BYTES),
    points: `${got} / ${count(passives.length, "1 pt", "{n} pts")}`,
    stats: effects.slice(0, lines).map((text, line) => ({ id: String(line), text: cut(text, MAX_TEXT_BYTES), tip: cut(text), cls: wide ? "stat two" : "stat" })),
    path: nodes,
    pathMore: hidden > 0 ? `+ ${hidden}` : "",
    note: noteLines > 0 ? note : [],
    noteCls: noteLines === 1 ? "cur-note one" : "cur-note",
    noteTip: cut(plain(note)),
    height: height(),
  };
}

function gemName(gem: Poe2Gem | Poe2Support): string {
  return gem.name ?? gem.hint;
}

function gemRow(gem: Poe2Gem | Poe2Support, kind: string, key: string, checked: boolean, top: boolean, pinned: ReadonlySet<string>): GemRow {
  let cls = kind === "gem" ? "gem-hd" : "sup";
  if (top) cls += " top";
  if (checked) cls += " has";
  if (gem.name === null) cls += " unknown";
  const level = gem.levels !== null && gem.levels.min > 1 ? `from level ${gem.levels.min}` : "";
  return {
    id: key,
    kind,
    key,
    cls,
    icon: gem.icon ?? "",
    name: cut(gemName(gem), MAX_TEXT_BYTES),
    tip: gem.name === null ? TEXT.unknownGem : cut(gem.name),
    level: kind === "gem" ? level : "",
    checked,
    note: [],
    pin: kind === "gem" ? pinView(pinKey("gem", key), gemName(gem), pinned) : NO_PIN,
  };
}

interface Skill {
  gem: Poe2Gem;
  keys: { gem: string; supports: string[] };
  complete: boolean;
}

/** The skills by the level they come at, and whether each is complete:
 *  the gem and all its supports ticked. */
function skillsOf(build: Poe2Build, ticked: ReadonlySet<string>): Skill[] {
  const keys = gemKeys(build.gems);
  return build.gems
    .map((gem, index) => {
      const own = keys[index] ?? { gem: gem.id, supports: [] };
      return { gem, keys: own, complete: ticked.has(own.gem) && own.supports.every((key) => ticked.has(key)) };
    })
    .sort((a, b) => (a.gem.levels?.min ?? 1) - (b.gem.levels?.min ?? 1));
}

function skillRows(skill: Skill, ticked: ReadonlySet<string>, top: boolean, pinned: ReadonlySet<string>): GemRow[] {
  const rows = [gemRow(skill.gem, "gem", skill.keys.gem, ticked.has(skill.keys.gem), top, pinned)];
  skill.gem.supports.forEach((support, index) => {
    const key = skill.keys.supports[index] ?? support.id;
    rows.push(gemRow(support, "support", key, ticked.has(key), false, pinned));
  });
  const note = oneLine(skill.gem.note);
  if (note.length > 0) {
    const tip = cut(plain(note));
    rows.push({ id: `${skill.keys.gem}/note`, kind: "note", key: "", cls: "gem-note", icon: "", name: "", tip, level: "", checked: false, note, pin: NO_PIN });
  }
  return rows;
}

/** In the game: every gem still to find, one line each. The frame cuts
 *  what it cannot show; past `room` and one line more, the lines are not
 *  even given. `whole` when every gem is. */
function findsOf(skills: readonly Skill[], ticked: ReadonlySet<string>, room: number): { rows: FindRow[]; whole: boolean } {
  const lines: FindRow[] = [];
  // One more than the room holds: a step drawn shorter than told leaves the
  // frame filled to its edge, the last gem cut there.
  const most = room > 0 ? Math.ceil(room / FIND_ROW) + 1 : 0;
  let missing = 0;
  const add = (gem: Poe2Gem | Poe2Support, key: string, context: string): void => {
    if (ticked.has(key)) return;
    missing += 1;
    if (lines.length >= most) return;
    lines.push({ id: key, icon: gem.icon ?? "", name: cut(gemName(gem), MAX_TEXT_BYTES), cls: gem.name === null ? "find-nm unknown" : "find-nm", context });
  };
  for (const skill of skills) {
    if (skill.complete) continue;
    const level = skill.gem.levels?.min ?? 1;
    add(skill.gem, skill.keys.gem, level > 1 ? `level ${level}` : "");
    skill.gem.supports.forEach((support, index) => {
      add(support, skill.keys.supports[index] ?? support.id, cut(`for ${gemName(skill.gem)}`, MAX_TEXT_BYTES));
    });
  }
  return { rows: lines, whole: lines.length === missing };
}

/** A slot's first line and the rest: the unique the author names leads,
 *  else the first line of the note. */
function slotAdvice(slot: Poe2Slot): { base: Span[]; detail: Span[][] } {
  const lines = linesOf(slot.note);
  if (slot.unique !== null) return { base: [{ id: "0", text: cut(slot.unique, MAX_TEXT_BYTES), color: TINTS["unique"] ?? "", cls: "run" }], detail: lines };
  return { base: lines[0] ?? [], detail: lines.slice(1) };
}

function slotRows(build: Poe2Build, open: readonly string[], pinned: ReadonlySet<string>): SlotRow[] {
  const labels = slotLabels(build.slots);
  const ids = slotIds(build.slots);
  const rows = build.slots.map((slot, index) => {
    const { base, detail } = slotAdvice(slot);
    const id = ids[index] ?? "";
    const label = labels[index] ?? "";
    const row: SlotRow = {
      id,
      cls: index === 0 ? "slot top" : "slot",
      label,
      base,
      tip: cut(plain(base)),
      levels: levelsText(slot.levels),
      more: detail.length > 0,
      open: false,
      lines: [],
      pin: pinView(pinKey("gear", id), label, pinned),
    };
    return { row, detail };
  });
  // The rows opened last stay open, as far as the view can hold them.
  let room = MAX_OPEN_ADVICE;
  for (const id of [...open].reverse()) {
    const found = rows.find((each) => each.row.id === id);
    if (found === undefined || found.detail.length === 0) continue;
    const cost = found.detail.reduce((sum, spans) => sum + 1 + spans.length, 0);
    if (room < MAX_OPEN_ADVICE && cost > room) break;
    room -= cost;
    found.row.open = true;
    found.row.cls += " open";
    found.row.lines = found.detail.map((spans, line) => ({ id: String(line), spans }));
  }
  return rows.map((each) => each.row);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAY_MS = 86_400_000;
/** No build file is older than the game: an earlier date says nothing. */
const FIRST_FILE_MS = Date.UTC(2024, 0, 1);

/** The day a build's file was last written, as the PC's calendar reads it:
 *  "Dec 12", with the year when it is not this one. "" for a date that says
 *  nothing: none, before the game, or later than tomorrow. */
export function fileDate(ms: number, now: number, offsetMinutes: number): string {
  if (!(ms >= FIRST_FILE_MS && ms <= now + DAY_MS)) return "";
  const at = localTime(ms, offsetMinutes);
  const day = `${MONTHS[at.month - 1]} ${at.day}`;
  return at.year === localTime(now, offsetMinutes).year ? day : `${day}, ${at.year}`;
}

/** The class of a list that has `room` less than its `full` size: the
 *  size the style has just under, and never under `least`. */
function menuSize(name: string, room: number, full: number, least: number, step: number): string {
  return room >= full ? "" : ` ${name}${Math.max(least, Math.floor(room / step) * step)}`;
}

function buildRows(inputs: Inputs, build: Poe2Build): BuildRow[] {
  const list: readonly Poe2BuildSummary[] = inputs.builds?.list ?? [];
  const known = list.some((each) => each.id === build.id);
  return (known ? list : [build, ...list]).map((each) => ({
    id: each.id,
    cls: each.id === build.id ? "opt on" : "opt",
    portrait: each.ascendancy?.portrait ?? "",
    name: cut(each.name, MAX_TEXT_BYTES),
    detail: cut(each.ascendancy?.name ?? "", MAX_TEXT_BYTES),
    date: fileDate(each.updatedAt, inputs.now, inputs.offsetMinutes) || "–",
    current: each.id === build.id,
  }));
}

/** A run of plain text, for a name or an effect. */
function run(text: string): Span[] {
  return [{ id: "0", text: cut(text, MAX_TEXT_BYTES), color: "", cls: "run" }];
}

/**
 * In the game, the blocks pinned, in the order pinned. A step taken, the
 * step to take (its own block is above) and a skill complete are left out.
 * The frame cuts what it cannot show; what lies beyond `room` is not given.
 */
function pinBlocks(
  build: Poe2Build,
  pins: readonly string[],
  progress: Progress,
  skills: readonly Skill[],
  ticked: ReadonlySet<string>,
  room: number,
): PinBlock[] {
  const labels = slotLabels(build.slots);
  const ids = slotIds(build.slots);
  const blocks: PinBlock[] = [];
  let used = 0;
  for (const key of pins) {
    if (used >= room) break;
    // Lines of advice or effects, and supports, as far as the room goes.
    const most = (each: number): number => Math.max(0, Math.ceil((room - used - PIN_HEAD) / each));
    const lines = (all: readonly Span[][]): PinLine[] => all.slice(0, most(PIN_LINE)).map((spans, line) => ({ id: String(line), spans }));
    const empty = { id: key, cls: "pinned", icon: "", node: [], tip: "", right: "", owned: false, linesCls: "affs", lines: [], supports: [] };
    const at = key.indexOf(":");
    const [kind, id] = [key.slice(0, at), key.slice(at + 1)];
    let block: PinBlock | null = null;
    if (kind === "gear") {
      const index = ids.indexOf(id);
      const slot = build.slots[index];
      if (slot === undefined) continue;
      const { base, detail } = slotAdvice(slot);
      const label = labels[index] ?? "";
      // A slot without advice is named by its place.
      const name = base.length > 0 ? base : run(label);
      const right = [base.length > 0 ? label : "", levelsText(slot.levels)].filter((part) => part !== "").join(" · ");
      block = { ...empty, kind, headCls: "ph", name, tip: cut(plain(name)), right, lines: lines(detail) };
    } else if (kind === "step") {
      const index = build.steps.findIndex((step) => step.passive?.id === id);
      const passive = build.steps[index]?.passive;
      const state = progress.steps[index];
      if (passive == null || state === undefined || index === progress.current || state.taken === state.total) continue;
      const effects = passive.stats.filter((stat) => stat !== "").map(run);
      block = {
        ...empty,
        kind,
        headCls: "ph nd",
        node: [{ ...nodeView(passive, "plain", 26, "n"), name: "" }],
        name: run(passive.name),
        tip: cut(passive.name),
        right: `${state.taken} / ${count(state.total, "1 pt", "{n} pts")}`,
        linesCls: "affs ind",
        lines: lines(effects),
      };
    } else if (kind === "gem") {
      const skill = skills.find((each) => each.keys.gem === id);
      if (skill === undefined || skill.complete) continue;
      const { gem } = skill;
      const owned = ticked.has(skill.keys.gem);
      const level = gem.levels?.min ?? 1;
      const supports = gem.supports.slice(0, most(PIN_SUPPORT)).map((support, index) => {
        const sid = skill.keys.supports[index] ?? support.id;
        const has = ticked.has(sid);
        const cls = `psup${has ? " has" : ""}${support.name === null ? " unknown" : ""}`;
        return { id: sid, cls, icon: support.icon ?? "", name: cut(gemName(support), MAX_TEXT_BYTES), owned: has };
      });
      block = {
        ...empty,
        kind: "skill",
        headCls: `ph sk${owned ? " has" : ""}${gem.name === null ? " unknown" : ""}`,
        icon: gem.icon ?? "",
        name: run(gemName(gem)),
        tip: gem.name === null ? TEXT.unknownGem : cut(gem.name),
        right: level > 1 ? `level ${level}` : "",
        owned,
        supports,
      };
    }
    if (block === null) continue;
    used += PIN_HEAD + block.lines.length * PIN_LINE + block.supports.length * PIN_SUPPORT;
    blocks.push(block);
  }
  const first = blocks[0];
  if (first !== undefined) first.cls = "pinned top";
  return blocks;
}

/** Everything the view shows, from what is known. */
export function buildModel(inputs: Inputs): Model {
  const model = emptyModel();
  const { build, kept, log, ui, interactive } = inputs;
  model.message = ui.message;
  if (ui.warn !== "") [model.messageCls, model.messageIcon] = ["notice warn", ui.warn];
  if (inputs.status !== "build" || build === null) {
    const note = NOTES[inputs.status];
    if (note !== undefined) {
      model.screen = "note";
      [model.title, model.text] = note;
      model.button = inputs.status === "empty" && interactive;
    }
    return model;
  }

  model.screen = "build";
  model.name = cut(build.name, MAX_TEXT_BYTES);
  model.detail = cut([build.ascendancy?.name, build.author].filter((part) => part != null && part !== "").join(" · "), MAX_TEXT_BYTES);
  model.portrait = build.ascendancy?.portrait ?? "";

  const taken = (id: string): boolean => isTaken(id, log, kept.fixes);
  const progress = progressOf(build, log, kept.fixes);
  const ready = build.tree === "ready" && progress.total > 0;
  const ticked = new Set(kept.gems);
  const skills = skillsOf(build, ticked);
  const complete = skills.filter((skill) => skill.complete);
  model.progress = ready ? `${progress.taken} / ${progress.total}` : "";

  // In the game, what the player pinned comes under a compact step to take.
  const pins = interactive ? [] : pinBlocks(build, kept.pins, progress, skills, ticked, inputs.height);

  // The step to take, or why there is none.
  const free = inputs.height - GAME_CHROME;
  const room = interactive ? null : { width: inputs.width - BLOCK_INSET, height: free + BLOCK_SQUEEZE };
  const step = build.steps[progress.current];
  if (build.tree === "pending") model.line = TEXT.treePending;
  else if (build.tree === "unavailable") [model.line, model.lineIcon] = [TEXT.treeUnavailable, "wifi-off"];
  else if (!ready) model.line = TEXT.noPassives;
  else if (step === undefined) [model.line, model.lineCls, model.lineIcon] = [TEXT.allTaken, "line all", "check"];
  else model.cur = [curView(step, progress.current, taken, room, pins.length > 0)];

  if (!interactive) {
    // In the game: the pins; without any to show, every gem still to find.
    // Nothing is counted: the frame cuts what it cannot show, and the
    // player sizes it. Nothing to click either: no steps to come.
    model.pins = pins;
    if (pins.length === 0) {
      // Under the step, or the line in its place: a gap, then what is left of the frame.
      // A title never shows without its first gem: a small frame keeps the step alone.
      const left = free - (model.cur[0]?.height ?? LINE_HEIGHT) - PART_GAP;
      const finds = findsOf(skills, ticked, left >= FINDS_TITLE + FIND_ROW ? left - FINDS_TITLE : 0);
      model.finds = finds.rows;
      // The hint comes after every gem, and only whole: never a sliver of it at the frame's edge.
      const used = finds.rows.length === 0 ? 0 : FINDS_TITLE + finds.rows.length * FIND_ROW + FINDS_END;
      model.pinHint = kept.pins.length === 0 && finds.whole && left - used >= HINT_LINE ? TEXT.pinHint : "";
    }
    return model;
  }

  const pinned = new Set(kept.pins);
  model.levelCols = inputs.width >= NARROW_WIDTH;
  const rows = (wanted: boolean): StepRow[] =>
    build.steps.flatMap((each, index) => {
      const state = progress.steps[index];
      if (state === undefined || index === progress.current || (state.taken === state.total) !== wanted) return [];
      return stepRow(each, index, state.total - state.taken, wanted, pinned) ?? [];
    });

  model.builds = buildRows(inputs, build);
  model.menuCls = `menu${menuSize("w", inputs.width, MENU_WIDTH, 220, 20)}${menuSize("h", inputs.height - MENU_TOP, MENU_HEIGHT, 160, 20)}`;
  if (inputs.pageSite !== "") {
    const date = fileDate(build.updatedAt, inputs.now, inputs.offsetMinutes);
    model.pageSite = inputs.pageSite;
    model.pageCopy = date === "" ? "" : `Your copy: ${date}`;
    model.pageLabel = `Open build page on ${inputs.pageSite}`;
  }
  model.buildsNotes = [
    some(inputs.builds?.more ?? 0, "+ 1 more build", "+ {n} more builds"),
    some(inputs.builds?.unreadable ?? 0, "1 file could not be read", "{n} files could not be read"),
  ].filter((note) => note !== "");
  const tabs: [id: string, label: string, value: string][] = [
    ["passives", TEXT.passives, ready ? `${progress.taken}/${progress.total}` : ""],
    ["gems", TEXT.gems, skills.length > 0 ? `${complete.length}/${skills.length}` : ""],
    ["gear", TEXT.gear, ""],
  ];
  model.tab = tabs.some(([id]) => id === ui.tab) ? ui.tab : "passives";
  // A narrow frame leaves out the counts: every tab stays in reach.
  const counts = inputs.width >= NARROW_TABS;
  model.tabs = tabs.map(([id, label, value]) => ({ id, label, count: counts ? value : "", cls: id === model.tab ? "tab on" : "tab" }));
  if (build.truncated) model.notices.push({ id: "truncated", cls: "notice", icon: "info", text: TEXT.truncated });
  model.undo = some(inputs.undone, "1 step reset to the game log", "{n} steps reset to the game log");

  if (model.tab === "passives") {
    if (build.unknown > 0) {
      const text = count(build.unknown, "1 passive of this build is no longer in the game.", "{n} passives of this build are no longer in the game.");
      model.notices.unshift({ id: "unknown", cls: "notice warn", icon: "triangle-alert", text });
    }
    if (!ready) return model;
    const done = rows(true);
    const next = rows(false);
    model.doneLabel = some(done.length, "1 step done", "{n} steps done");
    model.doneOpen = ui.doneOpen && done.length > 0;
    if (model.doneOpen) {
      // Every step done, in the build's order, as far as the view can hold them.
      const listed = done.slice(-MAX_STEP_ROWS);
      model.doneEarly = listed.slice(0, -DONE_IN_SIGHT);
      model.doneLate = listed.slice(-DONE_IN_SIGHT);
      model.doneRest = some(done.length - listed.length, "+ 1 earlier step", "+ {n} earlier steps");
      model.doneHeld = ui.doneHeld;
    }
    const page = pageOf(next.length, ui.nextShown, ui.nextShown + STEP_PAGE, MAX_STEP_ROWS);
    model.next = next.slice(0, page.shown);
    model.nextMore = some(page.more, "Show 1 more step", "Show {n} more steps");
    model.nextRest = some(page.rest, "+ 1 more step", "+ {n} more steps");
    // The log as it is read now: the one kept through a gap ticks, and gives nothing back.
    const live = inputs.tracking === "available" ? log : null;
    model.hint = live === null ? TEXT.untracked : inputs.logMore > 0 ? TEXT.partlyTracked : TEXT.tracked;
    // A log read in part is completed by hand: the footer keeps saying so, and offers no reset there.
    const whole = live !== null && inputs.logMore === 0;
    model.byHand = whole ? some(corrected(build, live, kept.fixes), "1 step corrected by hand", "{n} steps corrected by hand") : "";
  } else if (model.tab === "gems") {
    if (skills.length === 0) model.empty = TEXT.noGems;
    model.gemsLabel = some(complete.length, "1 done", "{n} done");
    model.gemsOpen = ui.gemsOpen && complete.length > 0;
    if (model.gemsOpen) model.gemsDone = complete.flatMap((skill, index) => skillRows(skill, ticked, index === 0, pinned));
    const missing = skills.filter((skill) => !skill.complete);
    const page = pageOf(missing.length, ui.gemsShown, ui.gemsShown + GEM_PAGE);
    model.gemRows = missing.slice(0, page.shown).flatMap((skill, index) => skillRows(skill, ticked, index === 0, pinned));
    model.gemsMore = some(page.more, "Show 1 more gem", "Show {n} more gems");
    model.hint = skills.length > 0 ? TEXT.gemSource : "";
  } else {
    model.slots = slotRows(build, ui.slots, pinned);
    if (model.slots.length === 0) model.empty = TEXT.noGear;
  }
  return model;
}

// The widget itself: what it knows, and what the player does.

/** The last update. */
let events: Poe2Events | null = null;
/** `loading`, `denied` or `ended` (the subscription stopped), else as the updates say. */
let link = "loading";
/** The build on screen: kept through a gap, until another one is ready. */
let shown: Poe2Build | null = null;
/** The subscription `events` came from. Once it ended or gave way to
 *  another, the host no longer opens the page of the build on screen. */
let source: Subscription | null = null;
/** The log as last read: kept while it cannot be read. */
let log: Map<string, number> | null = null;
let logMore = 0;
/** The ticks of the build on screen, and whose they are. */
let kept = parseKept(null);
let keptId = "";
/** The build whose ticks are being read. */
let loading = "";
let index = parseIndex(null);
let ui = freshUi();
let subscription: Subscription | null = null;
let retry: Timer | null = null;
let messageTimer: Timer | null = null;
/** The corrections the last reset to the log dropped, while it can be
 *  undone: until the next tick, another build or the return to the game. */
let undo: { fixes: Record<string, Fix>; steps: number; at: number } | null = null;
/** Ends the hold of the steps done just unfolded. */
let hold: Timer | null = null;
/** The mode the view was last drawn in. */
let overlayOpen = interactive();

function status(): string {
  if (link === "denied") return "denied";
  if (events === null) return link === "ended" ? "unavailable" : "loading";
  const builds = events.features.builds;
  if (builds === "absent") return "absent";
  if (shown !== null) return "build";
  if (builds !== "available" || link === "ended") return "unavailable";
  return events.info.builds !== null && events.info.builds.list.length === 0 ? "empty" : "loading";
}

/** The page the host would open now: that of the build on screen, while
 *  the subscription still gives this build. `null` for none. */
function pageNow(): { build: string; site: string } | null {
  const given = subscription !== null && source === subscription ? events?.info.build : null;
  if (given == null || given.id !== shown?.id) return null;
  const site: unknown = given.pageSite;
  return typeof site === "string" && site !== "" ? { build: given.id, site } : null;
}

function inputsNow(): Inputs {
  return {
    status: status(),
    build: shown,
    builds: events?.info.builds ?? null,
    tracking: events?.features.passives ?? "unavailable",
    log,
    logMore,
    kept,
    undone: undo?.steps ?? 0,
    ui,
    interactive: interactive(),
    width: host.viewport.width,
    height: host.viewport.height,
    now: Date.now(),
    offsetMinutes: host.region.offsetMinutes,
    pageSite: pageNow()?.site ?? "",
  };
}

const state = initState({ model: buildModel(inputsNow()), menu: false });

function refresh(): void {
  if (!interactive()) state.menu = false;
  state.model = buildModel(inputsNow());
}

function saveIndex(): void {
  storage.set({ key: INDEX_KEY, value: index as unknown as JsonValue }).catch(() => {});
}

function codeOf(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" ? code : "";
}

/** Writes a build's ticks. Without room, the build used longest ago goes first. */
function write(id: string, value: JsonValue, again: boolean): void {
  storage.set({ key: BUILD_KEY + id, value }).catch((error: unknown) => {
    const oldest = index.builds.findLast((each) => each !== id);
    if (!again || codeOf(error) !== "quota_exceeded" || oldest === undefined) return;
    index.builds = index.builds.filter((each) => each !== oldest);
    saveIndex();
    storage
      .remove({ key: BUILD_KEY + oldest })
      .then(() => write(id, value, false))
      .catch(() => {});
  });
}

/** Writes the ticks of the build on screen; a build with none keeps nothing. */
function save(): void {
  if (keptId === "") return;
  const id = keptId;
  const builds = index.builds.filter((each) => each !== id);
  if (isEmpty(kept)) {
    storage.remove({ key: BUILD_KEY + id }).catch(() => {});
  } else {
    builds.unshift(id);
    write(id, JSON.parse(JSON.stringify(kept)) as JsonValue, true);
  }
  for (const old of builds.splice(MAX_KEPT_BUILDS)) storage.remove({ key: BUILD_KEY + old }).catch(() => {});
  if (builds.join() !== index.builds.join()) {
    index.builds = builds;
    saveIndex();
  }
}

/** The corrections the log overtook go, and what the build no longer has. */
function tidy(): void {
  if (shown === null || shown.id !== keptId) return;
  const ready = shown.tree === "ready";
  const ids = ready ? new Set(shown.steps.flatMap((step) => passivesOf(step).map((passive) => passive.id))) : null;
  let changed = settle(kept.fixes, log, ids);
  const keys = new Set(gemKeys(shown.gems).flatMap((each) => [each.gem, ...each.supports]));
  const gems = kept.gems.filter((key) => keys.has(key));
  if (gems.length !== kept.gems.length) {
    kept.gems = gems;
    changed = true;
  }
  const pins = livePins(shown, kept.pins);
  if (pins.length !== kept.pins.length) {
    kept.pins = pins;
    changed = true;
  }
  if (changed) save();
}

/** Shows `build` once its ticks are read; the one on screen stays meanwhile. */
function show(build: Poe2Build): void {
  if (build.id === keptId) {
    if (shown?.id !== build.id) ui = { ...freshUi(), tab: ui.tab, message: ui.message, warn: ui.warn };
    shown = build;
    tidy();
    return;
  }
  if (loading === build.id) return;
  const id = build.id;
  loading = id;
  storage
    .get({ key: BUILD_KEY + id })
    .catch(() => null)
    .then((value) => {
      if (loading !== id) return;
      loading = "";
      kept = parseKept(value);
      keptId = id;
      undo = null;
      const latest = events?.info.build;
      if (latest != null && latest.id === id) show(latest);
      refresh();
    });
}

function onEvents(value: Poe2Events): void {
  events = value;
  link = "live";
  const taken = value.info.taken;
  if (taken !== null) {
    log = new Map(taken.passives.map((passive) => [passive.id, passive.allocations]));
    logMore = taken.more;
  }
  const build = value.info.build;
  if (build !== null) show(build);
  else if (value.info.builds !== null && value.info.builds.list.length === 0) shown = null;
  refresh();
}

function subscribe(build: string): void {
  retry?.cancel();
  retry = null;
  const offered = pageNow() !== null;
  subscription?.cancel();
  const mine: Subscription = gameEvents.poe2.subscribe(build === "" ? {} : { build }, (update) => {
    // A subscription replaced meanwhile says nothing any more.
    if (subscription !== mine) return;
    if (update.ok) {
      source = mine;
      onEvents(update.value);
      return;
    }
    subscription = null;
    link = update.error.code === "permission_denied" ? "denied" : "ended";
    if (link === "ended") retry = timers.after(RETRY_MS, () => subscribe(build));
    refresh();
  });
  subscription = mine;
  // The page of the build on screen was the other subscription's to open.
  if (offered) refresh();
}

function say(message: string, warn = ""): void {
  messageTimer?.cancel();
  messageTimer = null;
  ui.message = message;
  ui.warn = warn;
  if (message !== "") messageTimer = timers.after(MESSAGE_MS, () => say(""));
  refresh();
}

/** The list unfolded opens on the step to take: the host starts it at its
 *  end, the steps to come held in one screen, and it is let go once drawn. */
function holdDone(): void {
  hold?.cancel();
  ui.doneHeld = ui.doneOpen;
  hold = ui.doneOpen ? timers.after(HOLD_MS, releaseDone) : null;
}

onHost(() => {
  // The host may send a mode again unchanged: only a real change counts.
  const open = interactive();
  if (open !== overlayOpen) {
    overlayOpen = open;
    // Back from the game, the view is drawn anew; a reset is not undone from there.
    undo = null;
    holdDone();
  }
  refresh();
});

onMenu((row) => {
  if (row === RESET_ROW) resetPassives();
});

// The build chosen last comes first; without one, the host's first build.
storage
  .get({ key: INDEX_KEY })
  .catch(() => null)
  .then((value) => {
    index = parseIndex(value);
    subscribe(index.chosen);
  });

// What the view calls.

export function interactive(): boolean {
  return host.mode === "interactive";
}

export function rootClass(): string {
  return interactive() ? "build live" : "build game";
}

export function has(value: string): boolean {
  return value !== "";
}

export function openMenu(): void {
  state.menu = !state.menu;
}

export function closeMenu(): void {
  state.menu = false;
}

/** The player picks a build: the host gives it at once, the one on screen stays until then. */
export function choose(id: string): void {
  state.menu = false;
  if (id === shown?.id && id === index.chosen) return;
  index.chosen = id;
  saveIndex();
  subscribe(id);
}

/** The click itself asks: the host opens the folder only for a gesture. */
export function openFolder(): void {
  state.menu = false;
  gameEvents.poe2.openBuildsFolder().then(
    () => say(""),
    (error: unknown) => (codeOf(error) === "busy" ? say(TEXT.folderBusy) : say(TEXT.folderUnavailable, "folder-x")),
  );
}

/** The click itself asks, as for the folder. The host opens the page of
 *  the build it gives, on the site shown: the widget never has its address. */
export function openPage(): void {
  state.menu = false;
  const page = pageNow();
  if (page === null) return;
  gameEvents.poe2.openBuildPage(page).then(
    () => say(""),
    (error: unknown) => {
      const code = codeOf(error);
      const still = pageNow();
      if (code === "busy") say(TEXT.pageBusy);
      // "unavailable" also answers for a build or a page that changed meanwhile:
      // the view follows on its own, and only a page still offered blames the browser.
      else if (code === "unavailable" && still?.build === page.build && still.site === page.site) say(TEXT.pageUnavailable, "globe-x");
    },
  );
}

/** A tab opens on its first page: one change of the view stays small. */
export function pickTab(id: string): void {
  if (id !== ui.tab) {
    ui = { ...ui, tab: id, ...firstPages() };
    holdDone();
  }
  refresh();
}

export function toggleDone(): void {
  ui.doneOpen = !ui.doneOpen;
  holdDone();
  refresh();
}

/** The steps done scroll freely: after the hold, or as soon as the player scrolls. */
export function releaseDone(): void {
  hold?.cancel();
  hold = null;
  if (!ui.doneHeld) return;
  ui.doneHeld = false;
  refresh();
}

export function toggleGemsDone(): void {
  ui.gemsOpen = !ui.gemsOpen;
  refresh();
}

export function moreNext(): void {
  ui.nextShown += STEP_PAGE;
  refresh();
}

export function moreGems(): void {
  ui.gemsShown += GEM_PAGE;
  refresh();
}

/** A step's box: `taken` is what the box now says. */
export function tick(step: number, taken: boolean): void {
  if (shown === null || shown.id !== keptId) return;
  undo = null;
  tickStep(shown, step, taken, log, kept.fixes);
  save();
  // The passives may match the log no more.
  if (ui.message === TEXT.inStep) say("");
  else refresh();
}

/**
 * Sets the passives of the build on screen back to what the game's log
 * shows: every correction by hand goes, the ticks as the unticks. The gems
 * stay, and the other builds. The game's state is asked again; what is on
 * screen stays meanwhile.
 */
export function resetPassives(): void {
  if (!interactive() || shown === null || shown.id !== keptId) return;
  // Without the log read now, a reset would drop the corrections for nothing.
  if (events?.features.passives !== "available" || log === null) {
    say(TEXT.noLog, "triangle-alert");
    return;
  }
  const steps = corrected(shown, log, kept.fixes);
  const fixes = kept.fixes;
  // The host says again where the log stands: nothing blinks, what is shown stays until it answers.
  subscribe(index.chosen);
  if (Object.keys(fixes).length > 0) {
    kept.fixes = {};
    save();
  }
  undo = steps > 0 ? { fixes, steps, at: Date.now() } : null;
  say(steps > 0 ? "" : TEXT.inStep);
}

/** Takes the last reset back: the corrections return as they were. */
export function undoReset(): void {
  if (undo === null || Date.now() - undo.at < UNDO_GUARD_MS) return;
  kept.fixes = undo.fixes;
  undo = null;
  save();
  // What the log overtook meanwhile goes again.
  tidy();
  refresh();
}

/** A gem's box. */
export function tickGem(key: string, owned: boolean): void {
  if (shown === null || shown.id !== keptId || key === "") return;
  const gems = kept.gems.filter((each) => each !== key);
  if (owned) gems.push(key);
  kept.gems = gems;
  save();
  refresh();
}

/** A pin's click: pinned last, or unpinned. The game shows the pins in the order pinned. */
export function togglePin(key: string): void {
  if (shown === null || shown.id !== keptId || key === "") return;
  kept.pins = setPin(kept.pins, key, !kept.pins.includes(key));
  save();
  refresh();
}

export function toggleSlot(id: string): void {
  ui.slots = ui.slots.includes(id) ? ui.slots.filter((each) => each !== id) : [...ui.slots, id];
  refresh();
}

// A band above the cards of Warframe's relic reward screen: over each card,
// the item it shows, yours marked, or why it is not known yet. PlayerVox
// OverCrow draws it only while the screen is open, in a frame as wide as
// the row of cards. It follows one feature, `warframe.relicRewards`, and
// needs nothing else: no network, no storage.
import { gameEvents, initState, t, type WarframeRelicCard } from "@overcrow/sdk";

/** What the band shows over one card. */
interface Cell {
  key: string;
  text: string;
  mine: boolean;
  known: boolean;
}

declare module "@overcrow/sdk" {
  interface WidgetState {
    cells: Cell[];
  }
}

const state = initState({ cells: [] as Cell[] });

gameEvents.warframe.subscribe((update) => {
  if (!update.ok) return; // not declared or not granted
  const screen = update.value.info.relicRewards;
  state.cells = screen?.state === "open" ? screen.cards.map(cell) : [];
});

/**
 * One card: the item's name, from the game's data in the game's language;
 * or "Reading…" while PlayerVox OverCrow reads it, and "Not readable" for a
 * card it could not read, which can stay so until the screen closes.
 */
export function cell(card: WarframeRelicCard, index: number): Cell {
  if (card.item !== null) {
    return { key: `${index}`, text: card.item.name, mine: card.mine, known: true };
  }
  const text = t(card.status === "reading" ? "reading" : "unreadable");
  return { key: `${index}`, text, mine: false, known: false };
}

export function cellClass(cell: Cell): string {
  if (cell.mine) return "cell mine";
  return cell.known ? "cell" : "cell muted";
}

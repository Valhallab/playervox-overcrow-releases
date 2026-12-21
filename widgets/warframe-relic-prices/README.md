# Relic prices

`com.playervox.overcrow.warframe.relic-prices` — a thin band above the
cards of Warframe's relic reward screen: what each item sells for on
[warframe.market](https://warframe.market), its ducats, and the best offer.
A PlayerVox widget of the catalog, not a built-in: written against the
public `@overcrow/sdk` and its
[Warframe game events](../../docs/content/en/warframe.md#relic-reward-screen-warframerelicrewards),
and packaged with `overcrow-widget` like any creator's widget. MIT.

Warframe and related names remain trademarks of their respective owners
([trademarks](../../TRADEMARKS.md)); this widget is not affiliated with
Digital Extremes or with warframe.market. The platinum and ducat coins are
the game's, © Digital Extremes, loaded from the official Warframe wiki when
the widget starts: they are not in the package.

## When it shows

The widget is drawn on demand (`onDemand` in the manifest): only while the
relic reward screen is open, just above the row of cards and as wide as it.
Each cell of the band is as wide as a card (`row.cardWidth`), with the
cards' gap between cells (`row.gap`): the widget never measures the screen
itself. It draws its own background; it takes no input.

## What it shows

| State | Shows |
| --- | --- |
| Price | The platinum coin and the price on the left, the ducat coin and the ducats on the right |
| Waiting | The ducats at once when they are known, or nothing in their place. A bar breathes in place of a price only once it is 0.15 s late: never an older price |
| Landing | Each price shows as soon as it comes. With the last one (or 4 s after the screen opened), every gauge runs once under its cell, the best offer takes the user's accent (the text colour under Steel, whose grey is the old prices') and a larger size, and the most ducats stand out |
| Best offer | Named with two cards or more and nothing missing: every card priced, or not sold on the market. Equal best prices are all named. With one card, no gauge and no best offer |
| Ducats | The most stand out, unless all are equal |
| "Not tradable" | The market does not sell the item (Forma Blueprint): no ducats, and it does not keep the best offer from being named |
| "No price" | Nobody sells it right now; its ducats still show. No best offer |
| "Unreadable" | PlayerVox OverCrow could not read the card. No best offer |
| Market out of reach | The last price kept, in grey with its age ("3 h"), no best offer. Without one, "No price" |

Item names are the game's, in the game's language: each cell carries its
item's name for screen readers. The interface is in English and French;
numbers use the user's number format.

## Permissions

| Permission | Why |
| --- | --- |
| `gameEvents` | `warframe.relicRewards`: the cards of the screen and the width of their row |
| `network` | Three `GET` routes of `https://api.warframe.market`, each with its response bound: `/v2/orders/item/{slug}/top` (64 KiB), `/v2/item/{slug}` (16 KiB), both with the slug checked as a `slug` parameter of at most 96 bytes, and `/v2/items` (3 MiB; the catalog is 1.7 MB). Two images of `https://wiki.warframe.com`: `/images/PlatinumLarge.png` (128 KiB; the file is 94 KB) and `/images/OrokinDucats.png` (64 KiB; 33 KB) |
| `storage` | For each item seen, by the game's key: its market name, its ducats, its last price and when (`items`: 200 at most, under 64 KB, the items the market does not sell first, then the latest) |

## How it works

- **Finding the item.** A card gives the item's ID (`paris_prime_grip`, its
  English name) and the game's key (`uniqueName`). The market's name of an
  item is most often that ID: the widget asks its price under it, then
  checks with `/v2/item/{slug}` that the market's item has the same game
  key (`gameRef`). When the ID is not the market's name (Cobra & Crane
  Prime Blade) or names another item, the widget looks the game's key up
  in `/v2/items`, read as text, only that item parsed. An item the catalog
  does not have is not sold on the market. The link and the ducats are kept
  and checked again after 30 days.
- **Prices.** Live for each screen, never from a file of average prices:
  the median of the five cheapest sellers in game or online
  (`/v2/orders/item/{slug}/top`), for one item.
- **Pace.** warframe.market asks for three requests a second at most: three
  start at once, the fourth 1.1 s after the first. Prices go first, then
  ducats, then the catalog. The widget keeps within the four requests and
  the 4 MiB of answers a widget may have in flight.
- **Coins.** The two images are loaded once, at start. Until they are,
  "pl" and "ducats" stand in their place.

## Tests

`npm test` runs the logic's tests on `@overcrow/sdk/testing`: one per rule
of the band (equal prices, one card, "Not tradable", "No price",
"Unreadable", the market out of reach, the bar's delay) and the requests
(the pace, the bounds, the item found by its game key, the catalog that
cannot be read).

`overcrow-widget test` renders the scenarios of `tests/`: before 0.15 s,
loading, a partial screen, the complete one (French, accents, the light
theme, 150 %), each state above, three, two and one cards, four-digit
prices. Their coins are invented images of the real ones' size; only the
`preview` scenario shows the game's own (see
[tests/preview](tests/preview/README.md)).

# Images of the catalog preview

The catalog preview shows the band above two reward cards, as a player sees
it. These images are Warframe's, © Digital Extremes; the MIT license of
this widget does not cover them. PlayerVox is not affiliated with Digital
Extremes.

- `card-1.png`, `card-2.png`: the two cards, 357 pixels wide (a card of the
  reference row, 238 points, at 150 %). Each holds the item's image from
  Digital Extremes' public export (content.warframe.com), the image
  PlayerVox OverCrow gives for a reward, and the item's English name. The
  card itself is plain, not the game's frame.
- The `preview` scenario's two coin images, platinum and ducats, are the
  ones the widget loads from the official Warframe wiki.

Only the `preview` scenario and `scripts/compose-previews.mjs` use them: the
other scenarios draw invented coins of the same size. None of them is in
the widget's package, except within the composed `assets/preview.png`, the
catalog's preview. No player's screen is shown.

The prices and ducats in the `preview` scenario come from warframe.market,
read on 2026-12-16 at 23:56 UTC: the site's best offers as it gave them,
under invented names and identifiers. The band shows the
price the widget works out from them. Prices on the market change every
day.

# Reference widgets

The built-in widgets of PlayerVox OverCrow are ordinary widgets written with
the public SDK, packaged by `overcrow-widget` and published in the signed
catalog like yours. Their sources live in
[`widgets/`](../../../widgets/) of the public repository, under the MIT
license: read them, copy them, and use them as a starting point.

<!-- generated:widgets -->
| Widget | Description | ID | Permissions | Source |
| --- | --- | --- | --- | --- |
| **Clock** | Shows the local time of day and, optionally, the date, in a 24-hour format. | `com.playervox.overcrow.clock` | none | [widgets/clock/](../../../widgets/clock/) |
| **FPS** | Shows the game’s presented frame rate, when the host has a frame rate source. | `com.playervox.overcrow.fps` | `fps.read` | [widgets/fps/](../../../widgets/fps/) |
| **Media** | The track your music player is playing, with its cover, and previous, play/pause and next buttons in Interactive mode. | `com.playervox.overcrow.media` | `media.read`, `media.control` | [widgets/media/](../../../widgets/media/) |
| **Notes** | Your notes and checklists over the game: up to eight notes, each with free text and a checklist, the same for every game. Read them in Passive mode; in Interactive mode choose, create, delete and edit them in the widget, and tick entries off. They stay on this computer. | `com.playervox.overcrow.notes` | `notes.read`, `notes.write` | [widgets/notes/](../../../widgets/notes/) |
| **Performance** | Game CPU and memory, plus the temperatures this computer exposes. | `com.playervox.overcrow.performance` | `telemetry.read`, `fps.read` | [widgets/performance/](../../../widgets/performance/) |
| **Session journal** | The finished play sessions of your game, newest first: date, start time and duration, five per page. Recorded on your device without an account, merged with your PlayerVox journal when you sync. Delete a session after confirmation. | `com.playervox.overcrow.playervox.journal` | `journal.read`, `journal.delete` | [widgets/playervox-journal/](../../../widgets/playervox-journal/) |
| **My rating** | Your own PlayerVox rating of the Steam game you play: its grade and score, and in Interactive mode three criteria and an optional review to publish or update. Needs your PlayerVox account. | `com.playervox.overcrow.playervox.rating` | `playervox.rating.read`, `playervox.rating.write` | [widgets/playervox-rating/](../../../widgets/playervox-rating/) |
| **Player reviews** | What PlayerVox players think of the game you play: three reviews per page with each player's grade and score, in your language when a translation exists. Limit them to the players you follow from the widget's menu. Needs your PlayerVox account. | `com.playervox.overcrow.playervox.reviews` | `playervox.reviews.read` | [widgets/playervox-reviews/](../../../widgets/playervox-reviews/) |
| **PlayerVox score** | The PlayerVox community grade of your Steam game, with its score, rating count and three criteria. No account needed; the badge is always shown. | `com.playervox.overcrow.playervox.score` | `playervox.score.read` | [widgets/playervox-score/](../../../widgets/playervox-score/) |
| **Build** | Follow your Path of Exile 2 build step by step: the passive to take now with its path, the gems to find and the author’s item advice. Pin what you want to see in game. Passives tick themselves from the game’s log; correct any step by hand. Standalone client (not Steam): add the game yourself in Games, “Add a game”. Gem names and images: RePoE, from the game’s files. Images © Grinding Gear Games. PlayerVox is not affiliated with Grinding Gear Games. | `com.playervox.overcrow.poe2.build` | `gameEvents`, `storage` | [widgets/poe2-build/](../../../widgets/poe2-build/) |
| **Session** | Shows how long the current game session has lasted. | `com.playervox.overcrow.session` | `session.read` | [widgets/session/](../../../widgets/session/) |
| **Steam achievements** | Your Steam achievements for the game you play: progress, latest unlocked and the next ones to get, with their rarity. Choose what to show, track up to three achievements. Updated every minute. Needs Steam connected in PlayerVox OverCrow, your profile link and public game details. Your Steam key can also manage item trades: this widget only reads, and the key goes only to api.steampowered.com. Revoke it at steamcommunity.com/dev/apikey. PlayerVox is not affiliated with Valve Corporation. | `com.playervox.overcrow.steam.achievements` | `game.read`, `accounts`, `network`, `links`, `storage` | [widgets/steam-achievements/](../../../widgets/steam-achievements/) |
| **Manual stopwatch** | A stopwatch to the hundredth of a second, started, paused and reset with its buttons or the host’s shortcuts. | `com.playervox.overcrow.stopwatch` | `stopwatch.read`, `stopwatch.control` | [widgets/stopwatch/](../../../widgets/stopwatch/) |
| **Twitch chat** | Read and send messages in a public Twitch chat you choose: your favorite channels, the scrolling history with emotes and replies in Interactive mode, the last messages fading out in Passive mode. Needs your Twitch account. | `com.playervox.overcrow.twitch.chat` | `twitch.chat.read`, `twitch.chat.compose` | [widgets/twitch-chat/](../../../widgets/twitch-chat/) |
| **Live goals** | Your Twitch goal, your followers and the Hype Train, over your game. For streamers: your channel's current goal and its progress, your follower count and the latest one, and the Hype Train while it runs. Choose what to show. Updated live, or every 20 seconds while Twitch's live events are off. Needs Twitch connected in PlayerVox OverCrow. Works with Twitch, read only. PlayerVox is not affiliated with Twitch. | `com.playervox.overcrow.twitch.goals` | `accounts`, `network` | [widgets/twitch-goals/](../../../widgets/twitch-goals/) |
| **Checklist** | What is left to do in Warframe today and this week, and when it resets: Sortie, Archon Hunt, Netracells, the Circuit and Nightwave, plus Baro Ki’Teer’s next visit. Ticks itself while you play; a click ticks or corrects any box. PlayerVox is not affiliated with Digital Extremes. | `com.playervox.overcrow.warframe.dailies` | `gameEvents`, `storage` | [widgets/warframe-dailies/](../../../widgets/warframe-dailies/) |
| **Eidolon hunt** | Times each Eidolon capture on the Plains against your best, and shows the night left at Cetus. Keeps your best and your last hunts on this computer. PlayerVox is not affiliated with Digital Extremes. | `com.playervox.overcrow.warframe.eidolon-hunt` | `gameEvents`, `storage` | [widgets/warframe-eidolon-hunt/](../../../widgets/warframe-eidolon-hunt/) |
| **Warframe Market** | Searches public PC items from a cached catalog, shows an item’s online sellers and buyers in two tabs, and copies a trade whisper when you click. | `com.playervox.overcrow.warframe.market` | `network`, `storage`, `clipboardWrite` | [widgets/warframe-market/](../../../widgets/warframe-market/) |
| **Mission briefing** | While a Warframe mission loads: the enemy faction and its level, the damage to use and the one to avoid, and what changes the mission (Steel Path, Void Fissure, Sortie condition). PlayerVox is not affiliated with Digital Extremes. | `com.playervox.overcrow.warframe.mission-briefing` | `gameEvents` | [widgets/warframe-mission-briefing/](../../../widgets/warframe-mission-briefing/) |
| **Mission rewards** | What your Warframe mission can give, and when: the next rotation's countdown, its loot rarest first, your Void Fissure relic and the Circuit's tiers, then a short recap. Rates: Digital Extremes, no guarantees. PlayerVox is not affiliated with Digital Extremes. | `com.playervox.overcrow.warframe.mission-rewards` | `gameEvents`, `storage` | [widgets/warframe-mission-rewards/](../../../widgets/warframe-mission-rewards/) |
| **Relic prices** | Above the cards of Warframe's relic reward screen: what each item sells for on warframe.market, its ducats, and the best offer. Live prices from warframe.market: the middle of the five cheapest sellers in game or online. Coin images from the official Warframe wiki, © Digital Extremes. PlayerVox is not affiliated with Digital Extremes or warframe.market. | `com.playervox.overcrow.warframe.relic-prices` | `network`, `storage`, `gameEvents` | [widgets/warframe-relic-prices/](../../../widgets/warframe-relic-prices/) |
<!-- /generated:widgets -->

## What a widget directory holds

- the package sources: `manifest.json`, `view.ocml`, `style.ocss`,
  `logic.ts`, `locales/`, `LICENSE`;
- `listing.json`, its marketplace text;
- `assets/preview.png`, its marketplace preview: the image of its `preview`
  scenario, framed and staged by `node scripts/compose-previews.mjs`;
- `tests/`: unit tests of the logic, and scenarios with reference images in
  both themes, both languages and two scales, played by
  `overcrow-widget test` in PlayerVox OverCrow's headless runtime;
- `README.md`: what it shows, its menu, its permissions, how it works and
  what it costs.

## What each one shows

| To see how to… | Read |
| --- | --- |
| tick at each minute or second of local time, follow a menu option | Clock |
| subscribe to a service and show a missing value | FPS, Session |
| lay out a list of values in a grid, hide a menu row the machine cannot serve | Performance |
| show an image handed by OverCrow, retry a subscription that ended | Media |
| command a service on a user action, let OverCrow advance a duration | Manual stopwatch |
| edit text through a form bound to a write intent, keep drafts | Notes, My rating |
| draw on a canvas | PlayerVox score, My rating |
| page through a service and react to a revision | Player reviews, Session journal |
| keep a long scrolling list at its end, send a message | Twitch chat |
| call an HTTP API, cache it in storage, copy to the clipboard | Warframe Market |
| use a connected service (Steam): no key in the widget, a large answer read in slices, images on a CDN with fallbacks | Steam achievements |
| use a connected OAuth service (Twitch): scopes in the manifest, routes read only when shown, a local countdown | Live goals |
| follow a game's events, time from their exact moments, keep records in storage | Eidolon hunt |

Warframe Market is not a built-in: a PlayerVox widget of the catalog,
installed on request, it shows network routes with a declared response
bound, storage for a cached catalog and a clipboard copy on a click.

## Work on one

From a checkout of the repository, link the SDK of that revision into the
widgets, then check one, package it and run its unit tests:

```sh
node scripts/prepare-widgets.mjs
overcrow-widget check widgets/clock
overcrow-widget package widgets/clock
node --test widgets/clock/tests/logic.test.mjs
```

`prepare-widgets.mjs` needs the SDK built first (`npm ci` then
`npm run build` in `sdk/`). The four templates of `overcrow-widget init`
are in [`templates/`](../../../templates/), and complete examples
written for these pages in
[`docs/content/examples/`](../examples/): `weather` calls an HTTP API,
`countdown` uses a timer, a canvas, a context menu and storage, `run-log`
reads a service with the player's key, `quest-log` with an OAuth sign-in,
and `steam-stats` reads Steam, an integrated service.

# Changelog of `@overcrow/sdk`

The SDK follows [semantic versioning](https://semver.org/): within 1.x, no
export is removed or changed incompatibly, and a widget written against
1.x keeps building with a later 1.x. Each widget package bundles the SDK
version it was built with, so a new SDK never changes a published widget.
An incompatible change would be 2.0.0. Every 1.x release needs the VM's
runtime surface 0.1, which OverCrow keeps for widget API v1.

## 1.8.0

Not released yet. Ships with the release of PlayerVox OverCrow that reads
Warframe's relic reward screen:

- The `warframe.relicRewards` feature of `permissions.gameEvents`:
  `gameEvents.warframe.subscribe` gives `info.relicRewards`, the latest
  relic reward screen of the session (`WarframeRelicRewards`), and
  `features.relicRewards`, `unavailable` when the capture is impossible on
  this system. Each card is `read`, `reading` or `unreadable`; a read card
  has its item, our ID, the game's key (`uniqueName`) and the game's own
  name, never the text read on the screen.
- The `WarframeRelicRewards`, `WarframeRelicCard`, `WarframeRelicCardItem`
  and `WarframeRelicRow` types; their bounds (`MAX_WARFRAME_RELIC_CARDS`,
  `MIN_WARFRAME_RELIC_CARD_WIDTH`…) are in the schema reference.
- A widget drawn on demand (`onDemand` in its manifest) learns the width of
  the cards it is drawn beside from `row`: its logical pixel is the game's
  interface unit.

## 1.7.0

Ships with PlayerVox OverCrow 0.14.0-beta.1, the first release that reads
Path of Exile 2's builds and the passives taken:

- `gameEvents.poe2.subscribe({ build? })`: the builds of the game's builds
  folder, the one `build` names ready to show step by step (each named
  passive with the small passives on the way to it, the game's images and
  frames, the gems with their names and images from the game's files
  (RePoE's export), the item slots, the author's notes as styled
  segments), and the passives taken
  from the game's log. The `Poe2Events` type and the shapes it uses.
- `gameEvents.poe2.openBuildsFolder()`: on a click, PlayerVox OverCrow
  opens the game's builds folder; the widget never learns where it is.
- `gameEvents.poe2.openBuildPage({ build, site })`: on a click,
  PlayerVox OverCrow opens the web page a build's file names in the
  user's browser. The build shown has `pageSite`, the site of that page to
  show where the user clicks, or `null`; the widget never learns the
  page's address.
- The `poe2.builds` and `poe2.passives` features of
  `permissions.gameEvents`, and the bounds `MAX_POE2_*`.

## 1.6.0

Ships with PlayerVox OverCrow 0.13.0-beta.1, the first release that gives
widgets a colour for each role of the user's accent:

- `userAccentRoles()`: the colour of each role of the user's accent in the
  active theme, for a widget whose manifest declares
  `"accent": "user-roles"`: `fill` and the `onFill` text drawn on it,
  `hover`, `soft`, `text`, `textHover` and `outline`, the values of the
  `--color-user-accent`, `--color-on-user-accent`,
  `--color-user-accent-hover`, `--color-user-accent-soft`,
  `--color-user-accent-text`, `--color-user-accent-text-hover` and
  `--color-user-accent-outline` tokens. Lime, the default, is the brand
  accent family. The `UserAccentRoles` type.
- `userAccentColors()` does not change: it gives the fill and its text
  under the reduced form, `"accent": "user"`.
- `DrawCommand` colours take the five new tokens.

## 1.5.0

Ships with PlayerVox OverCrow 0.11.0-beta.1, the first release that sends
the user's accent colour to widgets:

- `host.userAccent`: the accent colour the user chose in PlayerVox
  OverCrow (`lime`, `amber`, `red`, `pink`, `purple`, `blue`, `cyan`,
  `emerald` or `steel`), for a widget whose manifest declares
  `"accent": "user"`. It is `lime` otherwise, and with an older PlayerVox
  OverCrow. `onHost` listeners get `userAccent` when it changes. The
  `UserAccent` type.
- `userAccentColors()`: its `fill` and the `onFill` colour of text drawn
  on it, in the active theme, the values of the `--color-user-accent` and
  `--color-on-user-accent` tokens. The `UserAccentColors` type.

## 1.4.0

Ships with PlayerVox OverCrow 0.10.0-beta.1, the first release that brings
game events, Warframe first:

- `gameEvents.warframe.subscribe(listener)`, for a widget whose
  `permissions.gameEvents` lists Warframe features (`warframe.location`,
  `warframe.mission`, `warframe.progress`, `warframe.squad`,
  `warframe.eidolons`, `warframe.world`, `warframe.rewards`): whether
  Warframe is played, the
  status of each feature, its state ready to show (the game's names in
  the game's language beside stable IDs, times in Unix milliseconds,
  durations in seconds) and the latest events, each typed by its `type`.
  The `WarframeEvents`, `WarframeEvent`, `WarframeGlossary`,
  `WarframeEarned` and related types: the game's language and a glossary
  of its words, the rotations a mission earned and the round of the
  next one, a Survival's clock, the current Defense wave's enemies, the
  credits of a mission's end, and whose tables its rewards are. The
  game's images, downloaded by PlayerVox OverCrow on the player's
  computer: each reward's `icon` (`asset:` handle, from Digital Extremes'
  public export), `iconPending` and `category`, and the damage types'
  symbols of the official wiki in `glossary.icons.damage`
  (`WarframeGlossaryIcons`). A Void Fissure mission's equipped relic, its
  refinement, its six items with the chances of that refinement and what
  the player's own relic gave (`WarframeRelic`, `WarframeRelicItem`); a
  mission type known only at loading (`typeAtLoading`); an open world
  entered by its hub's gate as a mission, and `mission_left` when the
  player leaves it; the Circuit's round table (`source` `circuit`, `kind`
  `round`) and the week's picks; the Archon Hunt's shard; Nightwave's
  active challenges, with those the game showed progressing or complete;
  and the glossary's relic refinements.
- `gameEvents.subscribe` and the `GameEvent` type are removed, and
  `gameEvents` no longer takes `overcrow.game.<name>.v1` names. No release
  of PlayerVox OverCrow ever sent such an event, so no widget could rely on
  them: this is the one exception to the rule above.

## 1.3.0

Ships with PlayerVox OverCrow 0.9.0-beta.1, the first release that opens
links for widgets:

- `links.open({ url })` (`links`): opens a page of a site the manifest
  declares in `permissions.links`, in the user's browser, during a user
  action. PlayerVox OverCrow shows the address and asks the user the first
  time for each site.
- `http.fetch` answers give `headers`: the response headers a widget may
  read (`retry-after`, the rate limit fields, `date`, `etag`,
  `last-modified`, `cache-control`, `expires`, `age`), by lowercase name.
  It is empty with an older PlayerVox OverCrow. The `HttpHeaders` type.
- The service error `review_removed_by_moderation`: PlayerVox's moderation
  removed the review a rating form publishes.
- `steam.events.subscribe` (`steam.events`): the local Steam events of the
  account the widget follows, of the types the manifest lists in `events`
  beside the Steam service. `stats.saved` tells that the Steam client of
  the player's computer saved that account's stats of a game, as at each
  achievement unlocked: `{ appid }` and the time. The `SteamEvent` and
  `SteamEvents` types.
- `game.subscribe` (`game.read`): the active game, `{ steamAppId, name }`,
  or `null` without one. `steamAppId` is `null` for a game outside the
  Steam store. The game is not sensitive: a widget with the network or an
  account may declare it. The `Game` type.
- `playervox.score.read` is no longer sensitive, so it leaves the
  `SensitiveCapability` type.
- `steam.achievements.local` (`steam.achievements`): the achievements of a
  game the Steam client of the player's computer saved as unlocked for the
  account the widget follows, at once and whatever the game details'
  privacy: `{ appid, total, achievements: [{ name, unlockedAt }] }`, when
  the manifest lists `local: ["achievements"]` beside the Steam service.
  The `SteamLocalAchievement` and `SteamLocalAchievements` types.

## 1.2.0

Ships with PlayerVox OverCrow 0.8.1-beta.1, the first
release that delivers live Twitch events to widgets:

- `twitch.events.subscribe` (`twitch.events`): the live events of the
  player's own Twitch channel (goals, follows, Hype Trains, cheers,
  subscriptions, polls, predictions) of the types the manifest lists in
  `events` beside the Twitch service. Each update gives `state` (`live` or
  `off` with a `reason`) and the latest events, numbered by `seq`.
- The `TwitchEvent` and `TwitchEvents` types.

## 1.1.0

Ships with PlayerVox OverCrow 0.8.0-beta.1, the first release that runs
widgets with third-party accounts:

- `account.subscribe` and `account.connect` (`account`, `AccountServices`):
  the state of an account the manifest declares in `permissions.accounts`,
  or of an integrated service it names (`steam`, `twitch`), and the host's
  panel to connect it. The widget never sees the secret.
- The service error `account_refused`, and the `AccountStatus` and
  `AccountGrant` types; `hasGrant` takes `account:<id>`.
- `@overcrow/sdk/testing`: account states (`accounts` at install,
  `setAccount`, `accounts`).

## 1.0.0

First release on npm, for widget API v1 and OverCrow 0.6.0-beta.1 or later.
OverCrow itself is still in beta; the SDK's API is not.

- The state of a widget (`state`, `initState`, `WidgetState`) and the view
  table that the CLI generates (`registerView`).
- Host data: `host` (locale, messages, theme, region, scale, viewport…),
  `onHost`, `hasGrant`, and the options menu (`option`, `onMenu`).
- Typed services and their permissions: `storage`, `http`, `clipboard`,
  `gameEvents`, `session`, `telemetry`, `fps`, `media`, `stopwatch`,
  `notes`, `journal`, `playervox` (score, rating, reviews) and `twitch`
  chat, plus the generic `call` and `subscribe`, `ServiceError` and the
  generated parameter and result types of every service.
- Timers on the VM's clock: `timers.after`, `every` and `atEach`, the
  last aligned on second, minute, hour and day boundaries.
- Canvas drawing (`draw`), messages (`t`) and logs (`log`).
- Dates, times, numbers and durations without `Intl`: `formatTime`,
  `formatDate`, `formatNumber`, `formatDuration`, `localTime`,
  `delayToNext`, following the user's region settings.
- The generated types of the schema: tokens, icons, events, draw commands,
  capabilities and limit constants.
- `@overcrow/sdk/testing`: a stand-in of the runtime with virtual time, for
  unit tests of widget logic in Node.js. It is never bundled into a widget.
- License: MIT-0. A bundled copy needs no notice.

Documentation: [SDK reference](https://overcrow.playervox.com/docs/en/sdk/),
[the logic](https://overcrow.playervox.com/docs/en/logic/),
[testing a widget](https://overcrow.playervox.com/docs/en/testing/).

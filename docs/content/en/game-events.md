# Game events

A PlayerVox OverCrow widget can follow what happens in a game: in Warframe,
the mission the player is in, the wave, the squad, the Eidolons of the
night; in Path of Exile 2, the builds the player saved and the passives
taken. The widget lists the features it wants in its manifest, and
PlayerVox OverCrow gives it their state, ready to show: the game's names in
the game's language beside stable IDs, times in Unix milliseconds,
durations in seconds. This page covers what every game shares; each game
has its page: [Warframe](warframe.md) and
[Path of Exile 2](path-of-exile-2.md).

This is the logic of the mission companion of
[`docs/content/examples/warframe-mission`](../examples/warframe-mission/):
it shows the node, the mission type, the wave, the rotation of the next
reward and how the last mission ended. `info` holds the current state;
`events`, which Warframe adds, says what just happened.

<!-- source: docs/content/examples/warframe-mission/logic.ts -->
```ts
let lastSeq = 0;
gameEvents.warframe.subscribe((update) => {
  if (!update.ok) return; // not declared or not granted
  const { features, info, events } = update.value;
  state.ready = features.mission === "available";
  state.node = info.mission?.node.name ?? info.mission?.node.id ?? "";
  state.type = info.mission?.type?.name ?? info.mission?.type?.id ?? "";
  state.wave = info.progress?.wave ?? null;
  state.rotation = info.progress?.rotation ?? null;
  for (const event of events) {
    if (event.seq <= lastSeq) continue; // seen in an earlier update
    lastSeq = event.seq;
    if (event.type === "mission_ended") state.lastResult = event.mission.result ?? "ended";
  }
});
```

## Supported games

| Game | Features |
| --- | --- |
| [Warframe](warframe.md) | `warframe.location`, `warframe.mission`, `warframe.progress`, `warframe.squad`, `warframe.eidolons`, `warframe.world`, `warframe.rewards`, `warframe.relicRewards` |
| [Path of Exile 2](path-of-exile-2.md) | `poe2.builds`, `poe2.passives` |

### Warframe

The [Warframe](warframe.md) page holds everything a widget can use: its
features, `info`, the events, the rotations, the names and IDs.

### Path of Exile 2

The [Path of Exile 2](path-of-exile-2.md) page holds everything a widget
can use: its features, `info`, opening the builds folder, the names and
IDs.

## Declare the features

`permissions.gameEvents` lists the features the widget follows, each
`<game>.<feature>`:

<!-- source: docs/content/examples/warframe-mission/manifest.json -->
```json
  "permissions": {
    "gameEvents": ["warframe.mission", "warframe.progress"]
  }
```

- Each feature once. A widget gets nothing of a feature it does not list.
- The player sees each feature before installing the widget. Like any
  permission, game events can be refused or taken back in the Control
  Center.
- A version that lists a Warframe feature needs the catalog feature
  `game-events-warframe`: the catalog offers it only to a PlayerVox OverCrow
  that has Warframe game events, and an older application keeps the
  previous version. `warframe.relicRewards` needs
  `game-events-warframe-relic-rewards` instead, and a Path of Exile 2
  feature needs `game-events-poe2`, the same way.
- Game events are not sensitive: a widget may follow them and also use the
  network, links, the clipboard or an account. See [Privacy](#privacy).
- For the review, each feature is a permission key,
  `gameEvent:warframe.mission`, with its justification
  ([permission keys](cli.md#permission-keys)).

## Follow a game

Each game has one subscription: `gameEvents.warframe.subscribe(listener)`,
without parameters, and `gameEvents.poe2.subscribe({ build }, listener)`
(see [Path of Exile 2](path-of-exile-2.md#declare-and-follow)). It gives
a value at once, then a new one at each change of what the widget follows.

| Member | Meaning |
| --- | --- |
| `playing` | `true` while the game is the active game in PlayerVox OverCrow. Whether the data needs it depends on the game: its page says so. |
| `features` | The status of each feature of the game. |
| `info` | The state of each feature the widget follows, ready to show. `null` for the others, and while nothing is known yet. |

Every game's value has these three members; Warframe adds `session`,
`glossary` and `events`.

The status of a feature is one of:

- `available`: PlayerVox OverCrow follows it on this computer.
- `unavailable`: PlayerVox OverCrow cannot follow it. Show what you have,
  and say the data is missing.
- `absent` (Path of Exile 2 only): the game, its builds folder or its log
  is not found on this computer. Warframe says `unavailable` for a game it
  does not find.
- `undeclared`: the manifest does not list it.

Each game's page says when a feature takes each status:
[Warframe](warframe.md#declare-and-follow),
[Path of Exile 2](path-of-exile-2.md#declare-and-follow).

A subscription fails with `permission_denied` when `gameEvents` lists no
feature of the game or the user did not grant it, and with `busy` when the
widget already has one. The full shapes are
[`WarframeEvents`](result-shapes.md#warframeevents) and
[`Poe2Events`](result-shapes.md#poe2events).

## Privacy

Game events are not sensitive, the names of the player and of their squad
included. A widget that follows them may also declare the network, so it
may send what it receives to its server. The player sees each feature
before installing the widget, and its privacy policy says what it sends.
See [security](security.md#permissions-and-consent).

What PlayerVox OverCrow reads on the player's computer and what it
downloads depends on the game: see [Warframe](warframe.md#privacy) and
[Path of Exile 2](path-of-exile-2.md#privacy). When it reads the game's
window, as for Warframe's relic reward screen, the widget gets only typed
data: never an image or the text read.

## Testing

In a [scenario](testing.md#scenarios), a `gameEvents` step says what the
game tells, in the words of the service: you never write anything of the
game itself. Each game's page shows the scenario of its example:
[Warframe](warframe.md#testing),
[Path of Exile 2](path-of-exile-2.md#testing).

- A step names one game and what changes: `playing`, `features` (a status
  by feature), `info`, and what the game's service has besides.
- `info` members merge into the current state: in Warframe, a mission given
  as `{ "state": "ended" }` keeps the node given before.
- The scenario completes what a step leaves out (`null`, `[]`, `0`,
  `false`, or the step's time for a time).
- Before the first step, the game is played, the features the manifest
  lists are `available`, the others `undeclared`, and nothing is known.
  `fixtures.subscriptions` may give a whole first value instead, and a
  `publish` step a whole next one.
- Images are the scenario's own, drawn for the test: declare them in
  `assets` and name them `fixture:<name>` where a handle goes. Never put
  the game's images in a widget.
- Each step is checked when the scenario is read: a value without the
  service's shape is an error with the path of the first wrong member, and
  a step may only touch the features the manifest lists.
- A widget drawn [on demand](manifest.md#on-demand) is drawn only while
  its moment lasts: see [on-demand widgets](testing.md#on-demand-widgets).

In a unit test, `push("gameEvents.warframe.subscribe", value)` or
`push("gameEvents.poe2.subscribe", value)` sends a whole value to the
logic ([unit tests](testing.md#unit-tests)).

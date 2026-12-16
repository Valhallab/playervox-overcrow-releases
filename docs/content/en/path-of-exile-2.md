# Path of Exile 2

A PlayerVox OverCrow widget can show the builds the player saved in Path of
Exile 2's build planner, one of them step by step, and the passives the
player took. This page lists what Path of Exile 2 gives; the
[Game events](game-events.md) page explains what every game shares:
declaring features, privacy and tests.

Each line is a feature a widget can declare:

| Feature | What the widget gets |
| --- | --- |
| `poe2.builds` | The builds of the game's builds folder, and one of them ready to show step by step: its passives with the game's images, its gems, its item hints and the author's notes. Opening that folder, or the web page a build names, on a click. |
| `poe2.passives` | The passives taken, from the game's log. |

Where each one comes from:

| Where it comes from | Features |
| --- | --- |
| On the player's computer: the game's builds folder. | `poe2.builds` |
| On the player's computer: the game's log. | `poe2.passives` |
| Online: the names and images of the passives, from Grinding Gear Games' official passive tree. | `poe2.builds` |
| Online: the names and images of the gems, from RePoE's export of the game's files. | `poe2.builds` |

This is the logic of the build checklist of
[`docs/content/examples/poe2-checklist`](../examples/poe2-checklist/): the next
notable passive to take and how many are taken.

<!-- source: docs/content/examples/poe2-checklist/logic.ts -->
```ts
gameEvents.poe2.subscribe({}, (update) => {
  if (!update.ok) return; // not declared or not granted
  const { features, info } = update.value;
  if (features.builds !== "available") {
    state.status = features.builds === "absent" ? "absent" : "unavailable";
    return;
  }
  const build = info.build;
  if (build === null) {
    state.status = "empty";
    return;
  }
  // The log mixes every character: a widget that keeps the player's own
  // corrections compares `allocations` too (see the guide).
  const taken = new Set(info.taken?.passives.map((passive) => passive.id));
  const named = build.steps.flatMap((step) => (step.passive === null ? [] : [step.passive]));
  state.name = build.name;
  state.total = named.length;
  state.taken = named.filter((passive) => taken.has(passive.id)).length;
  state.next = named.find((passive) => !taken.has(passive.id))?.name ?? "";
  state.status = "ready";
});
```

## Declare and follow

List the Path of Exile 2 features the widget follows in
`permissions.gameEvents`:

<!-- source: docs/content/examples/poe2-checklist/manifest.json -->
```json
  "permissions": {
    "gameEvents": ["poe2.builds", "poe2.passives"]
  }
```

A version that lists a Path of Exile 2 feature needs the catalog feature
`game-events-poe2`. What holds for every game (each feature once, the
player's consent, the catalog feature, the permission keys of the review)
is in [Declare the features](game-events.md#declare-the-features).

`gameEvents.poe2.subscribe({ build }, listener)` gives a value at once,
then a new one at each change of what the widget follows. `build` is
optional: the `id` of a build of `info.builds.list`. Without it, or when
that build is no longer there, `info.build` is the first of the list. To
show another build, cancel the subscription and subscribe again with its
`id`: the value comes at once. A widget has one subscription at a time;
another fails with `busy`.

| Member | Meaning |
| --- | --- |
| `playing` | `true` while Path of Exile 2 from Steam is the active game in PlayerVox OverCrow. The standalone client is not recognised: `playing` stays `false`. Never make what the widget shows depend on it. |
| `features` | The status of `builds` and `passives`. |
| `info` | `builds`, `build` and `taken`: the state of each feature the widget follows, `null` for the others and while nothing is known. |

A feature's status is one of:

- `available`: PlayerVox OverCrow reads it on this computer.
- `absent`: the game, its builds folder or its log is not found on this
  computer. The game makes the builds folder at its first launch.
- `unavailable`: found but not readable.
- `undeclared`: the manifest does not list it.

The subscription fails with `permission_denied` when `gameEvents` lists no
`poe2.*` feature or the user did not grant it. The full shapes are in
[result shapes](result-shapes.md#poe2events).

## When the data comes

- The builds and the passives are read whether the game runs or not, while
  a widget follows them: the builds folder every 5 seconds, the log every
  2 seconds. A build saved in the game's planner reaches the widget a few
  seconds later.
- PlayerVox OverCrow reads the builds folder in Documents (Windows) or in
  the game's Proton prefix (Linux, Steam), and the game's log in its Steam
  library or, on Windows, in the standalone client's default folder.
- A player with the standalone client (not Steam) adds the game in
  PlayerVox OverCrow themselves: Games, "Add a game", then the game's
  executable. Widgets then show the same as with Steam. The passives taken
  are followed only when that client is in its default folder; elsewhere
  the builds are still read.
- The names, images and links of the passives come from the official
  passive tree that Grinding Gear Games publishes on GitHub. PlayerVox
  OverCrow downloads it at first use and checks for a new one once a day.
  Until it has it, `info.build.tree` is `pending` and `steps` is empty;
  `unavailable` when it cannot get it. The rest of the build is there.
- Gem names and images come from RePoE's export of the game's files
  (`repoe-fork.github.io`), checked once a day. A gem's image comes on its
  own: `iconPending` is `true` meanwhile.

## `info`

`info.builds` and `info.build` come with `poe2.builds`, `info.taken` with
`poe2.passives`.

### `info.builds`

`list` holds the builds by name, at most 64; `more` counts
the others, and `unreadable` the build files PlayerVox OverCrow could not
read. Each build has an opaque `id`, stable while its file keeps its name,
its `name` and `author` as written, its `ascendancy` and `updatedAt`, when
its file last changed. The widget never gets the file's name or path.

`ascendancy` is `{ id, name, class, portrait, portraitPending }`:
`portrait` is a 96 px handle of the character's face from the official
passive tree, the class's picture when the tree has none for the
ascendancy.

### `info.build`

The build ready to show: the members of the list, then:

| Member | Meaning |
| --- | --- |
| `description` | The build's description, as a note (see [Notes](#notes)). |
| `pageSite` | The site of the build's web page, a host name such as `builds.example`, or `null`: see [Open a build's page](#open-a-builds-page). |
| `tree` | `ready`, `pending` or `unavailable`: see [When the data comes](#when-the-data-comes). |
| `points` | The distinct passives of the build the passive tree knows. |
| `unknown` | The passives the passive tree no longer has (an old build), left out of `steps`. |
| `truncated` | `true` when a bound left something out. |
| `steps` | The passives in the order to take them. |
| `gems` | The skill gems with their supports. |
| `slots` | The item hints. |

Each step is `{ passive, path }`: a named passive (notable, keystone,
jewel socket or ascendancy notable) in the order of the file, and the small
passives to take before it, in order. The last step's `passive` is `null`:
the small passives left. Each passive is:

| Member | Meaning |
| --- | --- |
| `id` | Its ID in the passive tree, as in `info.taken`. |
| `name` | Its name. |
| `kind` | `small`, `attribute`, `notable`, `keystone`, `jewel`, `ascendancy_small` or `ascendancy_notable`. |
| `stats` | Its effects, one line each, without the game's markup. |
| `note`, `levels`, `weaponSet` | The author's note, the levels at which they take it, and the weapon set (0 to 2). |
| `icon` | Handle of its image, at its own size (34, 49 or 68 px); `null` for a jewel socket. |
| `frame` | `{ allocated, canAllocate, unallocated }`: the game's frames for its kind. Draw the frame at its own size, the icon centred on it. |

Each gem is `{ id, name, hint, icon, iconPending, levels, note, supports }`,
its supports the same without `supports`. `name` is the game's, `null`
for a gem the export does not have; `hint` is then words read from the
game's ID, never the real name. Each item hint is `{ slot, index, x, y, levels,
unique, note }`: `slot` is `weapon`, `offhand`, `helmet`, `body`,
`gloves`, `boots`, `amulet`, `ring`, `belt`, `flask`, `charm` or `other`,
and `unique` the unique item the author suggests, by name.

A build's value stays under about 480 KiB: beyond it, the notes go first,
then the small passives' effects, then every passive's, and `truncated`
says so.

#### Notes

A note is `{ lines, truncated }`: lines of segments `{ text, colour, bold,
italic }`, the game's markup made into styles. `colour` is a name (`red`,
`orange`, `yellow`, `green`, `blue`, `indigo`, `violet`, `black`, `white`,
`grey`, `bronze`, `silver`, `gold`, `unique`), an exact `{ r, g, b }` for
an `rgb(…)`, or `null` for the text's own.

### `info.taken`

`{ passives, more }`: each passive taken more times than refunded, as
`{ id, allocations }`, sorted by ID, at most 2,048. The log
does not name the character: every character of the computer is mixed.
`allocations` counts each time the log shows the passive taken and never
goes down. A widget that lets the player untick a passive by hand keeps,
in its storage, the `allocations` seen then; when it grows, the passive
was taken again.

## Actions

### Open the builds folder

`gameEvents.poe2.openBuildsFolder()`, called while handling a click (an
`activate` event: no other user action opens the folder), has PlayerVox
OverCrow open the game's builds folder in the file manager, so the player
can add or share a build. It needs `poe2.builds`. It fails with
`unavailable` while the folder is not there, and with `busy` while it or a
build's page opens, or while PlayerVox OverCrow asks the user about a
`links.open` page. The widget never learns where the folder is.

### Open a build's page

A build file may name the web page it comes from. `info.build.pageSite` is
then the site of that page, a host name of at most 64 bytes; it is `null`
when the file names no page, or one PlayerVox OverCrow does not open
(anything but an `https` address made of a public host name and a plain
path: no port, query or fragment). A build whose link carries a query has
no page: `https://builds.example/planner?build=nova` gives `null`. The
widget never gets the page's address.

`gameEvents.poe2.openBuildPage({ build, site })`, called while handling a
click (an `activate` event: no other user action opens a page), has
PlayerVox OverCrow open that page in the user's browser, without asking
again. `build` is the build's `id` and `site` the `pageSite` the
widget shows for it. Show `pageSite` whole where the user clicks: it is
where the click leads. It needs `poe2.builds`. It fails with:

- `stale_context` when the page is no longer on `site`: the file changed,
  and the next value has the new `pageSite`;
- `unavailable` when `build` is not the build the subscription shows,
  when it has no page, or when no browser could open the page;
- `busy` while a page or the builds folder opens, or while PlayerVox
  OverCrow asks the user about a `links.open` page.

PlayerVox OverCrow never requests the page itself: no check, no preview, no
icon.

For the review, a button that opens a page names the site it leads to:
the reviewer checks that the widget shows `pageSite`, whole, on or beside
the control whose click calls `openBuildPage`, and that nothing else calls
it.

## Names and IDs

- A build's `id` is opaque: give it to `gameEvents.poe2.subscribe` to show
  that build.
- A passive's `id` is its ID in the official passive tree, such as
  `strength89`.
- An ascendancy's `id` is the game's, such as `Warrior1`.
- A gem's `id` is the game's item ID, such as `SupportGemFastForward`.
- A name is one line, at most 128 bytes.

## What is not given

The character's name, class and level, the chat and the other players of
the log, the area, the items the character wears, the passive tree's map
(`steps` gives an order, not positions), the build file's name and the
address of its page (only its site, `pageSite`).

## Privacy

Game events are not sensitive: a widget that follows them may also use the
network. See [the privacy of game events](game-events.md#privacy).

PlayerVox OverCrow reads the game's builds folder and log on the player's
computer and sends nothing of them. It downloads the passive tree from
Grinding Gear Games' public GitHub repository, and gem names and images
from RePoE's export of the game's files, without any identifier. The chat
and the other players of the log never reach a widget.

## Testing

In a [scenario](testing.md#scenarios), a `gameEvents` step names `poe2` and
gives `features` and `info` (`builds`, `build`, `taken`); the game has no
session, glossary or event. This is the scenario of the build checklist:

<!-- source: docs/content/examples/poe2-checklist/tests/build.scenario.json -->
```json
  "steps": [
    { "expect": { "state": "running", "text": ["No build saved yet"] } },
    { "gameEvents": { "poe2": {
      "info": {
        "builds": { "list": [{ "id": "0123456789abcdef0123456789abcdef", "name": "Nova Strike" }] },
        "build": {
          "id": "0123456789abcdef0123456789abcdef",
          "name": "Nova Strike",
          "tree": "ready",
          "points": 2,
          "steps": [
            { "passive": { "id": "nova12", "name": "Starfall Edge", "kind": "notable", "frame": {} }, "path": [] },
            { "passive": { "id": "aurora7", "name": "Aurora Ward", "kind": "notable", "frame": {} }, "path": [] }
          ]
        }
      }
    } } },
    { "expect": { "text": ["Nova Strike", "Next: Starfall Edge", "0 of 2 taken"] } },
    { "gameEvents": { "poe2": {
      "info": { "taken": { "passives": [{ "id": "nova12", "allocations": 1 }] } }
    } } },
    { "expect": { "text": ["Next: Aurora Ward", "1 of 2 taken"] } },
    { "gameEvents": { "poe2": {
      "features": { "builds": "absent" }
    } } },
    { "expect": { "text": ["No Path of Exile 2 builds on this computer"], "fault": "none" } }
  ]
```

What holds for every game (how `info` merges, what the scenario completes,
the first value, the images, the checks and unit tests) is in
[testing game events](game-events.md#testing).

Before the first step, the features the manifest lists are `available` and
nothing is known. Images are the scenario's own:
`"icon": "fixture:<name>"`. A click that opens the builds folder gets its
answer from `fixtures.calls`: `{ "value": null }`, or
`{ "error": "unavailable" }`. A click that opens a build's page too, under
`gameEvents.poe2.openBuildPage`; the scenario gives the build's `pageSite`
like its other members.

## Example and reference widgets

[`docs/content/examples/poe2-checklist`](../examples/poe2-checklist/) is the
complete project this page quotes: it needs no network and no storage.

The [reference widgets](widgets.md) that follow Path of Exile 2:

| Widget | Features |
| --- | --- |
| [Build](../../../widgets/poe2-build/) | `poe2.builds`, `poe2.passives` |

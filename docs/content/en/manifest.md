# The manifest

`manifest.json` tells PlayerVox OverCrow what a widget is before any of its
code runs: its identity and version, its names, the sizes it supports, the
permissions it asks for and the rows it adds to its options menu. You write
it by hand; it is packaged exactly as written.

The file is one strict JSON object. A byte-order mark, a duplicate key,
trailing data or an unknown field rejects it: there is no field that
PlayerVox OverCrow ignores.

## A complete example

<!-- source: templates/counter/manifest.json -->
```json
{
  "schemaVersion": 1,
  "apiVersion": 1,
  "id": "{{id}}",
  "version": "0.1.0",
  "name": {
    "en": "{{name}}",
    "fr": "{{name}}"
  },
  "sizing": {
    "fit": "none",
    "preferred": { "width": 200, "height": 96 },
    "min": { "width": 140, "height": 72 },
    "max": { "width": 640, "height": 640 }
  }
}
```

`overcrow-widget init` writes this file; `{{id}}` and `{{name}}` are the
values it fills in. A manifest with permissions and a menu:

<!-- source: docs/content/examples/countdown/manifest.json -->
```json
{
  "schemaVersion": 1,
  "apiVersion": 1,
  "id": "nova.countdown",
  "version": "1.0.0",
  "name": { "en": "Countdown", "fr": "Compte à rebours" },
  "sizing": {
    "fit": "none",
    "preferred": { "width": 220, "height": 190 },
    "min": { "width": 180, "height": 160 },
    "max": { "width": 480, "height": 400 }
  },
  "permissions": {
    "storage": true
  },
  "wrapper": {
    "menu": [
      {
        "type": "toggle",
        "id": "show-rounds",
        "label": { "en": "Show finished rounds", "fr": "Afficher les tours terminés" },
        "icon": "circle-check",
        "default": true
      },
      {
        "type": "action",
        "id": "reset-rounds",
        "label": { "en": "Reset the rounds", "fr": "Remettre les tours à zéro" },
        "icon": "rotate-ccw",
        "visibleWhen": "show-rounds"
      }
    ]
  }
}
```

## Fields

<!-- generated:manifest-fields -->
| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `schemaVersion` | integer 1 to 1 | yes | Manifest document version. |
| `apiVersion` | integer 1 to 1 | yes | Widget API version; selects this schema. |
| `id` | `widget ID` | yes | Widget ID, from 3 bytes to 128 bytes: at least two dot-separated segments of `[a-z0-9-]`, each at most 63 bytes and not starting or ending with `-`; `<handle>.<name>` with the publisher's handle, or a domain the publisher verified, reversed, then a name. `com.playervox` and `com.playervox.*` are reserved for packages signed by PlayerVox. |
| `version` | `version` | yes | SemVer 2.0.0 `MAJOR.MINOR.PATCH[-PRERELEASE]` in canonical form, at most 64 bytes; build metadata is rejected. |
| `name` | `WidgetName` | yes | Localized widget name shown by the host. |
| `sizing` | `Sizing` | yes | Size and fit rules applied by the widget's frame. |
| `vm` | `VmRequest` | no | VM budget request; absent means the defaults. |
| `permissions` | `Permissions` | no | Requested permissions; absent means none. |
| `wrapper` | `wrapper` | no | Widget rows of the host options menu. |
| `accent` | `user-roles` \| `user` | no | `user-roles`: the widget follows the user's accent colour, with the `--color-user-accent…` tokens of every role, the host value `userAccent`, and the controls PlayerVox OverCrow draws in that colour. `user`, the reduced form: only the `--color-user-accent` and `--color-on-user-accent` tokens and `userAccent`. Absent, it gets none of them. No permission: any widget may declare it. Needs the catalog feature `user-accent`, and `user-accent-roles` for `user-roles`. |
| `requires` | `host features` | no | Distinct host data sources the widget cannot work without, as in a `wrapper.menu` row's `requires`. On a machine that lacks one, the host neither starts nor shows the widget and keeps its layout; the widget comes back when the source does. |
| `onDemand` | `OnDemand` | no | Draws the widget only during a moment of a game its `gameEvents` follow, in a frame beside what the game shows, in game interface units: while the relic reward screen is open, above or below its cards. No toolbar, options menu, input, fit or resize; `sizing.fit` is `none`. Needs the catalog feature `on-demand`. |
<!-- /generated:manifest-fields -->

### Identity and version

- **`id`** is the widget's identity everywhere: in the catalog, in the
  user's profile, in its storage. It is `<handle>.<name>`, your publisher
  handle in the PlayerVox OverCrow creator space and a name
  (`nova.lol-timers`), or, once you verified a domain, that domain reversed
  and a name (`gg.nova.lol-timers`). An ID is final: it is never given to
  another widget, even after yours is removed. `nova`, `example`,
  `yourhandle` and `yourname` are example handles that nobody can publish
  under, and IDs under `com.playervox` are reserved for widgets published by
  PlayerVox.
- **`version`** is a semantic version. A published version never changes:
  any change to a published widget is a new, higher version.
- **`schemaVersion`** and **`apiVersion`** are both `1`.

### Names

`name` gives the name PlayerVox OverCrow shows in its widget list and menus,
in English and in French. Both are required. A name shows as written: no
control character and no invisible or text-direction character, such as
U+200B (zero-width space) or U+202E (right-to-left override). Menu labels
follow the same rule.

<!-- generated:manifest-name -->
| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `en` | `name text` | yes | English name. |
| `fr` | `name text` | yes | French name. |
<!-- /generated:manifest-name -->

## Sizes

`sizing` says how large the widget is when the user adds it, how small and
how large the user may resize it, and whether PlayerVox OverCrow can fit its
frame to its content. Lengths are logical pixels at 100 % scale; the user's
content scale (50 % to 175 %) multiplies them.

<!-- generated:manifest-sizing -->
| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `fit` | `none` \| `both` \| `height` | yes | Content fitting the widget supports: `both` axes, `height` only, or `none`. Manual resizing is always available. |
| `defaultMode` | `fit` \| `manual` | no | Mode of a newly placed widget; default `fit` when `fit` is not `none`, else `manual`. `fit` with `fit: none` is rejected. |
| `preferred` | `Dimensions` | yes | Initial size; within `min` and `max`. |
| `min` | `Dimensions` | yes | Smallest size. |
| `max` | `Dimensions` | yes | Largest size. |
<!-- /generated:manifest-sizing -->

Each of `preferred`, `min` and `max` is a pair of dimensions, with
`min` ≤ `preferred` ≤ `max` on both axes:

<!-- generated:manifest-dimensions -->
| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `width` | integer 1 to 4096 | yes | Logical pixels. |
| `height` | integer 1 to 4096 | yes | Logical pixels. |
<!-- /generated:manifest-dimensions -->

With `fit: "both"`, PlayerVox OverCrow sizes the frame to what the view
needs, in both directions: the Clock grows when the user turns the seconds
on. With `fit: "height"`, the user chooses the width and the height follows
the content. With `fit: "none"`, the frame keeps the size the user gave it
and the view fills it. The user can always resize by hand.

<!-- source: widgets/clock/manifest.json -->
```json
  "sizing": {
    "fit": "both",
    "preferred": { "width": 110, "height": 60 },
    "min": { "width": 40, "height": 24 },
    "max": { "width": 480, "height": 240 }
  },
```

## Permissions

A widget gets nothing it has not declared here, and a declaration grants
nothing by itself: the user consents first, in the Control Center.
[Services and permissions](services.md) explains each permission and what
it allows.

<!-- generated:manifest-permissions -->
| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `accounts` | list of `Account` ≤ 1 | no | The user's account on a third-party service, which the host keeps and adds to the network rules that name it; the widget never sees the secret. Present only with one entry: a declared account, or an integrated service the widget names. With an account, every network rule targets one of its origins, and no sensitive capability or `clipboardWrite` is allowed. |
| `network` | list of `NetworkRule` ≤ 32 | no | Distinct network rules. |
| `links` | list of `LinkRule` ≤ 8 | no | Web pages the widget may open in the user's browser with `links.open`, after a click: distinct rules, none covering another of its origin. Not with a sensitive capability; with an account, only on the account's service. Needs the catalog feature `open-links`. |
| `storage` | boolean | no | Host key-value storage; default `false`. |
| `clipboardWrite` | boolean | no | Clipboard text writes; default `false`. |
| `gameEvents` | list of `game event` ≤ 32 | no | Distinct game event features, each `<game>.<feature>`: `warframe.location`, `warframe.mission`, `warframe.progress`, `warframe.squad`, `warframe.eidolons`, `warframe.world`, `warframe.rewards`, `warframe.relicRewards`, `poe2.builds`, `poe2.passives`. |
| `capabilities` | `capability names` | no | Distinct capabilities of the schema. |
<!-- /generated:manifest-permissions -->

<!-- source: widgets/stopwatch/manifest.json -->
```json
  "permissions": {
    "capabilities": ["stopwatch.read", "stopwatch.control"]
  }
```

A network rule is an object of its own; its fields are described with
[network rules](services.md#network-rules).
An account is described in [third-party accounts](accounts.md#reference)
and [integrated services](integrated-services.md#reference), and the
features of `gameEvents` in [game events](game-events.md#declare-the-features).

## The options menu

Every widget has an options menu, opened from its frame. PlayerVox OverCrow
puts its own rows first: opacity, content size, fit to content and, when the
widget needs one, its account. Visibility in Passive mode is the eye in the
widget's toolbar, not a menu row. `wrapper.menu` adds yours below them:
toggles, sliders, choices, actions and groups, each with a label in both
languages.

The menu is as wide as its widest row, from 248 to 320 points. Beyond, a
label ends with "…" and shows whole in a tooltip; a choice shows its
current value on at most 120 points. Keep labels short, in both languages.

<!-- source: widgets/clock/manifest.json -->
```json
  "wrapper": {
    "menu": [
      {
        "type": "toggle",
        "id": "show-seconds",
        "label": { "en": "Show seconds", "fr": "Afficher les secondes" },
        "default": false
      },
      {
        "type": "toggle",
        "id": "show-date",
        "label": { "en": "Show date", "fr": "Afficher la date" },
        "default": true
      },
      {
        "type": "choice",
        "id": "date-format",
        "label": { "en": "Date format", "fr": "Format de date" },
        "visibleWhen": "show-date",
        "choices": [
          { "value": "day-month-year", "label": { "en": "dd/mm/yyyy", "fr": "jj/mm/aaaa" } },
          { "value": "year-month-day", "label": { "en": "yyyy-mm-dd", "fr": "aaaa-mm-jj" } },
          { "value": "month-day-year", "label": { "en": "mm/dd/yyyy", "fr": "mm/jj/aaaa" } }
        ],
        "default": "day-month-year"
      }
    ]
  }
```

PlayerVox OverCrow draws the rows, stores their values in the user's profile
and gives them to the logic: read a value with `option(id, fallback)`, and
follow changes with `onHost`. An `action` row has no value: it calls the
handler you registered with `onMenu`. See
[the options menu in the logic](logic.md#the-options-menu).

A menu row can set one of its declared values or send its action, nothing
else: it cannot grant a permission or open a link, and choosing a row is
not a [user action](services.md#calls-that-need-a-user-action) that allows
a protected service call.

The menu stays open after a click, so that the user can change several
rows in a row. Add `"closesMenu": true` to a `toggle`, `choice` or `action`
row that opens something in your widget, such as a list to pick from: the
menu closes after the click and the user sees what opened. PlayerVox
OverCrow reads `closesMenu` from 0.8.1-beta.1: the catalog offers a version
of your widget that has it to those versions only (catalog feature
`menu-closes`), and an earlier one keeps the previous version.

### Fields of every row

<!-- generated:menu-row-fields -->
| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `type` | `toggle` \| `slider` \| `choice` \| `action` \| `group` | yes | Row type. |
| `id` | identifier ≤ 48 bytes | yes | Unique among all rows of the widget; key of the stored value. |
| `label` | `MenuLabel` | yes | Localized row label. |
| `icon` | Lucide icon name | no | Leading icon from the host list, drawn by the host. |
| `visibleWhen` | identifier ≤ 48 bytes | no | ID of a `toggle` row declared earlier; this row is shown only while that toggle is on. |
| `requires` | `fps` \| `telemetry.cpuTemperature` \| `telemetry.gpuTemperature` | no | Host data source; the host hides the row when it cannot supply it. |
<!-- /generated:menu-row-fields -->

A row with `visibleWhen` shows only while the named toggle is on: the
Clock's date format appears when the date does. A row with `requires` is
hidden on a machine that cannot supply that data, as the Performance
widget's temperature rows are:

<!-- source: widgets/performance/manifest.json -->
```json
            "requires": "telemetry.cpuTemperature",
```

A `group` row opens a side flyout with its own rows; the Performance
widget keeps its five metric toggles under one row:

<!-- source: widgets/performance/manifest.json -->
```json
        "type": "group",
        "id": "shown-values",
        "label": { "en": "Shown values", "fr": "Valeurs affichées" },
        "rows": [
```

### Row types

<!-- generated:menu-row-types -->
### `toggle`

Boolean switch.

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `default` | boolean | yes | Initial value. |
| `closesMenu` | boolean | no | `true`: the menu closes after a click on this row. By default it stays open. Needs the catalog feature `menu-closes`. |

### `slider`

Bounded number; `step` > 0, `step` ≤ `max - min`, at most 10000 steps, `default` within range.

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `min` | number -1000000 to 1000000 | yes | Lower bound. |
| `max` | number -1000000 to 1000000 | yes | Upper bound, greater than `min`. |
| `step` | number -1000000 to 1000000 | yes | Increment. |
| `default` | number -1000000 to 1000000 | yes | Initial value. |

### `choice`

One value among declared choices.

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `choices` | list of `MenuChoice` ≤ 16 | yes | At least 2 choices. |
| `default` | identifier ≤ 48 bytes | yes | Value of one declared choice. |
| `closesMenu` | boolean | no | `true`: the menu closes after a click on this row. By default it stays open. Needs the catalog feature `menu-closes`. |

### `action`

Calls the handler registered with `onMenu`, with the row ID. Not a user action.

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `closesMenu` | boolean | no | `true`: the menu closes after a click on this row. By default it stays open. Needs the catalog feature `menu-closes`. |

### `group`

Side flyout holding non-group rows.

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `rows` | list of `MenuRow` ≤ 16 | yes | At least one row; a `group` is not allowed here. |
<!-- /generated:menu-row-types -->

### Labels and choices

A `label` is an object with both languages:

<!-- generated:menu-label -->
| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `en` | `label text` | yes | English label. |
| `fr` | `label text` | yes | French label. |
<!-- /generated:menu-label -->

Each entry of `choices` is a value and its label:

<!-- generated:menu-choice -->
| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `value` | identifier ≤ 48 bytes | yes | Stored value; unique within the row. |
| `label` | `MenuLabel` | yes | Localized choice label. |
<!-- /generated:menu-choice -->

## Required data sources

`requires` at the top level lists data sources the widget cannot work
without, with the same names as a row's `requires`. On a machine that lacks
one, PlayerVox OverCrow neither starts nor shows the widget and keeps its
place in the layout; the widget comes back when the source does. Use it for
a widget that has nothing to show otherwise, such as a frame-rate counter
without a frame-rate source. For a single optional value, prefer a row's
`requires`.

## On demand

A widget may be drawn only during a moment of a game, beside what the game
shows, instead of where the user places it. One moment today: Warframe's
[relic reward screen](warframe.md#relic-reward-screen-warframerelicrewards).
`onDemand` names the moment and the frame:

<!-- source: docs/content/examples/relic-rewards/manifest.json -->
```json
  "onDemand": {
    "during": "warframe.relicRewards",
    "frame": { "side": "above", "margin": 4, "height": 30 }
  }
```

<!-- generated:manifest-on-demand -->
| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `during` | `warframe.relicRewards` | yes | The game event feature whose moment draws the widget, listed in `permissions.gameEvents`. `warframe.relicRewards`: while the relic reward screen is open. |
| `frame` | `OnDemandFrame` | yes | Where the widget is drawn: beside the row of cards, as wide as it. |
<!-- /generated:manifest-on-demand -->

<!-- generated:manifest-on-demand-frame -->
| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `side` | `above` \| `below` | yes | `above` the cards' top edge or `below` their bottom edge: the frame never covers them. |
| `margin` | integer 0 to 120 | yes | Space between the frame and the cards, in game interface units. |
| `height` | integer 1 to 120 | yes | Height of the frame, in game interface units; within `sizing.min.height` and `sizing.max.height`. |
<!-- /generated:manifest-on-demand-frame -->

- PlayerVox OverCrow draws the widget only while the relic reward screen is
  open, in both modes, above or below the row of cards, never over them.
  The rest of the time, the widget is hidden and its logic keeps running.
- Its unit is the game's interface unit: a pixel at 1080p with the
  interface at 100 %. One logical pixel of the widget is one unit;
  PlayerVox OverCrow scales it with the game. The widget never learns its
  place on the screen nor the screen's size.
- The frame is as wide as the row of cards,
  `n × cardWidth + (n − 1) × gap` with the `row` of
  [`info.relicRewards`](warframe.md#relic-reward-screen-warframerelicrewards),
  within `sizing.min.width` and `sizing.max.width`, and centred on the
  row. Its height is `frame.height`. A frame that does not fit in the
  game's window on its side of the cards is not drawn for that screen.
- The widget has no toolbar, no options menu and takes no input. Its
  manifest declares `sizing.fit` `"none"`, no `sizing.defaultMode`, a
  `frame.height` within `sizing.min.height` and `sizing.max.height`, and
  none of `wrapper`, `permissions.links`, `permissions.clipboardWrite`,
  `permissions.accounts`, nor a capability of no use without a click or
  an account.
- `gameEvents` lists the moment's feature, `warframe.relicRewards`: the
  widget learns the cards from it.
- A version that declares `onDemand` needs the catalog feature
  `on-demand`. `onDemand` is no permission, yet adding, removing or
  changing it calls for a full review.

## A larger memory budget

The logic runs with a heap of 16 MiB. A widget that needs more asks for it
with `vm`; nothing else about the VM's budgets can be changed.

<!-- generated:manifest-vm -->
| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `heapMiB` | integer 16 to 48 | yes | QuickJS heap ceiling in MiB, from 16 MiB to 48 MiB. The VM process ceiling (64 MiB) does not change. |
<!-- /generated:manifest-vm -->

The memory ceiling of the widget's process stays the same, so a larger heap
leaves less room for everything else. Ask for it only when
`overcrow-widget dev` shows the widget stopping with `resource_limit`.

## How the manifest is checked

`overcrow-widget check` validates the manifest with the validator
PlayerVox OverCrow itself runs, and points at the member it refuses:

```text
error[manifest.sizing]: `sizing` is out of bounds or inconsistent
  --> manifest.json:7:3
   |
 7 |   "sizing": {
   |   ^
   = help: `min` <= `preferred` <= `max`, each within the schema's widget size bounds
check: 1 error(s), 0 warning(s)
```

PlayerVox OverCrow validates it again when the package is admitted to the
catalog, when it is installed and each time the widget starts. A new version
whose manifest asks for more than the previous one (a network rule, a game
event, a capability, storage, the clipboard, or an account or a change of
its declaration) waits until the user approves
it in the Control Center before it replaces the installed version.

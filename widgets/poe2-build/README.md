# Build

`com.playervox.overcrow.poe2.build` — a Path of Exile 2 build followed
step by step: the passive to take now with its path, what comes next,
the gems to find and the author's item advice; what is pinned shows in
the game. The builds are the ones of the game's own planner; the passives the game's log shows taken tick
themselves, and every tick is corrected by hand. A PlayerVox widget of
the catalog, not a built-in: written against the public `@overcrow/sdk`
and its [Path of Exile 2 game events](../../docs/content/en/path-of-exile-2.md),
and packaged with `overcrow-widget` like any creator's widget. MIT.

Path of Exile 2 and related names remain trademarks of their respective
owners ([trademarks](../../TRADEMARKS.md)); this widget is not affiliated
with Grinding Gear Games.

Gem names and images: RePoE, from the game's files. Images © Grinding
Gear Games. PlayerVox OverCrow fetches them and gives them to the widget;
a gem it has no name for shows words read from the game's ID, in italics
("Name not available" on hover).

## What it shows

The widget is in English, like the builds it reads.

| Part | Shows |
| --- | --- |
| Header (overlay open) | The ascendancy's portrait, the build's name on two lines at most, "Starseer · Nova" (ascendancy and author). A click opens the list of builds: a ring around the portrait of the one shown and, under "Your copy", the day each file was last written on this computer ("Dec 12"). The list ends with "Open build page" when the build shown has one, then "Open builds folder" |
| Tabs | "Passives 17/34" (passive points taken, of the build's), "Gems 1/4" (skills complete), "Gear". Below 300 px wide, the counts go: "Passives", "Gems", "Gear" |
| Passives | "3 steps done", a fold: unfolded, every step ticked comes back above the block, in the build's order, and the whole tab scrolls. It opens with the block at the bottom of the view and the latest steps done above it; the earlier ones are a scroll away. The "Take now" block: the passive's name, "2 / 6 pts", its effects on two lines at most, its path drawn with the game's images (taken ones lit, the next one ringed, the rest dimmed, the named passive last and larger), the author's note. A named passive taken before its path leaves the block to the passive still to take: its name, its effects. "Next": a row per step with its image, its name, its pin, its cost and its box. A footer says where the ticks come from, or counts the steps corrected by hand and offers "Reset to the game log" (see below) |
| Gems | "1 done", a fold. The skills still missing first, in the build's order, each with its pin and its supports; "from level 4" when the author says so; the author's note on one line; what is owned dimmed and ticked. A last line names the source of the names and images |
| Gear | A row per slot: the unique the author names, or the first line of the advice, its pin, the level the author gives. A chevron only where there is more to read |
| In the game | Nothing to click: the build's name and "17 / 34", the "Take now" block, then what is pinned, in the order pinned (see "Pins" below). Nothing pinned: the whole block, "Gems to find" with every gem still to find, then "Pin items in the overlay to show them here." The frame cuts what it cannot show, in the middle of a block too, and nothing counts what it cut. A small frame keeps the block alone, down to its edge: what does not fit goes, the second line of effects first, then the effects, then the note, and "Gems to find" never shows without its first gem |

Below 280 px wide, the points and levels leave the rows: the names keep
the room.

A step is a named passive and the small passives that lead to it, in the
author's order; the small passives left at the end are a step of their
own, "Remaining small passives". A path longer than 40 passives keeps the
part around the next one to take and counts the rest ("+ 80").

| State | Shows |
| --- | --- |
| No build in the folder | "No build found", one sentence and, overlay open, "Open builds folder" |
| Game or folder not found | "Path of Exile 2 not found", one sentence, no button |
| Before the first answer | "Reading your builds…" |
| Builds unreadable | "Builds unavailable": the widget waits, the last build stays if there was one |
| Permission refused | "Access denied", and where to allow it |
| Nothing taken | The first step, "0 / 6 pts" |
| A build of an older version | An amber line: "9 passives of this build are no longer in the game." |
| Log unreadable | The footer says "Automatic tracking unavailable. Tick the steps you took."; the last passives read stay |
| Log too long | "Game log read in part. Tick the steps it missed." |
| Tree finished | "Every passive is taken.", with a green check |
| Tree or images still coming | "Loading the passive tree…"; an image still coming keeps its place |
| Tree unavailable | "Passive tree unavailable. Check your connection."; the gems and the gear stay |
| A build cut to fit | "This build is too long: some notes are left out." |
| Folder not opened | In place of the footer, for a few seconds: "The builds folder could not be opened.", with an amber mark, or "The builds folder is already opening." |
| Page not opened | The same way: "The build page did not open. Check your default browser.", with an amber mark, or "The build page is already opening." |

The steps done unfold whole. The steps to come and the skills show a
page (48 steps, 16 skills) and "Show 48 more steps". A list of steps
stops at 192 rows, several times what a build of the game has, and counts
the rest ("+ 319 more steps", "+ 64 earlier steps"): ticking a step in
sight brings the next one. A text cut
by its place shows whole on hover.

The accent colour is the one chosen in PlayerVox OverCrow: "Take now",
the mark of the build shown in the list, the arrow of "Open build page",
and the boxes and the focus ring PlayerVox OverCrow draws follow it; "Every passive is taken." keeps its
green, the warning its amber.

## Pins

Overlay open, every step, skill and slot has a pin before its points or
its level: "Pin to show in game", "Unpin" on hover. A pinned one is drawn
in the text colour. In the game, under a "Take now" block reduced to its
name, its points and its path, each pin shows in the order pinned:

- a step: its image, its name, "1 / 4 pts", its effects;
- a skill: its image, its name, "level 4" when the author says so, its
  supports, what is owned dimmed;
- a slot: the unique or the first line of the advice, the slot and its
  level, the rest of the advice.

A pinned step that becomes "Take now" shows once, as the block. A step
taken and a skill complete leave the game and keep their pin, to unpin
in the overlay. The small passives left at the end have no pin. The pins
are kept by build, 256 at most; a pin whose step, skill or slot the build
no longer has goes.

## Is my copy up to date?

A build file is a copy: its author may have changed the build since. The
list of builds helps to tell, overlay open only:

- "Your copy" dates each file: the day it was last written on this
  computer, in the computer's time zone, "Dec 12", or "Dec 9, 2025" when
  the year is not this one. It is the date of the copy, never the guide's.
  A date that says nothing (none, before the game, later than tomorrow)
  is a dash;
- "Open build page" opens the page the file of the build shown names, in
  the browser, on a click. Under it, the site the click leads to, whole
  (`builds.example`), then "Your copy: Dec 12", a line each: the date is
  the copy's, not the page's. A build whose file names no page PlayerVox OverCrow opens
  has no such row: nothing greyed.

The widget has the site's name, never the page's address: PlayerVox
OverCrow opens the page of the build it gives, on the site the widget
shows, and requests nothing from that site itself. The row is there only
while PlayerVox OverCrow gives the build on screen; a page that moved to
another site meanwhile is not opened, and the list follows on its own.
When the browser did not take the page, the footer says so for a few
seconds.

The list fits a frame smaller than it, down to 220 px wide: the names
wrap, the builds scroll, and its last rows stay in sight.

## What ticks itself

A passive is taken when the game's log shows it taken more times than
refunded: PlayerVox OverCrow reads the log, every character of the
computer together, and gives the widget the passives only. A step is done
when all its passives are.

Every box can be set the other way, overlay open:

- a click ticks one step, the one clicked: its named passive and the
  small passives of its path. The steps before it stay as they are: the
  steps are ticked in any order, and "Take now" is the first step of the
  build not finished;
- a click unticks one step, the one clicked, and leaves the steps after
  it. It first takes back what the hand had ticked of that step; a step
  the log shows whole is then given back whole;
- what the hand set holds until the log shows the passive taken once
  more: the correction keeps the count the log showed then, and gives way
  only when that count rises;
- the gems are ticked by hand only: the game's log does not show them.

"Reset passives to the game log", in the widget's options menu, sets the
passives of the build on screen back to what the log shows: every
correction made by hand goes, whichever way it went. The gems stay, and
so do the other builds. When steps are corrected by hand, the footer of
the passives counts them ("3 steps corrected by hand") and offers the
same reset, "Reset to the game log", unless the log is read in part
(the footer then keeps asking to tick the steps it missed). Nothing is
asked first: the footer then
reads "3 steps reset to the game log" with "Undo", until the next tick,
another build or the return to the game. With nothing corrected, the
widget says "Passives already match the game log."; while the log cannot
be read, "The game log cannot be read: nothing was reset.", and nothing
is touched. In the game, where nothing is clicked, the footer is not
shown.

The ticks and the pins are kept by build, on the computer. The build chosen last comes
back at the next start; choosing another one shows it at once, the
previous one staying on screen until the other is ready.

The widget never depends on the game running: the builds and the log are
read game closed too.

## The standalone client

With the standalone client (not Steam), add the game yourself in PlayerVox
OverCrow: Games, "Add a game", then pick the game's executable. The widget
then works the same.

Its passives tick themselves only when the game is installed in its
default folder (`Program Files (x86)\Grinding Gear Games\Path of Exile 2`).
Installed elsewhere, the builds are still read and you tick the steps by
hand. On Linux, the widget follows the Steam version only.

## Permissions

| Permission | Why |
| --- | --- |
| `gameEvents`: `poe2.builds` | The builds of the game's builds folder, as PlayerVox OverCrow gives them: name, author, ascendancy, passives in order, gems, item advice, notes. The widget never learns where the folder is, nor a file's name. "Open builds folder" asks PlayerVox OverCrow to open it, on a click only. So does "Open build page", for the page the file of the build shown names: the widget gets the name of its site, never its address |
| `gameEvents`: `poe2.passives` | The passives the game's log shows taken. No character name, chat line or other player reaches the widget |
| `storage` | `index`: the build chosen last and the builds used last (24 at most). `build.<id>`: for one build, the steps corrected by hand, the gems ticked and the items pinned (a few KB) |

No network: everything comes from PlayerVox OverCrow.

## Tests

`node --test tests/*.test.mjs` runs the logic on `@overcrow/sdk/testing`
with invented builds (`tests/fixtures.mjs`): the texts and their bounds,
the notes' colours, the correction rule case by case (a count that rises,
a refund, a passive the log never listed, a tick undone, a step ticked
out of the build's order: one click, one step, both ways), the steps and
the path, the tree's states, the gems, the gear, the pins (kept, bounded,
gone with what they pinned), the narrow frame, what fits in the game,
the lists' bounds, then the running widget: the start, a tick kept, the
log that overtakes a correction, a gap in the log, a build chosen (cancel
and subscribe in the same turn), a build that disappears, the folder's
click and its refusals, a subscription replaced, the build's page (the
build and the site sent are the ones on screen, each refusal, a build
PlayerVox OverCrow no longer gives), a permission refused; a file's date
is read in the player's time zone;
`restart.test.mjs` restarts it on what it kept, and `reset.test.mjs`
resets the passives to the log (from the menu and the footer, what goes
and what stays, the undo and what ends it, the build it is about).

`overcrow-widget test` plays one scenario per board and state, at 100 %
and 150 %, in both themes and modes: `passives`, `gems`, `gear`, `builds`
(the list, the folder opened and already opening, another build chosen),
`build-page` (the dates, the page opened on `builds.example`, each
refusal, the longest site, a narrow and a short frame, at 175 % too),
`game` (three frame heights), `pins` (a pin on each tab, the game with
its pins in a short, a narrow and a scaled frame, both themes, the narrow
tabs, a pin taken back, the hint on hover), `heavy`, `no-build` (the folder that cannot
be opened), `not-found`, `loading`, `denied`, `nothing-taken`,
`old-version`, `no-tracking`, `finished`, `tree-unavailable`,
`tree-loading`, `truncated`, `ticks`, `corrections` (a correction across
a restart, then overtaken by the log), `reset` (steps corrected by
hand, set back to the log and the reset undone), `limits` (a build at the bounds of
the game events, every list unfolded to its end) and `preview`, the
catalog preview. Every name, build and image of the tests is invented:
none comes from the game, except in the catalog preview. Its build is
made up for it (title, author, notes), but its ascendancy, its passives
and their images are the game's, as PlayerVox OverCrow gives them to the
widget ([`tests/preview/`](tests/preview/README.md)). Those images are
Path of Exile 2's, © Grinding Gear Games, and the MIT license does not
cover them, nor `assets/preview.png` and the capture
`tests/reference/preview/preview.png`, which show them.

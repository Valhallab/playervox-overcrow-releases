# Services and permissions

A PlayerVox OverCrow widget has no access of its own: no network, no file,
no clipboard, no data about the game. Everything outside its own state
comes from a **service** of OverCrow, which the logic calls through
`@overcrow/sdk`. A service answers only when the widget declared the
matching permission in its manifest and the user granted it.

<!-- source: widgets/session/logic.ts -->
```ts
// Without the grant the host would refuse the subscription: show the
// unknown duration instead of asking.
if (hasGrant("session.read")) {
  session.subscribe((update) => {
    state.session = anchor(update);
  });
}
```

That is the whole use of a service in the Session widget: it declares the
`session.read` capability, checks that the user granted it, and subscribes.

## Declare, then ask the user

Three kinds of authority exist, all declared in `permissions` of
[the manifest](manifest.md#permissions):

- four **permissions** for general services: `network`, `storage`,
  `clipboardWrite` and `gameEvents`;
- **capabilities**, listed under `permissions.capabilities`, for the data
  and actions of PlayerVox OverCrow itself and of the user's PlayerVox and
  Twitch accounts: the frame rate, the media player, notes, PlayerVox
  ratings, Twitch chat…
- one **account**, under `permissions.accounts`: the user's account on
  another service, or an integrated service such as Steam or Twitch, whose
  key or token PlayerVox OverCrow adds to the network rules that name it.
  See [third-party accounts](accounts.md) and
  [integrated services](integrated-services.md).

<!-- source: docs/content/examples/weather/manifest.json -->
```json
  "permissions": {
    "network": [
      {
        "origin": "https://api.example.com",
        "method": "GET",
        "path": "/v1/forecast/{city}",
        "pathParams": { "city": { "type": "slug", "maxLength": 32 } },
        "queryParams": {
          "units": { "type": "enum", "values": ["metric", "imperial"], "required": true }
        }
      }
    ],
    "storage": true
  },
```

A declaration grants nothing by itself. The Control Center shows the user
what the widget asks for; the user may uncheck an item, or take it back
later, which restarts the widget without it. The widgets tagged `built-in` in the
signed catalog (PlayerVox widgets only) start with their declared
permissions granted. Declare the least you need: reviewers read every
permission, and users see them before they consent.

`hasGrant(capability)` tells whether a capability was granted. Check it
before you subscribe, and show a useful state when it is missing: a refused
widget must still look right.

<!-- source: widgets/fps/logic.ts -->
```ts
if (hasGrant("fps.read")) {
  fps.subscribe((update) => {
    Object.assign(state, reading(update));
  });
} else {
  state.status = "unavailable";
}
```

## Calls and subscriptions

A service is one of two kinds.

**A call** asks once and returns a promise:

<!-- source: widgets/warframe-market/logic.ts -->
```ts
async function readStored(key: string): Promise<JsonValue | undefined> {
  try {
    return await storage.get({ key });
  } catch {
    state.error = "storage_unavailable";
    return undefined;
  }
}
```

**A subscription** takes a listener. PlayerVox OverCrow calls it with the
current value at once, then with each new value, until you `cancel()` it or
it ends with a failure. The listener comes last; a service with parameters
takes them first.

<!-- source: widgets/media/logic.ts -->
```ts
  const current = media.subscribe({ cover: state.showCover }, (update) => {
    if (update.ok) {
      state.media = update.value;
      state.unavailable = false;
      return;
    }
    // The subscription ended: the host's source failed. Show it and ask
    // again later; hidden, the timer waits until the widget shows.
    if (subscription === current) {
      subscription = null;
      state.media = null;
      state.unavailable = true;
      retry = timers.after(RETRY_MS, subscribe);
    }
  });
```

Each update is `{ ok: true, value, final }` or
`{ ok: false, error, final: true }`. A failed update is always the last
one: the subscription is over.

Services are grouped in namespaces of the SDK: `storage`, `http`,
`clipboard`, `gameEvents`, and one per data source (`fps`, `telemetry`,
`session`, `media`, `stopwatch`, `notes`, `playervox`, `journal`,
`twitch`). Every service, with its parameters and its result, is in the
[service reference](service-reference.md).

PlayerVox OverCrow checks every call when it arrives, in this order: the
permission or capability, the parameters, the user action when the service
needs one, then the account when it needs one. The SDK's types help you call
a service right; they are not what enforces the rules.

## Errors

A failed call rejects with a `ServiceError`, whose `code` says why. A
subscription that fails delivers the same error in its last update.

<!-- source: docs/content/examples/weather/logic.ts -->
```ts
  try {
    const url = `https://api.example.com/v1/forecast/${state.city}?units=${state.units}`;
    const { status, body } = await http.fetch(url, { as: "json" });
    const value = (body as { temperature?: unknown } | null)?.temperature;
    if (status !== 200 || typeof value !== "number") {
      state.status = "unavailable";
      return;
    }
    state.temperature = value;
    state.status = "updated";
    await storage.set({ key, value });
  } catch (error) {
    // permission_denied until the user consents, transport_failed offline…
    state.status = error instanceof ServiceError ? "unavailable" : "failed";
  }
```

<!-- generated:error-codes -->
| Code | Meaning |
| --- | --- |
| `invalid_request` | The parameters are not what the service takes: a member is missing or unknown, has the wrong type or is out of bounds. |
| `permission_denied` | The permission or capability is not declared in the manifest, or the user has not granted it. For `http.fetch`, no network rule allows this URL and method. A write through a form can also get it from the account's provider, for a write it does not allow. |
| `gesture_required` | The service can be called only during a user action, and this call was not made while one was handled, or that action already allowed another call. |
| `not_connected` | The service needs an account of the user that is not connected at the moment: PlayerVox, an integrated service (Steam, Twitch) or the account the widget declares. |
| `account_refused` | The service refused the account's key or sign-in on this route (a status of the account's `refusedStatus`). The account is now `refused` or `expired`, and PlayerVox OverCrow asks the user for a new key or to sign in again. |
| `review_removed_by_moderation` | `playervox.rating.publish`: PlayerVox's moderation removed this review, and a review cannot be published again as it was. Nothing is saved: the user edits the review, or publishes the rating without one. |
| `stale_context` | What the call was about changed before the answer: another game, another account, another media player, an object deleted meanwhile. Read the current state again. |
| `unavailable` | PlayerVox OverCrow's source for this data failed, or cannot act right now. A subscription that ends with it can be started again later. |
| `busy` | Too much is in progress: a confirmation is already open, a queue or the budget of network responses is full, or the provider asks to wait. Try again later. |
| `cancelled` | The user declined the confirmation, or left Interactive mode while it was open. |
| `quota_exceeded` | A quota is full: the storage, the timers, the notes, the favourite channels. |
| `unsupported` | The target cannot do this: a media player that does not offer the command, for instance. |
| `url_invalid` | `http.fetch`: the URL is not an absolute HTTPS URL that PlayerVox OverCrow accepts. `links.open`: the address is not a plain HTTPS page (see Links). |
| `resolve_failed` | `http.fetch`: the host name could not be resolved. |
| `address_denied` | `http.fetch`: the host name resolves to a local, private or otherwise non-public address. |
| `too_many_addresses` | `http.fetch`: the host name resolves to more addresses than PlayerVox OverCrow accepts. |
| `peer_mismatch` | `http.fetch`: the server that answered is not at one of the addresses that were resolved and checked. |
| `redirect_denied` | `http.fetch`: the server answered with a redirection. PlayerVox OverCrow follows none: declare and request the final URL. |
| `encoding_denied` | `http.fetch`: the response is compressed or encoded in a way PlayerVox OverCrow does not accept, or its body does not decode as `as` asks (invalid JSON or text). |
| `content_type_denied` | `http.fetch`: the media type of the response is not one that PlayerVox OverCrow accepts for this request. |
| `response_metadata_limit` | `http.fetch`: the status line or the headers of the response are malformed or exceed PlayerVox OverCrow's bounds. |
| `request_body_limit` | `http.fetch`: the request body is larger than 256 KiB. |
| `response_body_limit` | `http.fetch`: the response body is larger than the bound of the network rule (`maxResponseBytes`, or 1 MiB without it and for `as: "image"`). |
| `image_invalid` | `http.fetch` with `as: "image"`: the response is not a PNG, JPEG or WebP image within the image limits. |
| `timeout` | `http.fetch`: the exchange took longer than 30 seconds. |
| `transport_failed` | `http.fetch`: the connection failed: no network, a TLS error, a connection closed by the server. |
<!-- /generated:error-codes -->

Three habits cover most cases:

- **Show a state, not an error message.** The codes are for your logic;
  the user sees "Forecast unavailable", not `transport_failed`.
- **Retry a subscription that ended.** A source of PlayerVox OverCrow can
  fail while the widget runs (the media player's session, for instance): the
  subscription ends with `unavailable`. Subscribe again a few seconds later
  with `timers.after`; OverCrow restarts the source for the new
  subscription. The Media widget waits five seconds:

<!-- source: widgets/media/logic.ts -->
```ts
    // The subscription ended: the host's source failed. Show it and ask
    // again later; hidden, the timer waits until the widget shows.
    if (subscription === current) {
      subscription = null;
      state.media = null;
      state.unavailable = true;
      retry = timers.after(RETRY_MS, subscribe);
    }
```

- **Do not retry in a loop.** `busy` and `quota_exceeded` mean that a bound
  is reached: wait, or do less.

## Calls that need a user action

Services that change something for the user, or put something where other
programs read it, can be called **only during a user action**: while the
logic handles one of these events of the view.

<!-- generated:gesture-events -->
`activate`, `contextmenu`, `keydown`, `input`, `change`, `submit`.
<!-- /generated:gesture-events -->

<!-- source: widgets/stopwatch/logic.ts -->
```ts
export function toggle(): void {
  command(() => stopwatch.toggle());
}
```

`toggle` is the `on:activate` handler of the stopwatch's button: the click
is the user action, and `stopwatch.toggle()` is called while it is handled.
The same call from a timer, from the answer of another service, from
`onHost` or from a row of the options menu is refused with
`gesture_required`.

- One user action allows one protected call. Call the service directly in
  the handler, not after an `await` on something else.
- Widgets receive input only in PlayerVox OverCrow's Interactive mode, so a
  protected call can only happen there.
- `notes.delete` and `journal.delete` also ask the user to confirm, in a
  dialog drawn by PlayerVox OverCrow; a declined confirmation is
  `cancelled`.

The tables below say, for each service, when it can be called.

## Permissions

<!-- generated:permission-list -->
| Permission | Meaning | With a sensitive capability |
| --- | --- | --- |
| `network` | Exact HTTPS routes reachable through the host broker, at most 32 rules. | manifest rejected |
| `accounts` | The user's account on one third-party service, kept by the host and added to the network rules that name it; at most 1. | manifest rejected |
| `links` | Web pages of declared sites opened in the user's browser on a click, at most 8 rules; the host shows each address and asks the user once per site. | manifest rejected |
| `storage` | Host-managed key-value storage partitioned by widget ID, within 256 KiB. | process-lifetime data only |
| `clipboardWrite` | Text clipboard writes, during a user action in Interactive mode. | manifest rejected |
| `gameEvents` | Features of a game the widget follows, each `<game>.<feature>` (`warframe.mission`), at most 32. | allowed |
| `capabilities` | Host services listed with the capabilities. | allowed |
<!-- /generated:permission-list -->

<!-- generated:permissions -->
| Permission | Service | When it can be called |
| --- | --- | --- |
| `network` | `http.fetch` | At any time |
| `links` | `links.open` | Only during a user action |
| `storage` | `storage.get` | At any time |
| `storage` | `storage.set` | At any time |
| `storage` | `storage.remove` | At any time |
| `storage` | `storage.keys` | At any time |
| `clipboardWrite` | `clipboard.writeText` | Only during a user action |
| `gameEvents` | `gameEvents.warframe.subscribe` | At any time |
| `gameEvents` | `gameEvents.poe2.subscribe` | At any time |
| `gameEvents` | `gameEvents.poe2.openBuildsFolder` | Only during a user action |
| `gameEvents` | `gameEvents.poe2.openBuildPage` | Only during a user action |

“Only during a user action” is explained in [Calls that need a user action](services.md#calls-that-need-a-user-action).
<!-- /generated:permissions -->

### Network rules

`network` is a list of rules. A rule allows requests to exactly one HTTPS
origin, one method and one path; a `{name}` segment of the path is a typed
parameter, and only the declared query parameters are accepted.

<!-- source: widgets/warframe-market/manifest.json -->
```json
  "permissions": {
    "network": [
      {
        "origin": "https://api.warframe.market",
        "method": "GET",
        "path": "/v2/versions",
        "maxResponseBytes": 4096
      },
      {
        "origin": "https://api.warframe.market",
        "method": "GET",
        "path": "/v2/items",
        "maxResponseBytes": 3145728
      },
      {
        "origin": "https://api.warframe.market",
        "method": "GET",
        "path": "/v2/orders/item/{slug}",
        "pathParams": {
          "slug": {
            "type": "slug",
            "maxLength": 96
          }
        },
        "maxResponseBytes": 2097152
      }
    ],
    "storage": true,
    "clipboardWrite": true
  },
```

<!-- generated:network-rule-fields -->
| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `origin` | `origin` | yes | Canonical `https://host[:port]` origin, host ≤ 253 bytes with labels ≤ 63 bytes; no credentials, IP literal or local name. |
| `method` | `GET` \| `POST` \| `PUT` \| `PATCH` \| `DELETE` | yes | One method. |
| `path` | text ≤ 1 KiB | yes | Complete path; `{name}` segments are typed path parameters. |
| `pathParams` | `name → ParameterConstraint` | no | Constraint of every `{name}` segment, at most 8. |
| `queryParams` | `name → ParameterConstraint` | no | Allowed query parameters, at most 16, each optionally `required`; others are refused. |
| `maxResponseBytes` | integer 1 to 3145728 | no | Largest response body of this route, from 1 to 3 MiB; 1 MiB when absent. Not for `as: "image"`, which keeps 1 MiB. When several rules allow a request, the largest bound applies. |
| `account` | identifier ≤ 32 bytes | no | `id` of the declared account: the host adds the user's secret to the requests this rule allows, and to no other. Two rules of the same origin and method that may match one URL name the same account, or none; no rule targets a declared OAuth endpoint. |
<!-- /generated:network-rule-fields -->

`account` names the [third-party account](accounts.md) or the
[integrated service](integrated-services.md) whose key or token
PlayerVox OverCrow adds to the requests of that rule, and of no other.

Each path and query parameter has a constraint:

<!-- generated:parameter-constraints -->
| Type | Shape | Accepts |
| --- | --- | --- |
| `integer` | `{ min, max }` | Decimal without leading zero, from 0 to 2^53 - 1. |
| `slug` | `{ maxLength }` | ASCII letters of either case, digits, `_` and `-`, at least one character; `maxLength` from 1 to 128 bytes. |
| `file` | `{ maxLength, extensions }` | A file name `<name>.<extension>`: a name of ASCII letters of either case, digits, `_` and `-`, one dot, and one of the listed extensions, exactly (`[a-z0-9]`, ≤ 8 bytes each, 8 at most), as the broker matches it; `maxLength` 3 to 128 bytes for the whole value. Needs the catalog feature `network-file-param`. |
| `enum` | list of `literal segment` ≤ 32 | One of the listed values, each ≤ 128 bytes. |
| `string` | `{ maxLength }` | Query parameters only; any text without control characters; `maxLength` from 1 to 256 bytes. |
<!-- /generated:parameter-constraints -->

The request leaves through PlayerVox OverCrow's broker, never from the
widget's process. The broker:

- refuses any URL that no rule allows (`permission_denied`), before any
  DNS query;
- follows no redirection, and sends no cookie, credential or proxy
  header, except the key or token of the account a rule names;
- refuses local and private addresses, so a widget cannot reach the user's
  router or another program of the machine;
- bounds each exchange: 256 KiB for a request body, 30 seconds in all, and
  1 MiB for a response body unless the rule declares a larger
  `maxResponseBytes`, up to 3 MiB. Reviewers and users see that bound.

`http.fetch(url, { as })` decodes the body as you ask: `"json"`, `"text"`,
`"bytes"` (an `ArrayBuffer`) or `"image"`, which gives an image handle to
bind to an `image` element instead of the bytes. A string `body` is sent as
`text/plain` and any other value as JSON, unless `contentType` says
otherwise. A `GET` carries no body: a `body` or a `contentType` with it
fails with `invalid_request`. An HTTP error status is not a failure of the call: check
`status`. On a rule that names an account, the call fails with
`not_connected` while the account is not connected, and with
`account_refused` when the service refuses its key or token.

<!-- source: docs/content/examples/weather/logic.ts -->
```ts
    const url = `https://api.example.com/v1/forecast/${state.city}?units=${state.units}`;
    const { status, body } = await http.fetch(url, { as: "json" });
    const value = (body as { temperature?: unknown } | null)?.temperature;
    if (status !== 200 || typeof value !== "number") {
      state.status = "unavailable";
      return;
    }
```

At most four requests of a widget are in flight at once, and they share a
budget of response bytes: a request that does not fit fails with `busy` at
once.

#### Response headers

`headers` gives the response headers that help a widget read a service
politely, by lowercase name, and no others:

- when to try again: `retry-after`, and the rate limit fields `ratelimit`,
  `ratelimit-policy`, `ratelimit-limit`, `ratelimit-remaining`,
  `ratelimit-reset` and their `x-ratelimit-…` forms;
- the server's clock, to read them: `date`;
- whether the data changed, and how long it stays fresh: `etag`,
  `last-modified`, `cache-control`, `expires` and `age`.

A header the response does not have is absent. A repeated header is joined
by `, `, and a value that is not printable ASCII or is longer than 256
bytes is left out. Cookies, credentials, request IDs and addresses never
reach a widget. A PlayerVox OverCrow older than SDK 1.3 gives none:
`headers` is then empty.

### Storage

`storage` is a key-value store that PlayerVox OverCrow keeps for your widget
only: `storage.get({ key })`, `storage.set({ key, value })`,
`storage.remove({ key })` and `storage.keys()`. A value is any JSON value.
There is no file access.

<!-- source: docs/content/examples/countdown/logic.ts -->
```ts
function setRounds(rounds: number): void {
  state.rounds = rounds;
  paint();
  // Storage needs the user's consent: without it the count lasts as long
  // as the widget runs.
  storage.set({ key: "rounds", value: rounds }).catch(() => {});
}
```

The store holds at most 512 keys and 256 KiB in all, 64 KiB per value;
beyond, `storage.set` fails with `quota_exceeded` and changes nothing. A
write is answered once it is on disk. Uninstalling the widget erases its
store, and a development session (`overcrow-widget dev`) never reads or
writes the store of an installed widget.

### Clipboard

`clipboard.writeText({ text })` puts text on the clipboard, only during a
user action. A widget cannot read the clipboard.

<!-- source: widgets/warframe-market/logic.ts -->
```ts
  clipboard.writeText({ text: whisperLine(order, detail.name) }).then(
    () => {
      if (mine === selection) state.copy = { side, id, state: "copied" };
    },
    () => {
      if (mine === selection) state.copy = { side, id, state: "failed" };
    },
  );
```

Text that the user selects in a `text` element with the `selectable`
attribute is copied by PlayerVox OverCrow itself, and needs no permission.

### Links

`links.open({ url })` opens a page in the user's browser, only during a
user action, and only on a site that `permissions.links` declares. A rule
gives the site's `origin` and, optionally, the part of it the widget opens
(`pathPrefix`); `{ "origin": "https://runlog.example", "pathPrefix": "/runs/" }`
allows `https://runlog.example/runs/42?tab=splits`, not the site's other
pages.

<!-- generated:link-rule-fields -->
| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `origin` | `origin` | yes | Canonical `https://host[:port]` origin, as in a network rule: no credentials, IP literal or local name. |
| `pathPrefix` | text ≤ 256 bytes | no | The part of the site the widget may open: `/` and literal segments (ASCII letters, digits, `.`, `_`, `~` and `-`; no `.` or `..` segment), with or without a final `/`. `/runs/` allows `/runs/` and what is below it; `/app` allows `/app` and what is below `/app/`, not `/apps`. Default `/`, the whole site. |
<!-- /generated:link-rule-fields -->

<!-- source: docs/content/examples/run-log/logic.ts -->
```ts
export function openRun(): void {
  if (state.run === "") return;
  links.open({ url: `https://runlog.example/runs/${state.run}` }).catch(() => {
    // cancelled when the player declines: nothing to show.
  });
}
```

PlayerVox OverCrow shows the address, then asks the user the first time a
widget opens a page of a site; the answer holds for that site and that
widget, until the user takes it back in the Control Center. Several rules
of one origin share that answer. The call fails with `cancelled` when the
user declines, `permission_denied` for an address no rule allows,
`url_invalid` for one that is not a plain HTTPS page and `busy` while a
confirmation is open.

A plain HTTPS page is what `url_invalid` checks, and the reason PlayerVox
OverCrow writes in its log when it refuses one:

| Reason | The address |
| --- | --- |
| `scheme` | is not an absolute `https://` address. |
| `credentials` | holds a user name or a password (`https://name@site.example/`). |
| `length` | is longer than 2048 bytes, as written or once normalized. |
| `path` | has a path with a dot or encoded segment, or a character other than the ones below. |
| `character` | has, once normalized, a character other than ASCII letters, digits and `-._~:/?=&%+,@!` (so no `;`, `*`, `'`, `(`, `)` or `$`), or more than one `#`. |
| `host` | names a host without a dot, or an IP address. |

A link leads to a page tied to the widget's role, as the justification of
its key says to the review (publication rule 2.5); an advertising or
affiliate link is refused (section 7).

The address of a page carries data too. A widget with a sensitive
capability opens no link, and a widget with an account opens only pages of
that account's service, so what it reads there cannot leave for another
site: for a declared account, the exact origins of its `origins`, key page
or sign-in page; for Steam, `https://steamcommunity.com` under `/my/`,
`/id/`, `/profiles/`, `/app/` or `/stats/`, and `https://store.steampowered.com`
under `/app/`; for Twitch, `https://www.twitch.tv` under `/settings/` and
`https://dashboard.twitch.tv` under `/u/`. A service's redirector to other
sites is never among them.

### Game events

`gameEvents` lists the features of a game the widget follows, each
`<game>.<feature>`, such as `warframe.mission`. The game's service,
`gameEvents.warframe.subscribe(listener)`, then gives their state and their
latest events. Game events are not sensitive. The
[game events](game-events.md) page has what every game shares, and each
game's page what its features give and how to test them:
[Warframe](warframe.md), [Path of Exile 2](path-of-exile-2.md).

## Capabilities

A capability gives access to data or actions that PlayerVox OverCrow holds:
what the game's use of the machine, the media player, the user's notes,
their PlayerVox and Twitch accounts. The user's account on another service
is not a capability: a widget declares it in `permissions.accounts`
([third-party accounts](accounts.md)).

<!-- generated:capability-list -->
| Capability | Sensitive | Account | Meaning |
| --- | --- | --- | --- |
| `telemetry.read` | no | — | CPU, RAM and temperature samples of the active game. |
| `fps.read` | no | — | Frame rate of the active game when the host has a source. |
| `media.read` | **yes** | — | Now-playing metadata and the image of its cover art. |
| `media.control` | **yes** | — | Previous, play/pause and next. |
| `session.read` | no | — | Duration of the active game session, without the game identity. |
| `game.read` | no | — | Name and Steam app ID of the active game. |
| `stopwatch.read` | no | — | State of the host's single manual stopwatch and its shortcuts. |
| `stopwatch.control` | no | — | Start, pause and reset the host's single manual stopwatch. |
| `notes.read` | **yes** | — | The user's notes and checklists: one document shared by every game. |
| `notes.write` | **yes** | — | Create, select, save, check and delete notes; text only through a form bound to a write intent. |
| `playervox.score.read` | no | — | Public PlayerVox score of the active game. |
| `playervox.rating.read` | **yes** | PlayerVox | The user's own rating of the active game. |
| `playervox.rating.write` | **yes** | PlayerVox | Publish a rating and review through a form bound to a write intent. |
| `playervox.reviews.read` | **yes** | PlayerVox | Paged player reviews of the active game, optionally from followed players only. |
| `journal.read` | **yes** | — | Play sessions of the active game: local ones, plus cloud ones while PlayerVox is connected. |
| `journal.delete` | **yes** | — | Delete a journal session after a confirmation asked by the host; cloud sessions need PlayerVox. |
| `twitch.chat.read` | **yes** | Twitch | Join, read and leave a Twitch channel chat, and keep favourite channels. |
| `twitch.chat.compose` | **yes** | Twitch | Send a chat message through a form bound to a write intent; the host allows 20 messages per 30 s and answers `busy` beyond. |
<!-- /generated:capability-list -->

<!-- generated:capabilities -->
| Capability | Sensitive | Service | When it can be called |
| --- | --- | --- | --- |
| `telemetry.read` | no | `telemetry.subscribe` | At any time |
| `fps.read` | no | `fps.subscribe` | At any time |
| `media.read` | **yes** | `media.subscribe` | At any time |
| `media.control` | **yes** | `media.previous` | Only during a user action |
| `media.control` | **yes** | `media.playPause` | Only during a user action |
| `media.control` | **yes** | `media.next` | Only during a user action |
| `session.read` | no | `session.subscribe` | At any time |
| `game.read` | no | `game.subscribe` | At any time |
| `stopwatch.read` | no | `stopwatch.subscribe` | At any time |
| `stopwatch.control` | no | `stopwatch.toggle` | Only during a user action |
| `stopwatch.control` | no | `stopwatch.reset` | Only during a user action |
| `notes.read` | **yes** | `notes.subscribe` | At any time |
| `notes.write` | **yes** | `notes.create` | Only during a user action |
| `notes.write` | **yes** | `notes.select` | Only during a user action |
| `notes.write` | **yes** | `notes.setItem` | Only during a user action |
| `notes.write` | **yes** | `notes.delete` | Only during a user action |
| `notes.write` | **yes** | [form `notes.save`](forms.md#notessave) | When the user submits the form |
| `playervox.score.read` | no | `playervox.score.subscribe` | At any time |
| `playervox.rating.read` | **yes** | `playervox.rating.subscribe` | At any time |
| `playervox.rating.write` | **yes** | [form `playervox.rating.publish`](forms.md#playervoxratingpublish) | When the user submits the form |
| `playervox.reviews.read` | **yes** | `playervox.reviews.subscribe` | At any time |
| `playervox.reviews.read` | **yes** | `playervox.reviews.page` | At any time |
| `journal.read` | **yes** | `journal.subscribe` | At any time |
| `journal.read` | **yes** | `journal.page` | At any time |
| `journal.delete` | **yes** | `journal.delete` | Only during a user action |
| `twitch.chat.read` | **yes** | `twitch.chat.subscribe` | At any time |
| `twitch.chat.read` | **yes** | `twitch.chat.join` | Only during a user action |
| `twitch.chat.read` | **yes** | `twitch.chat.leave` | Only during a user action |
| `twitch.chat.read` | **yes** | `twitch.chat.favorite` | Only during a user action |
| `twitch.chat.compose` | **yes** | [form `twitch.chat.send`](forms.md#twitchchatsend) | When the user submits the form |

“Only during a user action” is explained in [Calls that need a user action](services.md#calls-that-need-a-user-action).
<!-- /generated:capabilities -->

A row whose service is a form is a write that the user types: see
[forms that write user data](forms.md#forms-that-write-user-data).

### Sensitive capabilities

A **sensitive** capability reveals personal data. A widget that declares
one:

- cannot also declare `network` or `clipboardWrite`: the manifest is
  refused;
- has a storage that lasts only as long as its process, and is emptied when
  the widget restarts.

So what such a widget reads cannot leave the machine through it. If your
widget needs both an HTTP API and a sensitive capability, make two widgets.

The active game is not sensitive: `game.read` gives its name and Steam app
ID to any widget that declares it, network included, and the PlayerVox
score of the game is not sensitive either. A reader that still holds them
sensitive skips such a widget: it needs the catalog feature `active-game`.

A widget with an account is confined too: it declares no sensitive
capability and no `clipboardWrite`, and every network rule targets one of
the account's origins. See [confinement](accounts.md#confinement).

### Accounts

Some capabilities need the user's PlayerVox or Twitch account. The
connection belongs to PlayerVox OverCrow: it draws the sign-in, keeps the
tokens and shows its own panel over the widget while the account is signed
out. A widget never sees a token; it receives only the data its capability
describes, and its calls fail with `not_connected` while the account is
not connected.

A widget can also use the user's own account on another service, or an
integrated service such as Steam, through its network rules: PlayerVox
OverCrow keeps the key or the sign-in and adds it only to the routes that name the account.
See [third-party accounts](accounts.md) and
[integrated services](integrated-services.md).

### Data that changes

- A subscription may deliver `null` (no active game, no media player): show
  an empty state.
- Some subscriptions say *what to read* rather than the data itself.
  `playervox.reviews.subscribe` and `journal.subscribe` deliver a
  `revision`: when it changes, read your page again with
  `playervox.reviews.page` or `journal.page`.
- `twitch.chat.subscribe` delivers changes rather than the whole chat, at
  most every 100 ms: the new messages, the changed ones (same `id`), the
  IDs of the removed ones, and the whole list when `reset` is set.
- A timestamp that comes with its own `offsetMinutes` must be formatted
  with it; see [time, dates and numbers](logic.md#time-dates-and-numbers).

The shape of every result is in [result shapes](result-shapes.md).

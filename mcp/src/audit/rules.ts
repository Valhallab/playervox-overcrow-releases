// The rules of the audit. Each one reads the widget as data and reports
// findings with a severity, where, why, how to fix it, and an example from
// a reference widget. Thresholds come from the documented limits
// (content/reference/limits.json), never from copies.
//
// Severities: high = a real risk or a refusal at review; medium = more
// authority or cost than the widget seems to need; low = advice. Patterns
// the reference widgets use on purpose are not reported: timers left
// running while the widget is hidden (the host does not tick them),
// one-shot retries and watchdogs, slice-by-slice parsing.

import { domainToUnicode } from "node:url";
import { limit, permissionsTable, secretRoutes } from "../content.js";
import { ID_FORMS, isPlaceholderId, isReservedId } from "../ids.js";
import {
  callArguments,
  calls,
  enclosing,
  evaluate,
  type FunctionRange,
  functions,
  numericConstants,
  type Token,
} from "./lexer.js";
import { infiniteAnimations, viewFacts, type WidgetProject } from "./project.js";

export type Severity = "high" | "medium" | "low";
export type Area = "security" | "lightness";

export interface ExampleRef {
  widget: string;
  file: string;
  /** A line of that file that starts the example. */
  find: string;
}

export interface Finding {
  rule: string;
  area: Area;
  severity: Severity;
  file: string | null;
  line: number | null;
  message: string;
  fix: string;
  example?: ExampleRef;
}

const GESTURE_EVENTS = new Set(["activate", "contextmenu", "keydown", "input", "change", "submit"]);
const KIB = 1024;

interface Context {
  project: WidgetProject;
  tokens: Token[];
  ranges: FunctionRange[];
  constants: Map<string, number>;
  strings: string[];
  view: ReturnType<typeof viewFacts>;
  findings: Finding[];
  logicFile: string;
}

function add(context: Context, finding: Finding): void {
  context.findings.push(finding);
}

const permissionsOf = (project: WidgetProject): Record<string, unknown> =>
  (project.manifest?.permissions as Record<string, unknown> | undefined) ?? {};

/** True when the logic or the view uses the dotted service name. */
function usesService(context: Context, service: string): boolean {
  const formIntent = /^form (.+)$/.exec(service)?.[1];
  if (formIntent) return context.view.intents.some((intent) => intent.name === formIntent);
  const path = service.split(".");
  if (calls(context.tokens, path).length > 0) return true;
  // `call("x.y")`, `subscribe("x.y", …)` or a member reference passed around.
  if (context.strings.includes(service)) return true;
  const joined = context.tokens
    .map((token) => (token.kind === "identifier" || token.value === "." ? token.value : " "))
    .join("");
  return joined.split(" ").some((chain) => chain === service || chain.startsWith(`${service}.`));
}

// ── Security ─────────────────────────────────────────────────────────────

function unusedAuthority(context: Context): void {
  const permissions = permissionsOf(context.project);
  const table = permissionsTable();
  const capabilities = Array.isArray(permissions.capabilities)
    ? (permissions.capabilities as string[])
    : [];
  for (const capability of capabilities) {
    const services = table.capabilities[capability]?.services ?? [];
    if (services.length > 0 && !services.some((entry) => usesService(context, entry.service))) {
      add(context, {
        rule: "unused-capability",
        area: "security",
        severity: "high",
        file: "manifest.json",
        line: null,
        message: `The manifest asks for the capability ${capability}, but the widget never uses it (${services.map((s) => s.service).join(", ")}).`,
        fix: `Remove ${capability} from permissions.capabilities: every capability needs the user's consent and widens what the widget may reach.`,
      });
    }
  }
  const checks: { key: string; on: boolean; services: string[]; name: string }[] = [
    {
      key: "storage",
      on: permissions.storage === true,
      services: ["storage.get", "storage.set", "storage.remove", "storage.keys"],
      name: "storage",
    },
    {
      key: "clipboardWrite",
      on: permissions.clipboardWrite === true,
      services: ["clipboard.writeText"],
      name: "clipboardWrite",
    },
    {
      key: "network",
      on: Array.isArray(permissions.network) && (permissions.network as unknown[]).length > 0,
      services: ["http.fetch"],
      name: "network",
    },
    {
      key: "links",
      on: Array.isArray(permissions.links) && (permissions.links as unknown[]).length > 0,
      services: ["links.open"],
      name: "links",
    },
  ];
  for (const check of checks) {
    if (check.on && !check.services.some((service) => usesService(context, service))) {
      add(context, {
        rule: "unused-permission",
        area: "security",
        severity: "high",
        file: "manifest.json",
        line: null,
        message: `The manifest declares ${check.name}, but the logic never calls ${check.services.join(" or ")}.`,
        fix: `Remove permissions.${check.key}. Declare only what the widget uses: each permission is shown to the user and checked at review.`,
      });
    }
  }
  // Game events are judged per game: the features of a game need one of
  // that game's services, and following another game does not count. The
  // permissions table names each game's services; a game it does not know
  // is the manifest check's business.
  const services = (table.permissions.gameEvents?.services ?? []).map((entry) => entry.service);
  const games = new Map<string, string[]>();
  for (const feature of Array.isArray(permissions.gameEvents) ? permissions.gameEvents : []) {
    if (typeof feature !== "string") continue;
    const game = feature.split(".", 1)[0] as string;
    games.set(game, [...(games.get(game) ?? []), feature]);
  }
  for (const [game, features] of games) {
    const ofGame = services.filter((service) => service.startsWith(`gameEvents.${game}.`));
    if (ofGame.length === 0 || ofGame.some((service) => usesService(context, service))) continue;
    const service = `gameEvents.${game}.subscribe`;
    add(context, {
      rule: "unused-permission",
      area: "security",
      severity: "high",
      file: "manifest.json",
      line: null,
      message: `The manifest declares ${features.join(", ")} in gameEvents, but the logic never calls ${service}.`,
      fix: `Follow the game with ${service}, or remove ${features.join(", ")} from permissions.gameEvents. Declare only what the widget uses: each feature is shown to the user and checked at review.`,
    });
  }
}

interface ParameterConstraint {
  type?: unknown;
  maxLength?: unknown;
  values?: unknown;
}

interface NetworkRule {
  origin?: unknown;
  method?: unknown;
  path?: unknown;
  pathParams?: Record<string, ParameterConstraint>;
  queryParams?: Record<string, ParameterConstraint>;
  maxResponseBytes?: unknown;
  account?: unknown;
}

/** The static start of a route path, before its first `{parameter}`. */
function staticPrefix(path: string): string {
  const index = path.indexOf("{");
  return index < 0 ? path : path.slice(0, index);
}

/** The string or template chunks that mention `text`, with their token index. */
function literalIndexes(context: Context, text: string): number[] {
  const out: number[] = [];
  context.tokens.forEach((token, index) => {
    if ((token.kind === "string" || token.kind === "template") && token.value.includes(text))
      out.push(index);
  });
  return out;
}

function networkRules(context: Context): void {
  const rules = (permissionsOf(context.project).network as NetworkRule[] | undefined) ?? [];
  if (!Array.isArray(rules) || rules.length === 0) return;
  const origins = new Set(rules.map((rule) => String(rule.origin ?? "")));
  const defaultBound = limit("MAX_HTTP_RESPONSE_BYTES");
  const firstOfRoute = new Map<string, number>();
  rules.forEach((rule, index) => {
    const where = `permissions.network[${index}]`;
    const origin = String(rule.origin ?? "");
    const path = String(rule.path ?? "");
    const method = String(rule.method ?? "GET");
    const route = `${method} ${origin}${path}`;
    const host = origin.replace(/^https:\/\//, "");
    const prefix = staticPrefix(path);
    const usesOrigin = context.strings.some((value) => value.includes(host));
    const usesPath =
      prefix === "/" || context.strings.some((value) => value.includes(prefix.replace(/\/$/, "")));
    if (!usesOrigin || !usesPath) {
      add(context, {
        rule: "unused-route",
        area: "security",
        severity: "medium",
        file: "manifest.json",
        line: null,
        message: `${where} (${route}) does not appear in the logic: no text of the logic names ${usesOrigin ? prefix : host}.`,
        fix: "Remove the routes the widget does not request. If the URL is built elsewhere, keep the route and ignore this finding.",
      });
    }
    if (rule.maxResponseBytes === undefined) {
      add(context, {
        rule: "unbounded-response",
        area: "security",
        severity: "medium",
        file: "manifest.json",
        line: null,
        message: `${where} (${route}) has no maxResponseBytes: responses up to ${defaultBound / KIB / KIB} MiB are accepted.`,
        fix: "Set maxResponseBytes a little above the largest response this route really returns (measure it). A tight bound limits memory and what a compromised server can send.",
        example: {
          widget: "warframe-market",
          file: "manifest.json",
          find: '"path": "/v2/versions"',
        },
      });
    }
    if (returnsSecrets(origin, rule)) {
      const withAccount = typeof rule.account === "string";
      add(context, {
        rule: "token-route",
        area: "security",
        severity: withAccount ? "high" : "medium",
        file: "manifest.json",
        line: null,
        message: withAccount
          ? `${where} (${route}) looks like a route that creates, lists or returns keys or tokens, and it carries the account's secret.`
          : `${where} (${route}) looks like a route that creates, lists or returns keys or tokens.`,
        fix: "A widget never requests such a route: its answer would hand a secret to the widget's code, and the review refuses it. Remove the route; PlayerVox OverCrow handles keys and sign-in itself (permissions.accounts).",
      });
    }
    const first = firstOfRoute.get(route);
    if (first === undefined) firstOfRoute.set(route, index);
    else
      add(context, {
        rule: "same-route",
        area: "security",
        severity: "medium",
        file: "manifest.json",
        line: null,
        message: `${where} is on the route of permissions.network[${first}] (${route}): OverCrow allows what either rule allows.`,
        fix: "Keep one rule per route, with the parameters and the response bound the widget needs: the reviewer reads them as one route.",
      });
    for (const name of Object.keys(rule.pathParams ?? {})) {
      if (!Object.hasOwn(rule.queryParams ?? {}, name)) continue;
      add(context, {
        rule: "path-and-query-name",
        area: "security",
        severity: "medium",
        file: "manifest.json",
        line: null,
        message: `${where} names ${name} in both pathParams and queryParams.`,
        fix: "Give the path parameter and the query parameter different names: they are two separate constraints, easy to read as one.",
      });
    }
    if (
      origin === "https://api.steampowered.com" &&
      path.toLowerCase().startsWith("/ieconservice/")
    ) {
      add(context, {
        rule: "trade-route",
        area: "security",
        severity: "high",
        file: "manifest.json",
        line: null,
        message: `${where} (${route}) reaches Steam's item trades (IEconService).`,
        fix: "A widget never touches Steam item trades: with the user's key, these routes read and cancel trade offers, the base of the Steam API key scam. Remove the route.",
      });
    }
    if (method !== "GET") {
      add(context, {
        rule: "sends-data",
        area: "security",
        severity: "low",
        file: "manifest.json",
        line: null,
        message: `${where} uses ${method}: the widget sends data to ${host}.`,
        fix: "Send only what the feature needs, never the user's data without a reason, and say in listing.json what is sent and why.",
      });
    }
    for (const [kind, params] of [
      ["path", rule.pathParams],
      ["query", rule.queryParams],
    ] as const) {
      for (const [name, constraint] of Object.entries(params ?? {})) {
        const maxLength = Number(constraint?.maxLength ?? 0);
        if (constraint?.type === "string" && maxLength > 64) {
          add(context, {
            rule: "broad-parameter",
            area: "security",
            severity: "low",
            file: "manifest.json",
            line: null,
            message: `${where}: the ${kind} parameter ${name} accepts any text up to ${maxLength} characters.`,
            fix: 'Constrain it more tightly: "enum" for a fixed set, "integer" with min and max, or "slug" with a short maxLength.',
            example: { widget: "weather", file: "manifest.json", find: '"units"' },
          });
        }
      }
    }
  });
  if (origins.size > 2) {
    add(context, {
      rule: "many-origins",
      area: "security",
      severity: "low",
      file: "manifest.json",
      line: null,
      message: `The widget reaches ${origins.size} different servers.`,
      fix: "Each server is a party that learns when the user plays. Keep only the ones the feature needs.",
    });
  }
}

/** What the schema keeps for the services PlayerVox OverCrow integrates
 * itself: their domains, an origin outside them, their names and clients. */
const INTEGRATED_SERVICE_DOMAINS = [
  "steampowered.com",
  "steamcommunity.com",
  "steamstatic.com",
  "steam-api.com",
  "steamgames.com",
  "steamcontent.com",
  "steamusercontent.com",
  "valvesoftware.com",
  "twitch.tv",
  "jtvnw.net",
  "twitchcdn.net",
  "twitchsvc.net",
];
const INTEGRATED_SERVICE_HOSTS = new Set(["steamcdn-a.akamaihd.net"]);
const INTEGRATED_SERVICE_IDS = new Set(["steam", "twitch"]);
const INTEGRATED_SERVICE_NAMES = ["steam", "valve", "twitch"];
const INTEGRATED_SERVICE_CLIENTS = new Set(["4mnhecoh0nif054yubgwkkj2k7bma2"]);

/** Whether a URL or origin is under an integrated service's domains. */
function servicesAddress(url: string): boolean {
  const host = (url.replace(/^https?:\/\//i, "").split(/[/:?#]/)[0] ?? "").toLowerCase();
  return (
    INTEGRATED_SERVICE_HOSTS.has(host) ||
    INTEGRATED_SERVICE_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`))
  );
}

/** A name folded as the schema reads it: ASCII letters, digits as letters, `vv` as `w`, `rn` as `m`. */
function readsAsAny(name: string, words: readonly string[]): boolean {
  const folded = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .replace(/vv/g, "w")
    .replace(/0/g, "o")
    .replace(/[1i]/g, "l")
    .replace(/3/g, "e")
    .replace(/4/g, "a")
    .replace(/5/g, "s")
    .replace(/7/g, "t")
    .replace(/8/g, "b")
    .replace(/rn/g, "m");
  return words.some((word) => folded.includes(word.replace(/i/g, "l")));
}

const readsAsService = (name: string): boolean => readsAsAny(name, INTEGRATED_SERVICE_NAMES);

/** What a host or an ID may read as, as admit's hints read it: an
 * integrated service (its names and Twitch's CDNs) or PlayerVox's own
 * names (the reserved handle words). */
const READ_AS: { name: string; words: string[] }[] = [
  { name: "Steam", words: ["steam", "valve"] },
  { name: "Twitch", words: ["twitch", "ttvnw", "jtvnw"] },
  { name: "PlayerVox", words: ["playervox"] },
  { name: "OverCrow", words: ["overcrow"] },
  { name: "Valhallab", words: ["valhallab"] },
];

function serviceReadIn(text: string): string | undefined {
  return READ_AS.find((entry) => readsAsAny(text, entry.words))?.name;
}

/** A host with each `xn--` label decoded, as a browser shows it; "" without one. */
function idnaDecoded(host: string): string {
  return host.split(".").some((label) => label.startsWith("xn--")) ? domainToUnicode(host) : "";
}

const hostOf = (url: string): string =>
  (url.replace(/^https?:\/\//i, "").split(/[/:?#]/)[0] ?? "").toLowerCase();

/** Words of a scope's name that say it changes the account (as admit reads them). */
const WRITE_WORDS = new Set([
  "admin",
  "ban",
  "create",
  "delete",
  "edit",
  "manage",
  "modify",
  "post",
  "publish",
  "remove",
  "send",
  "update",
  "upload",
  "write",
]);

/** A declared account on Steam or Twitch: OverCrow integrates them itself,
 * and refuses a widget's own account on their names, addresses or clients. */
function integratedServiceAccount(context: Context): void {
  const accounts = permissionsOf(context.project).accounts;
  if (!Array.isArray(accounts)) return;
  accounts.forEach((entry, index) => {
    if (typeof entry !== "object" || entry === null || "service" in entry) return;
    const declared = entry as Record<string, unknown>;
    const key = (declared.key ?? {}) as Record<string, unknown>;
    const oauth = (declared.oauth ?? {}) as Record<string, unknown>;
    const urls = [
      ...(Array.isArray(declared.origins) ? declared.origins.map(String) : []),
      ...[
        key.page,
        oauth.authorize,
        oauth.token,
        oauth.device,
        oauth.verify,
        oauth.revoke,
        oauth.validate,
      ]
        .filter((url) => typeof url === "string")
        .map(String),
    ];
    const imitates =
      INTEGRATED_SERVICE_IDS.has(String(declared.id ?? "")) ||
      readsAsService(String(declared.name ?? "")) ||
      INTEGRATED_SERVICE_CLIENTS.has(String(oauth.clientId ?? "")) ||
      urls.some(servicesAddress);
    if (!imitates) return;
    add(context, {
      rule: "integrated-service",
      area: "security",
      severity: "high",
      file: "manifest.json",
      line: null,
      message: `permissions.accounts[${index}] declares the widget's own account on Steam or Twitch (its ID, name, addresses or client).`,
      fix: "Steam and Twitch are services PlayerVox OverCrow integrates itself: the player connects them once, and a widget cannot declare its own account on them or use their addresses, names or clients (OverCrow refuses the manifest).",
    });
  });
}

/** The key formats of the services OverCrow integrates (the schema's table). */
const INTEGRATED_SERVICE_KEYS = [{ service: "Steam", charset: "hex", min: 32, max: 32 }];

/** Whether a key charset allows the ASCII character `code`. */
function charsetAllows(charset: string, code: number): boolean {
  const character = String.fromCharCode(code);
  const alnum = /^[A-Za-z0-9]$/.test(character);
  switch (charset) {
    case "hex":
      return /^[0-9A-Fa-f]$/.test(character);
    case "alnum":
      return alnum;
    case "base64url":
      return alnum || "-_=".includes(character);
    case "base64":
      return alnum || "+/=".includes(character);
    case "printable":
      return code >= 0x21 && code <= 0x7e;
    default:
      return false;
  }
}

/** Words of OverCrow's own labels an account name must not imitate. */
const HOST_LABEL_WORDS = [
  "builtin",
  "certifie",
  "integrated",
  "integre",
  "official",
  "officiel",
  "verifie",
];
const CHECK_MARKS = /[\u2611\u2705\u2713\u2714]/u;

/** `%XX` decoded twice: a redirect may be escaped twice. */
function percentDecode(text: string): string {
  const once = (value: string) =>
    value.replace(/%([0-9A-Fa-f]{2})/g, (_, hex: string) =>
      String.fromCharCode(Number.parseInt(hex, 16)),
    );
  return once(once(text));
}

/** Whether the static query of a key page carries an address. */
function carriesAnAddress(query: string): boolean {
  const decoded = percentDecode(query).toLowerCase();
  return (
    /[/:]/.test(decoded) ||
    decoded.includes("http") ||
    decoded.includes("www.") ||
    decoded.split(/[&=]/).some((value) => value !== "" && servicesAddress(value))
  );
}

/** What a reviewer looks at closely in a declared account: a key shaped
 * like a Steam key, a key page that leads elsewhere, an address or a name
 * that reads as a service or as OverCrow's own labels. */
function declaredAccountHints(context: Context): void {
  const accounts = permissionsOf(context.project).accounts;
  if (!Array.isArray(accounts)) return;
  accounts.forEach((entry, index) => {
    if (typeof entry !== "object" || entry === null || "service" in entry) return;
    const where = `permissions.accounts[${index}]`;
    const declared = entry as Record<string, unknown>;
    const key = (declared.key ?? {}) as Record<string, unknown>;
    const format = (key.format ?? {}) as Record<string, unknown>;
    const oauth = (declared.oauth ?? {}) as Record<string, unknown>;
    const finding = (rule: string, severity: Severity, message: string, fix: string) =>
      add(context, {
        rule,
        area: "security",
        severity,
        file: "manifest.json",
        line: null,
        message,
        fix,
      });
    const [charset, min, max] = [
      String(format.charset ?? ""),
      Number(format.minLength),
      Number(format.maxLength),
    ];
    for (const theirs of INTEGRATED_SERVICE_KEYS) {
      // A wider charset holds theirs (hex is within letters and digits).
      const holds = Array.from({ length: 128 }, (_, code) => code).every(
        (code) => !charsetAllows(theirs.charset, code) || charsetAllows(charset, code),
      );
      if (holds && min <= theirs.min && max >= theirs.max)
        finding(
          "service-key-format",
          "medium",
          `${where}: its key has the format of ${theirs.service} keys (${theirs.min} ${theirs.charset} characters).`,
          `The reviewer opens the key page and refuses a widget that sends the player to fetch a ${theirs.service} key. Give the format your service's keys really have.`,
        );
    }
    const page = typeof key.page === "string" ? key.page : "";
    const query = page.includes("?") ? page.slice(page.indexOf("?") + 1) : "";
    if (query && carriesAnAddress(query))
      finding(
        "address-in-key-page",
        "high",
        `${where}: the key page carries an address in its query (${page}).`,
        "Link the page of your service where a player gets a key, directly: never a redirect, a search engine or a link shortener.",
      );
    const urls = [
      ...(Array.isArray(declared.origins) ? declared.origins.map(String) : []),
      page,
      ...[oauth.authorize, oauth.token, oauth.device, oauth.verify, oauth.revoke, oauth.validate]
        .filter((url) => typeof url === "string")
        .map(String),
    ].filter((url) => url !== "" && !servicesAddress(url));
    const name = String(declared.name ?? "");
    if (declared.mode === "oauth" && typeof oauth.token === "string") {
      const device = oauth.flow === "device";
      const page = hostOf(String((device ? oauth.verify : oauth.authorize) ?? ""));
      const token = hostOf(oauth.token);
      finding(
        "oauth-pages",
        "low",
        device
          ? `${where}: the OAuth account ${name} has the player enter a code at ${page} and gets its tokens from ${token}.`
          : `${where}: the OAuth account ${name} signs the player in at ${page} and gets its tokens from ${token}.`,
        "The reviewer signs in with a test account and notes where each page ends and which application the consent page names: keep the sign-in page and the token endpoint at the service the account is for, never a page that redirects to an integrated service or to another provider, and ask for the declared scopes only.",
      );
      const scopes = Array.isArray(oauth.scopes) ? (oauth.scopes as Record<string, unknown>[]) : [];
      for (const scope of scopes) {
        const scopeName = String(scope?.name ?? "");
        if (scope?.access === "read" && routeWords(scopeName).some((word) => WRITE_WORDS.has(word)))
          finding(
            "read-scope-writes",
            "medium",
            `${where}: the scope ${scopeName} is declared read, but its name says it changes the account.`,
            "Declare write a scope that changes the account: the player is told so before granting it, and the reviewer checks what the scope allows.",
          );
      }
    }
    const hosts = new Set(urls.map(hostOf));
    for (const host of hosts) {
      const decoded = idnaDecoded(host);
      const service = serviceReadIn(host) ?? (decoded ? serviceReadIn(decoded) : undefined);
      if (!service) continue;
      const shown = decoded ? `${decoded} (${host})` : host;
      finding(
        "service-name-in-host",
        "medium",
        `${where}: the address ${shown} reads as ${service}.`,
        `Use your service's own addresses: the reviewer checks that an address that reads as ${service} belongs to you.`,
      );
    }
    const id = String(declared.id ?? "");
    const idService = serviceReadIn(id);
    if (idService)
      finding(
        "service-name-in-id",
        "medium",
        `${where}: the ID ${id} reads as ${idService}.`,
        `Name the account after your own service: an ID that reads as ${idService} misleads the review.`,
      );
    if (readsAsAny(name, HOST_LABEL_WORDS) || CHECK_MARKS.test(name))
      finding(
        "service-label-name",
        "high",
        `${where}: the name ${name} imitates a label of OverCrow (integrated, official, verified).`,
        "Name the account with your service's plain name: OverCrow marks integrated services itself, and the review refuses a name that imitates it.",
      );
  });
}

/** Words of a path, a parameter name or a value that name keys, tokens or
 * sign-in steps, split on separators and case changes (as `admit` does). */
const SECRET_ROUTE_WORDS = new Set([
  "authorize",
  "credential",
  "credentials",
  "introspect",
  "oauth",
  "oauth2",
  "passwd",
  "password",
  "passwords",
  "revoke",
  "secret",
  "secrets",
  "token",
  "tokens",
]);

/** Compounds found in the letters and digits alone (`stream_key`, `Access-Tokens`). */
const SECRET_ROUTE_COMPOUNDS = [
  "accesskey",
  "accesstoken",
  "apikey",
  "authtoken",
  "bearertoken",
  "clientsecret",
  "credential",
  "idtoken",
  "passwd",
  "password",
  "privatekey",
  "refreshtoken",
  "secretkey",
  "sessionkey",
  "sessiontoken",
  "signingkey",
  "streamkey",
];

/** Lowercase words: runs of letters and digits, split before an uppercase letter that follows a lowercase one or a digit. */
function routeWords(text: string): string[] {
  return text
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

function speaksOfSecret(text: string): boolean {
  const folded = text.toLowerCase().replace(/[^a-z0-9]/g, "");
  const words = routeWords(text);
  return (
    SECRET_ROUTE_COMPOUNDS.some((compound) => folded.includes(compound)) ||
    words.some(
      (word, index) =>
        SECRET_ROUTE_WORDS.has(word) ||
        (word === "api" && (words[index + 1] === "key" || words[index + 1] === "keys")),
    ) ||
    ["key", "keys"].includes(text.toLowerCase())
  );
}

/** Whether a route seems to create, list or return keys or tokens: by its
 * path, its segments, its parameter names and its `enum` values (each one
 * in its place in the path too). */
/** Whether a path segment of `rule` may be `known` (lowercase): the
 * segment itself, or a parameter that may be it (an `enum` that holds it,
 * any type but an integer), as admit reads it. */
function segmentMayBe(rule: NetworkRule, segment: string, known: string): boolean {
  const name = /^\{(.+)\}$/.exec(segment)?.[1];
  if (name === undefined) return segment.toLowerCase() === known;
  const constraint = rule.pathParams?.[name];
  if (constraint?.type === "enum")
    return (Array.isArray(constraint.values) ? constraint.values : []).some(
      (value) => String(value).toLowerCase() === known,
    );
  if (constraint?.type === "integer") return /^[0-9]+$/.test(known);
  return true;
}

/** Whether `rule` may reach a route a service is known to answer secrets
 * on: admit's table (cli/src/secret_routes.json), shipped in the content,
 * compared segment by segment, whatever the case and a final slash. */
function knownSecretRoute(origin: string, rule: NetworkRule): boolean {
  const segments = String(rule.path ?? "")
    .split("/")
    .filter(Boolean);
  return secretRoutes().some((route) => {
    const known = route.path.split("/").filter(Boolean);
    return (
      route.origin === origin.toLowerCase() &&
      known.length > 0 &&
      segments.length >= known.length &&
      segments
        .slice(segments.length - known.length)
        .every((segment, index) => segmentMayBe(rule, segment, known[index] ?? ""))
    );
  });
}

function returnsSecrets(origin: string, rule: NetworkRule): boolean {
  const path = String(rule.path ?? "");
  if (knownSecretRoute(origin, rule)) return true;
  const texts = [path, ...path.split("/")];
  for (const params of [rule.pathParams, rule.queryParams]) {
    for (const [name, constraint] of Object.entries(params ?? {})) {
      texts.push(name);
      const values = Array.isArray(constraint?.values) ? constraint.values : [];
      for (const value of values) {
        texts.push(String(value), path.replace(`{${name}}`, String(value)));
      }
    }
  }
  return texts.some(speaksOfSecret);
}

/** Labels of a text field that ask for a key, a token or a password. */
const SECRET_FIELD_PATTERNS: RegExp[] = [
  /\bapi[\s_-]?keys?\b/i,
  /\b(?:access|auth|oauth|bearer|personal|api|refresh|session)[\s_-]+tokens?\b/i,
  /\b(?:paste|enter|your)\s+(?:the\s+|your\s+)?(?:api\s+)?(?:key|token)s?\b/i,
  /\bpass(?:word|phrase)s?\b/i,
  /\b(?:client|api)[\s_-]?secrets?\b/i,
  /\bsecret\s+(?:key|token)s?\b/i,
  /\bmots?\s+de\s+passe\b/i,
  /\bcl[ée]s?\s+(?:d['’]\s?)?api\b/i,
  /\bcl[ée]s?\s+(?:secr[èe]te|personnelle|d['’]acc[èe]s)/i,
  /\bjetons?\s+(?:d['’]\s?)?(?:acc[èe]s|api|authentification)/i,
  /\b(?:votre|collez|saisissez|entrez)\s+(?:votre\s+)?(?:cl[ée]|jeton)/i,
];

/** The locale messages of the project, by key, every language merged. */
function localeTexts(project: WidgetProject): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const file of project.files) {
    if (!/^locales\/[a-z]{2}(-[A-Z]{2})?\.json$/.test(file.path) || file.text === null) continue;
    let messages: unknown;
    try {
      messages = JSON.parse(file.text);
    } catch {
      continue;
    }
    if (typeof messages !== "object" || messages === null) continue;
    for (const [key, value] of Object.entries(messages)) {
      if (typeof value === "string") out.set(key, [...(out.get(key) ?? []), value]);
    }
  }
  return out;
}

/** A `field` or `textarea` whose label or placeholder asks for a secret:
 * every keystroke of a widget field reaches the widget's code. */
function asksForSecret(context: Context): void {
  const view = context.project.view;
  if (!view || view.length > 256 * 1024) return;
  const messages = localeTexts(context.project);
  view.split("\n").forEach((full, index) => {
    const text = full.slice(0, 4096);
    for (const tag of text.matchAll(/<(?:field|textarea)\b[^>]*>/g)) {
      const shown: string[] = [];
      for (const attribute of tag[0].matchAll(
        /\b(?:label|placeholder)=(?:"([^"]*)"|\{\s*t\(\s*"([^"]+)"\s*\)\s*\})/g,
      )) {
        if (attribute[1] !== undefined) shown.push(attribute[1]);
        if (attribute[2] !== undefined) shown.push(...(messages.get(attribute[2]) ?? []));
      }
      if (!shown.some((label) => SECRET_FIELD_PATTERNS.some((pattern) => pattern.test(label))))
        continue;
      add(context, {
        rule: "asks-for-secret",
        area: "security",
        severity: "high",
        file: "view.ocml",
        line: index + 1,
        message: "A field of the widget asks for a key, a token or a password.",
        fix: "Never ask for a key, a token or a password in a widget field: every keystroke reaches the widget's code, and the field shows on a stream (publication rule 3.5). Declare the account in permissions.accounts: PlayerVox OverCrow asks for the key or the sign-in in its own panel and keeps it.",
      });
      break;
    }
  });
}

/** Brace depth of the token at `index` (0 = top level of the module). */
function depthAt(tokens: readonly Token[], index: number): number {
  let depth = 0;
  for (let i = 0; i < index; i += 1) {
    const value = tokens[i]?.value;
    if (tokens[i]?.kind !== "punctuation") continue;
    if (value === "{") depth += 1;
    else if (value === "}") depth -= 1;
  }
  return depth;
}

/** `service` called outside the handler of a user action: OverCrow refuses it. */
function outsideGesture(
  context: Context,
  path: string[],
  report: (
    topLevel: boolean,
    owner: { name: string } | undefined,
  ) => {
    rule: string;
    message: string;
    fix: string;
    example?: ExampleRef;
  },
): void {
  for (const open of calls(context.tokens, path)) {
    const line = context.tokens[open]?.line ?? null;
    const owner = enclosing(context.ranges, open);
    const isGestureHandler = (name: string) =>
      [...(context.view.handlers.get(name) ?? [])].some((event) => GESTURE_EVENTS.has(event));
    let confirmed = owner !== undefined && isGestureHandler(owner.name);
    if (!confirmed && owner) {
      // One level up: a gesture handler that calls the owner.
      confirmed = context.ranges.some(
        (range) =>
          isGestureHandler(range.name) &&
          calls(context.tokens.slice(range.start, range.end), [owner.name]).length > 0,
      );
    }
    if (confirmed) continue;
    const topLevel = owner === undefined && depthAt(context.tokens, open) === 0;
    add(context, {
      ...report(topLevel, owner),
      area: "security",
      severity: topLevel ? "high" : "medium",
      file: context.logicFile,
      line,
    });
  }
}

function linkOutsideGesture(context: Context): void {
  outsideGesture(context, ["links", "open"], (topLevel, owner) => ({
    rule: "link-without-action",
    message: topLevel
      ? "links.open runs when the widget starts: it would open a page without the user asking."
      : owner
        ? `links.open is in ${owner.name}, which no button or key of the view calls directly.`
        : "links.open is in a callback (a timer, a subscription…) that no user action calls.",
    fix: "Open a page only in the handler of a user action (on:activate of a button that says where it leads): OverCrow refuses it otherwise (gesture_required).",
  }));
}

function clipboardOutsideGesture(context: Context): void {
  outsideGesture(context, ["clipboard", "writeText"], (topLevel, owner) => ({
    rule: "clipboard-without-action",
    message: topLevel
      ? "clipboard.writeText runs when the widget starts: it would write without the user asking."
      : owner
        ? `clipboard.writeText is in ${owner.name}, which no button or key of the view calls directly.`
        : "clipboard.writeText is in a callback (a timer, a subscription…) that no user action calls.",
    fix: "Write to the clipboard only in the handler of a user action (on:activate of a button): OverCrow refuses it otherwise (gesture_required), and the user must always know what is copied.",
    example: { widget: "warframe-market", file: "logic.ts", find: "export function copy(" },
  }));
}

const SCAN_WINDOW = 4096;
const SECRET_PATTERNS: { name: string; pattern: RegExp }[] = [
  { name: "a private key", pattern: /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY(?: BLOCK)?-----/ },
  { name: "a GitHub token", pattern: /\bgh[pousr]_[A-Za-z0-9]{30,}/ },
  { name: "an AWS access key", pattern: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: "a Slack token", pattern: /\bxox[baprs]-[A-Za-z0-9-]{20,}/ },
  { name: "an API key (sk-…)", pattern: /(^|[^\w-])sk-(?:proj-)?[A-Za-z0-9_-]{20,}/ },
  { name: "a Google API key", pattern: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { name: "an npm token", pattern: /\bnpm_[A-Za-z0-9]{36}\b/ },
  { name: "a Twitch or OAuth token", pattern: /\boauth:[a-z0-9]{30}\b/ },
  { name: "credentials in a URL", pattern: /\bhttps?:\/\/[^\s/:@"'`]+:[^\s/@"'`]+@[^\s"'`]+/ },
  {
    name: "a hard-coded secret",
    pattern:
      /\b(?:api[_-]?key|apikey|secret|client[_-]?secret|access[_-]?token|auth[_-]?token|password|bearer)\b["']?\s*[:=]\s*["'`][A-Za-z0-9_\-./+=]{16,}["'`]/i,
  },
];

function secrets(context: Context): void {
  for (const file of context.project.files) {
    const name = file.path.split("/").pop() ?? "";
    if (/^\.env(\..+)?$/.test(name) || name === ".npmrc") {
      add(context, {
        rule: "secret-file",
        area: "security",
        severity: "high",
        file: file.path,
        line: null,
        message: `${file.path} usually holds secrets: it must not stay in the widget folder.`,
        fix: "Move it out of the widget folder, and keep secrets out of the widget: anyone can read a widget's package.",
      });
    }
    if (file.text === null) continue;
    // Long lines (minified code) are read in overlapping windows: the
    // patterns then always run on bounded text.
    const lines = file.text
      .split("\n")
      .map((text) =>
        text.length <= SCAN_WINDOW
          ? [text]
          : Array.from({ length: Math.ceil(text.length / (SCAN_WINDOW - 256)) }, (_, i) =>
              text.slice(i * (SCAN_WINDOW - 256), i * (SCAN_WINDOW - 256) + SCAN_WINDOW),
            ),
      );
    for (const { name: what, pattern } of SECRET_PATTERNS) {
      const index = lines.findIndex((windows) => windows.some((text) => pattern.test(text)));
      if (index < 0) continue;
      add(context, {
        rule: "secret",
        area: "security",
        severity: "high",
        file: file.path,
        line: index + 1,
        message: `${file.path} seems to hold ${what}.`,
        fix: "Remove it, and revoke it at its provider: anyone can read a widget's package, and reviewers read its sources. A widget cannot keep a secret. To use the user's own key or sign-in at a service, declare the account in permissions.accounts: PlayerVox OverCrow keeps it and adds it to the routes that name the account.",
      });
    }
  }
}

function identity(context: Context): void {
  const id = String(context.project.manifest?.id ?? "");
  if (isReservedId(id)) {
    add(context, {
      rule: "reserved-id",
      area: "security",
      severity: "high",
      file: "manifest.json",
      line: null,
      message: `The ID ${id} is reserved for widgets published by PlayerVox.`,
      fix: `Use ${ID_FORMS}. The ID is final: it can never be changed or reused.`,
    });
  } else if (isPlaceholderId(id)) {
    add(context, {
      rule: "example-id",
      area: "security",
      severity: "medium",
      file: "manifest.json",
      line: null,
      message: `The ID ${id} is a placeholder copied from an example.`,
      fix: `Before you submit, choose ${ID_FORMS}. The ID is final: keep it for every version.`,
    });
  }
  const files = new Set(context.project.files.map((file) => file.path));
  if (!files.has("LICENSE")) {
    add(context, {
      rule: "license-missing",
      area: "security",
      severity: "medium",
      file: null,
      line: null,
      message: "The widget has no LICENSE file.",
      fix: "Add a LICENSE file with the text of your licence: any licence is accepted, including all rights reserved (create_widget writes the MIT licence).",
    });
  }
}

// ── Lightness ────────────────────────────────────────────────────────────

function timerValue(context: Context, args: Token[][]): number | undefined {
  const first = args[0];
  return first ? evaluate(first, context.constants) : undefined;
}

/** Rule 4.2 of the publication rules: at most one call per minute and per route, unless justified. */
const RULE_4_2_MS = 60_000;

/**
 * The network routes (`network:METHOD origin+path`, the permission keys)
 * that submission.json does not justify with a text.
 */
function unjustifiedRoutes(project: WidgetProject): string[] {
  const rules = (permissionsOf(project).network as NetworkRule[] | undefined) ?? [];
  if (!Array.isArray(rules)) return [];
  const justified = new Set<string>();
  const text = project.files.find((file) => file.path === "submission.json")?.text;
  if (text) {
    try {
      const submission = JSON.parse(text) as { justifications?: unknown };
      for (const item of Array.isArray(submission.justifications)
        ? submission.justifications
        : []) {
        const { permission, text: why } = (item ?? {}) as { permission?: unknown; text?: unknown };
        if (typeof permission === "string" && typeof why === "string" && why.trim() !== "")
          justified.add(permission);
      }
    } catch {
      // An unreadable submission.json justifies nothing.
    }
  }
  return rules
    .map(
      (rule) =>
        `network:${String(rule.method ?? "GET")} ${String(rule.origin ?? "")}${String(rule.path ?? "")}`,
    )
    .filter((key) => !justified.has(key));
}

function fastTimers(context: Context): void {
  const usesNetwork = calls(context.tokens, ["http", "fetch"]).length > 0;
  for (const open of calls(context.tokens, ["timers", "every"])) {
    const value = timerValue(context, callArguments(context.tokens, open));
    const line = context.tokens[open]?.line ?? null;
    if (value === undefined) continue;
    if (value < 1000) {
      add(context, {
        rule: "fast-timer",
        area: "lightness",
        severity: value < 250 ? "medium" : "low",
        file: context.logicFile,
        line,
        message: `A timer runs the logic every ${value} ms (${Math.round(1000 / Math.max(value, 1))} times a second).`,
        fix: 'Let the host do the ticking: <elapsed> counts time without any logic, timers.atEach("second") follows the clock, and style animations run without the logic. Keep a fast timer only while something really moves.',
        example: { widget: "stopwatch", file: "view.ocml", find: "<elapsed" },
      });
    }
    if (usesNetwork && value < RULE_4_2_MS) {
      const unjustified = unjustifiedRoutes(context.project);
      const missing =
        unjustified.length === 0
          ? ""
          : ` submission.json justifies no faster cadence for ${unjustified.slice(0, 3).join(", ")}${unjustified.length > 3 ? ` and ${unjustified.length - 3} more` : ""}.`;
      add(context, {
        rule: "fast-polling",
        area: "lightness",
        // Justified for every route: the reviewer weighs it (rule 4.2).
        severity: unjustified.length === 0 ? "low" : "medium",
        file: context.logicFile,
        line,
        message: `A timer repeats every ${value} ms in a widget that uses the network: if it requests the network, it polls a server ${Math.round(60_000 / value)} times a minute. Below 60 s per route, rule 4.2 needs a justification that PlayerVox accepts and that the service allows.${missing}`,
        fix: "Refresh each route once a minute at most, or justify the faster cadence of each route in submission.json (the service must allow it). Back off after a failure (×2 up to ×8), and refresh only while the data is shown.",
        example: {
          widget: "warframe-market",
          file: "logic.ts",
          find: "export function refreshInterval(",
        },
      });
    }
  }
}

/** The `as` of an `http.fetch` call: "json", "text", "bytes", "image" or undefined. */
function fetchAs(tokens: readonly Token[], open: number): string | undefined {
  const options = callArguments(tokens, open)[1] ?? [];
  for (let index = 0; index + 2 < options.length; index += 1) {
    if (
      options[index]?.value === "as" &&
      options[index + 1]?.value === ":" &&
      options[index + 2]?.kind === "string"
    ) {
      return options[index + 2]?.value;
    }
  }
  return undefined;
}

function largeResponses(context: Context): void {
  const rules = (permissionsOf(context.project).network as NetworkRule[] | undefined) ?? [];
  if (!Array.isArray(rules)) return;
  const threshold = 256 * KIB;
  rules.forEach((rule, index) => {
    const bound =
      typeof rule.maxResponseBytes === "number"
        ? rule.maxResponseBytes
        : limit("MAX_HTTP_RESPONSE_BYTES");
    if (bound <= threshold) return;
    const prefix = staticPrefix(String(rule.path ?? "")).replace(/\/$/, "");
    for (const literal of literalIndexes(context, prefix)) {
      // The fetch that requests this route: in the same call, or in the
      // function that the literal is passed to (one level).
      const owner = enclosing(context.ranges, literal);
      const scope = owner ? context.tokens.slice(owner.start, owner.end) : context.tokens;
      let as = calls(scope, ["http", "fetch"])
        .map((open) => fetchAs(scope, open))
        .find((value) => value !== undefined);
      if (as === undefined) {
        // `getText("/v2/items")`: look into the called function.
        for (let back = literal - 1; back >= Math.max(0, literal - 3); back -= 1) {
          const token = context.tokens[back];
          if (token?.value === "(" && context.tokens[back - 1]?.kind === "identifier") {
            const callee = context.ranges.find(
              (range) => range.name === context.tokens[back - 1]?.value,
            );
            if (callee) {
              const body = context.tokens.slice(callee.start, callee.end);
              as = calls(body, ["http", "fetch"])
                .map((open) => fetchAs(body, open))
                .find((value) => value !== undefined);
            }
            break;
          }
        }
      }
      if (as === "json") {
        add(context, {
          rule: "large-response-one-turn",
          area: "lightness",
          severity: "medium",
          file: context.logicFile,
          line: context.tokens[literal]?.line ?? null,
          message: `permissions.network[${index}] allows responses up to ${Math.round(bound / KIB)} KiB, and the logic receives it as JSON: the whole body is parsed in one turn of the logic (${limit("VM_TURN_BUDGET_MS")} ms budget) and held in memory at once.`,
          fix: 'Lower maxResponseBytes if the real responses are small. For large ones, ask for as: "text" and parse it slice by slice over several turns (timers.after between slices), keeping only the fields you show.',
          example: {
            widget: "warframe-market",
            file: "logic.ts",
            find: "export class CatalogScanner",
          },
        });
        return;
      }
    }
  });
}

/** Arrays that live across turns: `state.x` and module-level `let/const x = []`. */
function unboundedLists(context: Context): void {
  const { tokens } = context;
  const moduleArrays = new Set<string>();
  let depth = 0;
  tokens.forEach((token, index) => {
    if (token.value === "{") depth += 1;
    if (token.value === "}") depth -= 1;
    if (depth !== 0 || (token.value !== "let" && token.value !== "const")) return;
    // `const name = [` or `const name: Type[] = [`.
    for (let j = index + 2; j < Math.min(tokens.length - 1, index + 14); j += 1) {
      if (tokens[j]?.value === ";") return;
      if (tokens[j]?.value === "=") {
        if (tokens[j + 1]?.value === "[") moduleArrays.add(tokens[index + 1]?.value ?? "");
        return;
      }
    }
  });
  const reported = new Set<string>();
  tokens.forEach((token, index) => {
    if (
      token.value !== "push" ||
      tokens[index - 1]?.value !== "." ||
      tokens[index + 1]?.value !== "("
    )
      return;
    // The pushed array's name: `state.items.push`, `items.push`.
    const name = tokens[index - 2]?.value ?? "";
    const isState = tokens[index - 3]?.value === "." && tokens[index - 4]?.value === "state";
    if (!isState && !(moduleArrays.has(name) && tokens[index - 3]?.value !== ".")) return;
    if (reported.has(name)) return;
    const bounded = tokens.some(
      (other, j) =>
        other.value === name &&
        tokens[j + 1]?.value === "." &&
        ["length", "slice", "splice", "shift", "pop", "filter"].includes(
          tokens[j + 2]?.value ?? "",
        ),
    );
    if (bounded) return;
    reported.add(name);
    add(context, {
      rule: "unbounded-list",
      area: "lightness",
      severity: "medium",
      file: context.logicFile,
      line: token.line,
      message: `${isState ? "state." : ""}${name} grows with push and is never trimmed: it can grow for as long as the game runs.`,
      fix: `Cap it: drop the oldest entries past a maximum (for example with slice), and show at most what fits. The view has a budget of ${limit("MAX_SCENE_NODES")} nodes.`,
      example: { widget: "twitch-chat", file: "logic.ts", find: "export const HISTORY_MAX" },
    });
  });
}

function redraws(context: Context): void {
  for (const open of calls(context.tokens, ["timers", "every"])) {
    const close = callArguments(context.tokens, open);
    const body = close.flat();
    if (body.some((token, index) => token.value === "draw" && body[index + 1]?.value === "(")) {
      add(context, {
        rule: "redraw-on-timer",
        area: "lightness",
        severity: "low",
        file: context.logicFile,
        line: context.tokens[open]?.line ?? null,
        message: "A timer redraws a canvas each time it fires.",
        fix: "Redraw only when what the canvas shows has changed: compare with the last drawn value first.",
        example: { widget: "playervox-rating", file: "logic.ts", find: 'draw("badge"' },
      });
      return;
    }
  }
}

function images(context: Context): void {
  const preview =
    typeof context.project.listing?.preview === "string"
      ? (context.project.listing.preview as string)
      : null;
  const maxEdge = limit("MAX_IMAGE_EDGE_PX");
  for (const file of context.project.files) {
    if (!file.path.startsWith("assets/") || !/\.(png|jpe?g|webp)$/i.test(file.path)) continue;
    const isPreview = file.path === preview;
    const bound = isPreview ? 256 * KIB : 64 * KIB;
    if (file.bytes > bound) {
      add(context, {
        rule: "heavy-image",
        area: "lightness",
        severity: isPreview ? "high" : "medium",
        file: file.path,
        line: null,
        message: `${file.path} weighs ${Math.round(file.bytes / KIB)} KiB${isPreview ? ": a preview over 256 KiB is refused at admission" : ""}.`,
        fix: isPreview
          ? 'Render the preview at 150 % in a scenario ("scale": 1500), in a 4:3 shape, and save it as an optimized PNG.'
          : "Save the image at the size it is shown (logical pixels × the largest scale you support) and optimize it; prefer an icon or a style for simple shapes.",
        example: { widget: "clock", file: "listing.json", find: '"preview"' },
      });
    }
    if (file.image && (file.image.width > maxEdge || file.image.height > maxEdge)) {
      add(context, {
        rule: "image-too-large",
        area: "lightness",
        severity: "high",
        file: file.path,
        line: null,
        message: `${file.path} is ${file.image.width}×${file.image.height} px: OverCrow refuses images over ${maxEdge} px on a side.`,
        fix: "Resize it to the size it is shown.",
      });
    }
  }
}

function dependencies(context: Context): void {
  const manifest = context.project.packageJson;
  if (!manifest) return;
  const extra: string[] = [];
  for (const field of [
    "dependencies",
    "devDependencies",
    "optionalDependencies",
    "peerDependencies",
  ]) {
    const deps = manifest[field];
    if (typeof deps !== "object" || deps === null) continue;
    for (const name of Object.keys(deps))
      if (name !== "@overcrow/sdk" && name !== "typescript") extra.push(name);
  }
  if (extra.length > 0) {
    add(context, {
      rule: "extra-dependencies",
      area: "lightness",
      severity: "medium",
      file: "package.json",
      line: null,
      message: `package.json declares ${extra.slice(0, 6).join(", ")}${extra.length > 6 ? "…" : ""}: a widget's logic can import only @overcrow/sdk.`,
      fix: "Remove them. Use the SDK and the host's elements, or copy the few lines you need (with their license).",
    });
  }
}

function heapAndLogic(context: Context): void {
  const vm = context.project.manifest?.vm as { heapMiB?: unknown } | undefined;
  if (typeof vm?.heapMiB === "number" && vm.heapMiB > 16) {
    add(context, {
      rule: "larger-heap",
      area: "lightness",
      severity: "low",
      file: "manifest.json",
      line: null,
      message: `The manifest asks for a ${vm.heapMiB} MiB heap instead of the default 16 MiB.`,
      fix: "Ask for more only after the widget stops with resource_limit under real data; first bound what it keeps in memory.",
    });
  }
  for (const token of context.tokens) {
    if ((token.kind === "string" || token.kind === "template") && token.value.length > 8 * KIB) {
      add(context, {
        rule: "embedded-data",
        area: "lightness",
        severity: "low",
        file: context.logicFile,
        line: token.line,
        message: `The logic embeds a text of ${Math.round(token.value.length / KIB)} KiB: it is held in memory for the widget's whole life.`,
        fix: "Keep only what the widget shows; fetch or compute the rest when needed.",
      });
      return;
    }
  }
}

function animations(context: Context): void {
  for (const [name, line] of infiniteAnimations(context.project.style)) {
    const used = context.view.unconditionalClasses.get(name);
    if (used !== undefined) {
      add(context, {
        rule: "endless-animation",
        area: "lightness",
        severity: "low",
        file: "view.ocml",
        line: used,
        message: `The class ${name} runs an endless animation (style.ocss line ${line}) on an element that is always shown.`,
        fix: "Apply an endless animation only while something is in progress (inside an <if>, or with a class computed from the state).",
        example: { widget: "notes", file: "view.ocml", find: "selector-icon spin" },
      });
    }
  }
}

/** Runs every rule on a read widget. */
export function runRules(project: WidgetProject): Finding[] {
  const tokens = project.tokens;
  const context: Context = {
    project,
    tokens,
    ranges: functions(tokens),
    constants: numericConstants(tokens),
    strings: tokens
      .filter((token) => token.kind === "string" || token.kind === "template")
      .map((token) => token.value),
    view: viewFacts(project.view),
    findings: [],
    logicFile: project.logicPath ?? "logic.ts",
  };
  identity(context);
  secrets(context);
  asksForSecret(context);
  if (project.manifest) {
    integratedServiceAccount(context);
    declaredAccountHints(context);
    unusedAuthority(context);
    networkRules(context);
    largeResponses(context);
  }
  clipboardOutsideGesture(context);
  linkOutsideGesture(context);
  fastTimers(context);
  unboundedLists(context);
  redraws(context);
  images(context);
  dependencies(context);
  heapAndLogic(context);
  animations(context);
  return context.findings;
}

import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { shippedPin } from "../dist/bootstrap/pin.js";
import { asDiagnostic, jsonLines } from "../dist/cli.js";
import {
  docPages,
  docUrl,
  limit,
  manifestReference,
  projectFile,
  projects,
} from "../dist/content.js";
import { explainError, explainPermission, readDoc, searchDocs } from "../dist/knowledge.js";
import { clean, cleanLine, Redactor } from "../dist/text.js";

const repository = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

test("the shipped content: every visible page in both languages, projects, references", () => {
  const pages = JSON.parse(
    readFileSync(join(repository, "docs", "content", "pages.json"), "utf8"),
  ).pages;
  const visible = pages.filter((page) => page.hidden !== true);
  assert.deepEqual(
    docPages().map((page) => page.slug),
    visible.map((page) => page.slug),
  );
  for (const page of docPages()) {
    assert.ok(readDoc(page.slug, "en")?.markdown?.startsWith("# "), page.slug);
    assert.ok(readDoc(page.slug, "fr")?.markdown?.startsWith("# "), page.slug);
  }
  // Every widget project of widgets/ is shipped as an example.
  const widgets = readdirSync(join(repository, "widgets")).filter((name) =>
    existsSync(join(repository, "widgets", name, "view.ocml")),
  );
  assert.deepEqual(
    projects("examples")
      .filter((p) => p.source === "widgets")
      .map((p) => p.name)
      .sort(),
    widgets.sort(),
  );
  // Each project is read by its name: two of one name would serve each other's files.
  const names = projects().map((project) => `${project.kind}/${project.name}`);
  assert.deepEqual(
    names.filter((name, index) => names.indexOf(name) !== index),
    [],
  );
  // A game's reference widget and its documentation example are two projects.
  assert.match(
    projectFile("examples", "poe2-build", "manifest.json"),
    /"com\.playervox\.overcrow\./,
  );
  assert.match(
    projectFile("examples", "poe2-checklist", "manifest.json"),
    /"nova\.poe2-checklist"/,
  );
  assert.ok(projectFile("examples", "warframe-market", "logic.ts")?.includes("CatalogScanner"));
  assert.equal(projectFile("examples", "warframe-market", "../../../package.json"), undefined);
  assert.equal(projectFile("templates", "counter", "logic.ts")?.includes("{{"), false);
  assert.equal(limit("MIN_TIMER_INTERVAL_MS"), 100);
  assert.equal(limit("MAX_HTTP_DECLARED_RESPONSE_BYTES"), 3 * 1024 * 1024);
  assert.match(manifestReference(), /maxResponseBytes/);
  assert.match(manifestReference(), /export type Capability/);
});

test("a hidden page is never shipped, nor found by a search", (t) => {
  const pages = JSON.parse(readFileSync(join(repository, "docs", "content", "pages.json"), "utf8"));
  const hidden = pages.pages.filter((page) => page.hidden === true);
  if (hidden.length === 0) {
    t.skip("pages.json hides no page in this release");
    return;
  }
  for (const page of hidden) {
    assert.equal(readDoc(page.slug, "en"), undefined, page.slug);
    for (const locale of pages.locales) {
      const file = join(repository, "mcp", "dist", "content", "docs", locale, page.file);
      assert.equal(existsSync(file), false, `${locale}/${page.file} is shipped`);
    }
  }
  for (const hit of searchDocs("account.subscribe account_refused", "en", 20)) {
    assert.ok(!hidden.some((page) => page.slug === hit.slug), hit.slug);
  }
});

test("search finds the right page, in English and French", () => {
  assert.equal(searchDocs("maxResponseBytes", "en", 5)[0]?.slug !== undefined, true);
  assert.ok(searchDocs("clipboard user action", "en", 5).some((hit) => hit.slug === "services"));
  assert.ok(searchDocs("presse-papiers", "fr", 5).length > 0);
  assert.deepEqual(searchDocs("   ", "en", 5), []);
  assert.ok(
    searchDocs("account.subscribe account_refused", "en", 5).some((hit) => hit.slug === "accounts"),
  );
  const section = readDoc("services", "en", "Errors");
  assert.ok(section?.markdown?.startsWith("## Errors"));
});

test("explanations of permissions and codes", () => {
  const network = explainPermission("network", "en");
  assert.equal(network.kind, "permission");
  assert.match(network.advice, /maxResponseBytes/);
  const media = explainPermission("media.read", "fr");
  assert.equal(media.sensitive, true);
  assert.match(media.advice, /network, links or clipboardWrite/);
  assert.equal(explainPermission("root.access", "en"), undefined);
  // Game events: their own page, then one page per game.
  const games = explainPermission("gameEvents", "en");
  assert.equal(games.docs, docUrl("game-events"));
  assert.equal(explainPermission("gameEvents", "fr").docs, docUrl("game-events", "fr"));
  assert.match(games.advice, /Warframe \(read_doc "warframe"\)/);
  assert.match(games.advice, /Path of Exile 2 \(read_doc "path-of-exile-2"\)/);
  const account = explainPermission("account:steam", "en");
  assert.equal(account.kind, "account");
  assert.match(account.meaning, /never sees/);
  assert.match(account.advice, /origins/);
  assert.equal(explainPermission("account:Steam", "en"), undefined);
  // Steam and Twitch are integrated services; another account is declared.
  assert.match(account.meaning, /integrated service/);
  assert.match(account.advice, /read-only/);
  assert.match(explainPermission("account:twitch", "fr").meaning, /service intégré/);
  const declared = explainPermission("account:runlog", "en");
  assert.doesNotMatch(declared.meaning, /integrated service/);
  assert.match(declared.advice, /origins/);
  assert.equal(explainError("permission_denied", "en").kind, "service");
  assert.equal(explainError("logic.eval", "en").kind, "diagnostic");
  assert.equal(explainError("manifest.network_rule", "en").kind, "domain");
  assert.equal(explainError("nothing.here", "en"), undefined);
});

test("the CLI's JSON lines are read as data", () => {
  const golden = readFileSync(
    join(repository, "cli", "tests", "golden", "view_unknown_attribute_json.txt"),
    "utf8",
  );
  const [diagnostic] = jsonLines(golden).map(asDiagnostic);
  assert.deepEqual(diagnostic, {
    severity: "error",
    code: "view.unknown_attribute",
    file: "view.ocml",
    line: 4,
    column: 9,
    message: "`clas` is not an attribute of <text>",
    help: "did you mean `class`?",
  });
  const lines = jsonLines('noise\n{"type":"summary","passed":1,"failed":0}\n{broken\n[1,2]\n');
  assert.deepEqual(lines, [{ type: "summary", passed: 1, failed: 0 }]);
  assert.equal(asDiagnostic({ type: "scenario" }), undefined);
});

test("text leaving the server: no escapes, no hidden characters, no home path", () => {
  assert.equal(clean("\u001b[31mred\u001b[0m\u0007 bell‮"), "red bell");
  assert.equal(cleanLine("a\nb\tc"), "a b c");
  assert.match(clean("x".repeat(5000), 100), /more characters/);
  const redactor = new Redactor(
    [{ path: "/home/someone/work/project", label: "<project>" }],
    "/home/someone",
  );
  assert.equal(
    redactor.text("/home/someone/work/project/w and /home/someone/.ssh"),
    "<project>/w and ~/.ssh",
  );
});

/**
 * The SDK version the shipped pin must name: the repository's, or, while
 * the changelog's first section says it is not released yet, the last
 * released one (the pin holds the integrity of a published package).
 */
function releasedSdk() {
  const sdk = JSON.parse(readFileSync(join(repository, "sdk", "package.json"), "utf8"));
  // A Windows checkout may write CRLF.
  const changelog = readFileSync(join(repository, "sdk", "CHANGELOG.md"), "utf8").replaceAll(
    "\r\n",
    "\n",
  );
  const sections = [...changelog.matchAll(/^## (\S+)\n\n([^\n]*)/gm)];
  const [first, previous] = sections;
  assert.equal(first?.[1], sdk.version, "the changelog's first section is the SDK's version");
  return first[2].startsWith("Not released yet") ? previous[1] : sdk.version;
}

test("the shipped pin names the SDK and TypeScript versions of the templates", () => {
  const pin = shippedPin();
  const template = JSON.parse(
    readFileSync(join(repository, "templates", "shared", "package.json"), "utf8"),
  );
  assert.equal(pin.npm.typescript.version, template.devDependencies.typescript);
  assert.equal(pin.npm.sdk.version, releasedSdk());
});

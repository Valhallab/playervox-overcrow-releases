// The creator documentation (docs/content/, docs/content/README.md): every
// page exists in both languages with the same code blocks, every code block
// is an excerpt of a project the CLI checks, packages and admits, every
// `overcrow-widget` command of a shell block exists, the generated regions
// are current, and every generated description has its French translation.
//
//   node scripts/prepare-widgets.mjs   (links the SDK into the examples)
//   node --test --test-concurrency=2 tests/docs-content.test.mjs
//
// The CLI is target/debug/overcrow-widget, or the executable named by
// OVERCROW_WIDGET.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const content = join(root, "docs", "content");
const examples = join(content, "examples");
const cli =
  process.env.OVERCROW_WIDGET ??
  join(root, "target", "debug", process.platform === "win32" ? "overcrow-widget.exe" : "overcrow-widget");
const pages = JSON.parse(readFileSync(join(content, "pages.json"), "utf8"));
const SOURCE_ROOTS = ["docs/content/examples/", "templates/", "widgets/", "mcp/examples/"];
const UNCHECKED = new Set(["sh", "text"]);

/** The fenced code blocks of a Markdown page, with their source comment. */
function blocks(text) {
  const lines = text.replaceAll("\r\n", "\n").split("\n");
  const found = [];
  for (let index = 0; index < lines.length; index += 1) {
    const open = lines[index].match(/^```(\S*)$/);
    if (!open) {
      continue;
    }
    const start = index;
    const body = [];
    for (index += 1; index < lines.length && lines[index] !== "```"; index += 1) {
      body.push(lines[index]);
    }
    assert.ok(index < lines.length, `unclosed code block at line ${start + 1}`);
    const comment = lines[start - 1]?.match(/^<!-- source: (\S+) -->$/);
    found.push({ line: start + 1, language: open[1], source: comment?.[1] ?? null, code: body.join("\n") });
  }
  return found;
}

function run(args, options = {}) {
  const result = spawnSync(cli, args, { encoding: "utf8", ...options });
  assert.equal(result.error, undefined, `cannot run ${cli}: build it with cargo build -p overcrow-widget-cli`);
  return result;
}

const pageFiles = (locale) => pages.pages.map((page) => join(content, locale, page.file));

test("pages.json lists every page of both languages", () => {
  assert.deepEqual(pages.locales, ["en", "fr"]);
  const slugs = pages.pages.map((page) => page.slug);
  assert.equal(new Set(slugs).size, slugs.length, "duplicate slug");
  for (const locale of pages.locales) {
    const listed = pages.pages.map((page) => page.file).sort();
    const present = readdirSync(join(content, locale)).filter((name) => name.endsWith(".md")).sort();
    assert.deepEqual(present, listed, `${locale}/ holds exactly the listed pages`);
    for (const page of pages.pages) {
      assert.ok(page.label[locale], `${page.file}: no ${locale} label`);
      const text = readFileSync(join(content, locale, page.file), "utf8");
      assert.match(text, /^# \S/, `${locale}/${page.file} starts with its title`);
    }
  }
});

test("both languages have the same code blocks", () => {
  for (const page of pages.pages) {
    const [en, fr] = pages.locales.map((locale) =>
      blocks(readFileSync(join(content, locale, page.file), "utf8")).map(({ language, source, code }) => ({
        language,
        source,
        code,
      })),
    );
    assert.deepEqual(fr, en, `fr/${page.file} and en/${page.file} differ in their code blocks`);
  }
});

test("every code block is an excerpt of a checked project", () => {
  let checked = 0;
  for (const file of pageFiles("en")) {
    for (const block of blocks(readFileSync(file, "utf8"))) {
      const where = `${file}:${block.line}`;
      assert.ok(block.language, `${where}: a code block names its language`);
      if (UNCHECKED.has(block.language)) {
        continue;
      }
      assert.ok(block.source, `${where}: a ${block.language} block needs a <!-- source: PATH --> comment`);
      assert.ok(
        SOURCE_ROOTS.some((prefix) => block.source.startsWith(prefix)) && !block.source.includes(".."),
        `${where}: ${block.source} is not under ${SOURCE_ROOTS.join(", ")}`,
      );
      const source = readFileSync(join(root, block.source), "utf8").replaceAll("\r\n", "\n");
      assert.ok(
        `\n${source}\n`.includes(`\n${block.code}\n`),
        `${where}: the block is not a run of whole lines of ${block.source}`,
      );
      checked += 1;
    }
  }
  assert.ok(checked > 0);
});

test("every overcrow-widget command of a shell block exists", () => {
  const help = run(["--help"]);
  assert.equal(help.status, 0, help.stderr);
  const commands = new Set(
    [...help.stdout.matchAll(/^ {2}overcrow-widget ([a-z][a-z-]*)/gm)].map((match) => match[1]),
  );
  assert.ok(commands.has("init") && commands.has("admit"));
  for (const locale of pages.locales) {
    for (const file of pageFiles(locale)) {
      for (const block of blocks(readFileSync(file, "utf8")).filter((b) => b.language === "sh")) {
        for (const line of block.code.split("\n")) {
          const command = line.match(/^overcrow-widget ([a-z][a-z-]*)/)?.[1];
          if (command) {
            assert.ok(commands.has(command), `${file}:${block.line}: unknown command ${command}`);
          }
        }
      }
    }
  }
});

test("the generated regions are current and their descriptions translated", () => {
  const result = spawnSync(process.execPath, [join(root, "scripts", "build-docs-content.mjs"), "--check"], {
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr);
});

test("only the page of limits and the list of SDK constants name a limit", () => {
  const reference = readFileSync(join(root, "docs", "widget-schema-v1.md"), "utf8");
  const limits = reference.slice(reference.indexOf("\n## Limits"), reference.indexOf("\n## Manifest"));
  const names = new Set([...limits.matchAll(/^\| `([A-Z][A-Z0-9_]*)` \|/gm)].map((match) => match[1]));
  assert.ok(names.has("MAX_NETWORK_RULES"), "the schema reference lists the limits");
  // The SDK exports the constants: its page lists their names, once.
  const exported = { en: "## Limit constants", fr: "## Constantes de limites" };
  for (const locale of pages.locales) {
    for (const file of pageFiles(locale).filter((page) => !page.endsWith("limits.md"))) {
      let text = readFileSync(file, "utf8");
      if (file.endsWith("sdk.md")) {
        const start = text.indexOf(exported[locale]);
        assert.ok(start >= 0, `${file}: no ${exported[locale]}`);
        const end = text.indexOf("\n## ", start + 1);
        text = text.slice(0, start) + (end < 0 ? "" : text.slice(end));
      }
      const named = [...text.matchAll(/`([A-Z][A-Z0-9_]*)`/g)].map((match) => match[1]).filter((name) => names.has(name));
      assert.deepEqual(named, [], `${file} names a limit: write its value and unit`);
    }
  }
});

for (const name of readdirSync(examples).sort()) {
  const project = join(examples, name);
  test(`example ${name} is checked, packaged and admitted by the CLI`, () => {
    assert.ok(
      existsSync(join(project, "node_modules", "typescript")),
      "run `node scripts/prepare-widgets.mjs` first, so its types are checked",
    );
    const check = run(["check", project, "--deny-warnings"]);
    assert.equal(check.status, 0, check.stdout + check.stderr);
    const work = mkdtempSync(join(tmpdir(), "overcrow-docs-example-"));
    try {
      const packaged = run(["package", project, "--out", join(work, `${name}.ocpkg`)]);
      assert.equal(packaged.status, 0, packaged.stdout + packaged.stderr);
      // The examples' IDs are under `nova`, the documentation's example
      // publisher: admitted for it, refused to anyone else.
      // `review.oauth_pages` points every OAuth account at the reviewer's
      // checks: a step of the review, never a defect of the example. Any
      // other warning is one.
      const admitted = run(["admit", project, "--publisher", "nova", "--format", "json"]);
      assert.equal(admitted.status, 0, admitted.stdout + admitted.stderr);
      const warnings = JSON.parse(admitted.stdout).diagnostics.filter(
        (diagnostic) => diagnostic.code !== "review.oauth_pages",
      );
      assert.deepEqual(warnings, [], admitted.stdout);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  });
}

test("the game pages list the features of the schema and of the reference widgets", () => {
  const read = (locale, file) => readFileSync(join(content, locale, file), "utf8");
  const features = (text) => [...text.matchAll(/`([a-z0-9]+\.[a-z]+)`/g)].map((match) => match[1]);
  // The generated row of the manifest page is the list of the schema.
  const all = features(read("en", "manifest.md").match(/^\| `gameEvents` \|.*$/m)[0]);
  assert.ok(all.length > 0);
  const widgets = join(root, "widgets");
  for (const locale of pages.locales) {
    const common = read(locale, "game-events.md").split("\n");
    const listed = [];
    for (const page of pages.pages.filter((entry) => entry.group === "games")) {
      const where = `${locale}/${page.file}`;
      const row = common.find((line) => line.startsWith("| [") && line.includes(`](${page.file})`));
      assert.ok(row, `${locale}/game-events.md has no row for ${page.file}`);
      const game = features(row);
      listed.push(...game);
      const text = read(locale, page.file);
      // The two head tables come before the first example.
      const head = text.slice(0, text.indexOf("\n```")).split("\n");
      assert.deepEqual(
        head.flatMap((line) => line.match(/^\| `([a-z0-9]+\.[a-z]+)` \|/)?.[1] ?? []),
        game,
        `${where}: what the widget gets`,
      );
      assert.deepEqual(
        [...new Set(head.filter((line) => /^\| [^`|]+\| `/.test(line)).flatMap(features))].sort(),
        [...game].sort(),
        `${where}: where it comes from`,
      );
      const prefix = `${game[0].split(".")[0]}.`;
      for (const folder of readdirSync(widgets).sort()) {
        if (!existsSync(join(widgets, folder, "manifest.json"))) continue;
        const manifest = JSON.parse(readFileSync(join(widgets, folder, "manifest.json"), "utf8"));
        const follows = (manifest.permissions?.gameEvents ?? []).filter((name) => name.startsWith(prefix));
        if (follows.length === 0) continue;
        assert.ok(
          text.includes(
            `| [${manifest.name[locale]}](../../../widgets/${folder}/) | ${follows.map((name) => `\`${name}\``).join(", ")} |`,
          ),
          `${where}: the row of widgets/${folder}/ (its name and its features, as its manifest lists them)`,
        );
      }
    }
    assert.deepEqual(listed, all, `${locale}/game-events.md lists the features of the schema, in its order`);
  }
});

test("public pages show nothing of what is not released yet", async () => {
  const { UNRELEASED, render, staleUnreleased } = await import("../scripts/build-docs-content.mjs");
  assert.deepEqual(staleUnreleased(), [], "UNRELEASED names only what the schema defines");
  const words = [...UNRELEASED.services, ...UNRELEASED.errors, ...UNRELEASED.shapes];
  for (const page of pages.pages.filter((entry) => entry.hidden !== true)) {
    for (const locale of pages.locales) {
      const text = readFileSync(join(content, locale, page.file), "utf8");
      for (const word of words) {
        assert.ok(!text.includes(word), `${locale}/${page.file} shows ${word}`);
      }
    }
  }
  // The sets may be empty between releases: the mechanism still works. A
  // service listed there leaves the regions of a public page, and a name the
  // schema does not define is caught.
  const file = join(content, "en", "service-reference.md");
  const text = readFileSync(file, "utf8");
  const heading = "### `account.connect`";
  assert.ok(text.includes(heading), `${file} lists account.connect`);
  UNRELEASED.services.add("account.connect");
  UNRELEASED.errors.add("no_such_code");
  try {
    assert.ok(!render(file, "en", text).includes(heading), "an unreleased service shows on a public page");
    assert.deepEqual(staleUnreleased(), ["errors: no_such_code"]);
  } finally {
    UNRELEASED.services.delete("account.connect");
    UNRELEASED.errors.delete("no_such_code");
  }
  assert.ok(render(file, "en", text).includes(heading));
});

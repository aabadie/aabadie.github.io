import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("../assets/js/language.js", import.meta.url), "utf8");

/**
 * Runs the script on a page.
 * @param {{languages: string[], lang?: string, choice?: string, blocked?: boolean, translated?: boolean}} page
 * @returns {{target: string | null, store: Map<string, string>, click: (lang: string) => void}}
 */
function open({ languages, lang = "en", choice, blocked = false, translated = true }) {
  const store = new Map(choice ? [["language", choice]] : []);
  let target = null;
  let onClick = (_event) => {};
  const refuse = () => { throw new Error("storage is blocked"); };
  vm.runInNewContext(source, {
    URL,
    navigator: { languages },
    location: { search: "", hash: "#work", replace: (url) => { target = url; } },
    localStorage: {
      getItem: blocked ? refuse : (key) => store.get(key) ?? null,
      setItem: blocked ? refuse : (key, value) => store.set(key, value),
    },
    document: {
      documentElement: { lang },
      querySelector: () => (translated ? { href: "https://aabadie.github.io/fr/talks/" } : null),
      addEventListener: (_name, listener) => { onClick = listener; },
    },
  });
  const click = (code) => onClick({ target: { closest: () => ({ getAttribute: () => code }) } });
  return { target, store, click };
}

test("a French browser gets the same page in French", () => {
  assert.equal(open({ languages: ["fr-FR", "en"] }).target, "/fr/talks/#work");
});

test("the first language that the site has wins, and English is the fallback", () => {
  assert.equal(open({ languages: ["en-US", "fr"] }).target, null);
  assert.equal(open({ languages: ["es", "fr"] }).target, "/fr/talks/#work");
  assert.equal(open({ languages: ["es"] }).target, null);
});

test("the choice of the visitor beats the browser", () => {
  assert.equal(open({ languages: ["fr"], choice: "en" }).target, null);
  assert.equal(open({ languages: ["en"], choice: "fr" }).target, "/fr/talks/#work");
});

test("French addresses, untranslated pages and blocked storage never redirect", () => {
  assert.equal(open({ languages: ["en"], lang: "fr" }).target, null);
  assert.equal(open({ languages: ["fr"], translated: false }).target, null);
  assert.equal(open({ languages: ["fr"], blocked: true }).target, null);
});

test("a click on the switch is remembered", () => {
  const page = open({ languages: ["fr"], lang: "fr" });
  page.click("en");
  assert.equal(page.store.get("language"), "en");
});

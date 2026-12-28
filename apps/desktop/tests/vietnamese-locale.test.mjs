import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { test } from "node:test";
import vm from "node:vm";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const locales = { zhCN: "zh-CN", enUS: "en-US", ptBR: "pt-BR", ruRU: "ru-RU", viVN: "vi-VN" };
const dictionaries = Object.fromEntries(Object.entries(locales).map(([name, locale]) =>
  [name, JSON.parse(read("../src/i18n/locales/" + locale + ".json"))]
));
const placeholders = value => [...value.matchAll(/\{[A-Za-z_][A-Za-z0-9_]*\}/g)].map(match => match[0]).sort();
const script = path => stripTypeScriptTypes(read(path))
  .replace(/^import [^\n]+;\s*$/gm, "").replace(/^export function /gm, "function ");

test("Vietnamese translates every source message and preserves all placeholders", () => {
  const { zhCN, viVN } = dictionaries;
  assert.deepEqual(Object.keys(viVN).sort(), Object.keys(zhCN).sort());
  for (const [key, source] of Object.entries(zhCN)) {
    assert(viVN[key].trim(), key);
    assert.deepEqual(placeholders(viVN[key]), placeholders(source), key);
  }
});

test("Vietnamese system detection, explicit preferences, live translation and fallback work", () => {
  const lang = vm.runInNewContext(script("../src/i18n/runtime.ts") + "\n({t, setRuntimeLocale})", dictionaries);
  const values = new Map();
  const document = { documentElement: { lang: "" } };
  const navigator = { languages: ["vi-VN"] };
  let formatLocale, languageChanged;
  const window = { addEventListener(name, fn) { assert.equal(name, "languagechange"); languageChanged = fn; } };
  const localStorage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  };
  const store = vm.runInNewContext(script("../src/i18n/store.ts") +
    "\n({initializeI18n, resolveSystemLocale, setLocalePreference, useI18n})", {
    navigator, document, window, localStorage, setRuntimeLocale: lang.setRuntimeLocale,
    setNumberFormatLocale: locale => { formatLocale = locale; },
    useSyncExternalStore: (_, get) => get(),
  });
  assert.equal(store.resolveSystemLocale(["vi"]), "vi-VN");
  assert.equal(store.resolveSystemLocale(["VI-vn"]), "vi-VN");
  assert.equal(store.resolveSystemLocale(["fr-FR"]), "en-US");
  store.initializeI18n();
  assert.equal(document.documentElement.lang, "vi-VN");
  assert.equal(formatLocale, "vi-VN");
  assert.equal(lang.t("保存"), "Lưu");
  store.setLocalePreference("en-US");
  assert.equal(values.get("cursor-byok.locale"), "en-US");
  assert.equal(lang.t("保存"), "Save");
  store.setLocalePreference("vi-VN");
  assert.equal(values.get("cursor-byok.locale"), "vi-VN");
  assert.equal(lang.t("保存"), "Lưu");
  store.setLocalePreference("system");
  assert.equal(values.has("cursor-byok.locale"), false);
  navigator.languages = ["en-US"];
  languageChanged();
  assert.equal(document.documentElement.lang, "en-US");
  assert.equal(formatLocale, "en-US");
  assert.equal(lang.t("保存"), "Save");
});

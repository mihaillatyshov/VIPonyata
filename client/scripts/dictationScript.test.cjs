const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const scriptExports = {};
vm.runInNewContext(ts.transpileModule(readFileSync(resolve(__dirname, "../src/components/Activities/Assessment/dictationScript.ts"), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports: scriptExports });
const { dictationBaseText, editDictationScript, sliceDictationScript } = scriptExports;
const cat = "<ruby>猫<rt>ねこ</rt></ruby>";
const school = "<ruby>学校<rt>がっこう</rt></ruby>";

test("script field displays base text without exposing annotation syntax", () => {
    assert.equal(dictationBaseText(`${cat}は${school}です。`), "猫は学校です。");
    assert.equal(dictationBaseText("猫【ねこ】です"), "猫です");
});

test("editing a suffix or inserting text retains readings of unchanged words", () => {
    assert.equal(editDictationScript(`${cat}は${school}です。`, "猫は学校でした。"), `${cat}は${school}でした。`);
    assert.equal(editDictationScript(`${cat}です`, "この猫です"), `この${cat}です`);
    assert.equal(editDictationScript(`${cat}です`, "猫です"), `${cat}です`);
});

test("editing or deleting an annotated word removes its stale reading", () => {
    assert.equal(editDictationScript(`${cat}は${school}です`, "犬は学校です"), `犬は${school}です`);
    assert.equal(editDictationScript(`${cat}は${school}です`, "は学校です"), `は${school}です`);
    assert.equal(editDictationScript(`${school}です`, "学です"), "学です");
});

test("Enter moves a complete annotated tail without changing its readings", () => {
    const value = `${cat}は${school}です`;
    assert.equal(sliceDictationScript(value, 0, 2), `${cat}は`);
    assert.equal(sliceDictationScript(value, 2), `${school}です`);
});

test("a replacement reading overrides the previous annotation only for that word", () => {
    assert.equal(editDictationScript(`${cat}は${school}`, "<ruby>猫<rt>ネコ</rt></ruby>は学校"), `<ruby>猫<rt>ネコ</rt></ruby>は${school}`);
});

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

function load(file) {
    const exports = {};
    vm.runInNewContext(ts.transpileModule(readFileSync(resolve(__dirname, file), "utf8"), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
    }).outputText, { exports, require: (name) => name === "../pairModel" ? model : require(name) });
    return exports;
}
const model = load("../src/components/Quizlet/pairModel.ts");
const word = { char_jp: "猫", word_jp: "ねこ", ru: "кошка" };

test("pair columns use the selected fields and reject missing or unsuitable fields", () => {
    for (const [mode, left, right] of [
        ["kana_translation", "ねこ", "кошка"],
        ["kanji_translation", "猫", "кошка"],
        ["kanji_kana", "猫", "ねこ"],
    ]) {
        const fields = model.getPairFields(word, mode);
        assert.equal(fields.left, left);
        assert.equal(fields.right, right);
        assert.equal(model.isPairWordEligible(word, mode), true);
    }
    assert.equal(model.isPairWordEligible({ ...word, char_jp: null }, "kanji_translation"), false);
    assert.equal(model.isPairWordEligible({ ...word, char_jp: "ねこ" }, "kanji_kana"), false);
    assert.equal(model.isPairWordEligible({ ...word, word_jp: "猫" }, "kanji_kana"), false);
    assert.equal(model.isPairWordEligible({ ...word, word_jp: "猫" }, "kana_translation"), false);
    assert.equal(model.isPairWordEligible({ ...word, ru: " " }, "kana_translation"), false);
    assert.equal(model.isPairWordEligible({ ...word, ru: "" }, "kanji_kana"), true);
});

test("pair settings present three radio options in the drawing settings style", () => {
    const { default: Select } = load("../src/components/Quizlet/shared/PairModeSelect.tsx");
    for (const mode of ["kana_translation", "kanji_translation", "kanji_kana"]) {
        const html = renderToStaticMarkup(React.createElement(Select, { value: mode, onChange() {} }));
        assert.equal((html.match(/type="radio"/g) || []).length, 3);
        assert.equal((html.match(/checked=""/g) || []).length, 1);
        assert.match(html, /quizlet-drawing-mode-option is-selected/);
        for (const label of ["Кана → перевод", "Кандзи → перевод", "Кандзи → кана"]) assert.ok(html.includes(label));
    }
});

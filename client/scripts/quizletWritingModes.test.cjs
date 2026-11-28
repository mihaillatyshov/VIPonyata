const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

function load(file, dependencies = {}) {
    const exports = {};
    vm.runInNewContext(
        ts.transpileModule(readFileSync(resolve(__dirname, file), "utf8"), {
            compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
        }).outputText,
        { exports, require: (name) => dependencies[name] ?? require(name) },
    );
    return exports;
}
const pair = load("../src/components/Quizlet/pairModel.ts");
const model = load("../src/components/Quizlet/writingModel.ts", { "./pairModel": pair });
const word = { char_jp: "猫", word_jp: "ねこ", ru: "кошка" };

test("writing variants use translation or kanji with a kana answer", () => {
    assert.equal(model.getWritingPrompt(word, "translation_kana"), "кошка");
    assert.equal(model.getWritingPrompt(word, "kanji_kana"), "猫");
    assert.equal(model.isWritingWordEligible(word, "translation_kana"), true);
    assert.equal(model.isWritingWordEligible(word, "kanji_kana"), true);
    assert.equal(model.isWritingWordEligible({ ...word, char_jp: null }, "kanji_kana"), false);
    assert.equal(model.isWritingWordEligible({ ...word, char_jp: "ねこ" }, "kanji_kana"), false);
    assert.equal(model.isWritingWordEligible({ ...word, word_jp: "猫" }, "kanji_kana"), false);
    assert.equal(model.isWritingWordEligible({ ...word, ru: "" }, "translation_kana"), false);
    assert.equal(model.isWritingWordEligible({ ...word, ru: "" }, "kanji_kana"), true);
});

test("writing selector presents two labeled radio choices", () => {
    const { default: Select } = load("../src/components/Quizlet/shared/WritingModeSelect.tsx", {
        "../writingModel": model,
    });
    for (const mode of ["translation_kana", "kanji_kana"]) {
        const html = renderToStaticMarkup(React.createElement(Select, { value: mode, onChange() {} }));
        assert.equal((html.match(/type="radio"/g) || []).length, 2);
        assert.equal((html.match(/checked=""/g) || []).length, 1);
        assert.ok(html.includes(model.WRITING_MODE_LABELS[mode]));
    }
});

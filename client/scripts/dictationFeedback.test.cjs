const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

function load(file) {
    const exports = {};
    const source = readFileSync(resolve(__dirname, "../src/components/Activities/Assessment", file), "utf8");
    vm.runInNewContext(ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    }).outputText, { exports, require: name => name === "./dictationScript" ? load("dictationScript.ts") : require(name) });
    return exports;
}
const { DictationSymbols } = load("DictationFeedback.tsx");
function nodes(tree, type) {
    if (Array.isArray(tree)) return tree.flatMap(child => nodes(child, type));
    if (!tree || typeof tree !== "object") return [];
    return [...(tree.type === type ? [tree] : []), ...nodes(tree.props?.children, type)];
}

test("target readings sit above kanji and preserve individual error highlights", () => {
    const symbols = [{ text: "学", status: "error" }, { text: "校", status: "correct" }, { text: "。", status: "warning" }];
    const tree = DictationSymbols({ symbols, target: true, script: "学校【がっこう】。" });
    const ruby = nodes(tree, "ruby");
    assert.equal(ruby.length, 1);
    assert.equal(nodes(ruby, "rt")[0].props.children, "がっこう");
    assert.equal(nodes(ruby, "span")[0].props.className, "dictation-error");
    assert.equal(nodes(ruby, "span")[1].props.className, "dictation-correct");
    assert.equal(nodes(tree, "span").at(-1).props.children, "。");
});

test("older results and entered answers render without ruby", () => {
    const symbols = [{ text: "猫", status: "correct" }];
    for (const props of [{ target: true }, { target: false, script: "猫【ねこ】" }, { target: true, script: "犬【いぬ】" }]) {
        const tree = DictationSymbols({ symbols, ...props });
        assert.equal(nodes(tree, "ruby").length, 0);
        assert.equal(nodes(tree, "span")[0].props.children, "猫");
    }
});

test("attempt 19 legacy whole-word readings exclude okurigana when rendered", () => {
    const script = "<ruby>私<rt>わたし</rt></ruby>は<ruby>日本<rt>にほん</rt></ruby>の<ruby>車<rt>くるま</rt></ruby>を<ruby>三つ<rt>みっつ</rt></ruby><ruby>知って<rt>しって</rt></ruby>います。";
    const text = "私は日本の車を三つ知っています。";
    const symbols = Array.from(text, text => ({ text, status: "error" }));
    const tree = DictationSymbols({ symbols, target: true, script });
    const annotations = nodes(tree, "ruby").map(ruby => ({
        base: nodes(ruby, "span").map(span => span.props.children).join(""),
        reading: nodes(ruby, "rt")[0].props.children,
    }));
    assert.deepEqual(annotations, [
        { base: "私", reading: "わたし" }, { base: "日本", reading: "にほん" },
        { base: "車", reading: "くるま" }, { base: "三", reading: "みっ" }, { base: "知", reading: "し" },
    ]);
    const visibleSymbols = nodes(tree, "span").filter(span => typeof span.props.children === "string");
    assert.equal(visibleSymbols.map(span => span.props.children).join(""), text);
    assert.ok(visibleSymbols.every(span => span.props.className === "dictation-error"));
});

test("legacy readings use kana anchors inside words and skip ambiguous alignments", () => {
    for (const [base, reading, expected] of [
        ["取り戻す", "とりもどす", [["取", "と"], ["戻", "もど"]]],
        ["お祝い", "おいわい", [["祝", "いわ"]]],
        ["食べる", "タベル", [["食", "タ"]]],
        ["学あ校", "かああこう", []],
    ]) {
        const tree = DictationSymbols({ symbols: Array.from(base, text => ({ text, status: "correct" })),
            target: true, script: `<ruby>${base}<rt>${reading}</rt></ruby>` });
        assert.deepEqual(nodes(tree, "ruby").map(ruby => [
            nodes(ruby, "span").map(span => span.props.children).join(""), nodes(ruby, "rt")[0].props.children,
        ]), expected);
    }
});

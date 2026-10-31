// Run with: node --test scripts/furigana.test.cjs (no extra test runner required).
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const source = readFileSync(
    resolve(__dirname, "../src/components/Activities/Assessment/ProcessingPage/furiganaSelection.ts"),
    "utf8",
);
const exportsObject = {};
vm.runInNewContext(
    ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } })
        .outputText,
    { exports: exportsObject },
);
const { getFuriganaSelection, makeFuriganaRuby, removeFuriganaRuby } = exportsObject;

test("whole word with okurigana gets a reading without changing adjacent text", () => {
    const value = "私は食べる。";
    const selected = getFuriganaSelection(value, 2, 5);
    assert.equal(
        value.slice(0, selected.start) + makeFuriganaRuby(selected, "たべる") + value.slice(selected.end),
        "私は<ruby>食べる<rt>たべる</rt></ruby>。",
    );
});

test("Ctrl+U on the base or caret inside an existing ruby selects the entire annotation", () => {
    const ruby = '<ruby class="manual">食べる<rt>たべる</rt></ruby>';
    const value = `前${ruby}後`;
    for (const [start, end] of [
        [22, 25],
        [22, 22],
        [1, ruby.length + 1],
    ]) {
        const selection = getFuriganaSelection(value, start, end);
        assert.equal(selection.ruby, ruby);
        assert.equal(selection.start, 1);
        assert.equal(selection.end, ruby.length + 1);
        assert.equal(removeFuriganaRuby(selection.ruby), "食べる");
    }
});

test("manual ruby with attributes, rb, multiple readings and fallback parentheses can be removed", () => {
    assert.equal(
        removeFuriganaRuby('<RUBY class="manual"><rb>食</rb><rp>(</rp><rt>た</rt><rp>)</rp>べる</RUBY>'),
        "食べる",
    );
    assert.equal(removeFuriganaRuby("<ruby>学<rt>がく</rt>校<rt>こう</rt></ruby>"), "学校");
});

test("adding to a neighbouring word preserves hand-written ruby byte for byte", () => {
    const manual = '<ruby class="mine">今日<rt>こんにち</rt></ruby>';
    const value = `${manual}は学校`;
    const selected = getFuriganaSelection(value, manual.length + 1, value.length);
    assert.equal(
        value.slice(0, selected.start) + makeFuriganaRuby(selected, "がっこう"),
        `${manual}は<ruby>学校<rt>がっこう</rt></ruby>`,
    );
});

test("partial ruby overlap and HTML attributes cannot be wrapped", () => {
    const value = "前<ruby>学校<rt>がっこう</rt></ruby>後";
    assert.throws(() => getFuriganaSelection(value, 0, 9));
    const html = '<span title="学校">学校</span>';
    assert.throws(() => getFuriganaSelection(html, 13, 15));
    assert.throws(() => getFuriganaSelection(html, 0, html.length));
});

test("empty, kana-only and oversized selections cannot create annotations", () => {
    assert.throws(() => getFuriganaSelection("学校", 0, 0));
    assert.throws(() => getFuriganaSelection("かな", 0, 2));
    assert.throws(() => getFuriganaSelection("学".repeat(201), 0, 201));
});

test("reading corrections cannot insert markup or leave an empty annotation", () => {
    const selected = getFuriganaSelection("学校", 0, 2);
    assert.throws(() => makeFuriganaRuby(selected, "<script>"));
    assert.throws(() => makeFuriganaRuby(selected, " "));
    assert.equal(
        makeFuriganaRuby({ ...selected, ruby: "<ruby>学校<rt>がっこう</rt></ruby>" }, " ガッコウ "),
        "<ruby>学校<rt>ガッコウ</rt></ruby>",
    );
});

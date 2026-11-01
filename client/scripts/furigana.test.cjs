// Run with: node --test scripts/furigana.test.cjs (no extra test runner required).
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const loadModule = (name) => {
    const source = readFileSync(
        resolve(__dirname, `../src/components/Activities/Assessment/ProcessingPage/${name}.ts`),
        "utf8",
    );
    const exportsObject = {};
    vm.runInNewContext(
        ts.transpileModule(source, {
            compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
        }).outputText,
        { exports: exportsObject },
    );
    return exportsObject;
};
const { getFuriganaSelection, makeFuriganaRuby, removeFuriganaRuby } = loadModule("furiganaSelection");
const { getFuriganaSourceRanges } = loadModule("furiganaSourceRanges");
const { toggleBoldSelection } = loadModule("boldSelection");

const applyBold = (value, start, end) => {
    const change = toggleBoldSelection(value, start, end);
    return { ...change, value: value.slice(0, change.start) + change.replacement + value.slice(change.end) };
};

test("bold shortcut supports Russian, Japanese, punctuation and multiline selections", () => {
    for (const text of ["любой текст", "食べる", "!? 123", "первая строка\nвторая строка"]) {
        const change = applyBold(text, 0, text.length);
        assert.equal(change.value, `<strong>${text}</strong>`);
        const undo = applyBold(change.value, change.selectionStart, change.selectionEnd);
        assert.equal(undo.value, text);
    }
});

test("bold shortcut removes existing Markdown and HTML when selected explicitly", () => {
    for (const [opening, closing] of [
        ["**", "**"],
        ["__", "__"],
        ["<b>", "</b>"],
        ['<STRONG class="manual">', "</STRONG>"],
    ]) {
        const value = `до ${opening}текст${closing} после`;
        assert.equal(applyBold(value, 3 + opening.length, 3 + opening.length + 5).value, "до текст после");
        assert.equal(applyBold(value, 3, value.length - 6).value, "до текст после");
    }
});

test("bold shortcut preserves legacy formatting and ruby outside the selection", () => {
    const prefix = "**старое** __тоже__ <b>жирное</b> <ruby>学校<rt>がっこう</rt></ruby> ";
    assert.equal(
        applyBold(prefix + "новое", prefix.length, prefix.length + 5).value,
        prefix + "<strong>новое</strong>",
    );
    const ruby = "<ruby>買<rt>か</rt></ruby>う";
    assert.equal(applyBold(ruby, 0, ruby.length).value, `<strong>${ruby}</strong>`);
    const selected = "<strong>買う</strong>";
    const selection = getFuriganaSelection(selected, 8, 10);
    assert.equal(
        selected.slice(0, selection.start) + makeFuriganaRuby(selection, "かう") + selected.slice(selection.end),
        "<strong><ruby>買<rt>か</rt></ruby>う</strong>",
    );
});

test("bold shortcut rejects empty selection and partial tags without mutating text", () => {
    assert.throws(() => toggleBoldSelection("текст", 1, 1));
    assert.throws(() => toggleBoldSelection('<ruby title="学校">学校<rt>がっこう</rt></ruby>', 13, 15));
    const value = "<ruby>買<rt>か</rt></ruby>う";
    assert.throws(() => toggleBoldSelection(value, value.indexOf("買"), value.length));
    const blocks = "<b>один</b><b>два</b>";
    assert.equal(applyBold(blocks, 0, blocks.length).value, `<strong>${blocks}</strong>`);
});

test("raw editor highlights only ruby base text, never tags, readings or surrounding kana", () => {
    const source =
        'お<ruby class="manual"><rb>土産</rb><rp>(</rp><rt>みやげ</rt><rp>)</rp></ruby>と<ruby>買<rt>か</rt></ruby>う';
    const words = Array.from(getFuriganaSourceRanges(source), ({ start, end }) => source.slice(start, end));
    assert.deepEqual(words, ["土産", "買"]);
});

test("raw editor tracks edits, multiple readings and removal without interpreting HTML", () => {
    const source = "<RUBY>学<RT>がく</RT>校<RT>こう</RT></RUBY>";
    assert.deepEqual(
        Array.from(getFuriganaSourceRanges(source), ({ start, end }) => source.slice(start, end)),
        ["学", "校"],
    );
    assert.equal(getFuriganaSourceRanges("学校").length, 0);
    assert.equal(getFuriganaSourceRanges("<ruby>未完成").length, 0);
});

test("whole word with okurigana gets a reading without changing adjacent text", () => {
    const value = "私は食べる。";
    const selected = getFuriganaSelection(value, 2, 5);
    assert.equal(
        value.slice(0, selected.start) + makeFuriganaRuby(selected, "たべる") + value.slice(selected.end),
        "私は<ruby>食<rt>た</rt></ruby>べる。",
    );
});

test("hiragana prefixes and okurigana remain outside ruby", () => {
    for (const [word, reading, expected] of [
        ["お土産", "おみやげ", "お<ruby>土産<rt>みやげ</rt></ruby>"],
        ["買う", "かう", "<ruby>買<rt>か</rt></ruby>う"],
        ["お祝い", "おいわい", "お<ruby>祝<rt>いわ</rt></ruby>い"],
        ["食べました", "たべました", "<ruby>食<rt>た</rt></ruby>べました"],
        ["取り戻す", "とりもどす", "<ruby>取<rt>と</rt></ruby>り<ruby>戻<rt>もど</rt></ruby>す"],
        ["申し込む", "もうしこむ", "<ruby>申<rt>もう</rt></ruby>し<ruby>込<rt>こ</rt></ruby>む"],
    ]) {
        const selection = getFuriganaSelection(word, 0, word.length);
        const ruby = makeFuriganaRuby(selection, reading);
        assert.equal(ruby, expected);
        assert.equal(removeFuriganaRuby(ruby), word);
        const toggle = getFuriganaSelection(ruby, 0, ruby.length);
        assert.equal(removeFuriganaRuby(toggle.ruby), word);
    }
});

test("correcting the full reading rebuilds kanji-only ruby without nesting annotations", () => {
    const selection = { start: 0, end: 3, text: "お土産" };
    const ruby = makeFuriganaRuby(selection, "おみやげ");
    assert.equal(makeFuriganaRuby({ ...selection, ruby }, "オミヤゲ"), "お<ruby>土産<rt>ミヤゲ</rt></ruby>");
});

test("a mismatched or ambiguous reading never silently drops kana", () => {
    assert.throws(() => makeFuriganaRuby({ start: 0, end: 2, text: "買う" }, "かえる"));
    assert.throws(() => makeFuriganaRuby({ start: 0, end: 3, text: "学あ校" }, "かああこう"));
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

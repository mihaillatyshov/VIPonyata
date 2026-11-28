const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

const load = (file, imports = {}, globals = {}) => {
    const exports = {};
    vm.runInNewContext(ts.transpileModule(readFileSync(resolve(__dirname, file), "utf8"), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
    }).outputText, {
        exports,
        require: (name) => name in imports ? imports[name] : require(name),
        ...globals,
    });
    return exports;
};
const model = load("../src/components/Quizlet/drawingModel.ts");
const word = { id: 1, char_jp: "食べる", word_jp: "たべる", ru: "есть", is_correct: false };

test("all drawing modes select the requested target and prompt; incomplete words are excluded", () => {
    for (const [mode, target, prompt] of [
        ["kanji_kana", "食べる", "たべる"],
        ["kana_translation", "たべる", "есть"],
        ["kanji_translation", "食べる", "есть"],
        ["kana_kanji", "たべる", "食べる"],
    ]) {
        assert.equal(model.getDrawingFields(word, mode).target, target);
        assert.equal(model.getDrawingFields(word, mode).prompt, prompt);
        assert.equal(model.isDrawingWordEligible(word, mode), true);
    }
    assert.equal(model.isDrawingWordEligible({ ...word, char_jp: "たべる" }, "kanji_kana"), false);
    assert.equal(model.isDrawingWordEligible({ ...word, word_jp: "" }, "kanji_kana"), false);
    assert.equal(model.isDrawingWordEligible({ ...word, ru: " " }, "kanji_translation"), false);
    assert.equal(model.isDrawingWordEligible({ ...word, word_jp: "食べる" }, "kana_translation"), false);
    assert.equal(model.isDrawingWordEligible({ ...word, char_jp: "たべる" }, "kana_kanji"), false);
    assert.equal(model.isDrawingWordEligible({ ...word, word_jp: "" }, "kana_kanji"), false);
});

test("third drawing option asks for kanji from kana and selects the corresponding mode", () => {
    const { default: Select } = load("../src/components/Quizlet/shared/DrawingModeSelect.tsx");
    const html = renderToStaticMarkup(React.createElement(Select, { value: "kanji_kana", onChange() {} }));
    const text = html.replace(/<[^>]+>/g, "");
    assert.match(text, /ねこ→猫Написать кандзи по кане/);
    assert.doesNotMatch(text, /Написать чтение кандзи/);
    assert.match(html, /is-selected[^]*?checked=""[^]*?ねこ[^]*?猫/);
    assert.equal(model.getDrawingFields(word, "kanji_kana").prompt, word.word_jp);
    assert.equal(model.getDrawingFields(word, "kanji_kana").target, word.char_jp);
});

test("Quizlet uses the shared handwriting trainer with server answers and restores correction", () => {
    let rendered;
    const exercise = { answer: "", correctionAccepted: false, lastAnsweredId: word.id,
        feedback: { word, answer: "たべた", word_jp: "食べる", char_jp: null, is_correct: false, isLastWord: true } };
    const storage = new Map([["quizlet-drawing:2:3", JSON.stringify({ exercise })]]);
    const { default: Drawing } = load("../src/components/Quizlet/Student/QuizletDrawingExercise.tsx", {
        "components/Handwriting/HandwritingExercise": { __esModule: true, default: (props) => { rendered = props; return null; } },
        "components/Handwriting/languages": { getHandwritingLanguage: () => ({ id: "ja" }) },
        "../drawingModel": model,
    }, { localStorage: { getItem: (key) => storage.get(key), removeItem: (key) => storage.delete(key) } });
    const state = { orderedSessionWords: [word], queue: [], unresolvedCount: 0,
        liveElapsedSeconds: 12, submitWritingAnswer: async () => null, finishWriting: () => {}, endNow: () => {} };
    const session = { id: 3, user_id: 2, total_words: 1, incorrect_answers: 1 };
    for (const mode of Object.keys(model.DRAWING_MODE_LABELS)) {
        renderToStaticMarkup(React.createElement(Drawing, { session: { ...session, drawing_mode: mode }, state }));
        const { target, prompt } = model.getDrawingFields(word, mode);
        assert.equal(rendered.targets[1], target);
        assert.equal(rendered.words[0].ru, prompt);
        assert.equal(rendered.onAnswer, state.submitWritingAnswer);
        assert.equal(rendered.onFinishTraining, state.endNow);
        assert.equal(rendered.initialSnapshot.feedback.answer, "たべた");
        assert.equal(rendered.elapsedSeconds, 12);
    }
    for (const corrupt of ["null", "bad json", JSON.stringify({ exercise: { feedback: { word: { id: 999 } } } })]) {
        storage.set("quizlet-drawing:2:3", corrupt);
        renderToStaticMarkup(React.createElement(Drawing, { session: { ...session, drawing_mode: "kanji_kana" }, state }));
        assert.equal(rendered.initialSnapshot, undefined);
    }
});

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

const load = (file, imports = {}) => {
    const exports = {};
    vm.runInNewContext(ts.transpileModule(readFileSync(resolve(__dirname, file), "utf8"), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
    }).outputText, {
        exports,
        require: (name) => name.endsWith(".css") ? {} : name in imports ? imports[name] : require(name),
    });
    return exports;
};
const { default: Header } = load("../src/components/Quizlet/TrainingSessionHeader.tsx");
const renderHeader = (completedWords, totalWords = 3) => renderToStaticMarkup(React.createElement(Header, {
    completedWords, totalWords, incorrectAnswers: 0, elapsedSeconds: 0, onFinishTraining() {},
}));

test("progress bar fills only for completed words even in small sets", () => {
    for (const completed of [0, 1, 2, 3]) {
        const html = renderHeader(completed);
        assert.match(html, new RegExp(`width:${(completed / 3) * 100}%`));
        assert.doesNotMatch(html, /training-word-progress-dot/);
        assert.match(html, new RegExp(`aria-valuenow="${completed}"`));
        assert.doesNotMatch(html, /flashcard-position/);
    }
});

test("large sets use a bounded bar and expose the exact accessible count", () => {
    const html = renderHeader(12, 30);
    assert.match(html, /width:40%/);
    assert.match(html, /Закрыто слов: 12 из 30/);
    assert.doesNotMatch(html, /class="training-word-progress-dot/);
    assert.match(renderHeader(10), /aria-valuenow="3"/);
    assert.match(renderHeader(-1), /aria-valuenow="0"/);
    assert.match(renderHeader(0, 0), /width:0%/);
});

test("writing and handwriting count the final correction only after it is accepted", () => {
    let completedWords;
    const comparison = load("../src/components/Quizlet/writingComparison.ts");
    const { default: Writing } = load("../src/components/Quizlet/WritingExercise.tsx", {
        "./writingComparison": comparison,
        "./TrainingSessionHeader": { __esModule: true, default: (props) => {
            completedWords = props.completedWords;
            return null;
        } },
    });
    const word = { id: 1, ru: "кот", is_correct: false };
    for (const [isLastWord, correctionAccepted, expected] of [
        [false, false, 0], [false, true, 0], [true, false, 0], [true, true, 1],
    ]) {
        renderToStaticMarkup(React.createElement(Writing, {
            words: [word], queue: [1], totalWords: 1, unresolvedCount: 1,
            incorrectAnswers: 1, elapsedSeconds: 0, onFinishTraining() {}, onComplete() {},
            initialSnapshot: {
                answer: "", correctionAccepted, lastAnsweredId: 1,
                feedback: { word, answer: "いぬ", word_jp: "ねこ", char_jp: null, is_correct: false, isLastWord },
            },
        }));
        assert.equal(completedWords, expected);
    }
});

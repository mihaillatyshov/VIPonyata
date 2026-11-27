const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const exportsObject = {};
vm.runInNewContext(
    ts.transpileModule(readFileSync(resolve(__dirname, "../src/components/Quizlet/sessionResultsModel.ts"), "utf8"), {
        compilerOptions: { module: ts.ModuleKind.CommonJS },
    }).outputText,
    { exports: exportsObject },
);
const { getQuizletResultsStats } = exportsObject;

test("results count words once, preserving errors after a later correct answer", () => {
    const words = [
        { id: 1, correct_attempts: 1, incorrect_attempts: 0 },
        { id: 2, correct_attempts: 1, incorrect_attempts: 5 },
        { id: 3, correct_attempts: 0, incorrect_attempts: 2 },
        { id: 4, correct_attempts: 0, incorrect_attempts: 0, is_skipped: true },
    ];
    const stats = getQuizletResultsStats(words);
    assert.equal(stats.correct, 1);
    assert.equal(stats.incorrect, 2);
    assert.equal(stats.skipped, 1);
    assert.equal(stats.correct + stats.incorrect + stats.skipped, words.length);
    assert.equal(Array.from(stats.retry, (word) => word.id).join(","), "2,3,4");
});

test("empty and fully correct sessions have no words to retry", () => {
    for (const words of [[], [{ id: 1, correct_attempts: 1, incorrect_attempts: 0 }]]) {
        const stats = getQuizletResultsStats(words);
        assert.equal(stats.correct, words.length);
        assert.equal(stats.incorrect, 0);
        assert.equal(stats.skipped, 0);
        assert.equal(stats.retry.length, 0);
    }
});

test("writing results show the entered answer and reading without kanji", () => {
    const React = require("react");
    const { renderToStaticMarkup } = require("react-dom/server");
    const load = (file, imports = {}) => {
        const exports = {};
        vm.runInNewContext(
            ts.transpileModule(readFileSync(resolve(__dirname, file), "utf8"), {
                compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
            }).outputText,
            {
                exports,
                Intl,
                require: (name) => (name in imports ? imports[name] : require(name)),
            },
        );
        return exports;
    };
    const comparison = load("../src/components/Quizlet/writingComparison.ts");
    const { default: Mistakes } = load("../src/components/Quizlet/QuizletWritingMistakes.tsx", {
        "./writingComparison": comparison,
        "./shared/TrainingResults.module.css": { default: {} },
    });
    const word = {
        id: 1,
        ru: "есть",
        word_jp: "たべる",
        char_jp: "食べる",
        writing_answer: "たべた",
        correct_attempts: 1,
        incorrect_attempts: 1,
    };
    const html = renderToStaticMarkup(React.createElement(Mistakes, { words: [word] }));
    const plain = html.replace(/<[^>]+>/g, "");
    assert.match(plain, /ПереводТвой ответВерно/);
    assert.match(plain, /естьたべたたべる/);
    assert.doesNotMatch(plain, /食べる/);

    for (const [answer, attempts, expected] of [
        [null, 1, "Ответ не сохранён"],
        [null, 0, "Не выполнено"],
        ["", 1, "Пустой ответ"],
    ]) {
        const output = renderToStaticMarkup(
            React.createElement(Mistakes, {
                words: [{ ...word, writing_answer: answer, correct_attempts: 0, incorrect_attempts: attempts }],
            }),
        );
        assert.ok(output.includes(expected));
    }
});

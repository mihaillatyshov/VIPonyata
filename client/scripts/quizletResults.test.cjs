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

test("read-only results retain the percentage and details without training buttons", () => {
    const React = require("react");
    const { renderToStaticMarkup } = require("react-dom/server");
    const exports = {};
    vm.runInNewContext(
        ts.transpileModule(
            readFileSync(resolve(__dirname, "../src/components/Quizlet/shared/TrainingResults.tsx"), "utf8"),
            { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } },
        ).outputText,
        { exports, require: (name) => name.endsWith(".css") ? { default: {} } : require(name) },
    );
    const props = {
        title: "Результаты", correct: 2, incorrect: 1, skipped: 1, total: 4,
        elapsed: 65, retryCount: 2, details: React.createElement("table", { "aria-label": "Ошибки" }),
        finishLabel: "Выйти",
    };
    const html = renderToStaticMarkup(React.createElement(exports.default, props));
    assert.match(html, /50%/);
    assert.match(html, /1:05/);
    assert.match(html, /<table aria-label="Ошибки"/);
    assert.doesNotMatch(html, /<button/);
    const interactive = renderToStaticMarkup(React.createElement(exports.default, {
        ...props, onRetryAll: () => {}, onRetryIncorrect: () => {},
        onRetryRemaining: () => {}, onFinish: () => {},
    }));
    assert.equal((interactive.match(/<button/g) ?? []).length, 4);
});

test("unattempted words follow mistakes without changing the source order", () => {
    const words = [
        { id: 1, correct_attempts: 0, incorrect_attempts: 0 },
        { id: 2, correct_attempts: 1, incorrect_attempts: 3 },
        { id: 3, correct_attempts: 0, incorrect_attempts: 0, is_skipped: true },
        { id: 4, correct_attempts: 0, incorrect_attempts: 2 },
    ];
    assert.equal(Array.from(getQuizletResultsStats(words).retry, (word) => word.id).join(","), "2,4,1,3");
    assert.equal(words.map((word) => word.id).join(","), "1,2,3,4");
});

test("Quizlet results separate dictionary columns and retain entered writing answers", () => {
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
    const mistakeCount = load("../src/components/Quizlet/shared/QuizletMistakeCount.tsx", {
        "./TrainingResults.module.css": { default: {} },
    });
    const expandable = load("../src/components/Quizlet/shared/useExpandableMistakes.tsx", {
        "./TrainingResults.module.css": { default: {} },
    });
    const { default: Mistakes } = load("../src/components/Quizlet/QuizletWritingMistakes.tsx", {
        "./drawingModel": load("../src/components/Quizlet/drawingModel.ts"),
        "./shared/QuizletMistakeCount": mistakeCount,
        "./shared/useExpandableMistakes": expandable,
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
    assert.match(plain, /КанаТвой ответПереводКандзи/);
    assert.match(plain, /たべるたべたесть食べる/);

    const { default: Results } = load("../src/components/Quizlet/QuizletSessionResults.tsx", {
        "./shared/QuizletMistakeCount": mistakeCount,
        "./drawingModel": load("../src/components/Quizlet/drawingModel.ts"),
        "./QuizletWritingMistakes": { __esModule: true, default: Mistakes },
        "./sessionResultsModel": { getQuizletResultsStats },
        "./shared/TrainingResults": { __esModule: true, default: ({ details }) => details },
        "./shared/TrainingResults.module.css": { default: {} },
        "./shared/useExpandableMistakes": expandable,
    });
    for (const drawingMode of ["kanji_kana", "kanji_translation", "kana_kanji", "kana_translation"]) {
        const drawing = renderToStaticMarkup(React.createElement(Results, {
            quizType: "drawing", drawingMode, words: [word],
        }));
        const plainDrawing = drawing.replace(/<[^>]+>/g, "");
        if (drawingMode === "kanji_kana" || drawingMode === "kanji_translation") {
            assert.match(plainDrawing, /Правильный ответТвой ответПереводКана/);
            assert.match(plainDrawing, /食べるたべたестьたべる/);
        } else {
            assert.match(plainDrawing, /Правильный ответТвой ответПереводКандзи/);
            assert.match(plainDrawing, /たべるたべたесть食べる/);
        }
    }
    for (const quizType of ["flashcards", "pair"]) {
        const output = renderToStaticMarkup(React.createElement(Results, { quizType, words: [word] }));
        assert.match(output.replace(/<[^>]+>/g, ""), /КандзиКанаПеревод/);
        assert.match(output, /bi-x-lg/);
        assert.doesNotMatch(output.replace(/<span class="visually-hidden">.*?<\/span>/g, ""), /Результат|>Ошибка<|>Не выполнено</);
        assert.match(output.replace(/<[^>]+>/g, ""), /食べるたべるесть/);
    }

    for (const quizType of ["flashcards", "pair", "writing", "drawing"]) {
        const output = renderToStaticMarkup(React.createElement(Results, {
            quizType,
            words: [
                { ...word, id: 3, correct_attempts: 0, incorrect_attempts: 0, is_skipped: true },
                { ...word, incorrect_attempts: 5 },
                { ...word, id: 2, incorrect_attempts: 2 },
            ],
        }));
        const rows = Array.from(output.matchAll(/<tr>(.*?)<\/tr>/g), (match) => match[1]).slice(1);
        assert.equal(rows.length, 3);
        for (const [index, count] of [5, 2, 0].entries()) {
            const firstCell = rows[index].match(/^<td[^>]*>(.*?)<\/td>/)[1];
            assert.equal((firstCell.match(/bi-x-lg/g) ?? []).length, count, `${quizType}: word ${index + 1}`);
            if (count > 0) {
                assert.ok(firstCell.includes(`aria-label="Ошибок: ${count}"`));
                assert.doesNotMatch(firstCell, /bi-dash-circle/);
            } else {
                assert.match(firstCell, /aria-label="Не выполнено"/);
                assert.match(firstCell, /bi-dash-circle/);
            }
        }
    }

    const many = renderToStaticMarkup(
        React.createElement(Mistakes, {
            words: Array.from({ length: 7 }, (_, index) => ({ ...word, id: index + 1 })),
        }),
    );
    assert.equal((many.match(/<tr>/g) ?? []).length, 7); // Header plus six visible mistakes.
    assert.match(many, /Ещё/);
    assert.match(many, /aria-expanded="false"/);
    assert.doesNotMatch(html, /Ещё/);

    for (const [answer, attempts, expected] of [
        [null, 1, "Ответ не сохранён"],
        [null, 0, null],
        ["", 1, "Пустой ответ"],
    ]) {
        const output = renderToStaticMarkup(
            React.createElement(Mistakes, {
                words: [{ ...word, writing_answer: answer, correct_attempts: 0, incorrect_attempts: attempts }],
            }),
        );
        if (expected === null) {
            const cells = Array.from(output.matchAll(/<td[^>]*>(.*?)<\/td>/g), (match) => match[1]);
            assert.equal(cells[2], "");
        } else {
            assert.ok(output.includes(expected));
        }
    }
});

test("mistakes expand beyond six and collapse without changing the source list", () => {
    let expanded = false;
    const exports = {};
    vm.runInNewContext(
        ts.transpileModule(
            readFileSync(resolve(__dirname, "../src/components/Quizlet/shared/useExpandableMistakes.tsx"), "utf8"),
            { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } },
        ).outputText,
        {
            exports,
            require: (name) => {
                if (name === "react")
                    return {
                        useId: () => "mistakes-body",
                        useState: () => [
                            expanded,
                            (update) => {
                                expanded = update(expanded);
                            },
                        ],
                    };
                if (name.endsWith(".css")) return { default: {} };
                return require(name);
            },
        },
    );
    const { useExpandableMistakes } = exports;
    for (const length of [0, 6]) {
        const result = useExpandableMistakes(Array.from({ length }, (_, i) => i));
        assert.equal(result.visibleItems.length, length);
        assert.equal(result.moreButton, null);
    }
    const words = Array.from({ length: 9 }, (_, i) => i);
    let result = useExpandableMistakes(words);
    assert.equal(result.visibleItems.length, 6);
    assert.equal(result.moreButton.props["aria-controls"], result.bodyId);
    result.moreButton.props.onClick();
    result = useExpandableMistakes(words);
    assert.equal(result.visibleItems.length, 9);
    assert.equal(result.moreButton.props["aria-expanded"], true);
    result.moreButton.props.onClick();
    assert.equal(useExpandableMistakes(words).visibleItems.length, 6);
    assert.equal(words.length, 9);
});

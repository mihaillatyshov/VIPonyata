// Run with node --test scripts/assessmentPreview.test.cjs
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const cache = new Map();
function loadModule(path) {
    if (cache.has(path)) return cache.get(path);
    const exports = {};
    const code = ts.transpileModule(readFileSync(path, "utf8"), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    vm.runInNewContext(code, {
        exports,
        structuredClone,
        require: (name) => loadModule(resolve(__dirname, "../src", `${name}.ts`)),
    });
    cache.set(path, exports);
    return exports;
}
const base = "../src/components/Activities/Assessment/";
const { createAssessmentPreviewItems } = loadModule(resolve(__dirname, base, "createAssessmentPreviewItems.ts"));
const { createAssessmentBlocks } = loadModule(resolve(__dirname, base, "createAssessmentBlocks.ts"));
const { isDictationAnswerInProgress } = loadModule(resolve(__dirname, base, "validation/isDictationAnswerInProgress.ts"));
// Normalize arrays created in the separate VM context for strict assertions.
const plain = (value) => JSON.parse(JSON.stringify(value));
const sorted = (value) => plain(value).sort();

test("dictation highlighting clears only for a draft in the current unfinished sentence", () => {
    const task = {
        name: "dictation",
        segments: [{ id: "a" }, { id: "b" }],
        drafts: {},
        results: {},
    };
    assert.equal(isDictationAnswerInProgress(task), false);
    task.drafts.a = " ";
    assert.equal(isDictationAnswerInProgress(task), false);
    task.drafts.a = "あ";
    assert.equal(isDictationAnswerInProgress(task), true);
    assert.deepEqual(task.results, {});
    task.results.a = { correct: true };
    assert.equal(isDictationAnswerInProgress(task), false);
    task.drafts.b = "い";
    assert.equal(isDictationAnswerInProgress(task), true);
    task.drafts.b = "";
    assert.equal(isDictationAnswerInProgress(task), false);
    assert.equal(isDictationAnswerInProgress({ name: "open_question", answer: "あ" }), false);
});

test("dictation preview starts with separate empty drafts and results", () => {
    const original = [{ name: "dictation", url: "/audio.mp3", segments: [{ id: "a", startMs: 0, endMs: 1000 }], meta_scripts: { a: "script" } }];
    const items = createAssessmentPreviewItems(original);
    assert.deepEqual(plain(items[0].drafts), {});
    assert.deepEqual(plain(items[0].results), {});
    items[0].drafts.a = "answer";
    items[0].segments[0].endMs = 2000;
    assert.equal(original[0].segments[0].endMs, 1000);
    assert.equal(createAssessmentPreviewItems(original)[0].drafts.a, undefined);
});

test("every interactive task starts unanswered and preserves its available choices", () => {
    const tasks = [
        {
            name: "test_single",
            question: "Q",
            options: ["a", "b"],
            meta_answer: 0,
            image: "/image.png",
            imagePosition: "left",
        },
        { name: "test_multi", question: "Q", options: ["a", "b"], meta_answers: [0, 1] },
        { name: "find_pair", meta_first: ["a", "b"], meta_second: ["1", "2"] },
        { name: "create_sentence", meta_parts: ["a", "b"] },
        { name: "sentence_order", meta_parts: ["a", "b"] },
        { name: "fill_spaces_exists", separates: ["", "", ""], meta_answers: ["a", "a"], meta_extra_words: ["extra"] },
        { name: "fill_spaces_by_hand", separates: ["", ""], meta_answers: ["a"] },
        { name: "classification", titles: ["A", "B"], inputs: [], meta_answers: [["a", " "], ["b"]] },
        { name: "open_question", question: "Q", meta_answer: "correct" },
    ];
    const items = createAssessmentPreviewItems(tasks);
    assert.equal(items[0].answer, null);
    assert.deepEqual(sorted(items[0].options), ["a", "b"]);
    assert.equal(items[0].image, "/image.png");
    assert.equal(items[0].imagePosition, "left");
    assert.deepEqual(plain(items[1].answers), []);
    assert.deepEqual(sorted(items[1].options), ["a", "b"]);
    assert.deepEqual(sorted(items[2].first), ["a", "b"]);
    assert.deepEqual(sorted(items[2].second), ["1", "2"]);
    assert.equal(items[2].pars_created, 0);
    for (const id of [3, 4]) assert.deepEqual(sorted(items[id].parts), ["a", "b"]);
    assert.deepEqual(plain(items[5].answers), [null, null]);
    assert.deepEqual(sorted(items[5].inputs), ["a", "a", "extra"]);
    assert.deepEqual(plain(items[6].answers), [""]);
    assert.deepEqual(plain(items[7].answers), [[], []]);
    assert.deepEqual(sorted(items[7].inputs), ["a", "b"]);
    assert.equal(items[8].answer, "");
});

test("trial answers and restarts are isolated from the editor and other trials", () => {
    const tasks = [{ name: "classification", titles: ["A"], inputs: [], meta_answers: [["word"]] }];
    const original = structuredClone(tasks);
    const first = createAssessmentPreviewItems(tasks);
    first[0].answers[0].push(first[0].inputs.pop());
    first[0].titles[0] = "changed";
    first[0].meta_answers[0].push("changed");
    const second = createAssessmentPreviewItems(tasks);
    assert.deepEqual(tasks, original);
    assert.deepEqual(plain(second[0].answers), [[]]);
    assert.deepEqual(plain(second[0].inputs), ["word"]);
});

test("preview uses student block grouping and retains original task identifiers", () => {
    const items = createAssessmentPreviewItems([
        { name: "text", text: "Introduction" },
        { name: "block_begin" },
        { name: "img", url: "/test.png" },
        { name: "audio", url: "/test.mp3" },
        { name: "block_end" },
        { name: "text", text: "End" },
    ]);
    assert.deepEqual(plain(createAssessmentBlocks(items).map((block) => block.map(({ itemId }) => itemId))), [
        [0],
        [1, 2, 3, 4],
        [5],
    ]);
    assert.deepEqual(plain(createAssessmentBlocks([])), []);
});

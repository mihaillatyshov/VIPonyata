const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

function load(path, imports = {}, globals = {}) {
    const exports = {};
    const code = ts.transpileModule(readFileSync(resolve(__dirname, "../src/components/Review", path), "utf8"), {
        fileName: path,
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    }).outputText;
    vm.runInNewContext(code, {
        exports,
        require: (name) => {
            if (name in imports) return imports[name];
            throw new Error(`Unexpected import: ${name}`);
        },
        Intl,
        ...globals,
    });
    return exports;
}
const blocks = load("reviewBlocks.ts");
const training = load("reviewTraining.ts", { "./reviewBlocks": blocks });
const comparison = load("../Quizlet/writingComparison.ts");
const writingModel = load("Writing/reviewWritingModel.ts", { "components/Quizlet/writingComparison": comparison });
const storage = load("Writing/reviewWritingStorage.ts", {
    "../reviewBlocks": blocks,
    "./reviewWritingModel": writingModel,
});
const ids = (n) => Array.from({ length: n }, (_, i) => i + 1);
const plain = (value) => JSON.parse(JSON.stringify(value));
const catalog = (count) => ({
    dictionaries: [{ id: 1, language: "ja" }],
    topics: [{ id: 1, dictionary_id: 1 }],
    words: ids(count).map((id) => ({ id, topic_id: 1, language: "ja", word_jp: "日", ru: String(id) })),
});

for (const size of [20, 10]) {
    test(`blocks of ${size}: errors fill slots in the next block and repeat until correct`, () => {
        let block = blocks.createReviewBlock(ids(size * 2), size);
        for (const id of block.wordIds) block = blocks.answerReviewBlock(block, id, id <= 5 ? "forgot" : "remember");
        const original = plain(block);
        block = blocks.nextReviewBlock(block, size, 30);
        assert.equal(block.wordIds.length, size);
        assert.deepEqual(plain(block.wordIds.slice(0, 5)), [1, 2, 3, 4, 5]);
        assert.equal(block.remainingWordIds.length, 5);
        assert.equal(original.answers.length, size);
        for (const id of block.wordIds) block = blocks.answerReviewBlock(block, id, id === 1 ? "partial" : "remember");
        block = blocks.nextReviewBlock(block, size, 60);
        assert.equal(block.wordIds.length, 6);
        assert.equal(block.wordIds[0], 1);
        for (const id of block.wordIds) block = blocks.answerReviewBlock(block, id, id === 1 ? "forgot" : "remember");
        block = blocks.nextReviewBlock(block, size, 70);
        assert.deepEqual(plain(block.wordIds), [1]);
        assert.equal(blocks.hasNextReviewBlock(blocks.answerReviewBlock(block, 1, "remember")), false);
    });
}

test("short sessions and all-error blocks keep each word once per block", () => {
    let block = blocks.createReviewBlock([1, 2, 3], 20);
    for (const id of block.wordIds) block = blocks.answerReviewBlock(block, id, "forgot");
    assert.equal(blocks.answerReviewBlock(block, 1, "remember"), block);
    assert.equal(blocks.answerReviewBlock(block, 99, "forgot"), block);
    assert.deepEqual(plain(blocks.nextReviewBlock(block, 20, 1).wordIds), [1, 2, 3]);
    block = blocks.createReviewBlock(ids(20), 20);
    for (const id of block.wordIds) block = blocks.answerReviewBlock(block, id, "forgot");
    const next = blocks.nextReviewBlock(block, 20, 2);
    assert.equal(next.wordIds.length, 20);
    assert.equal(new Set(next.wordIds).size, 20);
});

test("card sessions resume on block results and migrate a legacy queue without duplicates", () => {
    let block = blocks.createReviewBlock(ids(25), 20);
    for (const id of block.wordIds) block = blocks.answerReviewBlock(block, id, id === 1 ? "partial" : "remember");
    const session = {
        allWordIds: ids(25),
        initialWordIds: ids(25),
        topicIds: [1],
        queue: [],
        openedWordIds: ids(20),
        mode: "topics",
        direction: "jp_to_ru",
        assessments: {},
        startedAt: 1,
        elapsedSeconds: 30,
        isFinished: false,
        block,
    };
    const data = catalog(25);
    const restored = training.sanitizeTrainingSession(plain(session), data.words, data.topics);
    assert.equal(restored.queue.length, 0);
    assert.equal(restored.block.answers.length, 20);
    assert.deepEqual(plain(blocks.nextReviewBlock(restored.block, 20, 40).wordIds), [1, 21, 22, 23, 24, 25]);
    delete session.block;
    session.queue = [1, 2, 1, ...ids(25).slice(2)];
    const migrated = training.sanitizeTrainingSession(session, data.words, data.topics);
    assert.equal(migrated.queue.length, 20);
    assert.equal(migrated.block.remainingWordIds.length, 5);
});

function hooks() {
    const states = [];
    let cursor = 0;
    return {
        react: {
            useState: (initial) => {
                const index = cursor++;
                if (!(index in states)) states[index] = typeof initial === "function" ? initial() : initial;
                return [
                    states[index],
                    (value) => {
                        states[index] = typeof value === "function" ? value(states[index]) : value;
                    },
                ];
            },
            useCallback: (fn) => fn,
            useMemo: (fn) => fn(),
            useEffect: () => {},
        },
        render: (fn) => {
            cursor = 0;
            return fn();
        },
    };
}

for (const mode of ["topics", "random", "smart_random"]) {
    test(`${mode} card hook pauses at 20, carries both failure grades, and finishes after successful retries`, () => {
        const runtime = hooks();
        const synced = [];
        const history = new Map();
        const { useReviewTraining } = load(
            "useReviewTraining.ts",
            {
                react: runtime.react,
                "@tanstack/react-query": { useQueryClient: () => ({ setQueryData: () => {} }) },
                "api/review": {
                    reviewKeys: { catalog: () => [] },
                    saveReviewTrainingResults: (results) => {
                        synced.push(results);
                        return Promise.resolve({ words: [] });
                    },
                },
                "./reviewBlocks": blocks,
                "./reviewTraining": { ...training, shuffleArray: (items) => [...items] },
            },
            {
                window: {
                    localStorage: {
                        getItem: (key) => history.get(key) ?? null,
                        setItem: (key, value) => history.set(key, value),
                        removeItem: (key) => history.delete(key),
                    },
                },
            },
        );
        const setup = {
            mode,
            selectedTopicIds: [1],
            direction: "jp_to_ru",
            randomCount: 50,
            excludedDictionaryIds: [],
        };
        const render = () => runtime.render(() => useReviewTraining(catalog(23), setup));
        render().startConfiguredTraining();
        for (let index = 0; index < 20; index++) {
            render().revealCurrentWord();
            render().answerCurrentWord(index === 0 ? "forgot" : index === 1 ? "partial" : "remember");
        }
        assert.equal(render().trainingSession.isFinished, false);
        assert.equal(render().currentWord, null);
        assert.equal(synced.length, 0);
        const failed = plain(render().trainingSession.block.retryWordIds);
        assert.equal(failed.length, 2);
        render().continueNextBlock();
        assert.equal(render().trainingSession.queue.length, 5);
        assert.deepEqual(plain(render().trainingSession.queue.slice(0, 2)), failed);
        for (let i = 0; i < 5; i++) {
            render().revealCurrentWord();
            render().answerCurrentWord("remember");
        }
        assert.equal(render().trainingSession.isFinished, true);
        assert.equal(synced.length, 1);
        assert.equal(synced[0].length, 23);
        assert.equal(render().trainingHistory.length, 1);
    });
}

for (const mode of ["drawing", "listening", "typing"])
    test(`${mode} pauses after correction, retries an error in the next block, preserves first-attempt results`, async () => {
        const runtime = hooks();
        const Handwriting = () => {};
        const Listening = () => {};
        const Typing = () => {};
        const Exercise = mode === "typing" ? Typing : mode === "listening" ? Listening : Handwriting;
        const Results = () => {};
        const BlockResults = () => {};
        const { default: Session } = load("Writing/ReviewWritingSession.tsx", {
            react: runtime.react,
            "react/jsx-runtime": require("react/jsx-runtime"),
            "components/Handwriting/HandwritingExercise": Handwriting,
            "../Listening/ListeningExercise": Listening,
            "components/Handwriting/languages": { getHandwritingLanguage: (id) => ({ id }) },
            "components/Quizlet/writingComparison": comparison,
            "../ReviewBlockResults": BlockResults,
            "../reviewBlocks": blocks,
            "./ReviewTypingExercise": Typing,
            "./ReviewWritingResults": Results,
            "./ReviewWritingMistakes": () => {},
        });
        const progress = {
            mode,
            words: catalog(12).words,
            index: 0,
            answers: [],
            elapsed: 0,
            startedAt: 1,
            finished: false,
        };
        const synced = [];
        let failSync = true;
        const render = () =>
            runtime.render(() =>
                Session({
                    initialProgress: progress,
                    onProgress: () => {},
                    onRestart: () => {},
                    onSetup: () => {},
                    onFirstAnswer: async (answer) => {
                        if (failSync) throw new Error("Network error");
                        synced.push(answer);
                    },
                }),
            );
        await assert.rejects(render().props.onAnswer(1, "wrong"));
        assert.equal(render().props.incorrectAnswers, 0);
        assert.equal(render().props.queue[0], 1);
        failSync = false;
        for (let i = 0; i < 10; i++) {
            let tree = render();
            assert.equal(tree.type, Exercise);
            const response = await tree.props.onAnswer(tree.props.queue[0], i === 0 ? "wrong" : "日");
            assert.equal(response.isLastWord, i === 9);
            tree = render();
            assert.equal(tree.type, Exercise); // Correction/feedback stays visible before Continue.
            if (i < 9) tree.props.onAdvance();
            else tree.props.onComplete();
        }
        let tree = render();
        assert.equal(tree.type, BlockResults);
        assert.equal(tree.props.block.answers.length, 10);
        assert.deepEqual(plain(tree.props.block.retryWordIds), [1]);
        tree.props.onContinue();
        tree = render();
        assert.deepEqual(plain(tree.props.queue), [1, 11, 12]);
        for (let i = 0; i < 3; i++) {
            tree = render();
            await tree.props.onAnswer(tree.props.queue[0], "日");
            tree = render();
            if (i < 2) tree.props.onAdvance();
            else tree.props.onComplete();
        }
        tree = render();
        assert.equal(tree.type, Results);
        assert.equal(tree.props.answers.length, 12);
        assert.equal(tree.props.answers.find((answer) => answer.wordId === 1).isCorrect, false);
        assert.equal(synced.length, 12); // The successfully retried error receives no second status update.
        assert.equal(synced[0].isCorrect, false);
        assert.equal(synced[1].isCorrect, true);
    });

test("block persistence restores a retry's current answer and keeps completed drawing blocks resumable", () => {
    const data = catalog(12);
    let block = blocks.createReviewBlock(ids(12), 10);
    for (const id of block.wordIds)
        block = blocks.answerReviewBlock(block, id, id === 1 ? "forgot" : "remember", id === 1 ? "wrong" : "日");
    const progress = {
        words: data.words,
        topicIds: [1],
        index: 9,
        answers: block.answers.map((a) => ({ wordId: a.wordId, answer: a.answer, isCorrect: a.result === "remember" })),
        startedAt: 1,
        elapsed: 20,
        finished: false,
        block,
        blockComplete: true,
    };
    let restored = storage.sanitizeWritingProgress(plain(progress), data);
    assert.equal(restored.blockComplete, true);
    block = blocks.nextReviewBlock(restored.block, 10, 20);
    restored = storage.sanitizeWritingProgress(
        { ...progress, block: blocks.answerReviewBlock(block, 1, "remember", "日"), blockComplete: false, index: 0 },
        data,
    );
    assert.equal(restored.exercise.feedback.is_correct, true);
    assert.equal(restored.exercise.feedback.answer, "日");
    assert.equal(restored.exercise.feedback.isLastWord, false);
    assert.equal(restored.answers[0].isCorrect, false);
    data.words.shift();
    restored = storage.sanitizeWritingProgress({ ...progress, block, blockComplete: false, index: 0 }, data);
    assert.equal(restored.block.wordIds[0], 11);
    assert.equal(restored.exercise, undefined);
    assert.throws(() =>
        storage.sanitizeWritingProgress({ ...progress, block: { ...block, wordIds: [1, 1] } }, catalog(12)),
    );
});

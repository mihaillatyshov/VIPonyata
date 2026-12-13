const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const load = (path, imports = {}, globals = {}) => {
    const exports = {};
    vm.runInNewContext(
        ts.transpileModule(readFileSync(resolve(__dirname, path), "utf8"), {
            fileName: path,
            compilerOptions: {
                module: ts.ModuleKind.CommonJS,
                target: ts.ScriptTarget.ES2022,
                jsx: ts.JsxEmit.ReactJSX,
            },
        }).outputText,
        {
            exports,
            require: (name) => {
                if (name in imports) return imports[name];
                throw new Error(`Unexpected import: ${name}`);
            },
            Intl,
            ...globals,
        },
    );
    return exports;
};
const comparison = load("../src/components/Quizlet/writingComparison.ts");
const blocks = load("../src/components/Review/reviewBlocks.ts");
const {
    getReviewWritingWords,
    getSelectedReviewWritingWords,
    getReviewWritingStats,
    toggleReviewWritingTopics,
    getReviewWritingSlotCount,
    getReviewWritingAutoRecognizeSlots,
    getReviewWritingHistoryEntry,
} = load("../src/components/Review/Writing/reviewWritingModel.ts", {
    "components/Quizlet/writingComparison": comparison,
});
const { readKoreanUnit, readJapaneseUnit } = load("../src/components/Handwriting/handwritingUnits.ts");

const storageModel = load("../src/components/Review/Writing/reviewWritingStorage.ts", {
    "./reviewWritingModel": { getSelectedReviewWritingWords },
    "../reviewBlocks": blocks,
});

const writingCatalog = () => ({
    dictionaries: [
        { id: 1, language: "ja" },
        { id: 2, language: "ko" },
    ],
    topics: [
        { id: 10, dictionary_id: 1 },
        { id: 20, dictionary_id: 2 },
    ],
    words: [
        { id: 1, topic_id: 10, word_jp: "日", ru: "день" },
        { id: 2, topic_id: 20, word_jp: "한", ru: "один" },
    ],
});
const writingProgress = () => ({
    words: [
        { id: 1, word_jp: "日", ru: "день", language: "ja" },
        { id: 2, word_jp: "한", ru: "один", language: "ko" },
    ],
    topicIds: [10, 20],
    index: 0,
    answers: [],
    elapsed: 12,
    startedAt: 1000,
    finished: false,
    exercise: { answer: "", feedback: null, correctionAccepted: false, lastAnsweredId: null },
    draft: {
        wordId: 1,
        correction: false,
        drawing: {
            active: 0,
            slots: [
                {
                    text: "",
                    locked: false,
                    revision: 1,
                    strokes: [
                        [
                            { x: 10, y: 20 },
                            { x: 100, y: 200 },
                        ],
                    ],
                },
            ],
        },
    },
});

test("writing persistence restores mixed-language order, elapsed time, correction and real strokes", () => {
    const progress = writingProgress();
    progress.answers = [{ wordId: 1, answer: "目", isCorrect: false }];
    progress.exercise = undefined; // Interrupted between saving the first answer and displaying feedback.
    const restored = storageModel.sanitizeWritingProgress(JSON.parse(JSON.stringify(progress)), writingCatalog());
    assert.deepEqual(
        Array.from(restored.words, (word) => [word.id, word.language]),
        [
            [1, "ja"],
            [2, "ko"],
        ],
    );
    assert.equal(restored.elapsed, 12);
    assert.equal(restored.answers.length, 1);
    assert.equal(restored.exercise.feedback.answer, "目");
    assert.equal(restored.exercise.correctionAccepted, false);
    const beforeFeedback = { ...progress, exercise: writingProgress().exercise };
    assert.equal(storageModel.sanitizeWritingProgress(beforeFeedback, writingCatalog()).exercise.feedback.answer, "目");
    assert.equal(restored.draft.drawing.slots[0].strokes[0][1].x, 100);
    restored.exercise.correctionAccepted = true;
    assert.equal(
        storageModel.sanitizeWritingProgress(JSON.parse(JSON.stringify(restored)), writingCatalog()).exercise
            .correctionAccepted,
        true,
    );
});

test("writing resume drops removed words and unsafe drawings, rejects corrupt records and clears finished runs", () => {
    const progress = writingProgress();
    const catalog = writingCatalog();
    catalog.words.shift();
    const restored = storageModel.sanitizeWritingProgress(progress, catalog);
    assert.equal(restored.words[0].id, 2);
    assert.equal(restored.index, 0);
    assert.equal(restored.draft, undefined);
    assert.equal(restored.exercise, undefined);
    progress.draft.drawing.slots[0].strokes[0][0].x = Infinity;
    assert.equal(storageModel.sanitizeWritingProgress(progress, writingCatalog()).draft, undefined);
    assert.equal(storageModel.sanitizeWritingProgress({ ...progress, finished: true }, writingCatalog()), null);
    for (const value of [null, {}, { ...progress, index: -1 }, { ...progress, elapsed: NaN }]) {
        assert.throws(() => storageModel.sanitizeWritingProgress(value, writingCatalog()));
    }
});

test("writing syncs first answers, records history once, resumes and survives localStorage failures", async () => {
    const history = [];
    const synced = [];
    let catalog = writingCatalog();
    let failSync = false;
    const queryClient = {
        setQueryData: (_key, update) => {
            catalog = update(catalog);
        },
    };
    const values = new Map();
    const localStorage = {
        getItem: (key) => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, value),
        removeItem: (key) => values.delete(key),
    };
    const mount = () => {
        const state = [];
        let cursor = 0;
        const { useReviewWritingTraining } = load(
            "../src/components/Review/Writing/useReviewWritingTraining.ts",
            {
                react: {
                    useRef: (initial) => {
                        const index = cursor++;
                        if (!(index in state)) state[index] = { current: initial };
                        return state[index];
                    },
                    useCallback: (fn) => fn,
                    useState: (initial) => {
                        const index = cursor++;
                        if (!(index in state)) state[index] = typeof initial === "function" ? initial() : initial;
                        return [
                            state[index],
                            (value) => {
                                state[index] = typeof value === "function" ? value(state[index]) : value;
                            },
                        ];
                    },
                },
                "../reviewTraining": {
                    shuffleArray: (words) => [...words],
                    mergeUpdatedWords: (words, updated) =>
                        words.map((word) => updated.find((item) => item.id === word.id) ?? word),
                },
                "../reviewBlocks": blocks,
                "./reviewWritingStorage": storageModel,
                "./reviewWritingModel": { getReviewWritingHistoryEntry },
                "api/review": {
                    reviewKeys: { catalog: () => ["review", "catalog"] },
                    saveReviewTrainingResults: async (results, mode) => {
                        synced.push({ results, mode });
                        if (failSync) throw new Error("Network error");
                        return { words: [{ ...catalog.words[0], status: "active", stage: 1 }] };
                    },
                },
                "@tanstack/react-query": { useQueryClient: () => queryClient },
            },
            { localStorage },
        );
        return () => {
            cursor = 0;
            return useReviewWritingTraining(writingCatalog(), (entry) => history.push(entry));
        };
    };
    let render = mount();
    await render().submitFirstAnswer({ wordId: 1, answer: "日", isCorrect: true });
    assert.equal(synced[0].mode, "drawing");
    assert.equal(synced[0].results[0].result, "remember");
    assert.equal(catalog.words[0].status, "active");
    failSync = true;
    await assert.rejects(render().submitFirstAnswer({ wordId: 1, answer: "wrong", isCorrect: false }));
    assert.equal(synced[1].results[0].result, "forgot");
    assert(render().memoryStateError);
    failSync = false;
    await render().submitFirstAnswer({ wordId: 1, answer: "日", isCorrect: true });
    assert.equal(render().memoryStateError, null);
    render().start(writingProgress().words, [10, 20]);
    render().persist(writingProgress());
    assert.equal(render().savedSession.elapsed, 12);
    assert.equal(render().session.elapsed, 12);
    render = mount(); // New page load.
    assert.equal(render().session, null);
    assert.equal(render().savedSession.elapsed, 12);
    render().resume();
    assert.equal(render().session.draft.drawing.slots[0].strokes.length, 1);
    render().close();
    assert.equal(render().session, null);
    render().resume();
    assert.equal(render().session.elapsed, 12);
    render().resume(true);
    assert.equal(render().session.finished, true);
    assert.equal(history.length, 1);
    assert.equal(history[0].mode, "drawing");
    assert.equal(history[0].skippedWords, 2);
    render().persist(render().session);
    assert.equal(history.length, 1);
    assert.equal(values.has(storageModel.REVIEW_WRITING_STORAGE_KEY), false);
    localStorage.setItem = () => {
        throw new Error("Storage full");
    };
    render().start(writingProgress().words, [10, 20]);
    assert.equal(render().hasError, true);
    assert.equal(render().session.words.length, 2);
});

test("drawing history retains first-attempt errors, skipped words, topics and duration", () => {
    const progress = writingProgress();
    progress.words.push({ id: 3, word_jp: "月", ru: "луна", language: "ja" });
    progress.answers = [
        { wordId: 1, answer: "日", isCorrect: true },
        { wordId: 2, answer: "wrong", isCorrect: false },
    ];
    const entry = getReviewWritingHistoryEntry(
        progress,
        [
            { id: 10, title: "Japanese" },
            { id: 20, title: "Korean" },
            { id: 30, title: "Other" },
        ],
        5000,
    );
    assert.equal(entry.mode, "drawing");
    assert.equal(entry.reviewedWords, 2);
    assert.equal(entry.skippedWords, 1);
    assert.equal(entry.easyCount, 1);
    assert.equal(entry.forgotCount, 1);
    assert.equal(entry.incorrectAnswers, 1);
    assert.equal(entry.elapsedSeconds, 12);
    assert.deepEqual(Array.from(entry.topicTitles), ["Japanese", "Korean"]);
});

test("drawing history snapshots destination statuses and leaves legacy destinations unknown", () => {
    const progress = {
        ...writingProgress(),
        words: [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }],
        answers: [
            { wordId: 1, answer: "a", isCorrect: true, destinationStatus: "passive" },
            { wordId: 2, answer: "b", isCorrect: true, destinationStatus: "active" },
            { wordId: 3, answer: "c", isCorrect: false, destinationStatus: "shaky" },
        ],
    };
    const entry = getReviewWritingHistoryEntry(progress, [], 5000);
    assert.deepEqual(JSON.parse(JSON.stringify(entry.destinationCounts)), { shaky: 1, passive: 1, active: 1 });
    assert.equal(entry.skippedWords, 1);
    progress.answers[0].destinationStatus = "active";
    assert.equal(entry.destinationCounts.passive, 1);
    delete progress.answers[0].destinationStatus;
    assert.equal(getReviewWritingHistoryEntry(progress, [], 5000).destinationCounts, undefined);
});

test("Japanese kana recognize automatically while kanji wait for confirmation, including mixed words", () => {
    assert.deepEqual(Array.from(getReviewWritingAutoRecognizeSlots("食べる", "ja")), [false, true, true]);
    assert.deepEqual(Array.from(getReviewWritingAutoRecognizeSlots("カタカナ", "ja")), [true, true, true, true]);
    assert.deepEqual(Array.from(getReviewWritingAutoRecognizeSlots("日本語", "ja")), [false, false, false]);
    assert.deepEqual(Array.from(getReviewWritingAutoRecognizeSlots("行く / ゆく", "ja")), [false, true]);
    assert.deepEqual(Array.from(getReviewWritingAutoRecognizeSlots("한글", "ko")), [true, true]);
    assert.equal(comparison.shouldAutoRecognizeUnit("が", "ja"), true);
    assert.equal(comparison.shouldAutoRecognizeUnit("ガ", "ja"), true);
    assert.equal(comparison.shouldAutoRecognizeUnit("々", "ja"), false);
});

test("writing uses the shared topic selection and inherits each dictionary's language", () => {
    const catalog = {
        dictionaries: [
            { id: 1, language: "ko" },
            { id: 2, language: "ja" },
        ],
        topics: [
            { id: 10, dictionary_id: 1 },
            { id: 20, dictionary_id: 2 },
        ],
        words: [
            { id: 1, topic_id: 10, word_jp: "한", ru: "один" },
            { id: 2, topic_id: 20, word_jp: "日", ru: "день" },
            { id: 3, topic_id: 20, word_jp: "", ru: "пусто" },
        ],
    };
    assert.deepEqual(
        Array.from(getSelectedReviewWritingWords(catalog, [10, 20]), (word) => [word.id, word.language]),
        [
            [2, "ja"],
            [1, "ko"],
        ],
    );
    assert.deepEqual(
        Array.from(getSelectedReviewWritingWords(catalog, [20]), (word) => word.id),
        [2],
    );
    assert.equal(getSelectedReviewWritingWords(catalog, []).length, 0);
});

test("Writing selects a mode without starting; the existing Start button launches it and topics persist", () => {
    const training = load("../src/components/Review/reviewTraining.ts", { "./reviewBlocks": blocks });
    const { initialReviewSetupState, reviewSetupReducer } = load("../src/components/Review/reviewSetupReducer.ts", {
        "./reviewTraining": training,
    });
    const { default: Setup } = load("../src/components/Review/ReviewTrainingSetup.tsx", {
        react: require("react"),
        "react/jsx-runtime": require("react/jsx-runtime"),
        "../Quizlet/shared/TopicPicker.css": {},
        "./RandomReviewSettings": { default: () => null },
        "./ReviewFlashcardSettings": { default: () => null },
        "./reviewTraining": training,
        "./Writing/reviewWritingModel": { getSelectedReviewWritingWords },
    });
    const catalog = {
        dictionaries: [{ id: 1, language: "ja" }],
        topics: [{ id: 10, dictionary_id: 1 }],
        words: [{ id: 1, topic_id: 10, word_jp: "日", ru: "день" }],
    };
    let setup = reviewSetupReducer(initialReviewSetupState, { type: "toggleTopic", topicId: 10 });
    let starts = 0;
    const render = () =>
        Setup({
            catalog,
            setup,
            dispatch: (action) => {
                setup = reviewSetupReducer(setup, action);
            },
            memoryStateError: null,
            onStart: () => starts++,
        });
    const nodes = (tree) => {
        if (!tree || typeof tree !== "object") return [];
        if (Array.isArray(tree)) return tree.flatMap(nodes);
        return [tree, ...nodes(tree.props?.children)];
    };
    const textContent = (tree) => {
        if (tree == null || typeof tree === "boolean") return "";
        if (typeof tree === "string" || typeof tree === "number") return String(tree);
        if (Array.isArray(tree)) return tree.map(textContent).join("");
        return textContent(tree.props?.children);
    };
    const button = (tree, label) =>
        nodes(tree).find(
            (node) =>
                node.type === "button" &&
                (textContent(node) === label ||
                    nodes(node.props.children).some(
                        (child) =>
                            child.props?.className === "quizlet-exercise-mode-title" && textContent(child) === label,
                    )),
        );
    button(render(), "Нарисуй").props.onClick();
    assert.equal(starts, 0);
    assert.equal(setup.writing, true);
    assert.deepEqual(Array.from(setup.selectedTopicIds), [10]);
    const writingTree = render();
    assert.equal(button(writingTree, "Нарисуй").props["aria-pressed"], true);
    assert(nodes(writingTree).some((node) => node.props?.selectedTopicIds === setup.selectedTopicIds));
    assert.equal(
        nodes(writingTree).some((node) => node.type === "select"),
        false,
    );
    assert.equal(button(writingTree, "Начать тренировку").props.disabled, false);
    button(writingTree, "Начать тренировку").props.onClick();
    assert.equal(starts, 1);
    button(render(), "По топикам").props.onClick();
    assert.equal(setup.writing, false);
    assert.deepEqual(Array.from(setup.selectedTopicIds), [10]);
    button(render(), "Нарисуй").props.onClick();
    setup = reviewSetupReducer(setup, { type: "toggleTopic", topicId: 10 });
    assert.equal(button(render(), "Начать тренировку").props.disabled, true);
    button(render(), "Послушать").props.onClick();
    assert.equal(setup.listening, true);
    assert.equal(setup.listeningPrompt, "audio");
    const listeningOptions = nodes(render()).filter(
        (node) => node.type === "input" && node.props.name === "review-listening-prompt",
    );
    assert.equal(listeningOptions.length, 2);
    listeningOptions[1].props.onChange();
    assert.equal(setup.listeningPrompt, "translation");
    setup = reviewSetupReducer(setup, { type: "toggleTopic", topicId: 10 });
    assert.equal(button(render(), "Начать тренировку").props.disabled, true);
    const picker = nodes(render()).find((node) => node.props?.catalog);
    assert.equal(picker.props.catalog.dictionaries.length, 0);
    button(render(), "Нарисуй").props.onClick();
    assert.equal(setup.listening, false);
    assert.equal(setup.listeningPrompt, "translation");
    button(render(), "Вспомни и напечатай").props.onClick();
    assert.equal(setup.typing, true);
    assert.equal(setup.listening, false);
    assert.equal(button(render(), "Нарисуй").props["aria-pressed"], false);
    assert.equal(button(render(), "Вспомни и напечатай").props["aria-pressed"], true);
    const options = nodes(render()).filter((node) => node.type === "input" && node.props.type === "radio");
    assert.equal(options.length, 0);
    assert.equal(button(render(), "Начать тренировку").props.disabled, false);
    button(render(), "Начать тренировку").props.onClick();
    assert.equal(starts, 2);
    button(render(), "По топикам").props.onClick();
    assert.equal(setup.typing, false);
    setup = reviewSetupReducer(setup, { type: "toggleExcludedDictionary", dictionaryId: 1 });
    setup = reviewSetupReducer(setup, { type: "clearTrainingSelection" });
    assert.equal(button(render(), "Начать тренировку").props.disabled, true);
    assert.equal(setup.selectedTopicIds.length, 0);
    assert.equal(setup.excludedDictionaryIds.length, 0);
    assert.equal(setup.listeningPrompt, "translation");
    const emptyPicker = nodes(render()).find((node) => node.props?.selectedTopicIds);
    assert.equal(emptyPicker.props.selectedTopicIds.length, 0);
});

test("Japanese units retain kanji, small kana, dakuten and long vowels", () => {
    for (const input of ["日", "あ", "ア", "っ", "ゃ", "ー", "々", "が", "ヴ"]) {
        assert.equal(readJapaneseUnit(input), input);
    }
    assert.equal(readJapaneseUnit(" か\u3099 "), "が");
    for (const input of ["", " ", "日本", "きゃ", "abc", "한", "\u3099"]) assert.equal(readJapaneseUnit(input), null);
    assert.equal(getReviewWritingSlotCount("がっこう / 学校", "ja"), 4);
    assert.equal(getReviewWritingSlotCount("スーパー", "ja"), 4);
    assert.equal(getReviewWritingSlotCount("か\u3099", "ja"), 1);
});

test("slots count whole syllable blocks, ignoring spaces and punctuation, using the first variant", () => {
    assert.equal(getReviewWritingSlotCount("가", "ko"), 1);
    assert.equal(getReviewWritingSlotCount("가나다", "ko"), 3);
    assert.equal(getReviewWritingSlotCount("가 나 다!", "ko"), 3);
    assert.equal(getReviewWritingSlotCount("\u1100\u1161", "ko"), 1);
    assert.equal(getReviewWritingSlotCount("가나다 / 나", "ko"), 3);
    assert.equal(getReviewWritingSlotCount("", "ko"), 1);
    assert.equal(getReviewWritingSlotCount("かな", "ja"), 2);
});

test("only selected topics participate, excluding Japanese topics and empty entries", () => {
    const catalog = {
        dictionaries: [
            { id: 1, language: "ko" },
            { id: 2, language: "ja" },
            { id: 3, language: "ko" },
        ],
        topics: [
            { id: 10, dictionary_id: 1 },
            { id: 11, dictionary_id: 1 },
            { id: 20, dictionary_id: 2 },
            { id: 30, dictionary_id: 3 },
        ],
        words: [
            { id: 1, topic_id: 10, word_jp: "가나", ru: "один" },
            { id: 2, topic_id: 11, word_jp: "나라", ru: "два" },
            { id: 3, topic_id: 20, word_jp: "かな", ru: "три" },
            { id: 4, topic_id: 30, word_jp: "나", ru: "четыре" },
            { id: 5, topic_id: 10, word_jp: "", ru: "пять" },
            { id: 6, topic_id: 10, word_jp: "가", ru: " " },
        ],
    };
    const original = JSON.stringify(catalog);
    assert.deepEqual(
        Array.from(getReviewWritingWords(catalog, "ko", [10, 11, 20]), (word) => word.id),
        [1, 2],
    );
    assert.equal(getReviewWritingWords(catalog, "ko", []).length, 0);
    assert.deepEqual(
        Array.from(getReviewWritingWords(catalog, "ko", [11]), (word) => word.id),
        [2],
    );
    assert.equal(getReviewWritingWords(catalog, "ko", [20]).length, 0);
    assert.deepEqual(
        Array.from(getReviewWritingWords(catalog, "ja", [10, 20]), (word) => word.id),
        [3],
    );
    assert.equal(JSON.stringify(catalog), original);
});

test("dictionary toggle selects missing topics then clears all its topics while preserving other dictionaries", () => {
    assert.deepEqual(Array.from(toggleReviewWritingTopics([10, 30], [10, 11])), [10, 30, 11]);
    assert.deepEqual(Array.from(toggleReviewWritingTopics([10, 11, 30], [10, 11])), [30]);
    assert.deepEqual(Array.from(toggleReviewWritingTopics([10, 30], [10])), [30]);
    assert.deepEqual(Array.from(toggleReviewWritingTopics([30], [])), [30]);
});

test("a complete syllable is one unit; composed jamo normalize to it; empty/multiple/unassembled letters are rejected", () => {
    assert.equal(readKoreanUnit(" 한 "), "한");
    assert.equal(readKoreanUnit("\u1112\u1161\u11ab"), "한");
    for (const input of ["", " ", "한글", "ㄱ", "ᄀ", "ㄱㅏ"]) assert.equal(readKoreanUnit(input), null);
});

test("Korean checking ignores spaces and supports the same answer variants as Quizlet", () => {
    assert(comparison.isWritingCorrectionCorrect("가 나", "가나 / 나라", null));
    assert(comparison.isWritingCorrectionCorrect("나라", "가나 / 나라", null));
    assert(!comparison.isWritingCorrectionCorrect("나가", "가나", null));
});

test("Korean feedback marks substitutions, omissions, additions and reordered blocks", () => {
    const mask = (symbols) => symbols.map((symbol) => (symbol.correct ? "G" : "R")).join("");
    for (const [answer, expected, entered, target] of [
        ["가라", "가나", "GR", "GR"],
        ["가", "가나", "G", "GR"],
        ["가나나", "가나", "GGR", "GG"],
        ["가다나", "가나다", "GRR", "GRR"],
    ]) {
        const result = comparison.getWritingComparison(answer, expected, null);
        assert.equal(mask(result.entered), entered);
        assert.equal(mask(result.target), target);
    }
});

test("own results count first attempts once and repeat errors plus unanswered words without mutating words", () => {
    const words = [{ id: 1 }, { id: 2 }, { id: 3 }];
    const answers = [
        { wordId: 1, isCorrect: false },
        { wordId: 2, isCorrect: true },
    ];
    const original = JSON.stringify({ words, answers });
    const stats = getReviewWritingStats(words, answers);
    assert.equal(stats.correct, 1);
    assert.equal(stats.incorrect, 1);
    assert.equal(stats.skipped, 1);
    assert.deepEqual(
        Array.from(stats.retry, (word) => word.id),
        [1, 3],
    );
    assert.equal(JSON.stringify({ words, answers }), original);
});

test("random session sizes accept custom positive integers and reject invalid input", () => {
    const { initialReviewSetupState, reviewSetupReducer } = load("../src/components/Review/reviewSetupReducer.ts");
    for (const count of [1, 37, 50, 200, 375]) {
        assert.equal(reviewSetupReducer(initialReviewSetupState, { type: "setRandomCount", count }).randomCount, count);
    }
    for (const count of [0, -1, 2.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
        assert.equal(
            reviewSetupReducer(initialReviewSetupState, { type: "setRandomCount", count }),
            initialReviewSetupState,
        );
    }
});

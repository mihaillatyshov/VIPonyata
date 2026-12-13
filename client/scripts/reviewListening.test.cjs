const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

function load(path, imports = {}) {
    const exports = {};
    vm.runInNewContext(
        ts.transpileModule(readFileSync(resolve(__dirname, path), "utf8"), {
            compilerOptions: {
                module: ts.ModuleKind.CommonJS,
                target: ts.ScriptTarget.ES2022,
                jsx: ts.JsxEmit.ReactJSX,
            },
        }).outputText,
        {
            exports,
            Intl,
            require: (name) => {
                assert.ok(name in imports, `Unexpected import: ${name}`);
                return imports[name];
            },
        },
    );
    return exports;
}
const keyboard = load("../src/components/Review/Listening/koreanKeyboard.ts");
const comparison = load("../src/components/Quizlet/writingComparison.ts");
const blocks = load("../src/components/Review/reviewBlocks.ts");
const writing = load("../src/components/Review/Writing/reviewWritingModel.ts", {
    "components/Quizlet/writingComparison": comparison,
});
const storage = load("../src/components/Review/Writing/reviewWritingStorage.ts", {
    "./reviewWritingModel": writing,
    "../reviewBlocks": blocks,
});

test("all modern Hangul syllables survive decomposition and keyboard composition", () => {
    for (let code = 0xac00; code <= 0xd7a3; code++) {
        const syllable = String.fromCharCode(code);
        assert.equal(keyboard.composeKorean(keyboard.decomposeKorean(syllable)), syllable);
    }
});
test("keyboard combines vowels/finals and carries a final into the next syllable", () => {
    for (const [raw, expected] of [
        ["ㅎㅏ", "하"],
        ["ㅎㅏㄴㄱㅜㄱ", "한국"],
        ["ㅎㅏㄴㅏ", "하나"],
        ["ㄱㅏㅂㅅㅇㅣ", "값이"],
        ["ㄷㅏㄹㄱㅏ", "달가"],
        ["ㄱㅗㅏ", "과"],
        ["ㄲㅜㅔ", "꿰"],
        ["ㅇㅢㅅㅏ", "의사"],
    ])
        assert.equal(keyboard.composeKorean(raw), expected);
    assert.equal(keyboard.composeKorean(keyboard.decomposeKorean("값").slice(0, -1)), "갑");
    assert.equal(keyboard.composeKorean(keyboard.decomposeKorean("과").slice(0, -1)), "고");
});
test("physical two-set keyboard matches virtual keys including Shift", () => {
    assert.equal(
        keyboard.composeKorean(Array.from("gksrnr", (key) => keyboard.keyboardJamo(key, false)).join("")),
        "한국",
    );
    assert.equal(keyboard.keyboardJamo("q", true), "ㅃ");
    assert.equal(keyboard.keyboardJamo("O", true), "ㅒ");
    assert.equal(keyboard.keyboardJamo("Enter", false), null);
    assert.equal(keyboard.keyboardJamo("ㅏ", false), null);
});
const catalog = {
    dictionaries: [
        { id: 1, language: "ja" },
        { id: 2, language: "ko" },
    ],
    topics: [
        { id: 1, dictionary_id: 1 },
        { id: 2, dictionary_id: 2 },
    ],
    words: [
        { id: 1, topic_id: 1, word_jp: "あ", ru: "а" },
        { id: 2, topic_id: 2, word_jp: "한국", ru: "Корея" },
    ],
};
test("listening restoration excludes Japanese and preserves syllable positions and active draft", () => {
    const words = writing.getSelectedReviewWritingWords(catalog, [1, 2]);
    const progress = {
        mode: "listening",
        words,
        topicIds: [1, 2],
        index: 0,
        answers: [],
        startedAt: 1,
        elapsed: 2,
        finished: false,
        keyboardDraft: { wordId: 2, correction: false, slots: ["", "ㄱㅜㄱ"], active: 1 },
    };
    const restored = storage.sanitizeWritingProgress(progress, catalog);
    assert.equal(restored.words.length, 1);
    assert.equal(restored.words[0].language, "ko");
    // The current word changed when the Japanese word was removed; its draft cannot be reused.
    assert.equal(restored.keyboardDraft, undefined);
    const same = storage.sanitizeWritingProgress(
        { ...progress, words: [words.find((word) => word.id === 2)] },
        catalog,
    );
    assert.equal(same.keyboardDraft.active, 1);
    assert.equal(same.keyboardDraft.slots[0], "");
    assert.equal(writing.getReviewWritingHistoryEntry(same, catalog.topics).mode, "listening");
    const translated = storage.sanitizeWritingProgress({ ...progress, listeningPrompt: "translation" }, catalog);
    assert.equal(translated.listeningPrompt, "translation");
    assert.throws(() => storage.sanitizeWritingProgress({ ...progress, listeningPrompt: "unknown" }, catalog));
});

test("virtual typing advances syllables, persists drafts and never discards extra syllables", async () => {
    const state = [];
    let cursor = 0;
    const react = {
        useState(initial) {
            const index = cursor++;
            if (!(index in state)) state[index] = typeof initial === "function" ? initial() : initial;
            return [
                state[index],
                (value) => {
                    state[index] = typeof value === "function" ? value(state[index]) : value;
                },
            ];
        },
        useRef: (current) => ({ current }),
        useEffect: (fn) => {
            fn();
        },
    };
    const { readKoreanUnit } = load("../src/components/Handwriting/handwritingUnits.ts");
    const { default: Exercise } = load("../src/components/Review/Listening/ListeningExercise.tsx", {
        react,
        "react/jsx-runtime": require("react/jsx-runtime"),
        "components/Handwriting/handwritingUnits": { readKoreanUnit },
        "components/Quizlet/WritingExercise": () => {},
        "components/Quizlet/writingComparison": comparison,
        "../reviewTraining": {},
        "../Writing/ReviewWritingFeedback": () => {},
        "../Writing/reviewWritingModel": writing,
        "./koreanKeyboard": keyboard,
        "./ListeningExercise.css": {},
    });
    const shell = Exercise({ targets: { 2: "한국" } });
    assert.equal(shell.props.children.props.renderPrompt(2).props.text, "한국");
    const translationShell = Exercise({
        targets: { 2: "한국" },
        listeningPrompt: "translation",
        words: [{ id: 2, ru: "Корея", is_correct: false }],
    });
    assert.equal(translationShell.props.children.props.renderPrompt, undefined);
    assert.equal(translationShell.props.children.props.words[0].ru, "Корея");
    let draft,
        ready,
        answer = "";
    const prepareSubmitRef = { current: null };
    const render = () => {
        cursor = 0;
        const element = shell.props.children.props.renderInput({
            value: answer,
            onChange: (value) => {
                answer = value;
            },
            readOnly: false,
            onReadyChange: (value) => {
                ready = value;
            },
            wordId: 2,
            correctionSlots: null,
            correctionAccepted: false,
            prepareSubmitRef,
        });
        // Attach persistence through the same component contract used by the session.
        return element.type({
            ...element.props,
            onKeyboardDraft: (value) => {
                draft = value;
            },
        });
    };
    const nodes = (tree) =>
        !tree || typeof tree !== "object"
            ? []
            : Array.isArray(tree)
              ? tree.flatMap(nodes)
              : [tree, ...nodes(tree.props?.children)];
    assert.equal(nodes(render()).find((node) => node.type === "input").props.inputMode, "none");
    for (const letter of "ㅎㅏㄴㄱㅜㄱ") {
        const button = nodes(render()).find((node) => node.type === "button" && node.props.children === letter);
        button.props.onClick();
    }
    render();
    assert.equal(answer, "한국");
    assert.equal(ready, true);
    assert.equal(await prepareSubmitRef.current(), "한국");
    assert.equal(draft.active, 1);
    nodes(render())
        .find((node) => node.type === "input")
        .props.onChange({ target: { value: "국어" } });
    render();
    assert.equal(answer, "한국어");
    assert.equal(await prepareSubmitRef.current(), "한국어");
    assert.equal(draft.slots.length, 3);
    nodes(render())
        .find((node) => node.type === "button" && node.props["aria-label"] === "Удалить символ")
        .props.onClick();
    render();
    nodes(render())
        .find((node) => node.type === "button" && node.props["aria-label"] === "Удалить символ")
        .props.onClick();
    render();
    assert.equal(answer, "한국");
    assert.equal(draft.slots.length, 2);
    state.length = 0;
    answer = "";
    for (const key of "gksrnr") {
        nodes(render())
            .find((node) => node.type === "input")
            .props.onKeyDown({
                key: "р",
                code: `Key${key.toUpperCase()}`,
                shiftKey: false,
                nativeEvent: { isComposing: false },
                preventDefault() {},
            });
    }
    render();
    assert.equal(answer, "한국");
    let prevented = false;
    nodes(render())
        .find((node) => node.type === "input")
        .props.onKeyDown({
            key: "Enter",
            code: "Enter",
            nativeEvent: { isComposing: true },
            preventDefault() {
                prevented = true;
            },
        });
    assert.equal(prevented, true);
});

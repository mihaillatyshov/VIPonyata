const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const compiled = ts.transpileModule(
    readFileSync(resolve(__dirname, "../src/components/Review/reviewTraining.ts"), "utf8"),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;

const createSpeechHarness = (voices = []) => {
    const exportsObject = {};
    const spoken = [];
    vm.runInNewContext(compiled, {
        exports: exportsObject,
        require: (name) => {
            assert.equal(name, "./reviewBlocks");
            return {};
        },
        window: {
            speechSynthesis: {
                cancel() {},
                getVoices: () => voices,
                speak: (value) => spoken.push(value),
            },
        },
        SpeechSynthesisUtterance: class {
            constructor(text) {
                this.text = text;
            }
        },
    });
    return { ...exportsObject, spoken };
};

test("words inherit their dictionary language across topics in a mixed training", () => {
    const exportsObject = createSpeechHarness();
    const catalog = {
        dictionaries: [
            { id: 1, language: "ja" },
            { id: 2, language: "ko" },
        ],
        topics: [
            { id: 10, dictionary_id: 1 },
            { id: 20, dictionary_id: 2 },
            { id: 21, dictionary_id: 2 },
        ],
        words: [],
    };
    for (const [topic_id, language] of [
        [10, "ja"],
        [20, "ko"],
        [21, "ko"],
    ]) {
        assert.equal(exportsObject.getReviewWordLanguage({ topic_id }, catalog), language);
    }
    catalog.dictionaries[1].language = "ja";
    assert.equal(exportsObject.getReviewWordLanguage({ topic_id: 21 }, catalog), "ja");
    assert.equal(exportsObject.getReviewWordLanguage({ topic_id: 99 }, catalog), "ja");
});

test("speech uses the requested Japanese, Korean or Russian voice", () => {
    const voices = ["ja-JP", "ko-KR", "ru-RU"].map((lang) => ({ lang }));
    const { speak, spoken } = createSpeechHarness(voices);
    for (const lang of ["ja-JP", "ko-KR", "ru-RU"]) {
        speak("  example  ", lang);
        const utterance = spoken.at(-1);
        assert.equal(utterance.text, "example");
        assert.equal(utterance.lang, lang);
        assert.equal(
            utterance.voice,
            voices.find((voice) => voice.lang === lang),
        );
        assert.equal(utterance.rate, lang === "ko-KR" ? 1 : lang === "ja-JP" ? 1.3 : 2);
    }
});

for (const language of ["ja", "ko"]) {
    for (const direction of ["jp_to_ru", "ru_to_jp"]) {
        test(`topic cards show word and translation and speak ${language} after flipping ${direction}`, () => {
            const state = [];
            const spoken = [];
            let cursor = 0;
            let effects = [];
            let revealed = 0;
            const exports = {};
            const code = ts.transpileModule(
                readFileSync(resolve(__dirname, "../src/components/Review/ReviewFlashcardSession.tsx"), "utf8"),
                {
                    compilerOptions: {
                        module: ts.ModuleKind.CommonJS,
                        target: ts.ScriptTarget.ES2022,
                        jsx: ts.JsxEmit.ReactJSX,
                    },
                },
            ).outputText;
            const imports = {
                react: {
                    useState(initial) {
                        const index = cursor++;
                        if (!(index in state)) state[index] = typeof initial === "function" ? initial() : initial;
                        return [
                            state[index],
                            (next) => {
                                state[index] = typeof next === "function" ? next(state[index]) : next;
                            },
                        ];
                    },
                    useEffect(fn) {
                        effects.push(fn);
                    },
                    useEffectEvent: (fn) => fn,
                },
                "react/jsx-runtime": require("react/jsx-runtime"),
                "components/Quizlet/TrainingSessionHeader": () => null,
                "./reviewTraining": { getTrainingIncorrectAnswers: () => 0, speak: (...args) => spoken.push(args) },
            };
            vm.runInNewContext(code, {
                exports,
                require: (name) => {
                    assert.ok(name in imports, name);
                    return imports[name];
                },
                window: { setInterval() {}, clearInterval() {}, addEventListener() {}, removeEventListener() {} },
            });
            const word = { id: 1, word_jp: language === "ja" ? "猫" : "고양이", ru: "кошка" };
            const render = () => {
                cursor = 0;
                effects = [];
                const tree = exports.default({
                    session: { mode: "topics", direction, startedAt: Date.now(), initialWordIds: [1], queue: [1] },
                    word,
                    language,
                    speakJpAfterFlip: true,
                    autoSpeakCards: false,
                    onReveal: () => revealed++,
                });
                effects.forEach((effect) => effect());
                return tree;
            };
            const nodes = (tree) =>
                !tree || typeof tree !== "object"
                    ? []
                    : Array.isArray(tree)
                      ? tree.flatMap(nodes)
                      : [tree, ...nodes(tree.props?.children)];
            const text = (tree) =>
                tree == null
                    ? ""
                    : typeof tree === "string"
                      ? tree
                      : Array.isArray(tree)
                        ? tree.map(text).join("")
                        : text(tree.props?.children);
            const initial = render();
            assert.equal(spoken.length, 0);
            const front = nodes(initial).find(
                (node) => node.props?.className === "flashcard-face flashcard-face-front",
            );
            assert.equal(text(front), direction === "jp_to_ru" ? word.word_jp : word.ru);
            nodes(initial)
                .find((node) => node.type === "button" && node.props.className === "flashcard-card ")
                .props.onClick();
            const flipped = render();
            const back = nodes(flipped).find((node) => node.props?.className === "flashcard-face flashcard-face-back");
            assert(text(back).includes(word.word_jp));
            assert(text(back).includes(word.ru));
            assert.deepEqual(spoken, [[word.word_jp, language === "ja" ? "ja-JP" : "ko-KR"]]);
            assert.equal(revealed, 1);
            nodes(flipped)
                .find((node) => node.type === "button" && node.props.className === "flashcard-card is-flipped")
                .props.onClick();
            render();
            assert.equal(spoken.length, 1);
        });
    }
}

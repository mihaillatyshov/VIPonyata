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

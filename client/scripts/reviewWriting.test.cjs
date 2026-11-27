const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const load = (path, imports = {}) => {
    const exports = {};
    vm.runInNewContext(
        ts.transpileModule(readFileSync(resolve(__dirname, path), "utf8"), {
            compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
        }).outputText,
        {
            exports,
            require: (name) => {
                if (name in imports) return imports[name];
                throw new Error(`Unexpected import: ${name}`);
            },
            Intl,
        },
    );
    return exports;
};
const comparison = load("../src/components/Quizlet/writingComparison.ts");
const { getReviewWritingWords, getReviewWritingStats, toggleReviewWritingTopics, getReviewWritingSlotCount } = load(
    "../src/components/Review/Writing/reviewWritingModel.ts",
    {
        "components/Quizlet/writingComparison": comparison,
    },
);
const { readKoreanUnit, readJapaneseUnit } = load("../src/components/Handwriting/handwritingUnits.ts");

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

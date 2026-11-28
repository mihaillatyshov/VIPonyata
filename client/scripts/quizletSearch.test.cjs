const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const exportsObject = {};
vm.runInNewContext(ts.transpileModule(readFileSync(resolve(__dirname, "../src/components/Quizlet/shared/quizletSearchUtils.ts"), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText, { exports: exportsObject });
const { matchesQuizletSearch, getCatalogSearchText, getQuizletWordSearchText } = exportsObject;

test("search matches Russian case and ё, Japanese readings, kanji and multiple terms", () => {
    const values = getQuizletWordSearchText([{ ru: "Зелёный чай", word_jp: "おちゃ", char_jp: "お茶" }]);
    for (const query of ["зеленый", "ЧАЙ", "зелёный чай", "おちゃ", "茶", "  ЧАЙ  おちゃ ", ""]) {
        assert.equal(matchesQuizletSearch(query, values), true, query);
    }
    assert.equal(matchesQuizletSearch("кофе", values), false);
    assert.equal(matchesQuizletSearch("чай кофе", values), false);
    assert.equal(matchesQuizletSearch("ｶﾀｶﾅ", ["カタカナ"]), true);
});

test("catalog search includes nested topic names and only words linked to those topics", () => {
    const catalog = {
        subgroups: [{ id: 1, title: "Напитки" }, { id: 2, title: "Животные" }],
        subgroup_words: [{ subgroup_id: 1, word_id: 10 }, { subgroup_id: 2, word_id: 20 }],
        words: [{ id: 10, ru: "чай", word_jp: "おちゃ", char_jp: null }, { id: 20, ru: "кот", word_jp: "ねこ", char_jp: "猫" }],
    };
    const text = getCatalogSearchText(catalog, new Set([1]));
    assert.equal(matchesQuizletSearch("Напитки", text), true);
    assert.equal(matchesQuizletSearch("чай", text), true);
    assert.equal(matchesQuizletSearch("ねこ", text), false);
    assert.equal(matchesQuizletSearch("Животные", text), false);
    assert.equal(matchesQuizletSearch("anything", getCatalogSearchText(catalog, new Set())), false);
});

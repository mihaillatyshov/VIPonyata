const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const exportsObject = {};
vm.runInNewContext(
    ts.transpileModule(
        readFileSync(resolve(__dirname, "../src/components/Review/reviewTopicColumns.ts"), "utf8"),
        { compilerOptions: { module: ts.ModuleKind.CommonJS } },
    ).outputText,
    { exports: exportsObject },
);
const { REVIEW_TOPIC_FIELDS, getReviewTopicColumnsStorageKey, readReviewHiddenColumns, getVisibleReviewTopicFields } = exportsObject;
const clipboard = {};
vm.runInNewContext(
    ts.transpileModule(readFileSync(resolve(__dirname, "../src/components/Quizlet/quizletClipboardTable.ts"), "utf8"), {
        compilerOptions: { module: ts.ModuleKind.CommonJS },
    }).outputText,
    { exports: clipboard },
);
const emptyRow = () => ({ source: "", word_jp: "", ru: "", note: "", examples: "" });

test("topics restore independent column preferences and ignore the old shared preference", () => {
    const storage = new Map([["review_topic_hidden_columns_v1", '["examples"]']]);
    const read = (topicId) => readReviewHiddenColumns(storage.get(getReviewTopicColumnsStorageKey(topicId)) ?? null);

    assert.deepEqual(Array.from(read(1)), []);
    storage.set(getReviewTopicColumnsStorageKey(1), '["source"]');
    assert.deepEqual(Array.from(read(2)), []);
    storage.set(getReviewTopicColumnsStorageKey(2), '["note","examples"]');
    assert.deepEqual(Array.from(read(1)), ["source"]);
    assert.deepEqual(Array.from(read(2)), ["note", "examples"]);
    storage.set(getReviewTopicColumnsStorageKey(1), '[]');
    assert.deepEqual(Array.from(read(1)), []);
    assert.deepEqual(Array.from(read(2)), ["note", "examples"]);
});

test("word and translation columns remain visible even if saved preferences try to hide them", () => {
    assert.deepEqual(Array.from(getVisibleReviewTopicFields(REVIEW_TOPIC_FIELDS)), ["word_jp", "ru"]);
    assert.deepEqual(Array.from(getVisibleReviewTopicFields([])), Array.from(REVIEW_TOPIC_FIELDS));
});

test("preferences restore only optional columns and tolerate unavailable or corrupt storage", () => {
    assert.deepEqual(Array.from(readReviewHiddenColumns('["source","word_jp","ru","note","note","unknown"]')), ["source", "note"]);
    for (const raw of [null, "", "broken", "{}", '"source"', "42"]) {
        assert.deepEqual(Array.from(readReviewHiddenColumns(raw)), []);
    }
});

test("paste follows visible columns when optional fields are hidden", () => {
    const visible = getVisibleReviewTopicFields(["source", "note", "examples"]);
    const [row] = clipboard.pasteClipboardCells([], visible, [["こんにちは", "здравствуйте"]], { rowIndex: 0, colIndex: 0 }, emptyRow);
    assert.equal(row.word_jp, "こんにちは");
    assert.equal(row.ru, "здравствуйте");
    assert.equal(row.source, "");
    assert.equal(row.note, "");
    assert.equal(row.examples, "");
    const [withNotes] = clipboard.pasteClipboardCells([], getVisibleReviewTopicFields(["source", "examples"]), [["слово", "перевод", "первая строка\nвторая строка"]], { rowIndex: 0, colIndex: 0 }, emptyRow);
    assert.equal(withNotes.note, "первая строка\nвторая строка");
});

test("hiding categories is restored without changing the editable text columns", () => {
    const hidden = readReviewHiddenColumns('["categories","source"]');
    assert.deepEqual(Array.from(hidden), ["categories", "source"]);
    assert.deepEqual(Array.from(getVisibleReviewTopicFields(hidden)), ["word_jp", "ru", "note", "examples"]);
});

test("positional paste leaves hidden fields untouched and does not infer hidden columns from block width", () => {
    const original = { id: 10, source: "Урок 1", word_jp: "старое слово", ru: "старый перевод", note: "вежливо", examples: "пример" };
    const [row] = clipboard.pasteClipboardCells([original], ["word_jp", "ru"], [["안녕하세요", "здравствуйте", "не менять скрытые поля", "лишняя колонка", "ещё колонка"]], { rowIndex: 0, colIndex: 0 }, emptyRow);
    assert.equal(row.source, "Урок 1");
    assert.equal(row.word_jp, "안녕하세요");
    assert.equal(row.ru, "здравствуйте");
    assert.equal(row.note, "вежливо");
    assert.equal(row.examples, "пример");
    assert.equal(row.id, 10);
    assert.equal(original.word_jp, "старое слово");
});

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const exported = {};
vm.runInNewContext(
    ts.transpileModule(readFileSync(resolve(__dirname, "../src/components/Review/reviewCategories.ts"), "utf8"), {
        compilerOptions: { module: ts.ModuleKind.CommonJS },
    }).outputText,
    { exports: exported },
);
const {
    filterReviewWordsByCategories: filter,
    orderedReviewCategories: ordered,
    reviewCategoryLabel: label,
    toggleReviewCategoryFilter: toggle,
    toggleReviewWordCategory: toggleAssignment,
} = exported;
const categories = [
    { id: 1, parent_id: null, title: "Health", sort: 20 },
    { id: 2, parent_id: 1, title: "Drugs", sort: 20 },
    { id: 3, parent_id: 1, title: "Illness", sort: 10 },
    { id: 4, parent_id: null, title: "Food", sort: 10 },
];
const words = [
    { id: 10, topic_id: 1, category_ids: [1] },
    { id: 11, topic_id: 1, category_ids: [2] },
    { id: 12, topic_id: 2, category_ids: [3] },
    { id: 13, topic_id: 3, category_ids: [2, 4] },
    { id: 14, topic_id: 4, category_ids: [] },
    { id: 15, topic_id: 4 },
];
const ids = (selection, source = words, folders = categories) =>
    Array.from(filter(source, folders, selection), (word) => word.id);

test("removing a word's folder removes all its subfolders and preserves other folders", () => {
    assert.deepEqual(Array.from(toggleAssignment([1, 2, 3, 4], 1, categories)), [4]);
    assert.deepEqual(Array.from(toggleAssignment([2, 3, 4], 1, categories)), [4]);
});

test("editing one assigned subfolder leaves its siblings and parent unchanged", () => {
    assert.deepEqual(Array.from(toggleAssignment([1, 2, 3, 4], 2, categories)), [1, 3, 4]);
    assert.deepEqual(Array.from(toggleAssignment([3, 4], 2, categories)), [3, 4, 2]);
});

test("assigning a folder directly does not automatically assign its subfolders", () => {
    assert.deepEqual(Array.from(toggleAssignment([4], 1, categories)), [4, 1]);
});

test("parent includes its direct words and all subfolders across topics", () => {
    assert.deepEqual(ids([1]), [10, 11, 12, 13]);
});
test("subfolder matches only its assigned words", () => {
    assert.deepEqual(ids([2]), [11, 13]);
    assert.deepEqual(ids([3]), [12]);
});
test("multiple folders and overlapping parent/child choices form a union without duplicate words", () => {
    assert.deepEqual(ids([2, 4]), [11, 13]);
    assert.deepEqual(ids([1, 2, 4]), [10, 11, 12, 13]);
});
test("uncategorized can be combined with categories; empty selection resets the filter", () => {
    assert.deepEqual(ids([0]), [14, 15]);
    assert.deepEqual(ids([0, 3]), [12, 14, 15]);
    assert.equal(filter(words, categories, []), words);
});
test("deleted category references are ignored, including on unsaved rows", () => {
    assert.deepEqual(ids([0], [{ id: 1, category_ids: [999] }]), [1]);
    assert.deepEqual(ids([999]), []);
});
test("ordering keeps children under their parent and labels preserve full paths", () => {
    assert.deepEqual(
        Array.from(ordered(categories), (item) => item.id),
        [4, 1, 3, 2],
    );
    assert.equal(label(categories[1], categories), "Health → Drugs");
    assert.equal(label(categories[0], categories), "Health");
});

test("folder checkbox selects its whole branch and clears redundant child selections", () => {
    assert.deepEqual(Array.from(toggle([2, 4], 1, categories)), [4, 1]);
    assert.deepEqual(Array.from(toggle([1, 2, 4], 1, categories)), [4]);
});

test("unchecking an inherited child keeps other subfolders and unrelated selections", () => {
    const selection = Array.from(toggle([1, 4], 2, categories));
    assert.deepEqual(selection, [4, 3]);
    assert.deepEqual(ids(selection), [12, 13]);
});

test("individual child and uncategorized checkboxes remain independent", () => {
    assert.deepEqual(Array.from(toggle([2], 3, categories)), [2, 3]);
    assert.deepEqual(Array.from(toggle([2, 3], 2, categories)), [3]);
    assert.deepEqual(Array.from(toggle([2], 0, categories)), [2, 0]);
});

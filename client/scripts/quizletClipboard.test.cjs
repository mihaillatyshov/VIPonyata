const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const exportsObject = {};
vm.runInNewContext(
    ts.transpileModule(
        readFileSync(resolve(__dirname, "../src/components/Quizlet/quizletClipboardTable.ts"), "utf8"),
        { compilerOptions: { module: ts.ModuleKind.CommonJS } },
    ).outputText,
    { exports: exportsObject },
);
const { escapeClipboardCell, parseClipboardTable, pasteClipboardCells } = exportsObject;
const parse = (text) => Array.from(parseClipboardTable(text), (row) => Array.from(row));

test("multiline word cells round-trip without becoming extra rows or columns", () => {
    const rows = [
        ["Источник", "こんにちは", "первая строка\nвторая строка", 'пример с "кавычками"', ""],
        ["", "안녕하세요", "значение\tпояснение", "один\r\nдва", "пример"],
    ];
    const clipboard = rows.map((row) => row.map(escapeClipboardCell).join("\t")).join("\r\n");
    assert.deepEqual(parse(clipboard), rows);
});

test("ordinary spreadsheet rows retain empty cells, quotes and line-ending variants", () => {
    assert.deepEqual(parse('日\tひ\tдень\r\n月\t\tмесяц\n\n'), [
        ["日", "ひ", "день"],
        ["月", "", "месяц"],
    ]);
    assert.deepEqual(parse('слово\tпример с "кавычками"\rдругое\tзначение'), [
        ["слово", 'пример с "кавычками"'],
        ["другое", "значение"],
    ]);
});

const cols = ["char_jp", "word_jp", "ru"];
let nextKey = 0;
const emptyRow = () => ({ key: `new-${++nextKey}`, char_jp: "", word_jp: "", ru: "" });

test("paste overwrites from the selected row and column, retaining IDs and surrounding cells", () => {
    const rows = [
        { key: "a", id: 1, char_jp: "日", word_jp: "ひ", ru: "день" },
        { key: "b", id: 2, char_jp: "月", word_jp: "つき", ru: "луна" },
        { key: "c", id: 3, char_jp: "火", word_jp: "ひ", ru: "огонь" },
        { key: "d", id: 4, char_jp: "水", word_jp: "みず", ru: "вода" },
    ];
    const original = JSON.stringify(rows);
    const result = pasteClipboardCells(rows, cols, [["げつ", "месяц"], ["か", "пламя"]], { rowIndex: 1, colIndex: 1 }, emptyRow);
    assert.equal(result.length, 4);
    assert.equal(result[0], rows[0]);
    assert.equal(result[3], rows[3]);
    assert.equal(result[1].id, 2);
    assert.equal(result[1].key, "b");
    assert.equal(result[1].char_jp, "月");
    assert.equal(result[1].word_jp, "げつ");
    assert.equal(result[1].ru, "месяц");
    assert.equal(result[2].ru, "пламя");
    assert.equal(JSON.stringify(rows), original);
});

test("pasting downwards adds only missing rows, without replacing existing row identities", () => {
    const rows = [{ ...emptyRow(), id: 7, char_jp: "日" }];
    const result = pasteClipboardCells(rows, cols, [["день"], ["луна"], ["огонь"]], { rowIndex: 0, colIndex: 2 }, emptyRow);
    assert.equal(result.length, 3);
    assert.equal(result[0].id, 7);
    assert.equal(result[0].char_jp, "日");
    assert.equal(result[1].id, undefined);
    assert.notEqual(result[1].key, result[2].key);
    assert.deepEqual(Array.from(result, (row) => row.ru), ["день", "луна", "огонь"]);
    assert.equal(result[1].char_jp, "");
});

test("blank spreadsheet rows retain their offsets and empty cells clear only the target rectangle", () => {
    const cells = parseClipboardTable("новое\tзначение\r\n\t\r\nтретье\tстрока\r\n", true);
    const rows = Array.from({ length: 3 }, (_, i) => ({ ...emptyRow(), id: i + 1, char_jp: "сохранить", word_jp: "старое", ru: "старое" }));
    const result = pasteClipboardCells(rows, cols, cells, { rowIndex: 0, colIndex: 1 }, emptyRow);
    assert.equal(result.length, 3);
    assert.equal(result[1].id, 2);
    assert.equal(result[1].char_jp, "сохранить");
    assert.equal(result[1].word_jp, "");
    assert.equal(result[1].ru, "");
    assert.equal(result[2].word_jp, "третье");
});

test("columns beyond the right edge do not wrap or overwrite columns to the left", () => {
    const result = pasteClipboardCells([{ ...emptyRow(), char_jp: "日", word_jp: "ひ" }], cols, [["день", "лишнее"], ["ночь", "лишнее"]], { rowIndex: 0, colIndex: 2 }, emptyRow);
    assert.equal(result.length, 2);
    assert.equal(result[0].char_jp, "日");
    assert.equal(result[0].word_jp, "ひ");
    assert.equal(result[0].ru, "день");
    assert.equal(result[1].ru, "ночь");
    assert.equal(result[1].char_jp, "");
});

test("a quoted multiline Excel cell stays in the active column", () => {
    const result = pasteClipboardCells([emptyRow()], cols, parseClipboardTable('"строка 1\nстрока 2"\r\n', true), { rowIndex: 0, colIndex: 2 }, emptyRow);
    assert.equal(result.length, 1);
    assert.equal(result[0].ru, "строка 1\nстрока 2");
    assert.equal(result[0].word_jp, "");
});

test("paste uses the focused cell, with a selection fallback when the table itself receives paste", () => {
    class Element {}
    const positionExports = {};
    vm.runInNewContext(ts.transpileModule(readFileSync(resolve(__dirname, "../src/components/Quizlet/quizletTableClipboard.ts"), "utf8"), {
        compilerOptions: { module: ts.ModuleKind.CommonJS },
    }).outputText, { exports: positionExports, Element, require: (name) => name === "react" ? {} : exportsObject });
    const table = {};
    const cell = new Element();
    cell.cellIndex = 2;
    cell.parentElement = { sectionRowIndex: 3, parentElement: { tagName: "TBODY" } };
    cell.closest = (selector) => selector === "td" ? cell : table;
    const selection = { start: { rowIndex: 5, colIndex: 1 }, end: { rowIndex: 1, colIndex: 0 } };
    const focused = positionExports.getTablePastePosition({ target: cell, currentTarget: table }, selection);
    assert.equal(focused.rowIndex, 3);
    assert.equal(focused.colIndex, 2);
    const fallback = positionExports.getTablePastePosition({ target: table, currentTarget: table }, selection);
    assert.equal(fallback.rowIndex, 1);
    assert.equal(fallback.colIndex, 0);
    assert.equal(positionExports.getTablePastePosition({ target: table, currentTarget: table }, null), null);
});

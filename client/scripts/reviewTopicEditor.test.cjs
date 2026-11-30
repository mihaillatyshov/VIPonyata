const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const React = require("react");

// Exercise editor updates with real React.memo elements and check their props
// for shallow equality. This does not measure browser layout timing.
function editorHarness(count = 1000) {
    const slots = [];
    let cursor = 0;
    let effects = [];
    const hooks = {
        ...React,
        useState(initial) {
            const index = cursor++;
            if (!(index in slots)) slots[index] = typeof initial === "function" ? initial() : initial;
            return [
                slots[index],
                (next) => {
                    slots[index] = typeof next === "function" ? next(slots[index]) : next;
                },
            ];
        },
        useRef(initial) {
            const index = cursor++;
            return (slots[index] ??= { current: initial });
        },
        useMemo(factory, deps) {
            const index = cursor++;
            const previous = slots[index];
            if (!previous || deps.some((dep, i) => !Object.is(dep, previous.deps[i]))) {
                slots[index] = { value: factory(), deps };
            }
            return slots[index].value;
        },
        useCallback(callback, deps) {
            return hooks.useMemo(() => callback, deps);
        },
        useEffect(effect, deps) {
            hooks.useMemo(() => {
                effects.push(effect);
            }, deps);
        },
    };
    class Textarea {
        constructor(rowIndex, colIndex) {
            this.cell = {
                cellIndex: colIndex + 1,
                parentElement: { sectionRowIndex: rowIndex, parentElement: { tagName: "TBODY" } },
                closest: () => this.table,
            };
        }
        closest(selector) {
            return selector === "td" ? this.cell : null;
        }
    }
    const cache = new Map();
    const load = (file) => {
        if (cache.has(file)) return cache.get(file);
        const exports = {};
        cache.set(file, exports);
        vm.runInNewContext(
            ts.transpileModule(readFileSync(file, "utf8"), {
                compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
            }).outputText,
            {
                exports,
                HTMLTextAreaElement: Textarea,
                Element: Textarea,
                window: {
                    localStorage: { getItem: () => null, setItem() {} },
                    addEventListener() {},
                    removeEventListener() {},
                },
                require(name) {
                    if (name === "react") return hooks;
                    if (name === "react-bootstrap/Dropdown")
                        return {
                            __esModule: true,
                            default: Object.assign(() => null, { Toggle: () => null, Menu: () => null }),
                        };
                    if (name === "libs/TextareaAutosize") return { TextareaAutosize: "textarea" };
                    if (name === "./ReviewWordFreezeButton") return { __esModule: true, default: () => null };
                    if (name === "./ReviewCategoryPicker")
                        return { __esModule: true, default: () => null, EMPTY_REVIEW_CATEGORIES: [] };
                    if (name === "./reviewTraining") return { normalizeText: (value) => value.trim() };
                    if (name.startsWith(".")) return load(resolve(file, "..", name + ".ts"));
                    if (name.startsWith("components/")) return load(resolve(__dirname, "../src", name + ".ts"));
                    return require(name);
                },
            },
        );
        return exports;
    };
    const Editor = load(resolve(__dirname, "../src/components/Review/ReviewTopicEditor.tsx")).default;
    const words = Array.from({ length: count }, (_, i) => ({
        id: i + 1,
        word_jp: `word ${i}`,
        ru: `translation ${i}`,
    }));
    const saves = [];
    const categorySaves = [];
    const onCategoriesChange = async (id, ids) => {
        categorySaves.push({ id, ids: Array.from(ids) });
    };
    const focused = [];
    const find = (element, type) => {
        if (!element) return undefined;
        if (Array.isArray(element)) return element.map((item) => find(item, type)).find(Boolean);
        return element.type === type ? element : find(element.props?.children, type);
    };
    const render = () => {
        cursor = 0;
        effects = [];
        const tree = Editor({
            topicId: 21,
            initialWords: words,
            onCategoriesChange,
            onSave: async (changes) => {
                saves.push(changes);
                return words;
            },
        });
        const table = find(tree, "table");
        const rows = find(table, "tbody").props.children;
        for (const row of rows) {
            row.props.visibleFields.forEach((field) =>
                row.props.registerInput(`${row.props.row.key}:${field}`, {
                    focus: () => focused.push({ key: row.props.row.key, field }),
                }),
            );
        }
        effects.forEach((effect) => effect());
        return { tree, table, rows };
    };
    const key = (view, row, col, key, extra = {}) => {
        const event = {
            target: new Textarea(row, col),
            key,
            nativeEvent: {},
            preventDefault() {
                this.prevented = true;
            },
            ...extra,
        };
        view.table.props.onKeyDown(event);
        return event;
    };
    return { render, key, focused, saves, categorySaves, find, Textarea };
}

const sameProps = (a, b) =>
    Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((name) => Object.is(a[name], b[name]));

test("typing in a 1000-row topic invalidates only the edited memoized row", () => {
    const editor = editorHarness();
    let view = editor.render();
    assert.equal(view.rows[0].type.$$typeof, Symbol.for("react.memo"));
    for (const value of ["a", "ab", "abc", "日本語"]) {
        view.rows[500].props.updateCell(view.rows[500].props.row.key, "ru", value);
        const next = editor.render();
        const changed = next.rows.filter((row, index) => !sameProps(row.props, view.rows[index].props));
        assert.equal(changed.length, 1);
        assert.equal(changed[0].props.rowIndex, 500);
        assert.equal(changed[0].props.row.ru, value);
        view = next;
    }
});

test("Enter inserts below the current row and Tab focuses the next cell", () => {
    const editor = editorHarness(3);
    const before = editor.render();
    assert.equal(editor.key(before, 1, 2, "Enter").prevented, true);
    const after = editor.render();
    assert.equal(after.rows.length, 4);
    assert.equal(after.rows[3].props.row.id, before.rows[2].props.row.id);
    assert.equal(after.rows[2].props.row.ru, "");
    assert.deepEqual(editor.focused.at(-1), { key: after.rows[2].props.row.key, field: "source" });
    editor.key(after, 2, 0, "Tab");
    editor.render();
    assert.equal(editor.focused.at(-1).field, "word_jp");
    assert.equal(editor.key(after, 1, 0, "Enter", { shiftKey: true }).prevented, undefined);
    assert.equal(editor.key(after, 1, 0, "Enter", { nativeEvent: { isComposing: true } }).prevented, undefined);
    assert.equal(editor.render().rows.length, 4);
});

test("table focus updates selection without invalidating unrelated rows", () => {
    const editor = editorHarness(1000);
    const before = editor.render();
    before.table.props.onFocus({ target: new editor.Textarea(400, 2) });
    const after = editor.render();
    assert.equal(after.rows.filter((row, index) => !sameProps(row.props, before.rows[index].props)).length, 1);
    assert.equal(after.rows[400].props.selectedColumns, 1 << 2);
    after.rows[400].props.removeRow(after.rows[400].props.row);
    const removed = editor.render();
    assert.equal(removed.rows.length, 999);
    assert.equal(removed.rows[400].props.row.id, 402);
});

const findSaveButton = (element) => {
    if (!element) return undefined;
    if (Array.isArray(element)) return element.map(findSaveButton).find(Boolean);
    if (element.type === "button" && element.props.className?.includes("quizlet-words-save-btn")) return element;
    return findSaveButton(element.props?.children);
};

test("existing word categories save immediately without committing unsaved text", async () => {
    const editor = editorHarness(1);
    let view = editor.render();
    view.rows[0].props.updateCell(view.rows[0].props.row.key, "ru", "unsaved translation");
    view = editor.render();
    await view.rows[0].props.changeCategories(view.rows[0].props.row, [7, 8]);
    view = editor.render();
    assert.deepEqual(editor.categorySaves, [{ id: 1, ids: [7, 8] }]);
    assert.equal(editor.saves.length, 0);
    assert.equal(view.rows[0].props.row.ru, "unsaved translation");
    await findSaveButton(view.tree).props.onClick();
    assert.equal(editor.saves[0].updated[0].ru, "unsaved translation");
    assert.equal(Object.hasOwn(editor.saves[0].updated[0], "category_ids"), false);
});

test("new row categories stay local until the word is first saved", async () => {
    const editor = editorHarness(1);
    editor.key(editor.render(), 0, 0, "Enter");
    let view = editor.render();
    const row = view.rows[1].props.row;
    await view.rows[1].props.changeCategories(row, [7, 8]);
    view.rows[1].props.updateCell(row.key, "word_jp", "new word");
    view.rows[1].props.updateCell(row.key, "ru", "new translation");
    view = editor.render();
    assert.equal(editor.categorySaves.length, 0);
    assert.equal(editor.saves.length, 0);
    await findSaveButton(view.tree).props.onClick();
    assert.deepEqual(Array.from(editor.saves[0].created[0].category_ids), [7, 8]);
});

test("table save waits for category operations including creating a folder", () => {
    const editor = editorHarness(1);
    let view = editor.render();
    view.rows[0].props.updateCell(view.rows[0].props.row.key, "ru", "edited");
    view.rows[0].props.onCategoryPendingChange(true);
    view = editor.render();
    assert.equal(findSaveButton(view.tree).props.disabled, true);
    view.rows[0].props.onCategoryPendingChange(false);
    view = editor.render();
    assert.equal(findSaveButton(view.tree).props.disabled, false);
});

test("paste uses text column indices after the leading category column", () => {
    const editor = editorHarness(2);
    let view = editor.render();
    const paste = (row, column, text) => {
        const target = new editor.Textarea(row, column);
        target.table = view.table;
        view.table.props.onPaste({
            target,
            currentTarget: view.table,
            clipboardData: { getData: () => text },
            preventDefault() {},
        });
        view = editor.render();
    };
    paste(0, 0, "source\tword\ttranslation");
    assert.equal(view.rows[0].props.row.source, "source");
    assert.equal(view.rows[0].props.row.word_jp, "word");
    assert.equal(view.rows[0].props.row.ru, "translation");
    paste(0, 4, "example one\nexample two");
    assert.equal(view.rows[0].props.row.examples, "example one");
    assert.equal(view.rows[1].props.row.examples, "example two");
    assert.equal(view.rows[0].props.row.categoryIds, undefined);
});

test("Tab from the last text column reaches the next row with category first", () => {
    const editor = editorHarness(1);
    const before = editor.render();
    assert.equal(editor.key(before, 0, 4, "Tab").prevented, true);
    const after = editor.render();
    assert.equal(after.rows.length, 2);
    assert.equal(editor.focused.at(-1).field, "source");
    assert.equal(editor.focused.at(-1).key, after.rows[1].props.row.key);
});

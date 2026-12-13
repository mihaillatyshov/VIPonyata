const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const React = require("react");

// Exercise editor updates with real React.memo elements and check their props
// for shallow equality. This does not measure browser layout timing.
function editorHarness(count = 1000, options = {}) {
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
                cellIndex: colIndex < 0 ? 0 : colIndex + (options.hideCategories ? 1 : 2),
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
                HTMLInputElement: class {},
                Element: Textarea,
                document: { activeElement: null },
                window: {
                    localStorage: {
                        getItem: () => options.localColumns ?? (options.hideCategories ? '["categories"]' : null),
                        setItem: (key, value) => options.onLocalWrite?.(key, value),
                    },
                    addEventListener() {},
                    removeEventListener() {},
                    getSelection: () => ({ toString: () => options.selectedText ?? "" }),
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
                    if (name === "./ReviewStatusPlant") return { __esModule: true, default: () => null };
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
    let words = Array.from({ length: count }, (_, i) => ({
        id: i + 1,
        word_jp: `word ${i}`,
        ru: `translation ${i}`,
        category_ids: options.categoryIds?.[i] ?? [],
    }));
    const saves = [];
    const categorySaves = [];
    const categories = [
        { id: 7, parent_id: null, title: "Folder", sort: 10 },
        { id: 8, parent_id: 7, title: "Child", sort: 10 },
        { id: 9, parent_id: null, title: "Other", sort: 20 },
    ];
    const onCategoriesChange = async (id, ids) => {
        categorySaves.push({ id, ids: Array.from(ids) });
        await options.onCategoriesChange?.(id, ids);
        words = words.map((word) => (word.id === id ? { ...word, category_ids: ids } : word));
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
            ...options.columnsProps,
            topicId: 21,
            initialWords: words,
            categories,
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

const allElements = (element) =>
    !element || typeof element !== "object"
        ? []
        : Array.isArray(element)
          ? element.flatMap(allElements)
          : [element, ...allElements(element.props?.children)];
const elementText = (element) =>
    typeof element === "string"
        ? element
        : Array.isArray(element)
          ? element.map(elementText).join("")
          : elementTextOrEmpty(element?.props?.children);
const elementTextOrEmpty = (element) => (element == null ? "" : elementText(element));
const columnInput = (tree, label) =>
    allElements(tree).find((element) => element.type === "label" && elementText(element) === label).props.children[0];

test("server column choices take precedence over local settings, including an explicit empty choice", () => {
    const calls = [];
    const editor = editorHarness(1, {
        localColumns: '["categories","source"]',
        columnsProps: {
            serverHiddenColumns: [],
            onSaveHiddenColumns: async (...args) => {
                calls.push(args);
                return [];
            },
        },
    });
    const view = editor.render();
    assert.equal(view.rows[0].props.showCategories, true);
    assert.equal(view.rows[0].props.visibleFields.includes("source"), true);
    assert.equal(calls.length, 0);
});

test("legacy columns import once and adopt the server response if another device already saved a choice", async () => {
    const calls = [];
    const options = {
        localColumns: '["categories","source"]',
        columnsProps: {
            serverHiddenColumns: null,
            onSaveHiddenColumns: async (hidden, onlyIfUnset) => {
                calls.push([Array.from(hidden), onlyIfUnset]);
                return ["note"];
            },
        },
    };
    const editor = editorHarness(1, options);
    editor.render();
    await new Promise(setImmediate);
    let view = editor.render();
    assert.deepEqual(calls, [[["categories", "source"], true]]);
    assert.equal(view.rows[0].props.showCategories, true);
    assert.equal(view.rows[0].props.visibleFields.includes("source"), true);
    assert.equal(view.rows[0].props.visibleFields.includes("note"), false);
    editor.render();
    assert.equal(calls.length, 1);
    options.columnsProps.serverHiddenColumns = ["examples"];
    editor.render();
    view = editor.render();
    assert.equal(view.rows[0].props.visibleFields.includes("note"), true);
    assert.equal(view.rows[0].props.visibleFields.includes("examples"), false);
});

test("a fresh device does not import an empty preference or create a misleading local legacy value", () => {
    const calls = [],
        writes = [];
    const editor = editorHarness(1, {
        onLocalWrite: (...args) => writes.push(args),
        columnsProps: {
            serverHiddenColumns: null,
            onSaveHiddenColumns: async (...args) => {
                calls.push(args);
                return [];
            },
        },
    });
    editor.render();
    assert.equal(calls.length, 0);
    assert.equal(writes.length, 0);
});

test("column saves block conflicting toggles, report errors, retain text edits and restore on another device", async () => {
    let resolveSave, rejectSave;
    const calls = [];
    const editor = editorHarness(1, {
        columnsProps: {
            serverHiddenColumns: [],
            onSaveHiddenColumns: (hidden) => {
                calls.push(Array.from(hidden));
                return new Promise((resolve, reject) => {
                    resolveSave = resolve;
                    rejectSave = reject;
                });
            },
        },
    });
    let view = editor.render();
    view.rows[0].props.updateCell(view.rows[0].props.row.key, "ru", "unsaved text");
    view = editor.render();
    columnInput(view.tree, "Источник").props.onChange();
    view = editor.render();
    assert.equal(columnInput(view.tree, "Категории").props.disabled, true);
    columnInput(view.tree, "Категории").props.onChange();
    assert.equal(calls.length, 1);
    rejectSave(new Error("offline"));
    await new Promise(setImmediate);
    view = editor.render();
    assert.equal(view.rows[0].props.visibleFields.includes("source"), true);
    assert(allElements(view.tree).some((element) => element.props?.role === "alert"));
    assert.equal(view.rows[0].props.row.ru, "unsaved text");
    columnInput(view.tree, "Источник").props.onChange();
    resolveSave(["source"]);
    await new Promise(setImmediate);
    view = editor.render();
    assert.equal(view.rows[0].props.visibleFields.includes("source"), false);
    assert.equal(editor.saves.length, 0);
    const phone = editorHarness(1, { columnsProps: { serverHiddenColumns: calls.at(-1) } });
    assert.equal(phone.render().rows[0].props.visibleFields.includes("source"), false);
});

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

const clipboardEvent = (editor, view, row, column, data = new Map()) => {
    const target = new editor.Textarea(row, column);
    target.table = view.table;
    return {
        target,
        currentTarget: view.table,
        clipboardData: {
            setData: (type, text) => data.set(type, text),
            getData: (type) => data.get(type === "text" ? "text/plain" : type) ?? "",
        },
        preventDefault() {
            this.defaultPrevented = true;
        },
        data,
    };
};

test("hidden categories preserve text navigation, selection and paste after the status column", async () => {
    const editor = editorHarness(2, { hideCategories: true, categoryIds: [[8], [9]] });
    let view = editor.render();
    assert.equal(view.rows[0].props.showCategories, false);
    view.table.props.onFocus({ target: new editor.Textarea(0, 0) });
    view = editor.render();
    assert.equal(view.rows[0].props.selectedColumns, 1);
    await view.table.props.onPaste(
        clipboardEvent(editor, view, 0, 0, new Map([["text/plain", "source\tword\ttranslation"]])),
    );
    view = editor.render();
    assert.equal(view.rows[0].props.row.source, "source");
    assert.equal(view.rows[0].props.row.word_jp, "word");
    assert.equal(view.rows[0].props.row.ru, "translation");
    assert.deepEqual(Array.from(view.rows[0].props.word.category_ids), [8]);
    editor.key(view, 0, 0, "Tab");
    editor.render();
    assert.equal(editor.focused.at(-1).field, "word_jp");
    assert.equal(editor.categorySaves.length, 0);
});

test("copying a category cell replaces folders and subfolders without changing word text", async () => {
    const editor = editorHarness(2, { categoryIds: [[7, 8], [9]] });
    let view = editor.render();
    const copy = clipboardEvent(editor, view, 0, -1);
    view.table.props.onCopy(copy);
    assert.equal(copy.defaultPrevented, true);
    assert.equal(copy.data.get("text/plain"), "Folder, Folder → Child");
    const paste = clipboardEvent(editor, view, 1, -1, copy.data);
    await view.table.props.onPaste(paste);
    assert.equal(paste.defaultPrevented, true);
    assert.deepEqual(editor.categorySaves, [{ id: 2, ids: [7, 8] }]);
    view = editor.render();
    assert.deepEqual(Array.from(view.rows[1].props.word.category_ids), [7, 8]);
    assert.deepEqual(Array.from(view.rows[0].props.word.category_ids), [7, 8]);
    assert.equal(view.rows[1].props.row.word_jp, "word 1");
    assert.equal(view.rows[1].props.row.ru, "translation 1");
    assert.equal(editor.saves.length, 0);
});

test("category clipboard works across topic editors and persists new rows on first save", async () => {
    const source = editorHarness(1, { categoryIds: [[8]] });
    const sourceView = source.render();
    const copy = clipboardEvent(source, sourceView, 0, -1);
    sourceView.table.props.onCopy(copy);
    const target = editorHarness(0);
    let view = target.render();
    await view.table.props.onPaste(clipboardEvent(target, view, 0, -1, copy.data));
    view = target.render();
    assert.deepEqual(Array.from(view.rows[0].props.row.categoryIds), [8]);
    assert.equal(target.categorySaves.length, 0);
    view.rows[0].props.updateCell(view.rows[0].props.row.key, "word_jp", "new word");
    view.rows[0].props.updateCell(view.rows[0].props.row.key, "ru", "new translation");
    view = target.render();
    await findSaveButton(view.tree).props.onClick();
    assert.deepEqual(Array.from(target.saves[0].created[0].category_ids), [8]);
});

test("pasting an uncategorized cell clears the target categories", async () => {
    const editor = editorHarness(2, { categoryIds: [[], [7, 8]] });
    const view = editor.render();
    const copy = clipboardEvent(editor, view, 0, -1);
    view.table.props.onCopy(copy);
    assert.equal(copy.data.get("text/plain"), "Без категории");
    await view.table.props.onPaste(clipboardEvent(editor, view, 1, -1, copy.data));
    assert.deepEqual(editor.categorySaves, [{ id: 2, ids: [] }]);
});

test("copying a whole row carries its categories alongside the text", async () => {
    const editor = editorHarness(2, { categoryIds: [[8], [9]] });
    let view = editor.render();
    view.table.props.onMouseDown({ target: new editor.Textarea(0, 0), button: 0 });
    view.table.props.onMouseOver({ target: new editor.Textarea(0, 4) });
    view = editor.render();
    const copy = clipboardEvent(editor, view, 0, 0);
    view.table.props.onCopy(copy);
    assert.equal(copy.data.get("text/plain"), "\tword 0\ttranslation 0\t\t");
    await view.table.props.onPaste(clipboardEvent(editor, view, 1, 0, copy.data));
    view = editor.render();
    assert.deepEqual(editor.categorySaves, [{ id: 2, ids: [8] }]);
    assert.equal(view.rows[1].props.row.word_jp, "word 0");
    assert.equal(view.rows[1].props.row.ru, "translation 0");
    assert.equal(view.rows[1].props.row.id, 2);
});

test("copying a text cell keeps ordinary cell paste and does not replace categories", async () => {
    const editor = editorHarness(2, { categoryIds: [[7, 8], [9]] });
    let view = editor.render();
    view.table.props.onFocus({ target: new editor.Textarea(0, 1) });
    view = editor.render();
    const copy = clipboardEvent(editor, view, 0, 1);
    view.table.props.onCopy(copy);
    assert.equal(copy.data.get("text/plain"), "word 0");
    assert.equal(copy.data.size, 1);
    assert.equal(editor.categorySaves.length, 0);
});

test("native text selection and category search keep the browser clipboard behavior", async () => {
    const editor = editorHarness(1, { selectedText: "selected text" });
    const view = editor.render();
    const textCopy = clipboardEvent(editor, view, 0, 1);
    view.table.props.onCopy(textCopy);
    assert.equal(textCopy.defaultPrevented, undefined);
    assert.equal(textCopy.data.size, 0);
    const searchEvent = clipboardEvent(editor, view, 0, -1);
    searchEvent.target.closest = () => ({});
    view.table.props.onCopy(searchEvent);
    await view.table.props.onPaste(searchEvent);
    assert.equal(searchEvent.defaultPrevented, undefined);
    assert.equal(searchEvent.data.size, 0);
    assert.equal(editor.categorySaves.length, 0);
});

test("category paste blocks saving while pending and reports a failed save", async () => {
    let rejectSave;
    const editor = editorHarness(2, {
        categoryIds: [[8], [9]],
        onCategoriesChange: () =>
            new Promise((resolve, reject) => {
                rejectSave = reject;
            }),
    });
    let view = editor.render();
    view.rows[1].props.updateCell(view.rows[1].props.row.key, "ru", "edited translation");
    view = editor.render();
    const copy = clipboardEvent(editor, view, 0, -1);
    view.table.props.onCopy(copy);
    const pending = view.table.props.onPaste(clipboardEvent(editor, view, 1, -1, copy.data));
    view = editor.render();
    assert.equal(findSaveButton(view.tree).props.disabled, true);
    const blockedPaste = clipboardEvent(editor, view, 1, -1, copy.data);
    await view.table.props.onPaste(blockedPaste);
    assert.equal(editor.categorySaves.length, 1);
    assert.equal(blockedPaste.defaultPrevented, true);
    rejectSave(new Error("network error"));
    await pending;
    view = editor.render();
    assert.equal(findSaveButton(view.tree).props.disabled, false);
    assert.deepEqual(Array.from(view.rows[1].props.word.category_ids), [9]);
    const findAlert = (element) => {
        if (!element) return undefined;
        if (Array.isArray(element)) return element.map(findAlert).find(Boolean);
        return element.props?.role === "alert" ? element : findAlert(element.props?.children);
    };
    assert.equal(findAlert(view.tree).props.children, "Не удалось вставить категории. Повторите вставку.");
});

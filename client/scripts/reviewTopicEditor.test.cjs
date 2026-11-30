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
            this.cell = { cellIndex: colIndex, parentElement: { sectionRowIndex: rowIndex } };
        }
        closest() {
            return this.cell;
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
    return { render, key, focused, saves, find, Textarea };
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

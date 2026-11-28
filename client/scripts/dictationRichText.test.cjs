const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const compile = file => ts.transpileModule(readFileSync(resolve(__dirname, "../src/components/Activities/Assessment", file), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const script = {}, rich = {};
vm.runInNewContext(compile("dictationScript.ts"), { exports: script });
vm.runInNewContext(compile("dictationRichText.ts"), { exports: rich, require: () => script });

const text = value => ({ nodeType: 3, textContent: value });
function element(tag, ...children) {
    const result = { nodeType: 1, tagName: tag.toUpperCase(), dataset: {}, childNodes: children.map(value => typeof value === "string" ? text(value) : value),
        querySelector(selector) {
            for (const child of this.childNodes) {
                if (child.tagName === selector.toUpperCase()) return child;
                const found = child.querySelector?.(selector);
                if (found) return found;
            }
            return null;
        },
        remove() { this.parentElement.childNodes = this.parentElement.childNodes.filter(child => child !== this); },
    };
    for (const child of result.childNodes) child.parentElement = result;
    Object.defineProperty(result, "textContent", { get() { return this.childNodes.map(child => child.textContent).join(""); } });
    return result;
}
function annotation(base, reading) {
    const result = element("ruby", element("span", base), element("rt", reading));
    result.dataset.originalBase = base;
    return result;
}

test("inline reading edits preserve the base word and canonical script", () => {
    const cat = annotation("猫", "ねこ");
    const root = element("div", "この", cat, "です");
    assert.equal(rich.serializeDictationText(root), "この<ruby>猫<rt>ねこ</rt></ruby>です");
    cat.querySelector("rt").childNodes[0].textContent = "ネコ";
    assert.equal(rich.serializeDictationText(root), "この<ruby>猫<rt>ネコ</rt></ruby>です");
});

test("changing the base removes its stale reading while preserving surrounding text", () => {
    const cat = annotation("猫", "ねこ");
    const root = element("div", cat, "です");
    cat.childNodes[0].childNodes[0].textContent = "犬";
    assert.equal(rich.serializeDictationText(root), "犬です");
    assert.equal(cat.querySelector("rt"), null);
});

test("paragraphs and line breaks are saved as plain text, not browser HTML", () => {
    const root = element("div", element("div", "一行目"), element("div", "二行目", element("br")));
    assert.equal(rich.serializeDictationText(root), "一行目\n二行目\n\n");
});

test("Japanese composition defers saving until the composition is committed", () => {
    const exports = {}, changes = [], split = [];
    const root = element("div", "ね");
    const refs = [];
    vm.runInNewContext(compile("DictationScriptEditor.tsx"), {
        exports,
        require(name) {
            if (name === "react") return { useRef: initial => { const ref = { current: initial }; refs.push(ref); return ref; }, useLayoutEffect() {} };
            if (name === "react/jsx-runtime") return require(name);
            return rich;
        },
    });
    const editor = exports.default({ value: "ね", label: "Script", editorRef: { current: root }, onChange: value => changes.push(value), onSplit: (...args) => split.push(args) });
    editor.props.onCompositionStart();
    root.childNodes[0].textContent = "猫";
    editor.props.onInput();
    editor.props.onKeyDown({ key: "Enter", nativeEvent: { isComposing: true } });
    assert.equal(changes.length, 0);
    assert.equal(split.length, 0);
    editor.props.onCompositionEnd();
    assert.deepEqual(changes, ["猫"]);
});

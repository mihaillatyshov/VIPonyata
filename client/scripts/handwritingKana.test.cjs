const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

function load(file, imports = {}, globals = {}) {
    const exports = {};
    vm.runInNewContext(ts.transpileModule(readFileSync(resolve(__dirname, file), "utf8"), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
    }).outputText, { exports, require: (name) => imports[name] ?? require(name), ...globals });
    return exports;
}
const units = load("../src/components/Handwriting/handwritingUnits.ts");
const comparison = load("../src/components/Quizlet/writingComparison.ts");
const { getReviewWritingPrefilledSlots } = load("../src/components/Review/Writing/reviewWritingModel.ts", {
    "components/Quizlet/writingComparison": comparison,
});

test("prefill uses the first normalized answer variant and only the designated Japanese symbols", () => {
    assert.deepEqual(Array.from(getReviewWritingPrefilledSlots(" ヴぁー々〆〇 / あいうえおか ", "ja")),
        ["ヴ", null, null, "々", "〆", "〇"]);
    assert.deepEqual(Array.from(getReviewWritingPrefilledSlots("ゔあ", "ja")), ["ゔ", null]);
    assert.deepEqual(Array.from(getReviewWritingPrefilledSlots("가나", "ko")), [null, null]);
});

test("kana size preserves script and leaves unrelated symbols unchanged", () => {
    const regular = Array.from("あいうえおつやゆよわかけアイウエオツヤユヨワカケ");
    const small = Array.from("ぁぃぅぇぉっゃゅょゎゕゖァィゥェォッャュョヮヵヶ");
    regular.forEach((text, index) => {
        assert.equal(units.setJapaneseKanaSize(text, true), small[index]);
        assert.equal(units.setJapaneseKanaSize(small[index], false), text);
        assert.equal(units.setJapaneseKanaSize(small[index], true), small[index]);
    });
    for (const text of ["", "日", "が", "ヴ", "ー", "한"]) {
        assert.equal(units.setJapaneseKanaSize(text, true), text);
        assert.equal(units.setJapaneseKanaSize(text, false), text);
    }
});

function trainer(initialSlots, active = 0, language = "ja") {
    const cells = [];
    let cursor = 0;
    let layouts = [];
    let answer = "";
    let onInkChange;
    let strokes = initialSlots[active].strokes;
    const react = {
        useState(initial) {
            const index = cursor++;
            if (!(index in cells)) cells[index] = typeof initial === "function" ? initial() : initial;
            return [cells[index], (next) => { cells[index] = next; }];
        },
        useRef(initial) {
            const index = cursor++;
            if (!(index in cells)) cells[index] = { current: initial };
            return cells[index];
        },
        useEffect() {},
        useLayoutEffect(callback) { layouts.push(callback); },
    };
    const drawing = {
        count: strokes.length, drawing: false,
        getStrokes: () => strokes,
        restoreStrokes: (next) => { strokes = next; drawing.count = next.length; },
        clear: () => { strokes = []; drawing.count = 0; onInkChange(); },
        undo() {}, events: {}, canvasRef: { current: null },
    };
    const { default: Answer } = load("../src/components/Handwriting/HandwritingAnswer.tsx", {
        react,
        "./handwritingUnits": units,
        "./useDrawingCanvas": { useDrawingCanvas: (callback) => { onInkChange = callback; return drawing; } },
        "./useInkUndo": { useInkUndo() {} },
        "./inkStroke": { drawInkStroke() {} },
        "./CanvasGuides": { default: () => null },
        "./HandwritingSuccessCheck": { default: () => null },
        "./TracingGuide": { default: () => null },
    }, {
        document: { createElement: () => ({ getContext: () => ({
            fillRect() {}, getImageData: () => ({ data: [] }),
        }) }) },
    });
    const prepareSubmitRef = { current: null };
    const props = {
        initialDraft: { slots: initialSlots, active }, slotCount: initialSlots.length,
        language: { id: language, slotLabel: "Символ", autoRecognize: false, prepareImage: () => ({}), readUnit: (text) => text },
        engine: { status: "ready", recognize: async () => ({ text: "ヤ" }) },
        onChange: (text) => { answer = text; }, onReadyChange() {}, prepareSubmitRef,
        correctionSlots: null, readOnly: false,
    };
    function render() {
        cursor = 0;
        layouts = [];
        const tree = Answer(props);
        layouts.forEach((callback) => callback());
        const nodes = [];
        function visit(node) {
            if (!node || typeof node !== "object") return;
            if (Array.isArray(node)) return node.forEach(visit);
            nodes.push(node);
            visit(node.props?.children);
        }
        visit(tree);
        return nodes;
    }
    return { render, props, prepareSubmitRef, get answer() { return answer; } };
}
const slot = (text = "", locked = false) => ({ text, locked, strokes: [], revision: 0 });
const checkbox = (nodes) => nodes.find((node) => node.props?.type === "checkbox");
const longVowel = (nodes) => nodes.find((node) => node.props?.["aria-label"] === "Вставить знак долготы ー");

test("size checkbox transforms recognized kana and can be unchecked", () => {
    const view = trainer([slot("ヤ")]);
    checkbox(view.render()).props.onChange({ target: { checked: true } });
    assert.equal(view.answer, "ャ");
    assert.equal(checkbox(view.render()).props.checked, true);
    checkbox(view.render()).props.onChange({ target: { checked: false } });
    assert.equal(view.answer, "ヤ");
});

test("recognition applies the selected size to drawn ink", async () => {
    const view = trainer([{ ...slot(), strokes: [[{ x: 10, y: 10 }]] }]);
    checkbox(view.render()).props.onChange({ target: { checked: true } });
    view.render();
    assert.equal(await view.prepareSubmitRef.current(), "ャ");
    assert.equal(view.answer, "ャ");
});

test("Next turns off small kana, preserving entered small characters even when wrapping back", async () => {
    const view = trainer([{ ...slot("ャ"), smallKana: true }, { ...slot("ッ"), smallKana: true }]);
    const nextButton = (nodes) => nodes.find((node) => node.props?.className === "btn handwriting-next");
    assert.equal(checkbox(view.render()).props.className, "visually-hidden");
    await nextButton(view.render()).props.onClick();
    assert.equal(view.answer, "ャッ");
    assert.equal(checkbox(view.render()).props.checked, false);
    await nextButton(view.render()).props.onClick();
    assert.equal(checkbox(view.render()).props.checked, false);
    assert.equal(view.answer, "ャッ");
});

test("long vowel fills the active slot, keeps other answers, and resets size in the next empty slot", () => {
    const view = trainer([{ ...slot(), smallKana: true }, slot("キ"), slot()]);
    longVowel(view.render()).props.onClick();
    assert.equal(view.answer, "ーキ");
    const nodes = view.render();
    assert.equal(checkbox(nodes).props.checked, false);
    assert.equal(nodes.find((node) => node.props?.["aria-pressed"] === true).props["aria-label"], "Символ 3");
    longVowel(nodes).props.onClick();
    assert.equal(view.answer, "ーキー");
});

test("Japanese controls are disabled for locked correction slots and absent for Korean", () => {
    const locked = trainer([slot("ヤ", true)]).render();
    assert.equal(checkbox(locked).props.disabled, true);
    assert.equal(longVowel(locked).props.disabled, true);
    const korean = trainer([slot()], 0, "ko").render();
    assert.equal(checkbox(korean), undefined);
    assert.equal(longVowel(korean), undefined);
});

test("special symbols are present and locked when the task appears, with no extra symbol buttons", async () => {
    const view = trainer([slot(), slot(), slot()]);
    view.props.initialDraft = undefined;
    view.props.prefilledSlots = ["ゔ", "ヴ", "々"];
    view.props.engine.recognize = async () => { throw new Error("Recognition should not run"); };
    const nodes = view.render();
    for (const [index, symbol] of Array.from("ゔヴ々").entries()) {
        const cell = nodes.find((node) => node.props?.["aria-label"] === `Символ ${index + 1}: ${symbol}`);
        assert.equal(cell.props.disabled, true);
    }
    assert.equal(nodes.some((node) => node.type === "details"), false);
    assert.equal(await view.prepareSubmitRef.current(), "ゔヴ々");
});

test("prefilled symbols migrate restored drafts, select an editable slot, and survive correction", async () => {
    const view = trainer([slot("あ"), slot("ヤ")]);
    view.props.prefilledSlots = ["ヴ", null];
    const nodes = view.render();
    assert.equal(nodes.find((node) => node.props?.["aria-pressed"] === true).props["aria-label"], "Символ 2: ヤ");
    assert.equal(await view.prepareSubmitRef.current(), "ヴヤ");
    const correction = trainer([slot(), slot()]);
    correction.props.initialDraft = undefined;
    correction.props.correctionSlots = [null, "ヤ"];
    correction.props.prefilledSlots = ["ゔ", null];
    correction.render();
    assert.equal(await correction.prepareSubmitRef.current(), "ゔヤ");
});

test("restored drafts retain the chosen size and read-only answers cannot be changed", async () => {
    const view = trainer([{ ...slot(), smallKana: true, strokes: [[{ x: 10, y: 10 }]] }]);
    assert.equal(checkbox(view.render()).props.checked, true);
    assert.equal(await view.prepareSubmitRef.current(), "ャ");
    view.props.readOnly = true;
    const nodes = view.render();
    assert.equal(checkbox(nodes).props.disabled, true);
    assert.equal(longVowel(nodes).props.disabled, true);
    longVowel(nodes).props.onClick();
    assert.equal(view.answer, "ャ");
});

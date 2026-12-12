const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

function load(file, dependencies, globals = {}) {
    const exports = {};
    vm.runInNewContext(ts.transpileModule(readFileSync(resolve(__dirname, "../src", file), "utf8"), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    }).outputText, { exports, require: dependencies, ...globals });
    return exports;
}
function nodes(tree, predicate) {
    if (!tree || typeof tree !== "object") return [];
    if (Array.isArray(tree)) return tree.flatMap(child => nodes(child, predicate));
    return [...(predicate(tree) ? [tree] : []), ...nodes(tree.props?.children, predicate)];
}

test("cover upload saves the returned image path for the requested lesson", async () => {
    const calls = [];
    const api = load("api/tasks.ts", name => {
        if (name === "libs/ServerAPI") return {
            AjaxPatch: async payload => { calls.push(["patch", JSON.parse(JSON.stringify(payload))]); },
        };
        return {};
    }, {
        FormData,
        fetch: async (url, options) => {
            calls.push(["upload", url, options.method, options.body.get("file").name]);
            return { ok: true, json: async () => ({ filename: "/uploads/img/cover.webp" }) };
        },
    });
    await api.uploadTaskBankLessonImage(-2, new File(["image"], "cover.png", { type: "image/png" }));
    assert.deepEqual(calls, [
        ["upload", "/api/upload/img", "POST", "cover.png"],
        ["patch", { url: "/api/tasks/bank/standalone-lessons/-2/image", body: { img: "/uploads/img/cover.webp" } }],
    ]);
});

test("failed upload does not replace the saved lesson image", async () => {
    let patched = false;
    const api = load("api/tasks.ts", name => name === "libs/ServerAPI" ?
        { AjaxPatch: () => { patched = true; } } : {}, {
        FormData, fetch: async () => ({ ok: false }),
    });
    await assert.rejects(api.uploadTaskBankLessonImage(-2, new File(["bad"], "cover.png")));
    assert.equal(patched, false);
});

test("clicking the thumbnail opens the picker and uploads without navigating", async () => {
    const calls = [];
    const cards = load("components/Tasks/Teacher/TaskBankLessonCards.tsx", name => {
        if (name === "react/jsx-runtime") return require(name);
        if (name === "react") return {
            useState: initial => [initial, () => {}],
            useRef: () => ({ current: { click: () => calls.push("picker") } }),
        };
        if (name === "react-router-dom") return { useNavigate: () => () => calls.push("navigate") };
        return { getTaskLessonRoute: () => "/tasks/bank/lessons/-2" };
    }).default({
        lessonCards: [{ key: "lesson", lesson_id: -2, title: "Lesson", items: [], blocksCount: 0 }],
        processingLessonId: null, onSetLessonHidden: async () => true,
        uploadingLessonId: null,
        onUploadLessonImage: async (id, file) => calls.push(["file", id, file.name]),
    });
    const thumbnail = nodes(cards, node => typeof node.type === "function" && node.props?.onUpload)[0];
    const tree = thumbnail.type(thumbnail.props);
    nodes(tree, node => node.type === "button")[0].props.onClick();
    const file = new File(["image"], "cover.png");
    const target = { files: [file], value: "cover.png" };
    await nodes(tree, node => node.type === "input")[0].props.onChange({ currentTarget: target });
    assert.equal(target.value, "");
    assert.deepEqual(calls, ["picker", ["file", -2, "cover.png"]]);
});

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

function nodes(tree, predicate) {
    if (!tree || typeof tree !== "object") return [];
    if (Array.isArray(tree)) return tree.flatMap(child => nodes(child, predicate));
    return [...(predicate(tree) ? [tree] : []), ...nodes(tree.props?.children, predicate)];
}

const items = [
    { id: 11, lesson_id: 1, title: "Audio", task: { name: "audio" } },
    { id: 12, lesson_id: 1, title: "Test", task: { name: "test_single" } },
    { id: 21, lesson_id: 2, title: "Other", task: { name: "audio" } },
];
function harness(overrides = {}) {
    const calls = [], slots = [];
    let cursor = 0;
    const exports = {};
    const Modal = Object.assign(() => null, { Header: () => null, Title: () => null, Body: () => null });
    vm.runInNewContext(ts.transpileModule(readFileSync(resolve(__dirname,
        "../src/components/Tasks/Teacher/TasksAssignStep.tsx"), "utf8"), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    }).outputText, { exports, require(name) {
        if (name === "react/jsx-runtime") return require(name);
        if (name === "react") return {
            useMemo: create => create(),
            useState(initial) {
                const i = cursor++;
                if (!(i in slots)) slots[i] = initial;
                return [slots[i], next => { slots[i] = next; }];
            },
        };
        if (name === "react-bootstrap") return { Modal };
        if (name === "./tasksUtils") return { groupTaskBankItemsByBlock: items => [{ key: "all", title: "Без блока", items }] };
        if (name.includes("TAssessmentItems")) return { assessmentTaskRusNameAliases: {} };
        return {};
    } });
    const props = {
        options: { lessons: [{ id: 1, name: "Audio lesson" }, { id: 2, name: "Other lesson" }],
            students: [{ id: 7, nickname: "Student", name: "Name" }] },
        bankItems: items, availableTasks: items.slice(0, 2), selectedTaskIds: [11],
        wizard: { title: "", studentId: 7, lessonIds: [1], previewTaskId: 11 },
        dispatch: action => calls.push(JSON.parse(JSON.stringify(action))),
        onConfirm: () => calls.push("confirm"),
        ...overrides,
    };
    return { calls, render() { cursor = 0; return exports.default(props); } };
}
const byLabel = (tree, label) => nodes(tree, node => node.props?.["aria-label"] === label)[0];

test("lesson search filters lessons without changing selected tasks", () => {
    const h = harness();
    byLabel(h.render(), "Поиск уроков").props.onChange({ target: { value: " OTHER " } });
    const tree = h.render();
    const lessonList = nodes(tree, node => node.props?.className === "assembly-lesson-list")[0];
    assert.equal(nodes(lessonList, node => node.type === "label").length, 1);
    assert.equal(nodes(tree, node => node.props?.className?.includes("assembly-selected-task")).length, 1);
    assert.deepEqual(h.calls, []);
});

test("selection, removal, preview, and confirmation use the assignment actions", () => {
    const h = harness();
    let tree = h.render();
    const taskLabels = nodes(tree, node => node.props?.className === "assembly-task-label");
    nodes(taskLabels[1], node => node.type === "input")[0].props.onChange();
    byLabel(tree, "Убрать: Audio").props.onClick();
    byLabel(tree, "Предпросмотр: Test").props.onClick();
    nodes(tree, node => node.props?.className === "assembly-submit")[0].props.onClick();
    assert.deepEqual(h.calls, [
        { type: "toggleTask", taskId: 12 }, { type: "toggleTask", taskId: 11 },
        { type: "setPreview", taskId: 12 }, "confirm",
    ]);
    byLabel(tree, "Развернуть предпросмотр").props.onClick();
    tree = h.render();
    assert.equal(nodes(tree, node => node.props?.size === "lg")[0].props.show, true);
});

test("assembly requires a student and a selected task", () => {
    for (const overrides of [
        { selectedTaskIds: [] },
        { wizard: { title: "", studentId: null, lessonIds: [1], previewTaskId: null } },
    ]) {
        const tree = harness(overrides).render();
        assert.equal(nodes(tree, node => node.props?.className === "assembly-submit")[0].props.disabled, true);
    }
});

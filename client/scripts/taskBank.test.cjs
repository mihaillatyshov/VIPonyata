const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const taskTypes = {
    TAssessmentTaskName: { TEXT: "text", BLOCK_BEGIN: "block_begin", BLOCK_END: "block_end" },
    assessmentTaskRusNameAliases: { text: "Текст" },
    getTeacherAssessmentTaskDefaultData: name => ({ name, text: "" }),
};
function load(file, dependencies) {
    const exports = {};
    vm.runInNewContext(ts.transpileModule(readFileSync(resolve(__dirname,
        "../src/components/Tasks/Teacher", file), "utf8"), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    }).outputText, { exports, require: dependencies });
    return exports;
}
const utils = load("tasksUtils.ts", name => {
    if (name.includes("TAssessmentItems")) return taskTypes;
    if (name === "libs/uuid") return { uuid: () => "uuid" };
    return {};
});
const lessons = [
    { id: 1, name: "From test", source: "assessment" },
    { id: -2, name: "Independent", source: "standalone" },
];
const bank = { items: [], hidden_lesson_ids: [] };
function nodes(tree, predicate) {
    if (!tree || typeof tree !== "object") return [];
    if (Array.isArray(tree)) return tree.flatMap(child => nodes(child, predicate));
    return [...(predicate(tree) ? [tree] : []), ...nodes(tree.props?.children, predicate)];
}
function harness(category, currentLessonId, bankData = bank, apiOverrides = {}) {
    const slots = [], calls = [];
    let cursor = 0;
    const hooks = {
        useState(value) {
            const i = cursor++;
            if (!(i in slots)) slots[i] = value;
            return [slots[i], next => { slots[i] = typeof next === "function" ? next(slots[i]) : next; }];
        },
        useMemo: create => create(),
    };
    const component = load("TaskBankSection.tsx", name => {
        if (name === "react") return hooks;
        if (name === "react/jsx-runtime") return require(name);
        if (name === "react-router-dom") return { Link: "link", useNavigate: () => path => calls.push(["navigate", path]) };
        if (name === "@tanstack/react-query") return { useQueryClient: () => ({ invalidateQueries: async () => {} }) };
        if (name.includes("TAssessmentItems")) return taskTypes;
        if (name === "./tasksUtils") return utils;
        if (name === "api/tasks") return {
            tasksKeys: { bankAll: () => [], options: () => [] },
            createTaskBankLesson: async name => { calls.push(["create", name]); return { lesson: lessons[1] }; },
            saveTaskBankItem: async item => { calls.push(["save", JSON.parse(JSON.stringify(item))]); },
            restoreTaskBankItem: async id => { calls.push(["restore", id]); },
            deleteTaskBankItem: async id => { calls.push(["delete", id]); },
            ...apiOverrides,
        };
        return { default: name };
    }).default;
    return { calls, render() { cursor = 0; return component({ lessons, bank: bankData, category, currentLessonId,
        onError: message => { if (message) calls.push(["error", message]); } }); } };
}

test("each bank category lists only its lessons, including empty standalone lessons", () => {
    for (const [category, expectedIds] of [["assessment", [1, null]], ["standalone", [-2]]]) {
        const cards = nodes(harness(category).render(), node => !!node.props?.lessonCards)[0].props.lessonCards;
        assert.deepEqual(Array.from(cards, card => card.lesson_id), expectedIds);
    }
});

test("hidden tasks appear only in the matching lesson's separate section", () => {
    const visible = { id: 11, lesson_id: 1, title: "Visible", task: { name: "text" } };
    const hidden = { id: 12, lesson_id: 1, title: "Hidden", task: { name: "text" }, is_hidden: true };
    const bankData = { items: [visible], hidden_items: [hidden,
        { ...hidden, id: 13, lesson_id: -2 }], hidden_lesson_ids: [] };
    const tree = harness("assessment", 1, bankData).render();
    const section = nodes(tree, node => node.props?.className === "tasks-bank-hidden-tasks")[0];
    assert.ok(section);
    const hiddenList = nodes(section, node => !!node.props?.items)[0];
    assert.deepEqual(Array.from(hiddenList.props.items, item => item.id), [12]);
    assert.equal(hiddenList.props.onDelete, undefined);
    const lists = nodes(tree, node => !!node.props?.items);
    assert.deepEqual(Array.from(lists[0].props.items, item => item.id), [11]);
    const h = harness("assessment", 1, bankData);
    nodes(h.render(), node => node.props?.className === "tasks-bank-hidden-tasks")[0]
        .props.children[1].props.onOpen(hidden);
    assert.equal(nodes(h.render(), node => !!node.props?.editor)[0].props.editor.id, 12);
});

test("creating a standalone lesson opens its editor", async () => {
    const h = harness("standalone");
    nodes(h.render(), node => node.props?.["aria-label"] === "Название нового урока")[0].props.onChange({ target: { value: " New lesson " } });
    nodes(h.render(), node => node.type === "form")[0].props.onSubmit({ preventDefault() {} });
    await new Promise(setImmediate);
    assert.deepEqual(h.calls, [["create", "New lesson"], ["navigate", "/tasks/bank/lessons/-2"]]);
});

test("the restore icon returns a hidden task without opening its editor", async () => {
    const h = harness("assessment", 1, {
        items: [], hidden_lesson_ids: [],
        hidden_items: [{ id: 12, lesson_id: 1, title: "Hidden", task: { name: "text" }, is_hidden: true }],
    });
    const section = nodes(h.render(), node => node.props?.className === "tasks-bank-hidden-tasks")[0];
    const list = nodes(section, node => !!node.props?.onRestore)[0];
    const listTree = list.type(list.props);
    const icon = nodes(listTree, node => node.props?.["aria-label"] === "Отменить скрытие")[0];
    assert.ok(icon);
    await icon.props.onClick();
    assert.deepEqual(h.calls, [["restore", 12]]);
    assert.equal(nodes(h.render(), node => !!node.props?.editor).length, 0);
});

test("new exercises belong to the open standalone lesson and are saved with that lesson", async () => {
    const h = harness("standalone", -2);
    nodes(h.render(), node => !!node.props?.addTasks)[0].props.addTasks("text");
    const editor = nodes(h.render(), node => !!node.props?.editor)[0];
    assert.equal(editor.props.editor.lesson_id, -2);
    editor.props.onChange(previous => ({ ...previous, task: { name: "text", text: "Task content" } }));
    nodes(h.render(), node => !!node.props?.editor)[0].props.onSave();
    await new Promise(setImmediate);
    assert.equal(h.calls[0][0], "save");
    assert.equal(h.calls[0][1].lesson_id, -2);
    assert.equal(h.calls[0][1].task.text, "Task content");
});

test("standalone deletion asks for confirmation, cancellation keeps the task, confirmation deletes it", async () => {
    const item = { id: 33, lesson_id: -2, title: "Exercise", task: { name: "text", text: "Content" } };
    const h = harness("standalone", -2, { items: [item], hidden_lesson_ids: [] });
    const list = () => nodes(h.render(), node => !!node.props?.onDelete)[0];
    list().props.onDelete(33);
    assert.deepEqual(h.calls, []);
    assert.equal(list().props.confirmDeleteItemId, 33);
    const confirmingList = list();
    const buttons = nodes(confirmingList.type(confirmingList.props), node => node.type === "button");
    assert.ok(buttons.some(button => button.props.children === "Точно?"));
    assert.ok(buttons.some(button => button.props.children === "Отмена"));
    list().props.onCancelDelete();
    assert.equal(list().props.confirmDeleteItemId, undefined);
    assert.deepEqual(h.calls, []);
    list().props.onOpen(item);
    list().props.onDelete(33);
    const confirmation = list().props.onConfirmDelete();
    assert.equal(list().props.isDeleting, true);
    await list().props.onConfirmDelete();
    await confirmation;
    assert.deepEqual(h.calls, [["delete", 33]]);
    assert.equal(list().props.confirmDeleteItemId, undefined);
    assert.equal(nodes(h.render(), node => !!node.props?.editor).length, 0);
});

test("failed standalone deletion keeps confirmation open and allows retry", async () => {
    const item = { id: 33, lesson_id: -2, title: "Exercise", task: { name: "text" } };
    const h = harness("standalone", -2, { items: [item], hidden_lesson_ids: [] }, {
        deleteTaskBankItem: async () => { throw new Error("failed"); },
    });
    nodes(h.render(), node => !!node.props?.onDelete)[0].props.onDelete(33);
    const list = () => nodes(h.render(), node => !!node.props?.onDelete)[0];
    await list().props.onConfirmDelete();
    assert.equal(list().props.confirmDeleteItemId, 33);
    assert.equal(list().props.isDeleting, false);
    assert.ok(h.calls.some(call => call[0] === "error"));
});

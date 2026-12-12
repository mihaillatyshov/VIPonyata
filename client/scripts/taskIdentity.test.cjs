const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

let sequence = 0;
const exportsObject = {};
vm.runInNewContext(ts.transpileModule(readFileSync(resolve(__dirname,
    "../src/components/Activities/Assessment/taskIdentity.ts"), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText, { exports: exportsObject, require: () => ({ uuid: () => "new-" + ++sequence }) });
const { withTaskIdentity, copyTaskWithNewIdentity, updateTaskWithIdentity } = exportsObject;

test("loading and editing preserve identity even if a type editor replaces the whole object", () => {
    const task = withTaskIdentity({ name: "text", text: "Before" });
    assert.ok(task.meta_task_id);
    assert.equal(withTaskIdentity(task).meta_task_id, task.meta_task_id);
    const changed = updateTaskWithIdentity(task, { name: "text", text: "After", meta_task_id: "wrong" });
    assert.equal(changed.meta_task_id, task.meta_task_id);
    assert.equal(changed.text, "After");
    assert.equal(task.text, "Before");
});

test("copying always generates a new ID and a deep independent copy", () => {
    const original = { name: "test_single", meta_task_id: "original", options: ["a", "b"] };
    const copy = copyTaskWithNewIdentity(original);
    const anotherCopy = copyTaskWithNewIdentity(original);
    assert.notEqual(copy.meta_task_id, original.meta_task_id);
    assert.notEqual(copy.meta_task_id, anotherCopy.meta_task_id);
    copy.options[0] = "changed";
    assert.equal(original.options[0], "a");
});

test("insertion, reorder and deletion do not replace surviving task IDs", () => {
    const a = withTaskIdentity({ name: "text", text: "A" });
    const b = withTaskIdentity({ name: "text", text: "B" });
    const tasks = [withTaskIdentity({ name: "text", text: "Inserted" }), b, a];
    tasks.splice(0, 1);
    assert.deepEqual(tasks.map(task => task.meta_task_id), [b.meta_task_id, a.meta_task_id]);
});

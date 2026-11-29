// Run with node --test scripts/assignmentsHubModel.test.cjs
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const exportsObject = {};
const code = ts.transpileModule(
    readFileSync(resolve(__dirname, "../src/components/MainPage/assignmentsHubModel.ts"), "utf8"),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;
vm.runInNewContext(code, {
    exports: exportsObject,
    require: () => ({
        studentQuizletPaths: {
            viewTopic: (groupId, id) => `/quizlet/view/lessons/${groupId}/topics/${id}`,
            personalTopic: (id) => `/quizlet/my-dictionary/topics/${id}`,
        },
    }),
});
const { buildAssignmentsHubViewModel: build } = exportsObject;
const empty = () => ({ notifications: [], quizletAssignments: [], homeworkAssignments: [], quizletSessions: [] });
const session = (id, overrides = {}) => ({
    id,
    assignment_id: 7,
    is_finished: true,
    quiz_type: "writing",
    total_words: 10,
    started_at: `2026-11-2${id}T10:00:00Z`,
    ended_at: `2026-11-2${id}T10:01:00Z`,
    elapsed_seconds: 60,
    correct_answers: 8,
    incorrect_answers: id,
    skipped_words: 0,
    ...overrides,
});
const assignment = (overrides = {}) => ({
    assignment: { id: 7, title: "Words", quiz_type: "writing", max_words: 10 },
    target: { assigned_at: "2026-11-20T10:00:00Z", completed_at: "2026-11-21T10:01:00Z" },
    subgroups: [{ id: 4, title: "Topic", group_id: 3 }],
    result: { session_id: 1, completed_at: "2026-11-21T10:01:00Z", total_words: 10, elapsed_seconds: 60 },
    active_session_id: null,
    ...overrides,
});

test("Quizlet retries have separate cards, own results and error session IDs", () => {
    const hub = empty();
    hub.quizletAssignments = [assignment()];
    hub.quizletSessions = [session(1), session(2)];
    const model = build(hub);
    assert.equal(model.completedItems.length, 2);
    assert.equal(model.completedItems[0].sessionId, 2);
    assert.equal(model.completedItems[0].mistakesCount, 2);
    assert.equal(model.completedItems[1].sessionId, 1);
    assert.equal(model.completedItems[0].dictionaries[0].path, "/quizlet/view/lessons/3/topics/4");
    assert.equal(model.stats.reviewWords, 20);
    assert.equal(model.stats.reviewSeconds, 120);
});

test("active retries stay pending while earlier results remain completed", () => {
    const hub = empty();
    hub.quizletAssignments = [assignment({ active_session_id: 3 })];
    hub.quizletSessions = [session(1), session(3, { is_finished: false })];
    const model = build(hub);
    assert.equal(model.pendingItems.length, 1);
    assert.equal(model.completedItems.length, 1);
    assert.equal(model.stats.reviewWords, 10);
});

test("assignment result provides a card and error session when stats omit its session", () => {
    const hub = empty();
    hub.quizletAssignments = [assignment()];
    const model = build(hub);
    assert.equal(model.completedItems.length, 1);
    assert.equal(model.completedItems[0].sessionId, 1);
    assert.equal(model.stats.reviewWords, 10);
});

test("mini-test history links each result to its own attempt", () => {
    const hub = empty();
    const attempt = (id) => ({
        id,
        start_datetime: `2026-11-2${id}T10:00:00Z`,
        end_datetime: `2026-11-2${id}T10:01:00Z`,
        elapsed_seconds: 60,
        checked_tasks: [],
    });
    hub.homeworkAssignments = [
        {
            assignment: { id: 8, title: "Tasks" },
            target: {},
            tasks: [],
            try: attempt(2),
            tries: [attempt(1), attempt(2)],
            active_try_id: null,
        },
    ];
    const model = build(hub);
    assert.equal(model.completedItems.length, 2);
    assert.equal(model.completedItems[0].tryId, 2);
    assert.equal(model.completedItems[1].tryId, 1);
    assert.equal(model.stats.testsSeconds, 120);
});

test("repeated test notifications deduplicate per attempt and preserve both attempts", () => {
    const hub = empty();
    const notification = (id) => ({
        id,
        type: "assessment_try",
        activity_try_id: id,
        lesson: { id: 3, name: "Test" },
        activity_try: { base_id: 5, start_datetime: "2026-11-20T10:00:00Z", end_datetime: "2026-11-20T10:01:00Z" },
    });
    hub.notifications = [notification(1), notification(2), notification(1)];
    assert.equal(build(hub).completedItems.length, 2);
});

test("completed attempts leave pending immediately without a teacher result notification", () => {
    const hub = empty();
    hub.notifications = [{
        id: 1, type: "lesson", lesson_id: 3, lesson: { id: 3, name: "Test" },
        creation_datetime: "2026-11-20T09:00:00Z",
    }];
    hub.completedTests = [{
        type: "assessment_try", activity_try_id: 8, lesson: { id: 3, name: "Test" },
        activity_try: {
            id: 8, base_id: 5, start_datetime: "2026-11-20T10:00:00Z",
            end_datetime: "2026-11-20T10:01:00Z", elapsed_seconds: 60,
            mistakes_count: 2, correct_answers: 3,
        },
    }];
    const model = build(hub);
    assert.equal(model.pendingItems.length, 0);
    assert.equal(model.completedItems.length, 1);
    assert.equal(model.completedItems[0].mistakesCount, 2);
    assert.equal(model.completedItems[0].correctAnswersCount, 3);
    assert.equal(model.stats.testsCompleted, 1);
    assert.equal(model.stats.testsSeconds, 60);
});

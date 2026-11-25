// Run with node --test scripts/studyActivity.test.cjs
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const source = ts.transpileModule(readFileSync(resolve(__dirname, "../src/libs/studyActivityTracker.ts"), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

const setup = (fetchImpl = async () => ({ ok: true })) => {
    let now = 1_000_000;
    const requests = [];
    const exports = {};
    vm.runInNewContext(source, {
        exports,
        Date: { now: () => now },
        fetch: (url, options) => {
            requests.push({ url, ...options, timestamps: JSON.parse(options.body).timestamps });
            return fetchImpl(url, options);
        },
    });
    return {
        create: exports.createStudyActivityTracker,
        requests,
        advance: (ms) => {
            now += ms;
        },
    };
};

test("reading and periodic flushes produce no activity requests", async () => {
    const { create, requests, advance } = setup();
    const tracker = create("quizlet", 1);
    await tracker.flush();
    advance(3_600_000);
    await tracker.flush();
    assert.equal(requests.length, 0);
});

test("real actions are batched and resuming reports only the new interaction", async () => {
    const { create, requests, advance } = setup();
    const tracker = create("quizlet", 7);
    tracker.record();
    await tracker.flush();
    advance(2_000);
    tracker.record();
    advance(2_000);
    tracker.record();
    assert.equal(requests.length, 1);
    await tracker.flush();
    assert.deepEqual(requests[1].timestamps, [1002, 1004]);
    advance(3_600_000);
    tracker.record();
    await tracker.flush();
    assert.equal(requests.length, 3);
    assert.deepEqual(requests[2].timestamps, [4604]);
    assert.equal(requests[2].url, "/api/study-activity/quizlet/7");
});

test("failed writes retain interactions for a retry", async () => {
    let online = false;
    const { create, requests } = setup(async () => ({ ok: online }));
    const tracker = create("assessment", 3);
    tracker.record();
    await assert.rejects(tracker.flush());
    online = true;
    await tracker.flush();
    assert.deepEqual(requests.at(-1).timestamps, [1000]);
    const count = requests.length;
    await tracker.flush();
    assert.equal(requests.length, count);
});

test("page teardown sends unsaved actions even while another request is pending", async () => {
    let resolveFirst;
    let calls = 0;
    const { create, requests, advance } = setup(() =>
        calls++ === 0
            ? new Promise((resolve) => {
                  resolveFirst = resolve;
              })
            : Promise.resolve({ ok: true }),
    );
    const tracker = create("homework", 9);
    tracker.record();
    advance(2_000);
    tracker.record();
    tracker.flushOnLeave();
    assert.equal(requests.length, 2);
    assert.equal(requests[1].keepalive, true);
    assert.deepEqual(requests[1].timestamps, [1000, 1002]);
    resolveFirst({ ok: true });
    await tracker.flush();
});

test("an exercise that has not loaded cannot report activity", async () => {
    const { create, requests } = setup();
    const tracker = create("quizlet");
    tracker.record();
    tracker.flushOnLeave();
    await tracker.flush();
    assert.equal(requests.length, 0);
});

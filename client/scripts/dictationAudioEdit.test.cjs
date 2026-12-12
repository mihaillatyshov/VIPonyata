const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

function load(file) {
    const exports = {};
    vm.runInNewContext(ts.transpileModule(readFileSync(resolve(__dirname,
        "../src/components/Activities/Assessment/", file), "utf8"), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText, { exports, Blob });
    return exports;
}
const { editDictationTimeline } = load("dictationAudioEdit.ts");
const { createDictationAudio } = load("dictationClip.ts");
const data = {
    segments: [
        { id: "a", startMs: 0, endMs: 1000 },
        { id: "b", startMs: 1000, endMs: 2000 },
        { id: "c", startMs: 2000, endMs: 3000 },
    ],
    meta_scripts: { a: "first", b: "second", c: "third" },
};
const plain = value => JSON.parse(JSON.stringify(value));

test("cut removes whole sentences and shifts surviving boundaries without changing scripts", () => {
    const original = JSON.stringify(data);
    assert.deepEqual(plain(editDictationTimeline(data, 500, 2200, false)), {
        segments: [{ id: "a", startMs: 0, endMs: 500 }, { id: "c", startMs: 500, endMs: 1300 }],
        meta_scripts: { a: "first", c: "third" },
    });
    assert.equal(JSON.stringify(data), original);
});

test("trim clips both ends and makes the retained range start at zero", () => {
    assert.deepEqual(plain(editDictationTimeline(data, 1200, 2500, true)), {
        segments: [{ id: "b", startMs: 0, endMs: 800 }, { id: "c", startMs: 800, endMs: 1300 }],
        meta_scripts: { b: "second", c: "third" },
    });
    assert.deepEqual(plain(editDictationTimeline(data, 0, 1000, false)).segments,
        [{ id: "b", startMs: 0, endMs: 1000 }, { id: "c", startMs: 1000, endMs: 2000 }]);
});

test("WAV contains only retained samples in order, preserving stereo and sample rate", async () => {
    const channels = [new Float32Array([0, 0.25, 0.5, 0.75, 1, -1]), new Float32Array([1, 0.75, 0.5, 0.25, 0, -0.5])];
    const blob = createDictationAudio({ sampleRate: 1000, length: 6, numberOfChannels: 2,
        getChannelData: index => channels[index] }, [{ startMs: 0, endMs: 2 }, { startMs: 4, endMs: 6 }]);
    const view = new DataView(await blob.arrayBuffer());
    assert.equal(blob.type, "audio/wav");
    assert.equal(view.getUint16(22, true), 2);
    assert.equal(view.getUint32(24, true), 1000);
    assert.equal(view.getUint32(40, true), 16);
    assert.deepEqual(Array.from({ length: 8 }, (_, i) => view.getInt16(44 + i * 2, true)),
        [0, 32767, 8192, 24575, 32767, 0, -32768, -16384]);
});

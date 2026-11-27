// Run: node --test scripts/handwritingRecognition.test.cjs
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const functions = {};
vm.runInNewContext(
    ts.transpileModule(readFileSync(resolve(__dirname, "../src/components/Handwriting/recognition.ts"), "utf8"), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    { exports: functions },
);
const { prepareImage, readCharacters, decodeCTC } = functions;

test("blank and transparent canvases do not generate a model prediction", () => {
    assert.equal(prepareImage(new Uint8ClampedArray(40 * 40 * 4).fill(255), 40, 40), null);
    assert.equal(prepareImage(new Uint8ClampedArray(40 * 40 * 4), 40, 40), null);
});

test("a colored input has BGR planes, [-1, 1] normalization and an exact tensor preview", () => {
    const rgba = new Uint8ClampedArray(10 * 10 * 4);
    for (let i = 0; i < 100; i++) rgba.set([255, 0, 0, 255], i * 4);
    const image = prepareImage(rgba, 10, 10);
    assert.equal(image.width, 48);
    assert.equal(image.height, 48);
    const plane = 48 * 48;
    const center = 24 * 48 + 24;
    assert.equal(image.data[center], -1); // Blue
    assert.equal(image.data[plane + center], -1); // Green
    assert.equal(image.data[2 * plane + center], 1); // Red
    for (let pixel = 0; pixel < plane; pixel++) {
        for (let c = 0; c < 3; c++) {
            assert.equal(
                image.preview[pixel * 4 + c],
                Math.round(((image.data[(2 - c) * plane + pixel] + 1) / 2) * 255),
            );
        }
        assert.equal(image.preview[pixel * 4 + 3], 255);
    }
    assert.equal(image.preview[0], 255); // White margin
});

test("cropping removes canvas whitespace and preserves word proportions", () => {
    const rgba = new Uint8ClampedArray(300 * 100 * 4).fill(255);
    for (let y = 30; y < 50; y++) {
        for (let x = 90; x < 170; x++) rgba.set([0, 0, 0, 255], (y * 300 + x) * 4);
    }
    const image = prepareImage(rgba, 300, 100);
    assert.equal(image.width, Math.ceil((48 * 88) / 28));
    assert.equal(image.data.length, 3 * 48 * image.width);
});

test("dictionary matches Python splitlines with CRLF and final symbols", () => {
    assert.deepEqual(Array.from(readCharacters("가\r\n나\r\n₩\r\n〃\r\n")), ["", "가", "나", "₩", "〃", " "]);
    assert.deepEqual(Array.from(readCharacters("가\n나")), ["", "가", "나", " "]);
    const dictionary = readFileSync(
        resolve(__dirname, "../public/models/korean-handwriting/ppocrv5_korean_dict.txt"),
        "utf8",
    );
    const characters = readCharacters(dictionary);
    assert.equal(characters.length, 11949);
    assert.deepEqual(Array.from(characters.slice(-3)), ["₩", "〃", " "]);
});

test("CTC collapses adjacent repetitions, preserves repetitions separated by blank and literal spaces", () => {
    const characters = ["", "가", "나", " "];
    const indices = [0, 1, 1, 0, 1, 3, 3, 2, 2, 0];
    const probabilities = new Float32Array(indices.length * characters.length).fill(0.01);
    indices.forEach((value, step) => {
        probabilities[step * characters.length + value] = 0.97;
    });
    assert.equal(decodeCTC(probabilities, indices.length, characters.length, characters), "가가 나");
    assert.equal(decodeCTC(new Float32Array([1, 0, 0, 0]), 1, 4, characters), "");
    assert.throws(() => decodeCTC(probabilities, indices.length, 3, characters), /словар/);
});

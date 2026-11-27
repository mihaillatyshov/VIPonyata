const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const functions = {};
vm.runInNewContext(
    ts.transpileModule(
        readFileSync(resolve(__dirname, "../src/components/Handwriting/japaneseRecognition.ts"), "utf8"),
        {
            compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
        },
    ).outputText,
    { exports: functions, Float32Array, Uint8ClampedArray },
);
const { prepareJapaneseImage, readJapaneseCharacters, decodeJapaneseCharacter } = functions;
const modelPath = resolve(__dirname, "../public/models/japanese-handwriting/char_classifier.onnx");
const labels = readJapaneseCharacters(
    readFileSync(resolve(__dirname, "../public/models/japanese-handwriting/char_classifier_labels.txt"), "utf8"),
);

test("blank/transparent canvases are rejected; raw grayscale uses light ink on black", () => {
    assert.equal(prepareJapaneseImage(new Uint8ClampedArray(16).fill(255), 2, 2), null);
    assert.equal(prepareJapaneseImage(new Uint8ClampedArray(16), 2, 2), null);
    const rgba = new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255, 0, 0, 0, 0, 255, 0, 0, 255]);
    const image = prepareJapaneseImage(rgba, 2, 2);
    assert.equal(image.width, 2);
    assert.equal(image.height, 2);
    assert.deepEqual(Array.from(image.data), [255, 0, 0, 170]);
    assert.deepEqual(Array.from(image.preview), [255, 255, 255, 255, 0, 0, 0, 255, 0, 0, 0, 255, 170, 170, 170, 255]);
});

test("release dictionary preserves all 6507 output indices; argmax has no target-dependent corrections", () => {
    assert.equal(labels.length, 6507);
    assert.equal(new Set(labels).size, 6507);
    assert.equal(readJapaneseCharacters("\uFEFFあ日ア\n").join(""), "あ日ア");
    const probabilities = new Float32Array(labels.length);
    probabilities[labels.indexOf("ア")] = 0.7;
    probabilities[labels.indexOf("日")] = 0.3;
    assert.equal(decodeJapaneseCharacter(probabilities, labels), "ア");
    assert.throws(() => decodeJapaneseCharacter(new Float32Array(2), labels), /словар/);
    probabilities[0] = NaN;
    assert.throws(() => decodeJapaneseCharacter(probabilities, labels), /вероятности/);
});

test("published int8 ONNX recognizes drawn 日 with ONNX Runtime Web WASM", async () => {
    const ort = await import("onnxruntime-web/wasm");
    ort.env.wasm.numThreads = 1;
    const session = await ort.InferenceSession.create(readFileSync(modelPath), { executionProviders: ["wasm"] });
    let tensor;
    let output;
    try {
        // Five black rectangular strokes on the same white surface used by the app.
        const rgba = new Uint8ClampedArray(64 * 64 * 4).fill(255);
        for (const [x, y, width, height] of [
            [15, 8, 4, 48],
            [45, 8, 4, 48],
            [15, 8, 34, 4],
            [15, 30, 34, 4],
            [15, 52, 34, 4],
        ]) {
            for (let yy = y; yy < y + height; yy++) {
                for (let xx = x; xx < x + width; xx++) rgba.set([0, 0, 0, 255], (yy * 64 + xx) * 4);
            }
        }
        const image = prepareJapaneseImage(rgba, 64, 64);
        tensor = new ort.Tensor("float32", image.data, [1, 1, image.height, image.width]);
        output = await session.run({ [session.inputNames[0]]: tensor });
        const probabilities = output[session.outputNames[0]];
        assert.deepEqual(probabilities.dims, [1, 6507]);
        assert.equal(decodeJapaneseCharacter(probabilities.data, labels), "日");
    } finally {
        tensor?.dispose();
        if (output) Object.values(output).forEach((value) => value.dispose());
        await session.release();
    }
});

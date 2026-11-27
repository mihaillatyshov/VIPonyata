import wasmModuleUrl from "onnxruntime-web/ort-wasm-simd-threaded.mjs?url";
import wasmBinaryUrl from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";
import * as ort from "onnxruntime-web/wasm";

import { decodeJapaneseCharacter, readJapaneseCharacters } from "./japaneseRecognition";
import type { RecognitionRequest, RecognitionResponse } from "./recognitionProtocol";

ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = { mjs: wasmModuleUrl, wasm: wasmBinaryUrl };

let session: ort.InferenceSession | null = null;
let characters: string[] = [];
const send = (message: RecognitionResponse) => self.postMessage(message);

self.onmessage = async ({ data: request }: MessageEvent<RecognitionRequest>) => {
    try {
        if (request.type === "load") {
            const base = `${import.meta.env.BASE_URL}models/japanese-handwriting/`;
            const [model, labels] = await Promise.all([
                fetch(`${base}char_classifier.onnx`),
                fetch(`${base}char_classifier_labels.txt`),
            ]);
            if (!model.ok || !labels.ok) {
                throw new Error("Не удалось скачать модель DaKanji или словарь. Повторите загрузку.");
            }
            characters = readJapaneseCharacters(await labels.text());
            session = await ort.InferenceSession.create(await model.arrayBuffer(), { executionProviders: ["wasm"] });
            const metadata = session.outputMetadata[0];
            const shape = metadata.isTensor ? metadata.shape : undefined;
            if (characters.length !== 6507 || shape?.length !== 2 || shape[1] !== characters.length) {
                throw new Error("Модель DaKanji и словарь символов несовместимы.");
            }
            send({ type: "ready" });
            return;
        }
        if (!session) throw new Error("Модель DaKanji ещё не загружена.");
        const height = request.data.length / request.width;
        if (!Number.isInteger(height) || height < 1 || request.width < 1) {
            throw new Error("Некорректный размер рисунка.");
        }
        const started = performance.now();
        const tensor = new ort.Tensor("float32", request.data, [1, 1, height, request.width]);
        let output: ort.InferenceSession.ReturnType | undefined;
        try {
            output = await session.run({ [session.inputNames[0]]: tensor });
            const probabilities = output[session.outputNames[0]];
            if (probabilities.type !== "float32" || probabilities.dims.length !== 2 || probabilities.dims[0] !== 1) {
                throw new Error("DaKanji вернула неожиданный формат результата.");
            }
            const text = decodeJapaneseCharacter(probabilities.data as Float32Array, characters);
            send({ type: "result", text, milliseconds: Math.round(performance.now() - started) });
        } finally {
            tensor.dispose();
            if (output) Object.values(output).forEach((value) => value.dispose());
        }
    } catch (error) {
        console.error("Japanese handwriting recognition:", error);
        send({ type: "error", message: error instanceof Error ? error.message : "Не удалось запустить DaKanji." });
    }
};

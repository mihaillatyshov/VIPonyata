import wasmModuleUrl from "onnxruntime-web/ort-wasm-simd-threaded.mjs?url";
import wasmBinaryUrl from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";
import * as ort from "onnxruntime-web/wasm";

import { decodeCTC, readCharacters } from "./recognition";
import type { RecognitionRequest, RecognitionResponse } from "./recognitionProtocol";

// One thread avoids requiring COOP/COEP changes across the existing site.
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = { mjs: wasmModuleUrl, wasm: wasmBinaryUrl };

let session: ort.InferenceSession | null = null;
let characters: string[] = [];

const send = (message: RecognitionResponse) => self.postMessage(message);

self.onmessage = async ({ data: request }: MessageEvent<RecognitionRequest>) => {
    try {
        if (request.type === "load") {
            const base = `${import.meta.env.BASE_URL}models/korean-handwriting/`;
            const [modelResponse, dictionaryResponse] = await Promise.all([
                fetch(`${base}rec_korean_hw.onnx`),
                fetch(`${base}ppocrv5_korean_dict.txt`),
            ]);
            if (!modelResponse.ok || !dictionaryResponse.ok) {
                throw new Error("Не удалось скачать модель или словарь. Проверьте соединение и повторите загрузку.");
            }
            characters = readCharacters(await dictionaryResponse.text());
            session = await ort.InferenceSession.create(await modelResponse.arrayBuffer(), {
                executionProviders: ["wasm"],
            });
            send({ type: "ready" });
            return;
        }
        if (!session) throw new Error("Модель ещё не загружена.");
        const started = performance.now();
        const tensor = new ort.Tensor("float32", request.data, [1, 3, 48, request.width]);
        let output: ort.InferenceSession.ReturnType | undefined;
        try {
            output = await session.run({ [session.inputNames[0]]: tensor });
            const probabilities = output[session.outputNames[0]];
            if (probabilities.type !== "float32" || probabilities.dims.length !== 3 || probabilities.dims[0] !== 1) {
                throw new Error("Модель вернула неожиданный формат результата.");
            }
            const text = decodeCTC(
                probabilities.data as Float32Array,
                probabilities.dims[1],
                probabilities.dims[2],
                characters,
            );
            send({ type: "result", text, milliseconds: Math.round(performance.now() - started) });
        } finally {
            tensor.dispose();
            if (output) Object.values(output).forEach((value) => value.dispose());
        }
    } catch (error) {
        console.error("Handwriting recognition:", error);
        send({
            type: "error",
            message:
                error instanceof Error
                    ? error.message
                    : "Не удалось запустить распознавание. Попробуйте перезагрузить модель.",
        });
    }
};

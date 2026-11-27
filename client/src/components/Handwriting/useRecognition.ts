import { useCallback, useEffect, useRef, useState } from "react";

import { getHandwritingLanguage } from "./languages";
import type { PreparedImage } from "./recognition";
import type { RecognitionRequest, RecognitionResponse } from "./recognitionProtocol";

type Status = "loading" | "ready" | "recognizing" | "error";
export type RecognitionResult = Extract<RecognitionResponse, { type: "result" }>;

export function useRecognition(languageId = "ko") {
    const workerRef = useRef<Worker | null>(null);
    const pendingRef = useRef<{
        resolve: (result: RecognitionResult) => void;
        reject: (error: Error) => void;
    } | null>(null);
    const [status, setStatus] = useState<Status>("loading");
    const [error, setError] = useState("");
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        setStatus("loading");
        setError("");
        const fail = (message: string) => {
            setError(message);
            setStatus("error");
            pendingRef.current?.reject(new Error(message));
            pendingRef.current = null;
        };
        let worker: Worker;
        try {
            const language = getHandwritingLanguage(languageId);
            if (!language) throw new Error("Unsupported handwriting language");
            worker = language.createWorker();
        } catch {
            fail("Браузер не смог запустить модуль распознавания.");
            return;
        }
        workerRef.current = worker;
        worker.onmessage = ({ data: message }: MessageEvent<RecognitionResponse>) => {
            if (message.type === "ready") setStatus("ready");
            if (message.type === "result") {
                setStatus("ready");
                pendingRef.current?.resolve(message);
                pendingRef.current = null;
            }
            if (message.type === "error") fail(message.message);
        };
        worker.onerror = () => fail("Ошибка загрузки модуля распознавания. Попробуйте загрузить модель ещё раз.");
        worker.onmessageerror = () => fail("Не удалось получить результат от модуля распознавания.");
        worker.postMessage({ type: "load" } satisfies RecognitionRequest);
        return () => {
            worker.terminate();
            workerRef.current = null;
            pendingRef.current?.reject(new Error("Распознавание остановлено."));
            pendingRef.current = null;
        };
    }, [attempt, languageId]);

    const recognize = useCallback((image: PreparedImage) => {
        return new Promise<RecognitionResult>((resolve, reject) => {
            if (!workerRef.current || pendingRef.current) {
                reject(new Error("Распознавание сейчас недоступно."));
                return;
            }
            setStatus("recognizing");
            setError("");
            pendingRef.current = { resolve, reject };
            try {
                workerRef.current.postMessage(
                    { type: "recognize", data: image.data, width: image.width } satisfies RecognitionRequest,
                    [image.data.buffer],
                );
            } catch {
                pendingRef.current = null;
                setStatus("error");
                reject(new Error("Не удалось передать рисунок модели."));
            }
        });
    }, []);

    return { status, error, recognize, retry: () => setAttempt((value) => value + 1) };
}

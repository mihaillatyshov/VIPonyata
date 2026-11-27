import { useRef, useState } from "react";
import { Link } from "react-router-dom";

import { prepareImage } from "../Handwriting/recognition";
import { useDrawingCanvas } from "../Handwriting/useDrawingCanvas";
import { useInkUndo } from "../Handwriting/useInkUndo";
import { useRecognition, type RecognitionResult } from "../Handwriting/useRecognition";
import styles from "./HandwritingTest.module.css";
import TracingGuide from "./TracingGuide";

type Engine = ReturnType<typeof useRecognition>;

function DrawingPanel({ word, engine }: { word: boolean; engine: Engine }) {
    const [result, setResult] = useState<RecognitionResult | null>(null);
    const [preview, setPreview] = useState<{ url: string; width: number; height: number } | null>(null);
    const [error, setError] = useState("");
    const [reference, setReference] = useState(word ? "한글" : "가");
    const [referenceDraft, setReferenceDraft] = useState(reference);
    const [referenceError, setReferenceError] = useState("");
    const [stage, setStage] = useState<"trace" | "free">("trace");
    const version = useRef(0);
    const busy = useRef(false);
    const width = word ? 900 : 300;

    const invalidate = () => {
        version.current++;
        setResult(null);
        setPreview(null);
        setError("");
    };
    const drawing = useDrawingCanvas(invalidate);
    const controlsDisabled = drawing.drawing || engine.status === "recognizing";
    useInkUndo(drawing.undo, !controlsDisabled && drawing.count > 0);

    const changeStage = () => {
        drawing.clear();
        setStage((current) => (current === "trace" ? "free" : "trace"));
    };

    const applyReference = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (controlsDisabled) return;
        const text = referenceDraft.trim().normalize("NFC");
        if (!text || (!word && Array.from(text).length !== 1) || (word && Array.from(text).length > 12)) {
            setReferenceError(word ? "Введите слово длиной до 12 символов." : "Введите один символ для обводки.");
            return;
        }
        setReferenceError("");
        setReference(text);
        setReferenceDraft(text);
        drawing.clear();
        setStage("trace");
    };

    const recognize = async () => {
        const canvas = drawing.canvasRef.current;
        const context = canvas?.getContext("2d");
        if (!canvas || !context || busy.current || drawing.drawing) return;
        const image = prepareImage(context.getImageData(0, 0, width, 300).data, width, 300);
        if (!image) {
            setError("Сначала напишите символ или слово на холсте.");
            return;
        }
        setError("");
        setResult(null);
        const previewCanvas = document.createElement("canvas");
        previewCanvas.width = image.width;
        previewCanvas.height = image.height;
        previewCanvas.getContext("2d")!.putImageData(new ImageData(image.preview, image.width, image.height), 0, 0);
        setPreview({ url: previewCanvas.toDataURL(), width: image.width, height: image.height });
        const snapshotVersion = version.current;
        busy.current = true;
        try {
            const answer = await engine.recognize(image);
            // A drawing made while inference runs must never show an older result.
            if (version.current === snapshotVersion) setResult(answer);
        } catch (reason) {
            if (version.current === snapshotVersion) {
                setError(reason instanceof Error ? reason.message : "Не удалось распознать рисунок.");
            }
        } finally {
            busy.current = false;
        }
    };

    return (
        <>
            <section className={styles.panel} aria-labelledby="drawing-title">
                <div className={styles.panelHeading}>
                    <h2 id="drawing-title">
                        {stage === "trace" ? "1. Обведите образец" : "2. Напишите самостоятельно"}
                    </h2>
                    <span>{width} × 300 px</span>
                </div>
                <form onSubmit={applyReference} className={styles.referenceForm}>
                    <label htmlFor="tracing-reference">{word ? "Слово для обводки" : "Символ для обводки"}</label>
                    <div className={styles.referenceInput}>
                        <input
                            id="tracing-reference"
                            className="form-control"
                            value={referenceDraft}
                            onChange={(event) => {
                                setReferenceDraft(event.target.value);
                                setReferenceError("");
                            }}
                            onKeyDown={(event) => {
                                if (event.key === "Enter" && event.nativeEvent.isComposing) event.preventDefault();
                            }}
                            maxLength={word ? 24 : 8}
                            disabled={controlsDisabled}
                            autoComplete="off"
                            spellCheck={false}
                            lang="ko"
                            aria-invalid={!!referenceError}
                            aria-describedby={referenceError ? "tracing-reference-error" : undefined}
                        />
                        <button type="submit" className="btn btn-outline-secondary" disabled={controlsDisabled}>
                            Показать образец
                        </button>
                    </div>
                    {referenceError && (
                        <p id="tracing-reference-error" className="text-danger" role="alert">
                            {referenceError}
                        </p>
                    )}
                    <p className={styles.hint}>
                        Новый образец очищает рисунок. Можно вставить текст с корейской раскладки.
                    </p>
                </form>
                <p>
                    {stage === "trace"
                        ? "Обведите серую форму мышью, пальцем или стилусом. Можно очищать холст и пробовать снова."
                        : "Напишите на чистом холсте. Если нужно, подсматривайте в образец рядом."}
                </p>
                {stage === "free" && (
                    <p>
                        Образец:{" "}
                        <span className={styles.referenceText} lang="ko">
                            {reference}
                        </span>
                    </p>
                )}
                <div className={styles.canvasScroller}>
                    <div className={styles.canvasSurface} style={{ width, height: 300 }}>
                        <canvas
                            ref={drawing.canvasRef}
                            width={width}
                            height={300}
                            className={styles.canvas}
                            aria-label={word ? "Холст для рукописного слова" : "Холст для одного символа хангыля"}
                            {...drawing.events}
                        >
                            Для рисования нужен браузер с поддержкой Canvas и Pointer Events.
                        </canvas>
                        {stage === "trace" && <TracingGuide text={reference} width={width} />}
                    </div>
                </div>
                {word && (
                    <p className={styles.hint}>На узком экране холст можно прокрутить по горизонтали под рисунком.</p>
                )}
                <div className={styles.actions}>
                    <button
                        type="button"
                        className="btn btn-outline-primary"
                        onClick={changeStage}
                        disabled={controlsDisabled}
                    >
                        {stage === "trace" ? "Написать самостоятельно" : "Вернуться к обводке"}
                    </button>
                    <button
                        type="button"
                        className="btn btn-outline-secondary"
                        onClick={drawing.clear}
                        disabled={!drawing.count || drawing.drawing}
                    >
                        Очистить
                    </button>
                    <button
                        type="button"
                        className="btn btn-outline-secondary"
                        onClick={drawing.undo}
                        title="Отменить последнюю черту (Ctrl+Z / ⌘Z)"
                        disabled={!drawing.count || drawing.drawing}
                    >
                        Отменить черту
                    </button>
                    <button
                        type="button"
                        className="btn btn-primary"
                        onClick={recognize}
                        disabled={!drawing.count || drawing.drawing || engine.status !== "ready"}
                    >
                        {engine.status === "recognizing" ? "Распознаём…" : "Распознать"}
                    </button>
                </div>
                <p className={styles.hint}>
                    Переход между этапами очищает холст. Серый образец не попадает в распознавание — модель видит только
                    ваши штрихи.
                </p>
            </section>

            <section className={styles.panel} aria-labelledby="result-title">
                <h2 id="result-title">Результат распознавания</h2>
                <div aria-live="polite" aria-atomic="true">
                    {error && (
                        <p role="alert" className="text-danger">
                            {error}
                        </p>
                    )}
                    {result ? (
                        <>
                            <output className={styles.result} lang="ko" aria-label="Распознанный текст">
                                {result.text || "Модель вернула пустую строку"}
                            </output>
                            <p className={styles.hint}>Время распознавания: {result.milliseconds} мс</p>
                        </>
                    ) : (
                        <p className={styles.hint}>
                            {engine.status === "recognizing"
                                ? "Модель обрабатывает рисунок…"
                                : "Здесь появится ответ модели."}
                        </p>
                    )}
                </div>
                <h3>Изображение на входе модели</h3>
                {preview ? (
                    <>
                        <div className={styles.previewScroller}>
                            <img
                                src={preview.url}
                                width={preview.width * 2}
                                height={preview.height * 2}
                                alt="Рисунок после обрезки пустых полей и масштабирования, восстановленный из входного тензора"
                                className={styles.preview}
                            />
                        </div>
                        <p className={styles.hint}>
                            Вход: {preview.width} × {preview.height} px. Предпросмотр увеличен в 2 раза.
                        </p>
                    </>
                ) : (
                    <p className={styles.hint}>Предпросмотр появится после нажатия «Распознать».</p>
                )}
            </section>
        </>
    );
}

export default function HandwritingTestPage() {
    const [mode, setMode] = useState<"symbol" | "word">("symbol");
    const engine = useRecognition();
    const statusText = {
        loading:
            "Загружаем модель и словарь… При первом открытии потребуется скачать около 15 МБ весов и среду выполнения.",
        ready: "Модель готова. Распознавание выполняется локально в браузере.",
        recognizing: "Распознаём локально в браузере…",
        error: "Не удалось запустить модель.",
    }[engine.status];

    return (
        <main className={`container ${styles.page}`}>
            <Link to="/" className={styles.back}>
                ← На главную
            </Link>
            <header className={styles.header}>
                <span className={styles.badge}>Технический прототип</span>
                <h1>Распознавание рукописного хангыля</h1>
                <p>Проверка модели korean-handwriting-rec. Рисунок обрабатывается на вашем устройстве.</p>
            </header>
            <div className={styles.status} role="status">
                {statusText}
                {engine.error && <p className="text-danger">{engine.error}</p>}
                {engine.status === "error" && (
                    <button type="button" className="btn btn-outline-secondary mt-2" onClick={engine.retry}>
                        Загрузить модель ещё раз
                    </button>
                )}
            </div>
            <fieldset className={styles.modes} disabled={engine.status === "recognizing"}>
                <legend>Режим холста</legend>
                <label>
                    <input
                        type="radio"
                        name="canvas-mode"
                        value="symbol"
                        checked={mode === "symbol"}
                        onChange={() => setMode("symbol")}
                    />
                    Один символ
                </label>
                <label>
                    <input
                        type="radio"
                        name="canvas-mode"
                        value="word"
                        checked={mode === "word"}
                        onChange={() => setMode("word")}
                    />
                    Целое слово
                </label>
                <p className={styles.hint}>При смене режима рисунок очищается.</p>
            </fieldset>
            <DrawingPanel key={mode} word={mode === "word"} engine={engine} />
            <details className={styles.details}>
                <summary>О модели и обработке изображения</summary>
                <p>
                    Пустые поля обрезаются с небольшим белым отступом. Высота входа — 48 px, ширина меняется
                    пропорционально. Нормализация: (пиксель / 255 − 0,5) / 0,5; каналы BGR, формат NCHW. Выход
                    декодируется CTC по словарю модели, без ожидаемого ответа и исправления текста.
                </p>
                <p>
                    Модель читает текст на изображении. Качество на отдельных слогах и буквах оценивается
                    экспериментально. Рисунки и результаты не сохраняются.
                </p>
                <a href="https://github.com/VerifiedIdiot/korean-handwriting-rec" target="_blank" rel="noreferrer">
                    Исходный код
                </a>
                {" · "}
                <a href="https://huggingface.co/Rebeccaaaaaaaa/korean-handwriting-rec" target="_blank" rel="noreferrer">
                    Веса и словарь
                </a>
                {" · Apache-2.0 · ONNX Runtime Web / WASM"}
            </details>
        </main>
    );
}

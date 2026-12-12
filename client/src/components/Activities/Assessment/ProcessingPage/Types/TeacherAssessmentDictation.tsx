import { useRef, useState } from "react";

import { getFuriganaReading } from "api/furigana";
import InputAudio from "components/Form/InputAudio";
import { AjaxPost, getApiErrorMessage } from "libs/ServerAPI";
import { LoadStatus } from "libs/Status";
import { TTeacherAssessmentDictation } from "models/Activity/Items/TAssessmentItems";
import { AudioState } from "models/Audio";

import DictationAudio, { DictationAudioControls } from "../../DictationAudio";
import { editDictationTimeline } from "../../dictationAudioEdit";
import { dictationBaseText, dictationScriptParts, sliceDictationScript } from "../../dictationScript";
import DictationScriptEditor from "../../DictationScriptEditor";
import { dictationTime } from "../../dictationUtils";
import { makeFuriganaRuby } from "../furiganaSelection";
import { TeacherAssessmentTypeProps } from "./TeacherAssessmentTypeBase";

export default function TeacherAssessmentDictation({
    data,
    onChangeTask,
    taskUUID,
}: TeacherAssessmentTypeProps<TTeacherAssessmentDictation>) {
    const [audio, setAudio] = useState<AudioState>(
        data.url ? { loadStatus: LoadStatus.DONE, url: data.url } : { loadStatus: LoadStatus.NONE },
    );
    const audioControls = useRef<DictationAudioControls | null>(null);
    const [error, setError] = useState("");
    const [editingAudio, setEditingAudio] = useState(false);
    const [readingId, setReadingId] = useState<string>();
    const [activeId, setActiveId] = useState<string>();
    const latest = useRef(data);
    latest.current = data;
    const fields = useRef<Record<string, { current: HTMLDivElement | null }>>({});
    const [history, setHistory] = useState<TTeacherAssessmentDictation[]>([]);
    const update = (next: TTeacherAssessmentDictation) => {
        setHistory((previous) => [...previous.slice(-29), structuredClone(data)]);
        onChangeTask(next);
    };
    const split = (position: number) => {
        const ms = Math.round(position);
        const index = data.segments.findIndex((segment) => ms >= segment.startMs + 100 && ms <= segment.endMs - 100);
        if (index < 0) {
            setError("Маркер должен быть внутри фрагмента, минимум в 0,1 с от его границ.");
            return;
        }
        if (data.segments.length >= 200) {
            setError("Можно создать до 200 предложений.");
            return;
        }
        const id = crypto.randomUUID();
        update({
            ...data,
            segments: data.segments.flatMap((part, i) =>
                i === index
                    ? [
                          { ...part, endMs: ms },
                          { id, startMs: ms, endMs: part.endMs },
                      ]
                    : [part],
            ),
            meta_scripts: { ...data.meta_scripts, [id]: "" },
        });
        setError("");
    };
    const merge = (index: number) => {
        const left = data.segments[index],
            right = data.segments[index + 1];
        if (!right) return;
        const scripts = {
            ...data.meta_scripts,
            [left.id]: (data.meta_scripts[left.id] ?? "") + (data.meta_scripts[right.id] ?? ""),
        };
        delete scripts[right.id];
        update({
            ...data,
            segments: data.segments.flatMap((segment, i) =>
                i === index ? [{ ...left, endMs: right.endMs }] : i === index + 1 ? [] : [segment],
            ),
            meta_scripts: scripts,
        });
    };
    const script = (id: string, text: string) =>
        onChangeTask({ ...data, meta_scripts: { ...data.meta_scripts, [id]: text } });
    const addReadings = async (id: string) => {
        const original = data.meta_scripts[id] ?? "";
        setReadingId(id);
        setError("");
        try {
            const result = await AjaxPost<{ script: string }>({
                url: "/api/dictation/readings",
                body: { text: dictationBaseText(original) },
            });
            if (latest.current.meta_scripts[id] === original)
                onChangeTask({
                    ...latest.current,
                    meta_scripts: { ...latest.current.meta_scripts, [id]: result.script },
                });
        } catch (e) {
            setError(getApiErrorMessage(e, "Не удалось подобрать чтение."));
        } finally {
            setReadingId(undefined);
        }
    };
    const addSelectedReading = async (id: string, start: number, end: number) => {
        const original = data.meta_scripts[id] ?? "";
        const text = dictationBaseText(original).slice(start, end);
        if (!text || readingId) return;
        setReadingId(id);
        setError("");
        try {
            const result = await getFuriganaReading(text, new AbortController().signal);
            if (result.reading && latest.current.meta_scripts[id] === original) {
                const replacement = makeFuriganaRuby({ text, start, end }, result.reading);
                onChangeTask({
                    ...latest.current,
                    meta_scripts: {
                        ...latest.current.meta_scripts,
                        [id]:
                            sliceDictationScript(original, 0, start) +
                            replacement +
                            sliceDictationScript(original, end),
                    },
                });
            }
        } catch (cause) {
            setError(getApiErrorMessage(cause, "Не удалось подобрать чтение."));
        } finally {
            setReadingId(undefined);
        }
    };
    const splitScript = (index: number, start: number, end: number) => {
        const segment = data.segments[index],
            next = data.segments[index + 1];
        if (!next) {
            setError("Для следующего текстового блока сначала добавьте маркер на аудио. Shift+Enter — новая строка.");
            return;
        }
        const original = data.meta_scripts[segment.id] ?? "";
        if (
            dictationScriptParts(original).some(
                (part) =>
                    part.reading !== undefined &&
                    ((start > part.start && start < part.end) || (end > part.start && end < part.end)),
            )
        ) {
            setError("Поставьте курсор между словами, вне фуриганы, чтобы сохранить чтение.");
            return;
        }
        update({
            ...data,
            meta_scripts: {
                ...data.meta_scripts,
                [segment.id]: sliceDictationScript(original, 0, start),
                [next.id]: sliceDictationScript(original, end) + (data.meta_scripts[next.id] ?? ""),
            },
        });
        fields.current[next.id]?.current?.focus();
    };
    return (
        <fieldset disabled={editingAudio} className="dictation-teacher-editor">
            <div className={data.url ? "dictation-upload-loaded" : "mb-3"}>
                <InputAudio
                    htmlId={`dictation_${taskUUID}`}
                    placeholder="Аудио MP3"
                    value={audio}
                    hidePreview={!!data.url}
                    onChangeHandler={(value) => {
                        setAudio(value);
                        if (value.loadStatus === LoadStatus.DONE && value.url !== data.url) {
                            update({
                                ...data,
                                url: value.url,
                                audioName: value.originalName,
                                segments: [],
                                meta_scripts: {},
                            });
                        }
                    }}
                />
            </div>
            {data.url && (
                <>
                    <DictationAudio
                        controlsRef={audioControls}
                        key={data.url}
                        url={data.url}
                        fileName={data.audioName}
                        uploadInputId={`dictation_${taskUUID}_audio`}
                        editing
                        onEditAudio={async (blob, startMs, endMs, keep) => {
                            const original = latest.current;
                            setEditingAudio(true);
                            setError("");
                            try {
                                const body = new FormData();
                                body.append("file", blob, "dictation.wav");
                                const response = await fetch("/api/upload/audio", { method: "POST", body });
                                const result = await response.json();
                                if (!response.ok || !result.filename) throw new Error("upload");
                                if (latest.current !== original) throw new Error("changed");
                                const next = {
                                    ...original,
                                    ...editDictationTimeline(original, startMs, endMs, keep),
                                    url: result.filename,
                                    audioName: (original.audioName || "Аудиофайл").replace(/\.[^.]+$/, "") + ".wav",
                                };
                                update(next);
                                setAudio({ loadStatus: LoadStatus.DONE, url: next.url });
                            } catch {
                                setError("Не удалось сохранить обработанное аудио. Попробуйте ещё раз.");
                            } finally {
                                setEditingAudio(false);
                            }
                        }}
                        segments={data.segments}
                        onDuration={(duration) => {
                            if (latest.current.segments.length === 0) {
                                const id = crypto.randomUUID();
                                onChangeTask({
                                    ...latest.current,
                                    segments: [{ id, startMs: 0, endMs: duration }],
                                    meta_scripts: { [id]: "" },
                                });
                            }
                        }}
                        onSplit={split}
                        onRemove={merge}
                        onMoveStart={() => setHistory((previous) => [...previous.slice(-29), structuredClone(data)])}
                        onMove={(index, value) => {
                            const left = data.segments[index],
                                right = data.segments[index + 1];
                            const ms = Math.max(left.startMs + 100, Math.min(right.endMs - 100, value));
                            onChangeTask({
                                ...data,
                                segments: data.segments.map((segment, i) =>
                                    i === index
                                        ? { ...segment, endMs: ms }
                                        : i === index + 1
                                          ? { ...segment, startMs: ms }
                                          : segment,
                                ),
                            });
                        }}
                    />
                    <div className="dictation-script-editor">
                        {data.segments.map((segment, index) => (
                            <div
                                className={`dictation-script-row dictation-script-row--${index % 3}${(activeId ?? data.segments[0]?.id) === segment.id ? " dictation-script-row--active" : ""}`}
                                key={segment.id}
                                onFocusCapture={() => setActiveId(segment.id)}
                            >
                                <span className="dictation-script-number">{index + 1}</span>
                                <span className="dictation-script-time">
                                    {dictationTime(segment.startMs)}–{dictationTime(segment.endMs)}
                                </span>
                                <button
                                    type="button"
                                    className="dictation-script-play"
                                    aria-label={`Прослушать предложение ${index + 1}`}
                                    onClick={() => {
                                        setActiveId(segment.id);
                                        audioControls.current?.playSegment(segment);
                                    }}
                                >
                                    <i className="bi bi-play-fill" />
                                </button>
                                <div className="dictation-script-text">
                                    <DictationScriptEditor
                                        value={data.meta_scripts[segment.id] ?? ""}
                                        label={`Скрипт предложения ${index + 1}`}
                                        editorRef={
                                            fields.current[segment.id] ??
                                            (fields.current[segment.id] = { current: null })
                                        }
                                        onChange={(value) => script(segment.id, value)}
                                        onFocus={() => setActiveId(segment.id)}
                                        onSplit={(start, end) => splitScript(index, start, end)}
                                        onReading={(start, end) => void addSelectedReading(segment.id, start, end)}
                                    />
                                </div>
                                <button
                                    type="button"
                                    className="dictation-script-readings"
                                    disabled={!!readingId || !(data.meta_scripts[segment.id] ?? "").trim()}
                                    onClick={() => void addReadings(segment.id)}
                                >
                                    {readingId === segment.id ? (
                                        "Подбираю…"
                                    ) : (
                                        <>
                                            <i className="bi bi-plus-lg" aria-hidden="true" />
                                            Чтения
                                        </>
                                    )}
                                </button>
                                {index < data.segments.length - 1 && (
                                    <button
                                        type="button"
                                        className="dictation-script-merge"
                                        aria-label={`Объединить предложение ${index + 1} со следующим`}
                                        title="Объединить со следующим"
                                        onClick={() => merge(index)}
                                    >
                                        <i className="bi bi-arrow-bar-down" />
                                    </button>
                                )}
                            </div>
                        ))}
                    </div>
                </>
            )}
            {history.length > 0 && (
                <button
                    type="button"
                    className="btn btn-outline-secondary mt-3"
                    onClick={() => {
                        const previous = history[history.length - 1];
                        onChangeTask(previous);
                        setAudio(
                            previous.url
                                ? { loadStatus: LoadStatus.DONE, url: previous.url }
                                : { loadStatus: LoadStatus.NONE },
                        );
                        setHistory(history.slice(0, -1));
                    }}
                >
                    Отменить изменение разметки
                </button>
            )}
            {editingAudio && (
                <div role="status" className="mt-2">
                    Сохраняю аудио…
                </div>
            )}
            {error && (
                <div className="text-danger mt-2" role="alert">
                    {error}
                </div>
            )}
        </fieldset>
    );
}

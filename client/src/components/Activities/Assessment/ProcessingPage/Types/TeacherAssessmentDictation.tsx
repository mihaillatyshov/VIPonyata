import { useRef, useState } from "react";

import InputAudio from "components/Form/InputAudio";
import { AjaxPost, getApiErrorMessage } from "libs/ServerAPI";
import { LoadStatus } from "libs/Status";
import { TTeacherAssessmentDictation } from "models/Activity/Items/TAssessmentItems";
import { AudioState } from "models/Audio";

import DictationAudio, { DictationAudioControls } from "../../DictationAudio";
import { dictationTime } from "../../dictationUtils";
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
    const [readingId, setReadingId] = useState<string>();
    const latest = useRef(data);
    latest.current = data;
    const fields = useRef<Record<string, HTMLTextAreaElement | null>>({});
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
                body: { text: original.replace(/<rt>.*?<\/rt>/g, "").replace(/<\/?ruby>/g, "") },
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
    return (
        <div>
            <div className="mb-3">
                <InputAudio
                    htmlId={`dictation_${taskUUID}`}
                    placeholder="Аудио MP3"
                    value={audio}
                    onChangeHandler={(value) => {
                        setAudio(value);
                        if (value.loadStatus === LoadStatus.DONE && value.url !== data.url) {
                            update({ ...data, url: value.url, segments: [], meta_scripts: {} });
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
                        editing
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
                    {data.segments.map((segment, index) => (
                        <div className="dictation-script-row" key={segment.id}>
                            <div>
                                <strong>№ {index + 1}</strong>{" "}
                                <span className="small text-muted">
                                    {dictationTime(segment.startMs)}–{dictationTime(segment.endMs)}
                                </span>
                                <div className="d-flex gap-1 flex-wrap mt-2">
                                    <button
                                        type="button"
                                        className="btn btn-sm btn-outline-secondary"
                                        aria-label={`Прослушать предложение ${index + 1}`}
                                        onClick={() => audioControls.current?.playSegment(segment)}
                                    >
                                        <i className="bi bi-play-fill" />
                                    </button>
                                    {index < data.segments.length - 1 && (
                                        <button
                                            type="button"
                                            className="btn btn-sm btn-outline-secondary"
                                            onClick={() => merge(index)}
                                        >
                                            Объединить ↓
                                        </button>
                                    )}
                                </div>
                            </div>
                            <div>
                                <textarea
                                    ref={(node) => {
                                        fields.current[segment.id] = node;
                                    }}
                                    className="form-control"
                                    rows={2}
                                    aria-label={`Скрипт предложения ${index + 1}`}
                                    placeholder="Эталонный текст предложения"
                                    value={data.meta_scripts[segment.id] ?? ""}
                                    onChange={(e) => script(segment.id, e.target.value)}
                                    onKeyDown={(event) => {
                                        if (
                                            event.key !== "Enter" ||
                                            event.shiftKey ||
                                            event.nativeEvent.isComposing ||
                                            event.nativeEvent.keyCode === 229
                                        )
                                            return;
                                        event.preventDefault();
                                        const next = data.segments[index + 1];
                                        if (!next) {
                                            setError(
                                                "Для следующего текстового блока сначала добавьте маркер на аудио. Shift+Enter — новая строка.",
                                            );
                                            return;
                                        }
                                        const field = event.currentTarget,
                                            text = field.value,
                                            cursor = field.selectionStart;
                                        if (
                                            Array.from(text.matchAll(/<ruby\b[^>]*>[\s\S]*?<\/ruby>/g)).some(
                                                (match) =>
                                                    (cursor > match.index! &&
                                                        cursor < match.index! + match[0].length) ||
                                                    (field.selectionEnd > match.index! &&
                                                        field.selectionEnd < match.index! + match[0].length),
                                            )
                                        ) {
                                            setError(
                                                "Поставьте курсор между словами, вне фуриганы, чтобы сохранить чтение.",
                                            );
                                            return;
                                        }
                                        update({
                                            ...data,
                                            meta_scripts: {
                                                ...data.meta_scripts,
                                                [segment.id]: text.slice(0, cursor),
                                                [next.id]:
                                                    text.slice(field.selectionEnd) + (data.meta_scripts[next.id] ?? ""),
                                            },
                                        });
                                        fields.current[next.id]?.focus();
                                    }}
                                />
                                <button
                                    type="button"
                                    className="btn btn-sm btn-link px-0"
                                    disabled={!!readingId || !(data.meta_scripts[segment.id] ?? "").trim()}
                                    onClick={() => void addReadings(segment.id)}
                                >
                                    {readingId === segment.id ? "Подбираю чтения…" : "Добавить чтения"}
                                </button>
                            </div>
                        </div>
                    ))}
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
            {error && (
                <div className="text-danger mt-2" role="alert">
                    {error}
                </div>
            )}
        </div>
    );
}

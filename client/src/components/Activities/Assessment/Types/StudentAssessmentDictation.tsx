import { useRef, useState } from "react";
import { useParams } from "react-router-dom";

import { AjaxPost, getApiErrorMessage } from "libs/ServerAPI";
import { TextareaAutosize } from "libs/TextareaAutosize";
import { DictationHint, DictationResult, TAssessmentDictation } from "models/Activity/Items/TAssessmentItems";

import DictationAudio from "../DictationAudio";
import DictationFeedback, { DictationMistakeMark } from "../DictationFeedback";
import { useSetAssessmentTaskData } from "../StudentAssessmentTaskContext";
import { StudentAssessmentTypeProps } from "./StudentAssessmentTypeProps";

export default function StudentAssessmentDictation({ data, taskId }: StudentAssessmentTypeProps<TAssessmentDictation>) {
    const setTaskData = useSetAssessmentTaskData();
    const params = useParams();
    const results = data.results ?? {};
    const drafts = data.drafts ?? {};
    const [index, setIndex] = useState(() => {
        const first = data.segments.findIndex((segment) => !results[segment.id]);
        return first < 0 ? data.segments.length : first;
    });
    const [feedback, setFeedback] = useState<DictationResult>();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const pending = useRef(false);
    const composing = useRef(false);
    const latest = useRef(data);
    latest.current = data;
    const queue = data.segments;
    const segment = queue[index];
    const hint = segment ? data.hints?.[segment.id] : undefined;
    const answer = segment ? (drafts[segment.id] ?? "") : "";
    const saveDraft = (value: string) => {
        if (!segment) return;
        const next = latest.current;
        setTaskData({
            id: taskId,
            data: { ...next, drafts: { ...next.drafts, [segment.id]: value } },
        });
    };
    const check = async () => {
        if (!segment || !answer.trim() || pending.current || composing.current) return;
        pending.current = true;
        setBusy(true);
        setError("");
        try {
            const scripts = (data as TAssessmentDictation & { meta_scripts?: Record<string, string> }).meta_scripts;
            const body = scripts
                ? { script: scripts[segment.id], answer, reveal: !!hint, firstAnswer: hint?.answer }
                : {
                      kind: params.assignmentId ? "homework" : "assessment",
                      activityId: Number(params.assignmentId ?? params.assessmentId),
                      taskId,
                      segmentId: segment.id,
                      answer,
                      retry: false,
                      reveal: !!hint,
                  };
            const response = await AjaxPost<{ result?: DictationResult; hint?: DictationHint }>({
                url: scripts ? "/api/dictation/preview" : "/api/dictation/check",
                body,
            });
            if (response.hint) {
                setTaskData({
                    id: taskId,
                    data: {
                        ...latest.current,
                        hints: { ...(latest.current.hints ?? {}), [segment.id]: response.hint },
                    },
                });
                return;
            }
            if (!response.result) throw new Error("Missing dictation result");
            setFeedback(response.result.correction ?? response.result);
            setTaskData({
                id: taskId,
                data: {
                    ...latest.current,
                    results: { ...(latest.current.results ?? {}), [segment.id]: response.result },
                },
            });
        } catch (e) {
            setError(getApiErrorMessage(e, "Не удалось проверить ответ. Попробуйте ещё раз."));
        } finally {
            pending.current = false;
            setBusy(false);
        }
    };
    if (data.segments.length === 0) return <div className="text-muted">Добавьте фрагменты аудио в редакторе.</div>;
    if (!segment)
        return (
            <div className="dictation-student">
                <h5>Диктант завершён</h5>
                <p>
                    С первой проверки: {Object.values(results).filter((result) => result.correct).length} из{" "}
                    {data.segments.length} предложений верно.
                </p>
            </div>
        );
    return (
        <div className="dictation-student">
            <header className="dictation-student-header">
                <h3>
                    <span className="dictation-student-icon">
                        <i className="bi bi-headphones" aria-hidden="true" />
                    </span>
                    Аудиодиктант
                </h3>
                <span className="dictation-student-counter">
                    Предложение {index + 1} из {queue.length}
                </span>
            </header>
            <div
                className="progress dictation-student-progress"
                role="progressbar"
                aria-label="Прогресс диктанта"
                aria-valuenow={index}
                aria-valuemin={0}
                aria-valuemax={queue.length}
            >
                <div className="progress-bar" style={{ width: `${(index / queue.length) * 100}%` }} />
            </div>
            <DictationAudio url={data.url} range={segment} student />
            <label className="dictation-student-label" htmlFor={`dictation-answer-${taskId}`}>
                <span className="dictation-student-icon">
                    <i className="bi bi-pencil-fill" aria-hidden="true" />
                </span>
                Запиши то, что услышал
            </label>
            <p className="dictation-student-instructions" id={`dictation-instructions-${taskId}`}>
                Знаки препинания не считаются ошибкой. Иероглифы и их чтения взаимозаменяемы – это не ошибка.
            </p>
            {feedback ? (
                <DictationFeedback result={feedback} inlineAnswer />
            ) : (
                <TextareaAutosize
                    key={segment.id}
                    rows={1}
                    id={`dictation-answer-${taskId}`}
                    aria-describedby={`dictation-instructions-${taskId}`}
                    className="form-control"
                    lang="ja"
                    placeholder="Введи предложение на японском…"
                    defaultValue={answer}
                    disabled={busy || !!feedback}
                    maxLength={2000}
                    onCompositionStart={() => {
                        composing.current = true;
                    }}
                    onCompositionEnd={(event) => {
                        composing.current = false;
                        saveDraft(event.currentTarget.value);
                    }}
                    onChange={(e) => {
                        // Keep the browser's IME buffer intact until conversion is committed.
                        if (!composing.current) saveDraft(e.target.value);
                    }}
                    onKeyDown={(event) => {
                        if (
                            event.key === "Enter" &&
                            (event.ctrlKey || event.metaKey) &&
                            !composing.current &&
                            !event.nativeEvent.isComposing &&
                            event.nativeEvent.keyCode !== 229
                        ) {
                            event.preventDefault();
                            void check();
                        }
                    }}
                />
            )}
            {hint && !feedback && (
                <div className="dictation-student-hint" role="status">
                    {hint.mistakes_count > 0 ? (
                        <DictationMistakeMark />
                    ) : (
                        <i className="bi bi-info-circle" aria-hidden="true" />
                    )}
                    <div>
                        <strong>Ошибок: {hint.mistakes_count}</strong>
                        <p>
                            {hint.mistakes_count > 0
                                ? "Попробуй исправить текст и нажми «Проверить» ещё раз, чтобы увидеть исправления."
                                : "Нажми «Проверить» ещё раз, чтобы увидеть результат."}
                        </p>
                    </div>
                </div>
            )}
            {error && (
                <div role="alert" className="text-danger mt-2">
                    {error}
                </div>
            )}
            {(!feedback || index < queue.length - 1) && (
                <div className="dictation-student-footer">
                    {feedback ? (
                        <button
                            type="button"
                            className="btn btn-primary"
                            onClick={() => {
                                setFeedback(undefined);
                                setIndex(index + 1);
                            }}
                        >
                            Далее <i className="bi bi-arrow-right" />
                        </button>
                    ) : (
                        <button
                            type="button"
                            className="btn btn-primary"
                            disabled={busy || !answer.trim()}
                            onClick={() => void check()}
                        >
                            {busy ? "Проверяю…" : "Проверить"} <i className="bi bi-arrow-right" />
                        </button>
                    )}
                </div>
            )}
        </div>
    );
}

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
    const [retryIds, setRetryIds] = useState<string[] | null>(null);
    const [retryDraft, setRetryDraft] = useState("");
    const [feedback, setFeedback] = useState<DictationResult>();
    const [retryHint, setRetryHint] = useState<DictationHint>();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const pending = useRef(false);
    const latest = useRef(data);
    latest.current = data;
    const queue = retryIds ? data.segments.filter((segment) => retryIds.includes(segment.id)) : data.segments;
    const segment = queue[index];
    const hint = retryIds ? retryHint : segment ? data.hints?.[segment.id] : undefined;
    const answer = retryIds ? retryDraft : segment ? (drafts[segment.id] ?? "") : "";
    const wrongIds = data.segments
        .filter((part) => results[part.id] && !results[part.id].correct)
        .map((part) => part.id);
    const check = async () => {
        if (!segment || !answer.trim() || pending.current) return;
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
                      retry: !!retryIds,
                      reveal: !!hint,
                  };
            const response = await AjaxPost<{ result?: DictationResult; hint?: DictationHint }>({
                url: scripts ? "/api/dictation/preview" : "/api/dictation/check",
                body,
            });
            if (response.hint) {
                if (retryIds) setRetryHint(response.hint);
                else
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
            if (!retryIds)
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
                <h5>{retryIds ? "Повтор завершён" : "Диктант завершён"}</h5>
                <p>
                    С первой проверки: {Object.values(results).filter((result) => result.correct).length} из{" "}
                    {data.segments.length} предложений верно.
                </p>
                {wrongIds.length > 0 && (
                    <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => {
                            setRetryIds(wrongIds);
                            setIndex(0);
                            setRetryDraft("");
                            setRetryHint(undefined);
                            setFeedback(undefined);
                        }}
                    >
                        Повторить предложения с ошибками ({wrongIds.length})
                    </button>
                )}
            </div>
        );
    return (
        <div className="dictation-student">
            <header className="dictation-student-header">
                <h3>
                    <span className="dictation-student-icon">
                        <i className="bi bi-headphones" aria-hidden="true" />
                    </span>
                    {retryIds ? "Повтор ошибок" : "Аудиодиктант"}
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
            {feedback ? (
                <DictationFeedback result={feedback} inlineAnswer />
            ) : (
                <TextareaAutosize
                    rows={1}
                    id={`dictation-answer-${taskId}`}
                    className="form-control"
                    lang="ja"
                    placeholder="Введи предложение на японском…"
                    value={answer}
                    disabled={busy || !!feedback}
                    maxLength={2000}
                    onChange={(e) => {
                        if (retryIds) setRetryDraft(e.target.value);
                        else
                            setTaskData({
                                id: taskId,
                                data: { ...data, drafts: { ...drafts, [segment.id]: e.target.value } },
                            });
                    }}
                    onKeyDown={(event) => {
                        if (
                            event.key === "Enter" &&
                            (event.ctrlKey || event.metaKey) &&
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
            <div className="dictation-student-footer">
                {feedback ? (
                    <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => {
                            setFeedback(undefined);
                            setRetryDraft("");
                            setRetryHint(undefined);
                            setIndex(index + 1);
                        }}
                    >
                        {index === queue.length - 1 ? "Результат" : "Далее"} <i className="bi bi-arrow-right" />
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
        </div>
    );
}

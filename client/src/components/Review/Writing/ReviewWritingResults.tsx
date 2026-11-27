import { useState } from "react";

import { getWritingComparison } from "components/Quizlet/writingComparison";

import { getReviewWritingStats, type ReviewWritingAnswer, type ReviewWritingWord } from "./reviewWritingModel";

interface Props {
    words: ReviewWritingWord[];
    answers: ReviewWritingAnswer[];
    elapsed: number;
    onRestart: (words: ReviewWritingWord[]) => void;
    onSetup: () => void;
}

export default function ReviewWritingResults({ words, answers, elapsed, onRestart, onSetup }: Props) {
    const [showErrors, setShowErrors] = useState(false);
    const stats = getReviewWritingStats(words, answers);
    return (
        <section className="quizlet-main-container quizlet-results review-writing-results">
            <h2 className="quizlet-results-title">Результаты · письмо 🎉</h2>
            <div className="quizlet-results-stats">
                <div className="quizlet-results-stat quizlet-results-stat-correct">
                    <span className="quizlet-results-label">Верно с первого раза</span>
                    <span className="quizlet-results-value">{stats.correct}</span>
                </div>
                <div className="quizlet-results-time">
                    <span className="quizlet-results-time-value">
                        {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")}
                    </span>
                    <span className="small">Время</span>
                </div>
                <div className="quizlet-results-stat quizlet-results-stat-incorrect">
                    <span className="quizlet-results-label">С ошибкой</span>
                    <span className="quizlet-results-value">{stats.incorrect}</span>
                    {stats.incorrect > 0 && (
                        <button
                            type="button"
                            className="btn btn-sm btn-outline-secondary mt-2"
                            onClick={() => setShowErrors((show) => !show)}
                        >
                            Показать ошибки
                        </button>
                    )}
                </div>
                {stats.skipped > 0 && (
                    <div className="quizlet-results-stat">
                        <span className="quizlet-results-label">Не выполнено</span>
                        <span className="quizlet-results-value">{stats.skipped}</span>
                    </div>
                )}
            </div>
            {showErrors && (
                <div className="table-responsive">
                    <table className="table">
                        <thead>
                            <tr>
                                <th>Перевод</th>
                                <th>Твой ответ</th>
                                <th>Верно</th>
                            </tr>
                        </thead>
                        <tbody>
                            {answers
                                .filter((answer) => !answer.isCorrect)
                                .map((answer) => {
                                    const word = words.find((item) => item.id === answer.wordId)!;
                                    const comparison = getWritingComparison(answer.answer, word.word_jp, null);
                                    return (
                                        <tr key={answer.wordId}>
                                            <td>{word.ru}</td>
                                            <td>
                                                {comparison.entered.map((symbol, index) => (
                                                    <span
                                                        key={index}
                                                        className={
                                                            symbol.correct ? undefined : "review-writing-result-error"
                                                        }
                                                    >
                                                        {symbol.text}
                                                    </span>
                                                ))}
                                            </td>
                                            <td>
                                                {comparison.target.map((symbol, index) => (
                                                    <span
                                                        key={index}
                                                        className={
                                                            symbol.correct
                                                                ? undefined
                                                                : "review-writing-result-correction"
                                                        }
                                                    >
                                                        {symbol.text}
                                                    </span>
                                                ))}
                                            </td>
                                        </tr>
                                    );
                                })}
                        </tbody>
                    </table>
                </div>
            )}
            <div className="quizlet-results-actions">
                <button
                    type="button"
                    className="btn btn-success quizlet-results-action-btn"
                    onClick={() => onRestart(words)}
                >
                    Повторить все
                </button>
                {stats.retry.length > 0 && (
                    <button
                        type="button"
                        className="btn btn-warning quizlet-results-action-btn"
                        onClick={() => onRestart(stats.retry)}
                    >
                        Повторить ошибки{stats.skipped > 0 ? " и оставшиеся" : ""}
                    </button>
                )}
                <button type="button" className="btn btn-secondary quizlet-results-action-btn" onClick={onSetup}>
                    К выбору словарей
                </button>
            </div>
        </section>
    );
}

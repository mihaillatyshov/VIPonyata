import { ReactNode } from "react";

import WordPreview from "./QuizletWordPreview";

export const QuizletCardGrid = ({ children, compact = false }: { children: ReactNode; compact?: boolean }) => (
    <div className={`row row-cols-1 row-cols-sm-2 row-cols-md-${compact ? 4 : 3} g-2 pt-1`}>{children}</div>
);

interface QuizletTopicCardProps {
    id?: number;
    previewWords?: string[];
    title: ReactNode;
    /** Строка под заголовком (количество слов/тем). */
    meta: ReactNode;
    isTitleBold?: boolean;
    onClick: () => void;
}

/** Карточка-кнопка урока/темы/словаря в сетке `QuizletCardGrid`. */
export const QuizletTopicCard = ({
    id,
    title,
    meta,
    previewWords,
    isTitleBold = false,
    onClick,
}: QuizletTopicCardProps) => (
    <div className="col">
        <button
            type="button"
            className="btn w-100 h-100 text-start p-0 border-0 quizlet-topic-card-btn"
            onClick={onClick}
        >
            <div
                className={`card quizlet-topic-card${id !== undefined ? ` quizlet-catalog-card quizlet-catalog-card--color-${id % 6}` : ""} h-100`}
            >
                <div className="card-body d-flex flex-column justify-content-between">
                    <span className={`quizlet-topic-card__title${isTitleBold ? " fw-semibold" : ""}`}>{title}</span>
                    {previewWords !== undefined && <WordPreview words={previewWords} />}
                    <span className={`quizlet-topic-card__count text-muted${id === undefined ? " mt-2" : ""}`}>
                        {meta}
                    </span>
                </div>
            </div>
        </button>
    </div>
);

const countLabel = (count: number, forms: [string, string, string]) => {
    const lastTwo = Math.abs(count) % 100;
    const last = lastTwo % 10;
    return forms[lastTwo >= 11 && lastTwo <= 14 ? 2 : last === 1 ? 0 : last >= 2 && last <= 4 ? 1 : 2];
};

export const WordsCountMeta = ({ count, label }: { count: number; label?: string }) => (
    <>
        <i className="bi bi-card-text me-1" />
        {count} {label ?? countLabel(count, ["слово", "слова", "слов"])}
    </>
);

export const TopicsAndWordsCountMeta = ({
    topicsCount,
    wordsCount,
    wordsLabel,
}: {
    topicsCount: number;
    wordsCount: number;
    wordsLabel?: string;
}) => (
    <>
        <i className="bi bi-book me-2" />
        {topicsCount} {countLabel(topicsCount, ["тема", "темы", "тем"])}
        <span className="mx-2">·</span>
        {wordsCount} {wordsLabel ?? countLabel(wordsCount, ["слово", "слова", "слов"])}
    </>
);

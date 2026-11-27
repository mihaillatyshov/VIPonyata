import { useState } from "react";

import type { TReviewCatalog } from "api/review";
import { getHandwritingLanguage, handwritingLanguages } from "components/Handwriting/languages";

import { shuffleArray } from "../reviewTraining";
import { getReviewWritingWords, toggleReviewWritingTopics, type ReviewWritingWord } from "./reviewWritingModel";
import ReviewWritingSession from "./ReviewWritingSession";

import "components/Quizlet/WritingExercise.css";
import "./ReviewWriting.css";

export default function ReviewWritingTrainer({ catalog, onBack }: { catalog: TReviewCatalog; onBack: () => void }) {
    const [languageId, setLanguageId] = useState("ko");
    const [selectedTopicIds, setSelectedTopicIds] = useState<number[]>([]);
    const [words, setWords] = useState<ReviewWritingWord[] | null>(null);
    const [run, setRun] = useState(0);
    const language = getHandwritingLanguage(languageId);
    const selectedWords = getReviewWritingWords(catalog, languageId, selectedTopicIds);
    const start = (items: ReviewWritingWord[]) => {
        setWords(shuffleArray(items).map(({ id, word_jp, ru }) => ({ id, word_jp, ru })));
        setRun((value) => value + 1);
    };

    if (words !== null && language) {
        return (
            <ReviewWritingSession
                key={run}
                words={words}
                language={language}
                onRestart={start}
                onSetup={() => setWords(null)}
            />
        );
    }

    const dictionaries = catalog.dictionaries.filter((dictionary) => dictionary.language === languageId);
    return (
        <section className="review-section-card review-library-container review-writing-setup">
            <button type="button" className="btn btn-link px-0" onClick={onBack}>
                ← К тренировкам
            </button>
            <h2>Письмо</h2>
            <p>
                Посмотрите на перевод и напишите ответ по одному символу. Для корейского один символ — целый слоговой
                блок. Для японского — один знак кандзи, хираганы или катаканы.
            </p>
            <label className="form-label" htmlFor="review-writing-language">
                Язык
            </label>
            <select
                id="review-writing-language"
                className="form-select mb-3"
                value={languageId}
                onChange={(event) => {
                    setLanguageId(event.target.value);
                    setSelectedTopicIds([]);
                }}
            >
                {handwritingLanguages.map((item) => (
                    <option key={item.id} value={item.id}>
                        {item.label}
                    </option>
                ))}
            </select>
            {languageId === "ja" && (
                <p className="small text-muted">
                    Распознавание выполняется локально на вашем устройстве, без ограничений на число попыток.{" "}
                    <a
                        href="https://github.com/dariyooo/DaKanji-Single-Kanji-Recognition"
                        target="_blank"
                        rel="noreferrer"
                    >
                        Character recognition powered by machine learning from Dariyooo (DaAppLab)
                    </a>
                    {" · "}
                    <a href={`${import.meta.env.BASE_URL}models/japanese-handwriting/LICENSE`}>MIT</a>
                </p>
            )}
            <h3>Словари и топики для упражнения</h3>
            {dictionaries.length === 0 && (
                <p>Пока нет словарей для выбранного языка. Добавьте словарь для этого языка в разделе «Словари».</p>
            )}
            {dictionaries.map((dictionary) => {
                const topics = catalog.topics
                    .filter((topic) => topic.dictionary_id === dictionary.id)
                    .map((topic) => ({
                        ...topic,
                        count: getReviewWritingWords(catalog, languageId, [topic.id]).length,
                    }));
                const topicIds = topics.filter((topic) => topic.count > 0).map((topic) => topic.id);
                const selectedCount = topicIds.filter((id) => selectedTopicIds.includes(id)).length;
                const allSelected = topicIds.length > 0 && selectedCount === topicIds.length;
                const count = topics.reduce((sum, topic) => sum + topic.count, 0);
                return (
                    <div key={dictionary.id} className="review-writing-dictionary-group">
                        <label className="review-writing-dictionary">
                            <input
                                type="checkbox"
                                className="form-check-input"
                                checked={allSelected}
                                ref={(input) => {
                                    if (input) input.indeterminate = selectedCount > 0 && !allSelected;
                                }}
                                disabled={count === 0}
                                onChange={() => setSelectedTopicIds((ids) => toggleReviewWritingTopics(ids, topicIds))}
                            />
                            <span>
                                {dictionary.title} <span className="text-muted">({count})</span>
                            </span>
                        </label>
                        <div
                            className="review-writing-topics"
                            role="group"
                            aria-label={`Топики словаря «${dictionary.title}»`}
                        >
                            {topics.map((topic) => (
                                <label key={topic.id} className="review-writing-topic">
                                    <input
                                        type="checkbox"
                                        className="form-check-input"
                                        checked={selectedTopicIds.includes(topic.id)}
                                        disabled={topic.count === 0}
                                        onChange={() =>
                                            setSelectedTopicIds((ids) => toggleReviewWritingTopics(ids, [topic.id]))
                                        }
                                    />
                                    <span>
                                        {topic.title} <span className="text-muted">({topic.count})</span>
                                    </span>
                                </label>
                            ))}
                            {topics.length === 0 && <p className="small text-muted">В словаре пока нет топиков.</p>}
                        </div>
                    </div>
                );
            })}
            <p className="small text-muted mt-3">
                Выберите отдельные топики или весь словарь целиком. Участвуют записи с заполненными словосочетанием и
                переводом. Пробелы при проверке не учитываются.
            </p>
            <button
                type="button"
                className="btn btn-success"
                disabled={!language || selectedWords.length === 0}
                onClick={() => start(selectedWords)}
            >
                Начать тренировку ({selectedWords.length})
            </button>
        </section>
    );
}

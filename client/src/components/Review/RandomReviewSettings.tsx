import { CSSProperties, Dispatch, useState } from "react";

import { TReviewCatalog } from "api/review";

import ReviewFlashcardSettings from "./ReviewFlashcardSettings";
import { ReviewSetupAction, ReviewSetupState } from "./reviewSetupReducer";
import { REVIEW_RANDOM_SESSION_SIZES } from "./reviewTraining";

import "./RandomReviewSettings.css";

interface RandomReviewSettingsProps {
    catalog: TReviewCatalog;
    setup: ReviewSetupState;
    dispatch: Dispatch<ReviewSetupAction>;
    availableCount: number;
    trainingWordCount: number;
    onStart: () => void;
}

const RandomReviewSettings = ({
    catalog,
    setup,
    dispatch,
    availableCount,
    trainingWordCount,
    onStart,
}: RandomReviewSettingsProps) => {
    const [customCount, setCustomCount] = useState("");
    const progress = ((Math.min(setup.randomCount, 200) - 1) / 199) * 100;

    return (
        <div className="review-random-settings">
            <ReviewFlashcardSettings setup={setup} dispatch={dispatch} />

            <section className="review-random-panel review-random-size" aria-labelledby="review-size-heading">
                <div>
                    <h3 id="review-size-heading">
                        <i className="bi bi-layers" aria-hidden="true" />
                        Размер сессии
                    </h3>
                    <p className="review-random-description">Сколько карточек повторить за одну тренировку.</p>
                    <div
                        className="review-random-slider"
                        style={{ "--review-range-progress": `${progress}%` } as CSSProperties}
                    >
                        <input
                            type="range"
                            min={1}
                            max={200}
                            step={1}
                            value={Math.min(setup.randomCount, 200)}
                            aria-label="Размер сессии"
                            aria-valuetext={`${setup.randomCount} карточек`}
                            onChange={(event) => {
                                setCustomCount("");
                                dispatch({ type: "setRandomCount", count: Number(event.target.value) });
                            }}
                        />
                        <div className="review-random-ticks">
                            {REVIEW_RANDOM_SESSION_SIZES.map((size) => (
                                <button
                                    type="button"
                                    key={size}
                                    aria-pressed={setup.randomCount === size}
                                    style={{ left: `${((size - 1) / 199) * 100}%` }}
                                    onClick={() => {
                                        setCustomCount("");
                                        dispatch({ type: "setRandomCount", count: size });
                                    }}
                                >
                                    {size}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
                <label className="review-random-custom">
                    <span>другое кол-во:</span>
                    <input
                        type="number"
                        min={1}
                        step={1}
                        placeholder="———"
                        value={customCount}
                        aria-label="Другое количество карточек"
                        onChange={(event) => {
                            setCustomCount(event.target.value);
                            const count = Number(event.target.value);
                            if (Number.isSafeInteger(count) && count > 0) dispatch({ type: "setRandomCount", count });
                        }}
                        onBlur={() => {
                            if (customCount !== "") setCustomCount(String(setup.randomCount));
                        }}
                    />
                </label>
            </section>

            <section className="review-random-panel" aria-labelledby="review-exclusions-heading">
                <h3 id="review-exclusions-heading">
                    <i className="bi bi-journal" aria-hidden="true" />
                    Исключить словари
                </h3>
                <p className="review-random-description">
                    Отмеченные словари не попадут в этот рандом. Для следующего нового рана исключения сбросятся.
                </p>
                <div className="review-random-dictionaries" role="group" aria-labelledby="review-exclusions-heading">
                    {catalog.dictionaries.map((dictionary) => {
                        const excluded = setup.excludedDictionaryIds.includes(dictionary.id);
                        return (
                            <button
                                key={dictionary.id}
                                type="button"
                                aria-pressed={excluded}
                                onClick={() =>
                                    dispatch({ type: "toggleExcludedDictionary", dictionaryId: dictionary.id })
                                }
                            >
                                <span>{dictionary.title}</span>
                                {excluded && <i className="bi bi-check-lg" aria-hidden="true" />}
                            </button>
                        );
                    })}
                    {catalog.dictionaries.length === 0 && (
                        <span className="review-random-empty">Нет доступных словарей</span>
                    )}
                </div>
            </section>

            <div className="review-random-footer">
                <div className="review-random-stat">
                    <i className="bi bi-layers" aria-hidden="true" />
                    <span>
                        Доступно карточек: <strong>{availableCount}</strong>
                    </span>
                </div>
                <div className="review-random-stat">
                    <i className="bi bi-sliders" aria-hidden="true" />
                    <span>
                        Размер сессии: <strong>{trainingWordCount}</strong>
                    </span>
                </div>
                <button
                    type="button"
                    className="review-random-start"
                    disabled={trainingWordCount === 0}
                    onClick={onStart}
                >
                    <i className="bi bi-play" aria-hidden="true" />
                    Начать тренировку
                </button>
            </div>
        </div>
    );
};

export default RandomReviewSettings;

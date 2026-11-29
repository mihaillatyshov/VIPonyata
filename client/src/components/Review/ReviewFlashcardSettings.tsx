import { Dispatch } from "react";

import { ReviewSetupAction, ReviewSetupState } from "./reviewSetupReducer";

import "./RandomReviewSettings.css";

interface ReviewFlashcardSettingsProps {
    setup: ReviewSetupState;
    dispatch: Dispatch<ReviewSetupAction>;
}

const ReviewFlashcardSettings = ({ setup, dispatch }: ReviewFlashcardSettingsProps) => (
    <div className="review-random-settings">
        <div className="review-random-top-row">
            <section className="review-random-panel" aria-labelledby="review-direction-heading">
                <h3 id="review-direction-heading">
                    <i className="bi bi-arrow-left-right" aria-hidden="true" />
                    Направление перевода
                </h3>
                <div className="review-random-directions" role="group" aria-labelledby="review-direction-heading">
                    {(
                        [
                            ["jp_to_ru", "Слово → перевод"],
                            ["ru_to_jp", "Перевод → слово"],
                        ] as const
                    ).map(([direction, label]) => (
                        <button
                            key={direction}
                            type="button"
                            aria-pressed={setup.direction === direction}
                            onClick={() => dispatch({ type: "setDirection", direction })}
                        >
                            {label}
                        </button>
                    ))}
                </div>
            </section>
            <section className="review-random-panel" aria-labelledby="review-speech-heading">
                <h3 id="review-speech-heading">
                    <i className="bi bi-volume-up" aria-hidden="true" />
                    Озвучка
                </h3>
                {(
                    [
                        ["speakJpAfterFlip", "setSpeakJpAfterFlip", "Озвучка после переворота"],
                        ["autoSpeakCards", "setAutoSpeakCards", "Автоозвучка"],
                    ] as const
                ).map(([key, type, label]) => (
                    <label className="review-random-speech" key={key}>
                        <span>{label}</span>
                        <input
                            type="checkbox"
                            role="switch"
                            checked={setup[key]}
                            onChange={(event) => dispatch({ type, enabled: event.target.checked })}
                        />
                    </label>
                ))}
            </section>
        </div>
    </div>
);

export default ReviewFlashcardSettings;

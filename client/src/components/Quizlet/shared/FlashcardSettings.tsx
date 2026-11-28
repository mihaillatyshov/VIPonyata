import "../QuizletShared.css";

interface FlashcardSettingsProps {
    direction: "jp_to_ru" | "ru_to_jp" | null;
    onDirectionChange: (direction: "jp_to_ru" | "ru_to_jp") => void;
    showHints: boolean;
    onShowHintsChange: (showHints: boolean) => void;
    autoSpeakAfterFlip?: boolean;
    onAutoSpeakAfterFlipChange?: (autoSpeakAfterFlip: boolean) => void;
}

const FlashcardSettings = ({
    direction,
    onDirectionChange,
    showHints,
    onShowHintsChange,
    autoSpeakAfterFlip = false,
    onAutoSpeakAfterFlipChange,
}: FlashcardSettingsProps) => (
    <div className="quizlet-flashcard-settings">
        <div>
            <div className="quizlet-flashcard-settings-heading">Направление перевода</div>
            <div className="quizlet-flashcard-directions" role="group" aria-label="Направление перевода">
                {(["jp_to_ru", "ru_to_jp"] as const).map((value) => (
                    <button
                        key={value}
                        type="button"
                        className="quizlet-flashcard-direction"
                        aria-pressed={direction === value}
                        onClick={() => onDirectionChange(value)}
                    >
                        {value === "jp_to_ru" ? "JP → RU" : "RU → JP"}
                    </button>
                ))}
            </div>
        </div>
        <div>
            <div className="quizlet-flashcard-settings-heading">Дополнительно</div>
            <label className="quizlet-flashcard-hints">
                <input
                    type="checkbox"
                    checked={showHints}
                    onChange={(event) => onShowHintsChange(event.target.checked)}
                />
                <span>Показывать чтения</span>
            </label>
            {onAutoSpeakAfterFlipChange !== undefined && (
                <label className="quizlet-flashcard-hints mt-2">
                    <input
                        type="checkbox"
                        checked={autoSpeakAfterFlip}
                        onChange={(event) => onAutoSpeakAfterFlipChange(event.target.checked)}
                    />
                    <span>Озвучивать после переворота</span>
                </label>
            )}
        </div>
    </div>
);

export default FlashcardSettings;

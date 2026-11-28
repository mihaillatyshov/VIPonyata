import { useId } from "react";

import type { TQuizletDrawingMode } from "models/TQuizlet";

const OPTIONS = [
    {
        mode: "kana_translation",
        label: "Написать слово хираганой или катаканой по переводу",
        prompt: "кошка",
        answer: "ねこ",
    },
    { mode: "kanji_translation", label: "Написать слово кандзи по переводу", prompt: "кошка", answer: "猫" },
    { mode: "kanji_kana", label: "Написать кандзи по кане", prompt: "ねこ", answer: "猫" },
] as const;

export default function DrawingModeSelect({
    value,
    onChange,
}: {
    value: TQuizletDrawingMode | null;
    onChange: (mode: TQuizletDrawingMode) => void;
}) {
    const name = useId();
    return (
        <div className="quizlet-drawing-mode" role="group" aria-labelledby={`${name}-title`}>
            <div id={`${name}-title`} className="quizlet-drawing-mode-label">
                <i className="bi bi-pencil text-primary" aria-hidden="true" />
                Как будем тренировать письмо?
            </div>
            {OPTIONS.map(({ mode, label, prompt, answer }) => (
                <label key={mode} className={`quizlet-drawing-mode-option ${value === mode ? "is-selected" : ""}`}>
                    <input
                        type="radio"
                        name={name}
                        className="form-check-input"
                        checked={value === mode}
                        onChange={() => onChange(mode)}
                    />
                    <span className="quizlet-drawing-mode-example" aria-hidden="true">
                        <span className="quizlet-drawing-mode-prompt" lang={mode === "kanji_kana" ? "ja" : "ru"}>
                            {prompt}
                        </span>
                        <span>→</span>
                        <span className="quizlet-drawing-mode-answer" lang="ja">
                            {answer}
                        </span>
                    </span>
                    <span className="quizlet-drawing-mode-description">{label}</span>
                </label>
            ))}
        </div>
    );
}

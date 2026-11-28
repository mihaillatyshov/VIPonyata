import { useId } from "react";

import type { TQuizletWritingMode } from "models/TQuizlet";

import { WRITING_MODE_LABELS } from "../writingModel";

const OPTIONS = [
    { mode: "translation_kana", left: "кошка", right: "ねこ" },
    { mode: "kanji_kana", left: "猫", right: "ねこ" },
] as const;

export default function WritingModeSelect({
    value,
    onChange,
}: {
    value: TQuizletWritingMode | null;
    onChange: (mode: TQuizletWritingMode) => void;
}) {
    const name = useId();
    return (
        <div className="quizlet-drawing-mode quizlet-writing-mode" role="group" aria-labelledby={`${name}-title`}>
            <div id={`${name}-title`} className="quizlet-drawing-mode-label">
                <i className="bi bi-keyboard text-primary" aria-hidden="true" />
                Что дано в задании?
            </div>
            {OPTIONS.map(({ mode, left, right }) => (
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
                            {left}
                        </span>
                        <span>→</span>
                        <span className="quizlet-drawing-mode-answer" lang="ja">
                            {right}
                        </span>
                    </span>
                    <span className="quizlet-drawing-mode-description">{WRITING_MODE_LABELS[mode]}</span>
                </label>
            ))}
        </div>
    );
}

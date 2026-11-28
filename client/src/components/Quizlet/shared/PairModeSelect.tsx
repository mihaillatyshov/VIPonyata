import { useId } from "react";

import type { TQuizletPairMode } from "models/TQuizlet";

import { PAIR_MODE_LABELS } from "../pairModel";

const OPTIONS = [
    { mode: "kana_translation", left: "ねこ", right: "кошка" },
    { mode: "kanji_translation", left: "猫", right: "кошка" },
    { mode: "kanji_kana", left: "猫", right: "ねこ" },
] as const;

export default function PairModeSelect({
    value,
    onChange,
}: {
    value: TQuizletPairMode | null;
    onChange: (mode: TQuizletPairMode) => void;
}) {
    const name = useId();
    return (
        <div className="quizlet-drawing-mode" role="group" aria-labelledby={`${name}-title`}>
            <div id={`${name}-title`} className="quizlet-drawing-mode-label">
                <i className="bi bi-link-45deg text-primary" aria-hidden="true" />
                Какие пары будем соединять?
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
                        <span className="quizlet-drawing-mode-prompt" lang="ja">
                            {left}
                        </span>
                        <span>↔</span>
                        <span className="quizlet-drawing-mode-answer" lang={mode === "kanji_kana" ? "ja" : "ru"}>
                            {right}
                        </span>
                    </span>
                    <span className="quizlet-drawing-mode-description">{PAIR_MODE_LABELS[mode]}</span>
                </label>
            ))}
        </div>
    );
}

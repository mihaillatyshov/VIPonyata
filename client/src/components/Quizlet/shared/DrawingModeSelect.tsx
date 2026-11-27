import type { TQuizletDrawingMode } from "models/TQuizlet";

import { DRAWING_MODE_LABELS } from "../drawingModel";

export default function DrawingModeSelect({
    value,
    onChange,
}: {
    value: TQuizletDrawingMode;
    onChange: (mode: TQuizletDrawingMode) => void;
}) {
    return (
        <label className="d-block">
            <span className="form-label d-block">Что писать и какое задание показывать</span>
            <select
                className="form-select"
                value={value}
                onChange={(event) => onChange(event.target.value as TQuizletDrawingMode)}
            >
                {Object.entries(DRAWING_MODE_LABELS).map(([mode, label]) => (
                    <option key={mode} value={mode}>
                        {label}
                    </option>
                ))}
            </select>
            <span className="form-text d-block">Слова без нужного написания или задания не участвуют.</span>
        </label>
    );
}

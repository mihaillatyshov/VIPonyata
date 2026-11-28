import { TQuizletQuizType } from "models/TQuizlet";

const MODES: { type: TQuizletQuizType; icon: string; title: string; description: string }[] = [
    { type: "flashcards", icon: "bi-card-text", title: "Карточки", description: "листай карточки и проверяй себя" },
    { type: "pair", icon: "bi-grid-3x3-gap", title: "Пары", description: "соедини пары слов" },
    {
        type: "writing",
        icon: "bi-keyboard",
        title: "Вспомни и напечатай",
        description: "печатаешь хираганой и катаканой",
    },
    { type: "drawing", icon: "bi-pencil", title: "Нарисуй", description: "рисуешь и запоминаешь, как пишется" },
];

interface Props {
    value: TQuizletQuizType | null;
    onChange: (value: TQuizletQuizType) => void;
}

const QuizletModeSelect = ({ value, onChange }: Props) => (
    <div className="quizlet-exercise-modes">
        {MODES.map((mode) => (
            <button
                key={mode.type}
                type="button"
                className={`quizlet-exercise-mode ${value === mode.type ? "is-selected" : ""}`}
                aria-pressed={value === mode.type}
                onClick={() => onChange(mode.type)}
            >
                <span className="quizlet-exercise-mode-title">
                    <i className={`bi ${mode.icon} text-primary`} aria-hidden="true" />
                    <span>{mode.title}</span>
                </span>
                <span className="quizlet-exercise-mode-description">{mode.description}</span>
            </button>
        ))}
    </div>
);

export default QuizletModeSelect;

import type { ComponentProps } from "react";

import type HandwritingExercise from "components/Handwriting/HandwritingExercise";
import WritingExercise from "components/Quizlet/WritingExercise";

type Props = ComponentProps<typeof HandwritingExercise> & {
    initialKeyboardDraft?: unknown;
    onKeyboardDraft?: unknown;
};

export default function ReviewTypingExercise({
    language,
    targets: _targets,
    initialDraft: _initialDraft,
    onDraft: _onDraft,
    initialKeyboardDraft: _initialKeyboardDraft,
    onKeyboardDraft: _onKeyboardDraft,
    ...props
}: Props) {
    return (
        <div className="quizlet-session-shell">
            <WritingExercise
                {...props}
                language={language.id}
                validateInput={() => null}
                inputPlaceholder="Напечатай слово…"
                inputLabel="Ответ"
            />
        </div>
    );
}

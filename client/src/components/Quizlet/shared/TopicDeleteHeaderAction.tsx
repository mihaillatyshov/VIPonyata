import { useState } from "react";

import { useOutsideClickDismiss } from "./useOutsideClickDismiss";

const TopicDeleteHeaderAction = ({ onDelete }: { onDelete: () => void }) => {
    const [isConfirming, setIsConfirming] = useState(false);

    useOutsideClickDismiss(isConfirming, ".quizlet-editor-delete-confirm-wrap", () => setIsConfirming(false));

    return (
        <div className="d-flex align-items-center justify-content-center gap-2 quizlet-editor-delete-confirm-wrap">
            {isConfirming ? (
                <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={() => {
                        setIsConfirming(false);
                        onDelete();
                    }}
                >
                    Точно?
                </button>
            ) : (
                <button
                    type="button"
                    className="btn btn-sm btn-link p-0 text-danger quizlet-personal-topic-row-delete-btn"
                    title="Удалить тему"
                    aria-label="Удалить тему"
                    onClick={() => setIsConfirming(true)}
                >
                    ×
                </button>
            )}
        </div>
    );
};

export default TopicDeleteHeaderAction;

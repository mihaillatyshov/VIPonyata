import { useState } from "react";

import { reviewKeys, setReviewWordFrozen, TReviewCatalog } from "api/review";
import { TReviewWord } from "models/TReview";

import { useQueryClient } from "@tanstack/react-query";

const ReviewWordFreezeButton = ({ word, disabled = false }: { word: TReviewWord; disabled?: boolean }) => {
    const queryClient = useQueryClient();
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const label = word.is_frozen ? "Снять заморозку" : "Заморозить слово";

    const toggleFrozen = async () => {
        if (isSaving || disabled) return;
        setIsSaving(true);
        setError(null);
        try {
            const { word: updatedWord } = await setReviewWordFrozen(word.id, !word.is_frozen);
            queryClient.setQueryData<TReviewCatalog>(
                reviewKeys.catalog(),
                (catalog) =>
                    catalog && {
                        ...catalog,
                        words: catalog.words.map((item) => (item.id === updatedWord.id ? updatedWord : item)),
                    },
            );
        } catch {
            setError("Не удалось изменить состояние заморозки слова. Попробуйте ещё раз.");
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <>
            <button
                type="button"
                className={`review-freeze-word-btn review-table-freeze-btn${word.is_frozen ? " is-active" : ""}`}
                onClick={toggleFrozen}
                disabled={disabled || isSaving}
                title={label}
                aria-label={`${label}: ${word.word_jp || word.ru}`}
                aria-pressed={word.is_frozen}
                aria-busy={isSaving}
            >
                ❄️
            </button>
            {error && (
                <span className="text-danger small d-block" role="alert">
                    {error}
                </span>
            )}
        </>
    );
};

export default ReviewWordFreezeButton;

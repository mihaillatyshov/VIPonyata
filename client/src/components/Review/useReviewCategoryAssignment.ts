import { useCallback } from "react";

import { reviewKeys, setReviewWordCategories, TReviewCatalog } from "api/review";

import { useQueryClient } from "@tanstack/react-query";

export default function useReviewCategoryAssignment() {
    const queryClient = useQueryClient();
    return useCallback(
        async (wordId: number, ids: number[]) => {
            const { word } = await setReviewWordCategories(wordId, ids);
            queryClient.setQueryData<TReviewCatalog>(
                reviewKeys.catalog(),
                (old) =>
                    old && {
                        ...old,
                        words: old.words.map((item) =>
                            item.id === wordId ? { ...item, category_ids: word.category_ids } : item,
                        ),
                    },
            );
        },
        [queryClient],
    );
}

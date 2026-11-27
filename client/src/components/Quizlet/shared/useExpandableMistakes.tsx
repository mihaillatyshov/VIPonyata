import { useId, useState } from "react";

import styles from "./TrainingResults.module.css";

export function useExpandableMistakes<T>(items: T[]) {
    const [expanded, setExpanded] = useState(false);
    const bodyId = useId();
    return {
        visibleItems: expanded ? items : items.slice(0, 6),
        bodyId,
        moreButton:
            items.length > 6 ? (
                <button
                    type="button"
                    className={styles.moreMistakes}
                    aria-expanded={expanded}
                    aria-controls={bodyId}
                    onClick={() => setExpanded((value) => !value)}
                >
                    <i className={`bi ${expanded ? "bi-chevron-up" : "bi-chevron-down"}`} aria-hidden="true" />
                    {expanded ? "Свернуть" : "Ещё"}
                </button>
            ) : null,
    };
}

import { useEffect } from "react";

export function useInkUndo(undo: () => void, enabled: boolean) {
    useEffect(() => {
        if (!enabled) return;
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.defaultPrevented || event.isComposing || event.altKey || event.shiftKey) return;
            if (!(event.ctrlKey || event.metaKey) || (event.code !== "KeyZ" && event.key.toLowerCase() !== "z")) return;
            const target = event.target;
            if (
                target instanceof HTMLElement &&
                (target.isContentEditable || target.closest("input, textarea, select"))
            )
                return;
            event.preventDefault();
            undo();
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [enabled, undo]);
}

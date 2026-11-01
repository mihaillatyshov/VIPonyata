import { createContext, useContext, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";

import { getFuriganaReading } from "api/furigana";
import { getApiErrorMessage, isAbortError } from "libs/ServerAPI";

import { toggleBoldSelection } from "./boldSelection";
import {
    getFuriganaSelection,
    makeFuriganaRuby,
    removeFuriganaRuby,
    type FuriganaSelection,
} from "./furiganaSelection";
import { useFuriganaSourceHighlight } from "./useFuriganaSourceHighlight";

type TextField = HTMLInputElement | HTMLTextAreaElement;
interface FieldSnapshot {
    field: TextField;
    value: string;
    revision: number;
    selection: FuriganaSelection;
}

const HasFuriganaScope = createContext(false);

export const FuriganaEditorScope = ({ children }: { children: ReactNode }) => {
    const hasParent = useContext(HasFuriganaScope);
    return hasParent ? (
        <>{children}</>
    ) : (
        <HasFuriganaScope.Provider value={true}>
            <FuriganaEditorRoot>{children}</FuriganaEditorRoot>
        </HasFuriganaScope.Provider>
    );
};

/** Handles both textareas and table inputs without changing their existing onChange handlers. */
const FuriganaEditorRoot = ({ children }: { children: ReactNode }) => {
    const root = useRef<HTMLDivElement>(null);
    useFuriganaSourceHighlight(root);
    const revisions = useRef(new WeakMap<TextField, number>());
    const request = useRef<AbortController | null>(null);
    const [message, setMessage] = useState("");
    const [error, setError] = useState("");

    useEffect(() => () => request.current?.abort(), []);

    const isCurrent = (snapshot: FieldSnapshot) =>
        root.current?.contains(snapshot.field) &&
        snapshot.field.value === snapshot.value &&
        !snapshot.field.readOnly &&
        !snapshot.field.disabled &&
        (revisions.current.get(snapshot.field) ?? 0) === snapshot.revision;

    const replaceSelection = (snapshot: FieldSnapshot, replacement: string) => {
        if (!isCurrent(snapshot)) {
            throw new Error("Текст изменился. Выделите слово и нажмите Ctrl+U ещё раз");
        }
        const { field, selection } = snapshot;
        const nextValue = snapshot.value.slice(0, selection.start) + replacement + snapshot.value.slice(selection.end);
        // Use the native setter so React receives a real value change through the field's onChange.
        const prototype =
            field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(prototype, "value")!.set!;
        flushSync(() => {
            setter.call(field, nextValue);
            field.dispatchEvent(new Event("input", { bubbles: true }));
        });
        if (field.value !== nextValue) throw new Error("Не удалось изменить поле. Попробуйте ещё раз");
        if (document.activeElement === field) {
            field.focus();
            // Keep the whole annotation selected, making a second Ctrl+U an immediate undo.
            field.setSelectionRange(selection.start, selection.start + replacement.length);
        }
    };

    const handleKeyDown = async (event: KeyboardEvent<HTMLDivElement>) => {
        const field = event.target;
        const boldShortcut = event.code === "KeyB" || event.key.toLowerCase() === "b";
        const furiganaShortcut = event.code === "KeyU" || event.key.toLowerCase() === "u";
        if (
            !(event.ctrlKey || event.metaKey) ||
            event.altKey ||
            event.shiftKey ||
            !(boldShortcut || furiganaShortcut) ||
            !(field instanceof HTMLTextAreaElement || (field instanceof HTMLInputElement && field.type === "text")) ||
            field.closest("[data-furigana-controls]") ||
            field.closest("[data-furigana-scope]") !== event.currentTarget ||
            field.readOnly ||
            field.disabled ||
            event.nativeEvent.isComposing
        )
            return;
        event.preventDefault();
        event.stopPropagation();
        if (event.repeat) return;
        request.current?.abort();
        request.current = null;
        setError("");
        setMessage("");

        if (boldShortcut) {
            try {
                const change = toggleBoldSelection(field.value, field.selectionStart ?? 0, field.selectionEnd ?? 0);
                replaceSelection(
                    {
                        field,
                        value: field.value,
                        revision: revisions.current.get(field) ?? 0,
                        selection: {
                            start: change.start,
                            end: change.end,
                            text: field.value.slice(change.start, change.end),
                        },
                    },
                    change.replacement,
                );
                field.setSelectionRange(change.selectionStart, change.selectionEnd);
            } catch (cause) {
                setError((cause as Error).message);
            }
            return;
        }

        let snapshot: FieldSnapshot;
        try {
            snapshot = {
                field,
                value: field.value,
                revision: revisions.current.get(field) ?? 0,
                selection: getFuriganaSelection(field.value, field.selectionStart ?? 0, field.selectionEnd ?? 0),
            };
            if (snapshot.selection.ruby) {
                replaceSelection(snapshot, removeFuriganaRuby(snapshot.selection.ruby));
                return;
            }
        } catch (cause) {
            setError((cause as Error).message);
            return;
        }

        const controller = new AbortController();
        request.current = controller;
        setMessage("Подбираем чтение…");
        try {
            const result = await getFuriganaReading(snapshot.selection.text, controller.signal);
            if (controller.signal.aborted) return;
            if (!isCurrent(snapshot)) throw new Error("Текст изменился. Выделите слово и нажмите Ctrl+U ещё раз");
            if (result.reading) {
                replaceSelection(snapshot, makeFuriganaRuby(snapshot.selection, result.reading));
            } else {
                setError("Чтение не найдено. Добавьте ruby вручную в тексте упражнения.");
            }
        } catch (cause) {
            if (controller.signal.aborted || isAbortError(cause)) return;
            setMessage("");
            setError(
                getApiErrorMessage(
                    cause,
                    cause instanceof Error && !("kind" in cause)
                        ? cause.message
                        : "Не удалось подобрать чтение. Добавьте ruby вручную в тексте упражнения.",
                ),
            );
        } finally {
            if (request.current === controller) {
                request.current = null;
                setMessage("");
            }
        }
    };

    return (
        <div
            ref={root}
            data-furigana-scope
            onKeyDownCapture={handleKeyDown}
            onInputCapture={(event) => {
                const field = event.target;
                if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
                    revisions.current.set(field, (revisions.current.get(field) ?? 0) + 1);
                }
            }}
        >
            {children}
            <div data-furigana-controls>
                {message && (
                    <div role="status" className="small mt-2">
                        {message}
                    </div>
                )}
                {error && (
                    <div role="alert" className="small text-danger mt-2">
                        {error}
                    </div>
                )}
            </div>
        </div>
    );
};

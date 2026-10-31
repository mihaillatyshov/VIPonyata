import { createContext, useContext, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";

import { getFuriganaReading } from "api/furigana";
import { getApiErrorMessage, isAbortError } from "libs/ServerAPI";

import {
    getFuriganaSelection,
    makeFuriganaRuby,
    removeFuriganaRuby,
    type FuriganaSelection,
} from "./furiganaSelection";

type TextField = HTMLInputElement | HTMLTextAreaElement;
interface Edit {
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
    const revisions = useRef(new WeakMap<TextField, number>());
    const request = useRef<AbortController | null>(null);
    const [message, setMessage] = useState("");
    const [error, setError] = useState("");
    const [edit, setEdit] = useState<Edit | null>(null);
    const [reading, setReading] = useState("");

    useEffect(() => () => request.current?.abort(), []);

    const isCurrent = (snapshot: Edit) =>
        root.current?.contains(snapshot.field) &&
        snapshot.field.value === snapshot.value &&
        !snapshot.field.readOnly &&
        !snapshot.field.disabled &&
        (revisions.current.get(snapshot.field) ?? 0) === snapshot.revision;

    const replaceSelection = (snapshot: Edit, replacement: string, restoreFocus = false): Edit => {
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
        if (restoreFocus || document.activeElement === field) {
            field.focus();
            // Keep the whole annotation selected, making a second Ctrl+U an immediate undo.
            field.setSelectionRange(selection.start, selection.start + replacement.length);
        }
        return {
            field,
            value: nextValue,
            revision: revisions.current.get(field) ?? 0,
            selection: { ...selection, end: selection.start + replacement.length, ruby: replacement },
        };
    };

    const handleKeyDown = async (event: KeyboardEvent<HTMLDivElement>) => {
        const field = event.target;
        if (
            !(event.ctrlKey || event.metaKey) ||
            event.altKey ||
            event.shiftKey ||
            (event.code !== "KeyU" && event.key.toLowerCase() !== "u") ||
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
        setEdit(null);

        let snapshot: Edit;
        try {
            snapshot = {
                field,
                value: field.value,
                revision: revisions.current.get(field) ?? 0,
                selection: getFuriganaSelection(field.value, field.selectionStart ?? 0, field.selectionEnd ?? 0),
            };
            if (snapshot.selection.ruby) {
                replaceSelection(snapshot, removeFuriganaRuby(snapshot.selection.ruby));
                setMessage("Фуригана убрана. Текст слова сохранён.");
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
            setReading(result.reading ?? "");
            if (result.reading) {
                setEdit(replaceSelection(snapshot, makeFuriganaRuby(snapshot.selection, result.reading)));
                setMessage("Фуригана добавлена. При необходимости исправьте чтение.");
            } else {
                setEdit(snapshot);
                setMessage("Чтение не найдено. Введите его вручную.");
            }
        } catch (cause) {
            if (controller.signal.aborted || isAbortError(cause)) return;
            setMessage("");
            setError(
                getApiErrorMessage(
                    cause,
                    cause instanceof Error && !("kind" in cause)
                        ? cause.message
                        : "Не удалось подобрать чтение. Можно ввести его вручную.",
                ),
            );
            if (isCurrent(snapshot)) {
                setReading("");
                setEdit(snapshot);
            }
        } finally {
            if (request.current === controller) request.current = null;
        }
    };

    const saveReading = () => {
        if (!edit) return;
        try {
            setEdit(replaceSelection(edit, makeFuriganaRuby(edit.selection, reading), true));
            setError("");
            setMessage("Чтение сохранено.");
        } catch (cause) {
            setError((cause as Error).message);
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
            <div className="small text-muted mt-2">Фуригана: выделите слово → Ctrl+U. Ещё раз Ctrl+U — убрать.</div>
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
                {edit && (
                    <div className="d-flex flex-wrap align-items-center gap-2 mt-2">
                        <label className="small d-flex align-items-center gap-2">
                            Чтение «{edit.selection.text}»
                            <input
                                className="form-control form-control-sm"
                                value={reading}
                                onChange={(event) => setReading(event.target.value)}
                                onKeyDown={(event) => {
                                    if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                                        event.preventDefault();
                                        saveReading();
                                    }
                                }}
                            />
                        </label>
                        <button type="button" className="btn btn-outline-secondary btn-sm" onClick={saveReading}>
                            Применить чтение
                        </button>
                        <button
                            type="button"
                            className="btn btn-link btn-sm"
                            onClick={() => {
                                setEdit(null);
                                setMessage("");
                                setError("");
                            }}
                        >
                            Закрыть
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
};

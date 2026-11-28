import { useEffect, useMemo, useState } from "react";

import {
    TQuizletDrawingMode,
    TQuizletGroup,
    TQuizletLesson,
    TQuizletPairMode,
    TQuizletQuizType,
    TQuizletSubgroup,
    TQuizletSubgroupWord,
    TQuizletWord,
    TQuizletWritingMode,
} from "models/TQuizlet";

import { isDrawingWordEligible } from "./drawingModel";
import { isPairWordEligible } from "./pairModel";
import DrawingModeSelect from "./shared/DrawingModeSelect";
import FlashcardSettings from "./shared/FlashcardSettings";
import PairModeSelect from "./shared/PairModeSelect";
import QuizletModeSelect from "./shared/QuizletModeSelect";
import WritingModeSelect from "./shared/WritingModeSelect";
import { isWritingWordEligible } from "./writingModel";

import "./QuizletShared.css";

export interface StartPayload {
    quiz_type: TQuizletQuizType;
    writing_mode?: TQuizletWritingMode;
    drawing_mode?: TQuizletDrawingMode;
    pair_mode?: TQuizletPairMode;
    subgroup_ids: number[];
    user_subgroup_ids: number[];
    show_hints: boolean;
    translation_direction: "jp_to_ru" | "ru_to_jp";
    max_words: number;
    auto_speak_after_flip: boolean;
}

interface Props {
    groups: TQuizletGroup[];
    subgroups: TQuizletSubgroup[];
    subgroupWords: TQuizletSubgroupWord[];
    words: TQuizletWord[];
    personalLesson: TQuizletLesson | null;
    personalSubgroups: TQuizletSubgroup[];
    personalWords: TQuizletWord[];
    onStart: (payload: StartPayload) => void;
}

const RECOMMENDED_WORDS_PER_SESSION = 100;

const QuizletQuizStart = ({
    groups,
    subgroups,
    subgroupWords,
    words,
    personalLesson,
    personalSubgroups,
    personalWords,
    onStart,
}: Props) => {
    const [quizType, setQuizType] = useState<TQuizletQuizType | null>(null);
    const [hasSelectedSettings, setHasSelectedSettings] = useState(false);
    const [pairMode, setPairMode] = useState<TQuizletPairMode>("kana_translation");
    const [writingMode, setWritingMode] = useState<TQuizletWritingMode>("translation_kana");
    const [drawingMode, setDrawingMode] = useState<TQuizletDrawingMode>("kana_translation");
    const [showQuizTypeError, setShowQuizTypeError] = useState<boolean>(false);
    const [showDictionariesError, setShowDictionariesError] = useState<boolean>(false);
    const [showHints, setShowHints] = useState<boolean>(false);
    const [direction, setDirection] = useState<"jp_to_ru" | "ru_to_jp">("jp_to_ru");
    const [autoSpeakAfterFlip, setAutoSpeakAfterFlip] = useState<boolean>(false);
    const [selectedTeacherSubgroups, setSelectedTeacherSubgroups] = useState<number[]>([]);
    const [selectedPersonalSubgroups, setSelectedPersonalSubgroups] = useState<number[]>([]);
    const [expandedTeacherGroups, setExpandedTeacherGroups] = useState<number[]>([]);
    const [isPersonalExpanded, setIsPersonalExpanded] = useState<boolean>(false);

    const selectedDictionariesCount = selectedTeacherSubgroups.length + selectedPersonalSubgroups.length;

    const wordsCountByGroup = useMemo(() => {
        const counts = new Map<number, number>();

        groups.forEach((group) => {
            const groupSubgroupIds = subgroups.filter((item) => item.group_id === group.id).map((item) => item.id);
            const groupWordIds = new Set(
                subgroupWords.filter((item) => groupSubgroupIds.includes(item.subgroup_id)).map((item) => item.word_id),
            );

            counts.set(group.id, groupWordIds.size);
        });

        return counts;
    }, [groups, subgroups, subgroupWords]);

    const personalLessonWordsCount = useMemo(() => {
        return new Set(personalWords.map((word) => word.id)).size;
    }, [personalWords]);

    const wordsCountBySubgroup = useMemo(() => {
        const counts = new Map<number, number>();

        subgroups.forEach((subgroup) => {
            const subgroupWordIds = new Set(
                subgroupWords.filter((item) => item.subgroup_id === subgroup.id).map((item) => item.word_id),
            );
            counts.set(subgroup.id, subgroupWordIds.size);
        });

        return counts;
    }, [subgroups, subgroupWords]);

    const personalWordsCountBySubgroup = useMemo(() => {
        const counts = new Map<number, number>();

        personalSubgroups.forEach((subgroup) => {
            const subgroupWordsCount = personalWords.filter((word) => word.subgroup_id === subgroup.id).length;
            counts.set(subgroup.id, subgroupWordsCount);
        });

        return counts;
    }, [personalSubgroups, personalWords]);

    const selectedWordsCount = useMemo(() => {
        const teacherWordIds = new Set(
            subgroupWords
                .filter((item) => selectedTeacherSubgroups.includes(item.subgroup_id))
                .map((item) => item.word_id),
        );
        const teacherWords = words.filter((word) => teacherWordIds.has(word.id));
        const selectedPersonalWords = personalWords.filter(
            (word) => word.subgroup_id !== undefined && selectedPersonalSubgroups.includes(word.subgroup_id),
        );

        const uniqueWords = new Set<string>();
        [...teacherWords, ...selectedPersonalWords].forEach((word) => {
            if (quizType === "pair" && !isPairWordEligible(word, pairMode)) return;
            if (quizType === "writing" && !isWritingWordEligible(word, writingMode)) return;
            if (quizType === "drawing" && !isDrawingWordEligible(word, drawingMode)) return;
            const ensuredChar = word.char_jp !== null && word.char_jp !== "" ? word.char_jp : word.word_jp;
            uniqueWords.add(`${ensuredChar}|${word.word_jp}|${word.ru}`);
        });

        return uniqueWords.size;
    }, [
        subgroupWords,
        selectedTeacherSubgroups,
        words,
        personalWords,
        selectedPersonalSubgroups,
        quizType,
        writingMode,
        drawingMode,
        pairMode,
    ]);

    const hasValidWordsCount = selectedWordsCount >= (quizType === "drawing" ? 1 : 2);

    useEffect(() => {
        if (selectedDictionariesCount > 0 && showDictionariesError) {
            setShowDictionariesError(false);
        }
    }, [selectedDictionariesCount, showDictionariesError]);

    const subgroupsByGroup = useMemo(() => {
        return groups.map((group) => ({
            group,
            subgroups: subgroups.filter((subgroup) => subgroup.group_id === group.id),
        }));
    }, [groups, subgroups]);

    const allTeacherGroupIds = useMemo(() => groups.map((group) => group.id), [groups]);

    const allDictionaryIds = useMemo(
        () =>
            personalLesson !== null ? ["personal", ...allTeacherGroupIds.map(String)] : allTeacherGroupIds.map(String),
        [allTeacherGroupIds, personalLesson],
    );

    const areAllDictionariesExpanded = useMemo(() => {
        const expandedIds = new Set(expandedTeacherGroups.map(String));

        if (personalLesson !== null && !isPersonalExpanded) {
            return false;
        }

        return allDictionaryIds.every((id) => id === "personal" || expandedIds.has(id));
    }, [allDictionaryIds, expandedTeacherGroups, isPersonalExpanded, personalLesson]);

    useEffect(() => {
        setExpandedTeacherGroups((prev) => prev.filter((groupId) => allTeacherGroupIds.includes(groupId)));
    }, [allTeacherGroupIds]);

    const toggleSelection = (ids: number[], setIds: (value: number[]) => void, id: number) => {
        if (ids.includes(id)) {
            setIds(ids.filter((item) => item !== id));
            return;
        }
        setIds([...ids, id]);
    };

    const toggleGroup = (groupId: number) => {
        const groupSubgroupIds = subgroups.filter((item) => item.group_id === groupId).map((item) => item.id);
        const allSelected = groupSubgroupIds.every((id) => selectedTeacherSubgroups.includes(id));

        if (allSelected) {
            setSelectedTeacherSubgroups(selectedTeacherSubgroups.filter((id) => !groupSubgroupIds.includes(id)));
            return;
        }

        setSelectedTeacherSubgroups(Array.from(new Set([...selectedTeacherSubgroups, ...groupSubgroupIds])));
    };

    const togglePersonalGroup = () => {
        const personalSubgroupIds = personalSubgroups.map((item) => item.id);
        const allSelected = personalSubgroupIds.every((id) => selectedPersonalSubgroups.includes(id));

        if (allSelected) {
            setSelectedPersonalSubgroups(selectedPersonalSubgroups.filter((id) => !personalSubgroupIds.includes(id)));
            return;
        }

        setSelectedPersonalSubgroups(Array.from(new Set([...selectedPersonalSubgroups, ...personalSubgroupIds])));
    };

    const toggleTeacherGroupExpanded = (groupId: number) => {
        setExpandedTeacherGroups((prev) =>
            prev.includes(groupId) ? prev.filter((item) => item !== groupId) : [...prev, groupId],
        );
    };

    const toggleAllDictionariesExpanded = () => {
        if (areAllDictionariesExpanded) {
            setExpandedTeacherGroups([]);
            setIsPersonalExpanded(false);
            return;
        }

        setExpandedTeacherGroups(allTeacherGroupIds);
        setIsPersonalExpanded(personalLesson !== null);
    };

    const start = () => {
        if (quizType === null) {
            setShowQuizTypeError(true);
        } else {
            setShowQuizTypeError(false);
        }

        if (selectedDictionariesCount === 0) {
            setShowDictionariesError(true);
        } else {
            setShowDictionariesError(false);
        }

        if (quizType === null || !hasSelectedSettings || selectedDictionariesCount === 0 || !hasValidWordsCount) {
            return;
        }

        onStart({
            quiz_type: quizType,
            writing_mode: quizType === "writing" ? writingMode : undefined,
            drawing_mode: drawingMode,
            pair_mode: quizType === "pair" ? pairMode : undefined,
            subgroup_ids: selectedTeacherSubgroups,
            user_subgroup_ids: selectedPersonalSubgroups,
            show_hints:
                (quizType === "flashcards" || (quizType === "pair" && pairMode === "kanji_translation")) && showHints,
            translation_direction: quizType === "drawing" || quizType === "writing" ? "ru_to_jp" : direction,
            max_words: selectedWordsCount,
            auto_speak_after_flip: quizType === "flashcards" ? autoSpeakAfterFlip : false,
        });
    };

    return (
        <div className="quizlet-main-container">
            <h4 className="mb-3">Выбери упражнение</h4>

            <div className="mb-3">
                <QuizletModeSelect
                    value={quizType}
                    onChange={(value) => {
                        if (value !== quizType) {
                            setHasSelectedSettings(false);
                            setShowDictionariesError(false);
                        }
                        setQuizType(value);
                        setShowQuizTypeError(false);
                    }}
                />
            </div>
            {quizType === "pair" && (
                <div className="mb-3">
                    <PairModeSelect
                        value={hasSelectedSettings ? pairMode : null}
                        onChange={(value) => {
                            setPairMode(value);
                            setHasSelectedSettings(true);
                        }}
                    />
                    {hasSelectedSettings && !hasValidWordsCount && selectedDictionariesCount > 0 && (
                        <div className="text-danger small mt-2">
                            В выбранных темах нужно хотя бы два слова для этого варианта.
                        </div>
                    )}
                </div>
            )}
            {quizType === "writing" && (
                <div className="mb-3">
                    <WritingModeSelect
                        value={hasSelectedSettings ? writingMode : null}
                        onChange={(value) => {
                            setWritingMode(value);
                            setHasSelectedSettings(true);
                        }}
                    />
                    {hasSelectedSettings && !hasValidWordsCount && selectedDictionariesCount > 0 && (
                        <div className="text-danger small mt-2">
                            В выбранных темах нужно хотя бы два слова для этого варианта.
                        </div>
                    )}
                </div>
            )}
            {quizType === "drawing" && (
                <div className="mb-3">
                    <DrawingModeSelect
                        value={hasSelectedSettings ? drawingMode : null}
                        onChange={(value) => {
                            setDrawingMode(value);
                            setHasSelectedSettings(true);
                        }}
                    />
                    {hasSelectedSettings && !hasValidWordsCount && selectedDictionariesCount > 0 && (
                        <div className="text-danger small mt-2">В выбранных темах нет слов для этого варианта.</div>
                    )}
                </div>
            )}
            {quizType === "flashcards" && (
                <div className="mb-3">
                    <FlashcardSettings
                        direction={hasSelectedSettings ? direction : null}
                        onDirectionChange={(value) => {
                            setDirection(value);
                            setHasSelectedSettings(true);
                        }}
                        showHints={showHints}
                        onShowHintsChange={setShowHints}
                        autoSpeakAfterFlip={autoSpeakAfterFlip}
                        onAutoSpeakAfterFlipChange={setAutoSpeakAfterFlip}
                    />
                </div>
            )}

            {quizType === "pair" && hasSelectedSettings && pairMode === "kanji_translation" && (
                <div className="form-check quizlet-setup-check mb-3">
                    <input
                        className="form-check-input"
                        id="quizletShowHints"
                        type="checkbox"
                        checked={showHints}
                        onChange={(e) => {
                            setShowHints(e.target.checked);
                            e.target.blur();
                        }}
                    />
                    <label className="form-check-label" htmlFor="quizletShowHints">
                        Показывать чтения для иероглифов
                    </label>
                </div>
            )}

            {hasSelectedSettings && (
                <>
                    <div className="d-flex align-items-center justify-content-between gap-2 mt-4 mb-3 flex-wrap">
                        <h4 className="mb-0">Выбери словари</h4>
                        <button
                            type="button"
                            className="btn btn-sm btn-outline-secondary quizlet-setup-expand-all-btn"
                            onClick={toggleAllDictionariesExpanded}
                        >
                            {areAllDictionariesExpanded ? "Свернуть все" : "Раскрыть все"}
                        </button>
                    </div>
                    <div className="mb-4">
                        {personalLesson !== null && (
                            <div className="quizlet-setup-dictionary-card mb-2">
                                <div className="quizlet-setup-dictionary-header">
                                    <div className="quizlet-setup-dictionary-checkbox-wrap">
                                        <input
                                            className="form-check-input mt-0"
                                            type="checkbox"
                                            checked={
                                                personalSubgroups.length > 0 &&
                                                personalSubgroups.every((subgroup) =>
                                                    selectedPersonalSubgroups.includes(subgroup.id),
                                                )
                                            }
                                            disabled={personalSubgroups.length === 0}
                                            ref={(input) => {
                                                if (input === null) {
                                                    return;
                                                }

                                                const selectedCount = personalSubgroups.filter((subgroup) =>
                                                    selectedPersonalSubgroups.includes(subgroup.id),
                                                ).length;
                                                input.indeterminate =
                                                    selectedCount > 0 && selectedCount < personalSubgroups.length;
                                            }}
                                            onChange={(e) => {
                                                togglePersonalGroup();
                                                e.target.blur();
                                            }}
                                        />
                                    </div>
                                    <button
                                        type="button"
                                        className="quizlet-setup-dictionary-toggle"
                                        onClick={() => setIsPersonalExpanded((prev) => !prev)}
                                        aria-expanded={isPersonalExpanded}
                                        aria-controls="quizlet-personal-subgroups"
                                    >
                                        <span className="quizlet-setup-dictionary-toggle-icon" aria-hidden="true">
                                            {isPersonalExpanded ? "−" : "+"}
                                        </span>
                                        <span className="fw-bold text-dark quizlet-group-checkbox-title">
                                            Мой словарь
                                            <span className="quizlet-dictionary-word-count">
                                                {" "}
                                                ({personalLessonWordsCount})
                                            </span>
                                        </span>
                                        {selectedPersonalSubgroups.length > 0 && (
                                            <span className="quizlet-setup-selected-badge">
                                                {selectedPersonalSubgroups.length} выбрано
                                            </span>
                                        )}
                                    </button>
                                </div>
                                {personalSubgroups.length === 0 && (
                                    <div className="text-muted small quizlet-setup-empty-state">
                                        Добавьте подгруппы в личный урок
                                    </div>
                                )}
                                {personalSubgroups.length > 0 && (
                                    <div
                                        id="quizlet-personal-subgroups"
                                        className={`quizlet-setup-topics-collapse ${isPersonalExpanded ? "is-expanded" : ""}`}
                                    >
                                        <div className="quizlet-setup-topics-collapse-inner">
                                            <div className="d-flex flex-wrap gap-2 quizlet-setup-topic-list">
                                                {personalSubgroups.map((subgroup) => (
                                                    <label
                                                        key={subgroup.id}
                                                        className="form-check me-3 quizlet-topic-checkbox-label quizlet-setup-topic-chip"
                                                    >
                                                        <input
                                                            className="form-check-input"
                                                            type="checkbox"
                                                            checked={selectedPersonalSubgroups.includes(subgroup.id)}
                                                            onChange={(e) => {
                                                                toggleSelection(
                                                                    selectedPersonalSubgroups,
                                                                    setSelectedPersonalSubgroups,
                                                                    subgroup.id,
                                                                );
                                                                e.target.blur();
                                                            }}
                                                        />
                                                        <span className="form-check-label">
                                                            {subgroup.title}
                                                            <span className="quizlet-dictionary-word-count">
                                                                {" "}
                                                                ({personalWordsCountBySubgroup.get(subgroup.id) ?? 0})
                                                            </span>
                                                        </span>
                                                    </label>
                                                ))}
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}

                        {subgroupsByGroup.map(({ group, subgroups: nestedSubgroups }) => (
                            <div key={group.id} className="quizlet-setup-dictionary-card mb-2">
                                <div className="quizlet-setup-dictionary-header">
                                    <div className="quizlet-setup-dictionary-checkbox-wrap">
                                        <input
                                            className="form-check-input mt-0"
                                            type="checkbox"
                                            checked={
                                                nestedSubgroups.length > 0 &&
                                                nestedSubgroups.every((subgroup) =>
                                                    selectedTeacherSubgroups.includes(subgroup.id),
                                                )
                                            }
                                            disabled={nestedSubgroups.length === 0}
                                            ref={(input) => {
                                                if (input === null) {
                                                    return;
                                                }

                                                const selectedCount = nestedSubgroups.filter((subgroup) =>
                                                    selectedTeacherSubgroups.includes(subgroup.id),
                                                ).length;
                                                input.indeterminate =
                                                    selectedCount > 0 && selectedCount < nestedSubgroups.length;
                                            }}
                                            onChange={(e) => {
                                                toggleGroup(group.id);
                                                e.target.blur();
                                            }}
                                        />
                                    </div>
                                    <button
                                        type="button"
                                        className="quizlet-setup-dictionary-toggle"
                                        onClick={() => toggleTeacherGroupExpanded(group.id)}
                                        aria-expanded={expandedTeacherGroups.includes(group.id)}
                                        aria-controls={`quizlet-group-subgroups-${group.id}`}
                                    >
                                        <span className="quizlet-setup-dictionary-toggle-icon" aria-hidden="true">
                                            {expandedTeacherGroups.includes(group.id) ? "−" : "+"}
                                        </span>
                                        <span className="fw-bold text-dark quizlet-group-checkbox-title">
                                            {group.title}
                                            <span className="quizlet-dictionary-word-count">
                                                {" "}
                                                ({wordsCountByGroup.get(group.id) ?? 0})
                                            </span>
                                        </span>
                                        {nestedSubgroups.filter((subgroup) =>
                                            selectedTeacherSubgroups.includes(subgroup.id),
                                        ).length > 0 && (
                                            <span className="quizlet-setup-selected-badge">
                                                {
                                                    nestedSubgroups.filter((subgroup) =>
                                                        selectedTeacherSubgroups.includes(subgroup.id),
                                                    ).length
                                                }{" "}
                                                выбрано
                                            </span>
                                        )}
                                    </button>
                                </div>
                                <div
                                    id={`quizlet-group-subgroups-${group.id}`}
                                    className={`quizlet-setup-topics-collapse ${expandedTeacherGroups.includes(group.id) ? "is-expanded" : ""}`}
                                >
                                    <div className="quizlet-setup-topics-collapse-inner">
                                        <div className="d-flex flex-wrap gap-2 quizlet-setup-topic-list">
                                            {nestedSubgroups.map((subgroup) => (
                                                <label
                                                    key={subgroup.id}
                                                    className="form-check me-3 quizlet-topic-checkbox-label quizlet-setup-topic-chip"
                                                >
                                                    <input
                                                        className="form-check-input"
                                                        type="checkbox"
                                                        checked={selectedTeacherSubgroups.includes(subgroup.id)}
                                                        onChange={(e) => {
                                                            toggleSelection(
                                                                selectedTeacherSubgroups,
                                                                setSelectedTeacherSubgroups,
                                                                subgroup.id,
                                                            );
                                                            e.target.blur();
                                                        }}
                                                    />
                                                    <span className="form-check-label">
                                                        {subgroup.title}
                                                        <span className="quizlet-dictionary-word-count">
                                                            {" "}
                                                            ({wordsCountBySubgroup.get(subgroup.id) ?? 0})
                                                        </span>
                                                    </span>
                                                </label>
                                            ))}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>

                    <div className="d-flex justify-content-end align-items-center flex-wrap gap-2">
                        {showDictionariesError && <span className="text-danger small">выбери словари!</span>}
                        {showQuizTypeError && <span className="text-danger small">выбери упражнение!</span>}
                        <span
                            className={`quizlet-selected-words-counter ${
                                selectedWordsCount > RECOMMENDED_WORDS_PER_SESSION
                                    ? "quizlet-selected-words-counter-overlimit"
                                    : ""
                            }`}
                        >
                            {selectedWordsCount} / {RECOMMENDED_WORDS_PER_SESSION}
                        </span>
                        <button type="button" className="btn btn-primary quizlet-start-training-btn" onClick={start}>
                            Начать тренировку
                        </button>
                    </div>
                </>
            )}
        </div>
    );
};

export default QuizletQuizStart;

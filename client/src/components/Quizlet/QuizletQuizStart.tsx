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
import DictionaryTopicsCard from "./shared/DictionaryTopicsCard";
import DrawingModeSelect from "./shared/DrawingModeSelect";
import FlashcardSettings from "./shared/FlashcardSettings";
import PairModeSelect from "./shared/PairModeSelect";
import QuizletModeSelect from "./shared/QuizletModeSelect";
import WritingModeSelect from "./shared/WritingModeSelect";
import { isWritingWordEligible } from "./writingModel";

import "./QuizletShared.css";
import "./QuizletSetup.css";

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

    const selectedDictionariesCount = selectedTeacherSubgroups.length + selectedPersonalSubgroups.length;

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
        <div className="quizlet-main-container quizlet-setup topic-picker-compact">
            <section className="topic-picker-topics-panel" aria-labelledby="quizlet-setup-exercise-heading">
                <h2 id="quizlet-setup-exercise-heading" className="topic-picker-topics-heading">
                    Выбери упражнение
                </h2>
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
            </section>
            {quizType === "pair" && (
                <div>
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
                <div>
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
                <div>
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
                <div>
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
                <div className="form-check quizlet-setup-check">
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
                    {personalLesson !== null && (
                        <section
                            className="topic-picker-topics-panel topic-picker-theme-green"
                            aria-labelledby="quizlet-setup-personal-heading"
                        >
                            <h2 id="quizlet-setup-personal-heading" className="topic-picker-topics-heading">
                                Мой словарь
                            </h2>
                            <DictionaryTopicsCard
                                title="Все темы"
                                topics={personalSubgroups}
                                selectedIds={selectedPersonalSubgroups}
                                wordCounts={personalWordsCountBySubgroup}
                                onToggleAll={togglePersonalGroup}
                                onToggleTopic={(id) =>
                                    toggleSelection(selectedPersonalSubgroups, setSelectedPersonalSubgroups, id)
                                }
                            />
                        </section>
                    )}
                    <section
                        className="topic-picker-topics-panel topic-picker-theme-green"
                        aria-labelledby="quizlet-setup-dictionaries-heading"
                    >
                        <h2 id="quizlet-setup-dictionaries-heading" className="topic-picker-topics-heading">
                            Словари учителя
                        </h2>
                        <div className="topic-picker-topic-list">
                            {subgroupsByGroup.map(({ group, subgroups: nestedSubgroups }) => (
                                <DictionaryTopicsCard
                                    key={group.id}
                                    title={group.title}
                                    topics={nestedSubgroups}
                                    selectedIds={selectedTeacherSubgroups}
                                    wordCounts={wordsCountBySubgroup}
                                    onToggleAll={() => toggleGroup(group.id)}
                                    onToggleTopic={(id) =>
                                        toggleSelection(selectedTeacherSubgroups, setSelectedTeacherSubgroups, id)
                                    }
                                />
                            ))}
                        </div>
                    </section>

                    <div className="quizlet-setup-footer">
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

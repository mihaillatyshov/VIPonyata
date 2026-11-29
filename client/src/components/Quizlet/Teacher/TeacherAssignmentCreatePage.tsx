import { Dispatch, useMemo, useReducer, useState } from "react";

import {
    createQuizletAssignment,
    quizletKeys,
    quizletQueries,
    TQuizletCatalog,
    TQuizletPersonalDictionary,
    TQuizletStudentOption,
} from "api/quizlet";
import { getApiErrorMessage } from "libs/ServerAPI";

import { useMutation, useQueries, useQuery, useQueryClient, UseQueryResult } from "@tanstack/react-query";

import { isDrawingWordEligible } from "../drawingModel";
import { isPairWordEligible } from "../pairModel";
import DrawingModeSelect from "../shared/DrawingModeSelect";
import FlashcardSettings from "../shared/FlashcardSettings";
import PairModeSelect from "../shared/PairModeSelect";
import QuizletModeSelect from "../shared/QuizletModeSelect";
import WritingModeSelect from "../shared/WritingModeSelect";

import "../shared/TopicPicker.css";

import { isWritingWordEligible } from "../writingModel";
import { AssignmentFormAction, assignmentFormReducer, initialAssignmentFormState } from "./assignmentFormReducer";
import { countWordsBySubgroup } from "./teacherQuizletUtils";

import "../QuizletSetup.css";

interface TopicChipProps {
    title: string;
    count: number;
    selected: boolean;
    onToggle: () => void;
}

const TopicChip = ({ title, count, selected, onToggle }: TopicChipProps) => (
    <button
        type="button"
        className={`topic-picker-topic-chip${selected ? " is-selected" : ""}`}
        aria-pressed={selected}
        onClick={onToggle}
    >
        <span>{title}</span>
        <span className="topic-picker-topic-count">
            (<i className="bi bi-stack" aria-hidden="true" /> {count})
        </span>
    </button>
);

interface CatalogDictionaryPickerProps {
    catalog: TQuizletCatalog;
    selectedSubgroupIds: number[];
    dispatch: Dispatch<AssignmentFormAction>;
}

const CatalogDictionaryPicker = ({ catalog, selectedSubgroupIds, dispatch }: CatalogDictionaryPickerProps) => {
    const wordsCountBySubgroup = useMemo(() => countWordsBySubgroup(catalog), [catalog]);
    const subgroupsByGroup = useMemo(
        () =>
            catalog.groups.map((group) => ({
                group,
                subgroups: catalog.subgroups.filter((subgroup) => subgroup.group_id === group.id),
            })),
        [catalog],
    );

    return (
        <section
            className="topic-picker-topics-panel topic-picker-theme-green"
            aria-labelledby="assignment-dictionaries-heading"
        >
            <h2 id="assignment-dictionaries-heading" className="topic-picker-topics-heading">
                Словари
            </h2>
            <div className="topic-picker-topic-list">
                {subgroupsByGroup.map(({ group, subgroups }) => {
                    const selectedCount = subgroups.filter((subgroup) =>
                        selectedSubgroupIds.includes(subgroup.id),
                    ).length;
                    const allSelected = subgroups.length > 0 && selectedCount === subgroups.length;
                    return (
                        <div key={group.id} className="topic-picker-dictionary">
                            <button
                                type="button"
                                className="topic-picker-dictionary-title"
                                aria-label={`Выбрать все словари: ${group.title}`}
                                aria-pressed={allSelected ? true : selectedCount > 0 ? "mixed" : false}
                                disabled={subgroups.length === 0}
                                onClick={() =>
                                    dispatch({
                                        type: "toggleGroupSubgroups",
                                        subgroupIds: subgroups.map((subgroup) => subgroup.id),
                                    })
                                }
                            >
                                <i className="bi bi-folder2" aria-hidden="true" />
                                <span>{group.title}</span>
                            </button>
                            {subgroups.length === 0 ? (
                                <div className="topic-picker-topics-empty">В уроке пока нет словарей</div>
                            ) : (
                                <div className="topic-picker-topic-chips">
                                    {subgroups.map((subgroup) => (
                                        <TopicChip
                                            key={subgroup.id}
                                            title={subgroup.title}
                                            count={wordsCountBySubgroup.get(subgroup.id) ?? 0}
                                            selected={selectedSubgroupIds.includes(subgroup.id)}
                                            onToggle={() =>
                                                dispatch({ type: "toggleSubgroup", subgroupId: subgroup.id })
                                            }
                                        />
                                    ))}
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
        </section>
    );
};

interface StudentPersonalDictionaryPickerProps {
    student: TQuizletStudentOption;
    query: UseQueryResult<TQuizletPersonalDictionary>;
    selectedSubgroupIds: number[];
    dispatch: Dispatch<AssignmentFormAction>;
}

const StudentPersonalDictionaryPicker = ({
    student,
    query,
    selectedSubgroupIds,
    dispatch,
}: StudentPersonalDictionaryPickerProps) => {
    const subgroups = query.data?.subgroups ?? [];

    return (
        <div className="topic-picker-dictionary">
            <div className="topic-picker-dictionary-title">
                <i className="bi bi-folder2" aria-hidden="true" />
                <span>
                    {student.nickname} ({student.name})
                </span>
            </div>
            {query.isPending && <div className="text-muted small">Загружаю личные словари ученика...</div>}
            {query.isError && <div className="text-danger small">Не удалось загрузить личные словари ученика</div>}
            {query.isSuccess && subgroups.length === 0 && (
                <div className="topic-picker-topics-empty">У ученика пока нет личных словарей</div>
            )}
            {query.isSuccess && subgroups.length > 0 && (
                <div className="topic-picker-topic-chips">
                    {subgroups.map((subgroup) => (
                        <TopicChip
                            key={subgroup.id}
                            title={subgroup.title}
                            count={query.data.words.filter((word) => word.subgroup_id === subgroup.id).length}
                            selected={selectedSubgroupIds.includes(subgroup.id)}
                            onToggle={() =>
                                dispatch({
                                    type: "togglePersonalSubgroup",
                                    studentId: student.id,
                                    subgroupId: subgroup.id,
                                })
                            }
                        />
                    ))}
                </div>
            )}
        </div>
    );
};

const TeacherAssignmentCreatePage = ({ catalog }: { catalog: TQuizletCatalog }) => {
    const queryClient = useQueryClient();
    const [form, dispatch] = useReducer(assignmentFormReducer, initialAssignmentFormState);
    const [error, setError] = useState<string | null>(null);
    const isPair = form.quizType === "pair";
    const isDrawing = form.quizType === "drawing";
    const isWriting = form.quizType === "writing";

    const optionsQuery = useQuery(quizletQueries.assignmentOptions());
    const students = optionsQuery.data?.students ?? [];
    const selectedStudents = students.filter((student) => form.studentIds.includes(student.id));

    // Личные словари выбранных учеников (кешируются по ученику).
    const personalQueries = useQueries({
        queries: form.studentIds.map((studentId) => quizletQueries.studentDictionary(studentId)),
    });
    const personalQueryByStudent = new Map(
        form.studentIds.map((studentId, index) => [studentId, personalQueries[index]]),
    );

    const selectedWordsCount = (() => {
        const selectedWordIds = new Set(
            catalog.subgroup_words
                .filter((item) => form.subgroupIds.includes(item.subgroup_id))
                .map((item) => item.word_id),
        );

        let personalWordsCount = 0;
        form.studentIds.forEach((studentId, index) => {
            const dictionary = personalQueries[index]?.data;
            const selectedIds = form.personalSubgroupIdsByStudent[studentId] ?? [];
            if (dictionary === undefined || selectedIds.length === 0) {
                return;
            }
            personalWordsCount += dictionary.words.filter(
                (word) =>
                    selectedIds.includes(word.subgroup_id ?? -1) &&
                    (!isWriting || isWritingWordEligible(word, form.writingMode)) &&
                    (!isDrawing || isDrawingWordEligible(word, form.drawingMode)) &&
                    (!isPair || isPairWordEligible(word, form.pairMode)),
            ).length;
        });

        return (
            catalog.words.filter(
                (word) =>
                    selectedWordIds.has(word.id) &&
                    (!isWriting || isWritingWordEligible(word, form.writingMode)) &&
                    (!isDrawing || isDrawingWordEligible(word, form.drawingMode)) &&
                    (!isPair || isPairWordEligible(word, form.pairMode)),
            ).length + personalWordsCount
        );
    })();

    const createMutation = useMutation({
        mutationFn: createQuizletAssignment,
        onSuccess: () => {
            dispatch({ type: "resetAfterCreate" });
            return queryClient.invalidateQueries({ queryKey: quizletKeys.assignments() });
        },
        onError: (mutationError) => setError(getApiErrorMessage(mutationError, "Не удалось назначить задание")),
    });

    const handleCreate = () => {
        setError(null);

        const personalTargets = form.studentIds
            .map((studentId) => ({
                student_id: studentId,
                subgroup_ids: form.personalSubgroupIdsByStudent[studentId] ?? [],
            }))
            .filter((item) => item.subgroup_ids.length > 0);

        if (form.title.trim().length === 0) {
            setError("Укажите название задания");
            return;
        }

        if (form.subgroupIds.length === 0 && personalTargets.length === 0) {
            setError("Выберите хотя бы один словарь");
            return;
        }

        if (form.studentIds.length === 0) {
            setError("Выберите хотя бы одного ученика");
            return;
        }

        createMutation.mutate({
            title: form.title.trim(),
            quiz_type: form.quizType,
            writing_mode: isWriting ? form.writingMode : undefined,
            drawing_mode: form.drawingMode,
            pair_mode: isPair ? form.pairMode : undefined,
            subgroup_ids: form.subgroupIds,
            personal_targets: personalTargets,
            show_hints:
                (form.quizType === "flashcards" || (isPair && form.pairMode === "kanji_translation")) && form.showHints,
            translation_direction: isWriting || isDrawing ? "ru_to_jp" : form.direction,
            student_ids: form.studentIds,
            instruction: isWriting ? form.instruction.trim() || "переведи" : undefined,
        });
    };

    return (
        <div className="quizlet-main-container quizlet-setup quizlet-assignment-setup topic-picker-compact">
            <div>
                <input
                    className="form-control"
                    value={form.title}
                    onChange={(event) => dispatch({ type: "setTitle", title: event.target.value })}
                    placeholder="Например: Повторение слов N4"
                />
            </div>

            <QuizletModeSelect
                value={form.quizType}
                onChange={(quizType) => dispatch({ type: "setQuizType", quizType })}
            />

            {isPair ? (
                <>
                    <PairModeSelect
                        value={form.pairMode}
                        onChange={(pairMode) => dispatch({ type: "setPairMode", pairMode })}
                    />
                    {form.pairMode === "kanji_translation" && (
                        <label className="form-check d-inline-flex align-items-center gap-2 mb-0">
                            <input
                                className="form-check-input mt-0"
                                type="checkbox"
                                checked={form.showHints}
                                onChange={(event) =>
                                    dispatch({ type: "setShowHints", showHints: event.target.checked })
                                }
                            />
                            <span className="form-check-label">Показывать чтения</span>
                        </label>
                    )}
                </>
            ) : isDrawing ? (
                <DrawingModeSelect
                    value={form.drawingMode}
                    onChange={(drawingMode) => dispatch({ type: "setDrawingMode", drawingMode })}
                />
            ) : isWriting ? (
                <>
                    <WritingModeSelect
                        value={form.writingMode}
                        onChange={(writingMode) => dispatch({ type: "setWritingMode", writingMode })}
                    />
                    <div>
                        <label className="form-label" htmlFor="writing-assignment-instruction">
                            Инструкция учителя
                        </label>
                        <textarea
                            id="writing-assignment-instruction"
                            className="form-control"
                            value={form.instruction}
                            onChange={(event) => dispatch({ type: "setInstruction", instruction: event.target.value })}
                            rows={2}
                            maxLength={1000}
                        />
                        <div className="form-text">Ученик увидит этот текст над заданием.</div>
                    </div>
                    <div className="small text-muted">
                        Дано перевод или иероглиф в зависимости от выбранного варианта. Ответ пиши хираганой или
                        катаканой. Сверяется с полем «чтение» слова.
                    </div>
                </>
            ) : (
                <FlashcardSettings
                    direction={form.direction}
                    onDirectionChange={(direction) => dispatch({ type: "setDirection", direction })}
                    showHints={form.showHints}
                    onShowHintsChange={(showHints) => dispatch({ type: "setShowHints", showHints })}
                />
            )}

            <CatalogDictionaryPicker catalog={catalog} selectedSubgroupIds={form.subgroupIds} dispatch={dispatch} />

            <section className="topic-picker-topics-panel" aria-labelledby="assignment-students-heading">
                <h2 id="assignment-students-heading" className="topic-picker-topics-heading">
                    Ученики
                </h2>
                {optionsQuery.isError && <div className="text-danger small">Не удалось загрузить список учеников</div>}
                <div className="d-flex flex-wrap gap-2">
                    {students.map((student) => (
                        <label key={student.id} className="quizlet-assignment-student">
                            <input
                                className="form-check-input"
                                type="checkbox"
                                checked={form.studentIds.includes(student.id)}
                                onChange={() => dispatch({ type: "toggleStudent", studentId: student.id })}
                            />
                            <span className="form-check-label">
                                {student.nickname} ({student.name})
                            </span>
                        </label>
                    ))}
                </div>
            </section>

            {selectedStudents.length > 0 && (
                <section
                    className="topic-picker-topics-panel topic-picker-theme-green"
                    aria-labelledby="assignment-personal-dictionaries-heading"
                >
                    <h2 id="assignment-personal-dictionaries-heading" className="topic-picker-topics-heading">
                        Личные словари выбранных учеников
                    </h2>
                    <div className="topic-picker-topic-list">
                        {selectedStudents.map((student) => {
                            const query = personalQueryByStudent.get(student.id);
                            return query === undefined ? null : (
                                <StudentPersonalDictionaryPicker
                                    key={student.id}
                                    student={student}
                                    query={query}
                                    selectedSubgroupIds={form.personalSubgroupIdsByStudent[student.id] ?? []}
                                    dispatch={dispatch}
                                />
                            );
                        })}
                    </div>
                </section>
            )}

            {error && <div className="text-danger small">{error}</div>}

            <div className="quizlet-setup-footer">
                <button className="btn btn-primary" onClick={handleCreate} disabled={createMutation.isPending}>
                    {createMutation.isPending ? "Сохранение..." : "Сохранить и назначить"}
                </button>
                <span className="text-muted small">
                    Слов выбрано: <span className="fw-semibold">{selectedWordsCount}</span>
                </span>
            </div>
        </div>
    );
};

export default TeacherAssignmentCreatePage;

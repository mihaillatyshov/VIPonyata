import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";

import { activityQueries } from "api/activities";
import { coursesKeys } from "api/courses";
import { notificationsKeys } from "api/notifications";
import { StudentAssessmentCheckBlockModal } from "components/Activities/Assessment/StudentAssessmentCheckBlockModal";
import PageTitle from "components/Common/PageTitle";
import InputError from "components/Form/InputError";
import { PyErrorDict } from "libs/PyError";
import { AjaxPost, getApiErrorMessage } from "libs/ServerAPI";
import { useRedirectOnApiError } from "libs/useRedirectOnApiError";
import { useStudyActivity } from "libs/useStudyActivity";
import {
    studentAssessmentTaskRusNameAliases,
    TAssessmentItemBase,
    TAssessmentTaskName,
} from "models/Activity/Items/TAssessmentItems";

import { useQuery, useQueryClient } from "@tanstack/react-query";

import StudentActivityDeadline from "../StudentActivityDeadline";
import { createAssessmentBlocks } from "./createAssessmentBlocks";
import { StudentAssessmentTask } from "./StudentAssessmentTask";
import { SetAssessmentTaskData, StudentAssessmentTaskContext } from "./StudentAssessmentTaskContext";
import { isDictationAnswerInProgress } from "./validation/isDictationAnswerInProgress";
import { validateStudentAssessmentTasksFilled } from "./validation/validateStudentAssessmentTasksFilled";

// TODO: Need to refactor this file and components in it

const fixBlockId = (blockIdRaw: string | null, blocksCount?: number): number => {
    if (blockIdRaw === null || blockIdRaw === undefined) return 0;

    const blockId = parseInt(blockIdRaw);

    if (isNaN(blockId)) {
        return 0;
    }

    if (blocksCount !== undefined && blockId >= blocksCount) {
        return blocksCount - 1;
    }
    return blockId;
};

type TBlockIconStatus = "default" | "valid" | "invalid" | "selected";

const getIconStatus = (
    blockId: number,
    currentBlockId: number,
    isNeedDrawValidation: boolean,
    isBlockHasError: boolean,
): TBlockIconStatus => {
    if (blockId === currentBlockId) return "selected";

    if (isNeedDrawValidation) {
        return isBlockHasError ? "invalid" : "valid";
    }

    return "default";
};

interface BlockIconProps {
    blockId: number;
    onClick: () => void;
    status: TBlockIconStatus;
    showUnfinishedMark: boolean;
}

const BlockIcon = ({ blockId, onClick, status, showUnfinishedMark }: BlockIconProps) => {
    const getClassByStatus = () => {
        switch (status) {
            case "valid":
                return "btn-success";
            case "invalid":
                return "btn-danger";
            case "selected":
                return "btn-primary";
            case "default":
            default:
                return "student-assessment-block-icon-default";
        }
    };
    return (
        <button
            type="button"
            className={`btn border rounded d-flex justify-content-center align-items-center position-relative ${getClassByStatus()}`}
            style={{ width: 28, height: 36 }}
            onClick={(event) => {
                onClick();
                event.currentTarget.blur();
            }}
        >
            {blockId + 1}
            {showUnfinishedMark && (
                <span
                    className="student-assessment-block-icon__unfinished-mark"
                    aria-label="Есть незаполненные задания"
                >
                    !
                </span>
            )}
        </button>
    );
};

interface TBlockHasErrors {
    isModalOpen: boolean;
    isCheckLoading: boolean;
    continueCallback?: () => void;
}

const StudentAssessmentPage = () => {
    const { assessmentId: assessmentIdStr } = useParams();
    const [searchParams, setSearchParams] = useSearchParams({ itemId: "0" });
    const assessmentId = parseInt(assessmentIdStr || "");
    const queryClient = useQueryClient();
    const assessmentQueryOptions = activityQueries.studentAssessment(assessmentIdStr ?? "");
    const assessmentQuery = useQuery({ ...assessmentQueryOptions, enabled: !isNaN(assessmentId) });
    const info = assessmentQuery.data?.assessment;
    const studyActivity = useStudyActivity("assessment", info?.try?.id);
    const items = assessmentQuery.data?.items;
    const navigate = useNavigate();
    const [isNeedDrawFullValidation, setIsNeedDrawFullValidation] = useState(false);
    const [errors, setErrors] = useState<PyErrorDict>({ errors: {}, message: "" });
    const [serverErrorBlockIds, setServerErrorBlockIds] = useState<number[]>([]);
    const [changedBlocks, setChangedBlocks] = useState<number[]>([]);
    const [blockHasErrors, setBlockHasErrors] = useState<TBlockHasErrors>({
        isModalOpen: false,
        isCheckLoading: false,
    });

    const blocks = useMemo(() => createAssessmentBlocks(items), [items]);
    const blockIdCurrent = fixBlockId(searchParams.get("blockId"), items !== undefined ? blocks.length : undefined);

    useRedirectOnApiError<{ lesson_id?: number }>(assessmentQuery.error, (status, json) => {
        if (status === 404) return "/";
        if (status === 403) return `/lessons/${json.lesson_id}`;
        return null;
    });

    // Ответы ученика хранятся в кеше запроса (см. `activityQueries.studentAssessment`).
    const setAssessmentTaskData = useCallback<SetAssessmentTaskData>(
        ({ id, data }) => {
            queryClient.setQueryData(activityQueries.studentAssessment(assessmentIdStr ?? "").queryKey, (old) =>
                old === undefined
                    ? old
                    : { ...old, items: old.items.map((item, itemId) => (itemId === id ? data : item)) },
            );
        },
        [assessmentIdStr, queryClient],
    );

    const saveCurrentState = useCallback(() => {
        return AjaxPost({
            url: `/api/assessment/${assessmentId}/newdonetasks`,
            body: { done_tasks: items },
        });
    }, [assessmentId, items]);

    useEffect(() => {
        if (items === undefined) {
            return;
        }

        const timer = setTimeout(saveCurrentState, 2000);
        return () => clearTimeout(timer);
    }, [items, saveCurrentState]);

    useEffect(() => {
        // Keep inline validation messages in sync with current answers.
        if (items === undefined) {
            return;
        }

        if (!isNeedDrawFullValidation && !changedBlocks.includes(blockIdCurrent)) {
            return;
        }

        const validationFieldsFilledResult = validateStudentAssessmentTasksFilled(items);
        if (validationFieldsFilledResult !== undefined) {
            setErrors(validationFieldsFilledResult);
        } else {
            setErrors({ errors: {}, message: "" });
        }
    }, [items, blockIdCurrent, changedBlocks, isNeedDrawFullValidation]);

    // const backToLessonHandle = () => {
    //     navigate(`/lessons/${info.lesson_id}`, { replace: true });
    // };

    const endAssessment = async () => {
        setIsNeedDrawFullValidation(true);
        const validationFieldsFilledResult = validateStudentAssessmentTasksFilled(items);
        if (validationFieldsFilledResult !== undefined) {
            setErrors(validationFieldsFilledResult);
            return;
        }
        setErrors({ errors: {}, message: "" });
        try {
            await studyActivity.flush();
            await AjaxPost({
                url: `/api/assessment/${assessmentId}/endtry`,
                body: { done_tasks: items },
            });
            void queryClient.invalidateQueries({ queryKey: notificationsKeys.studentHub() });
            void queryClient.invalidateQueries({ queryKey: coursesKeys.all });
            navigate(`/assessment/try/${info?.try.id}`, { replace: true });
        } catch (error) {
            setErrors({
                errors: {},
                message: getApiErrorMessage(error, "Не удалось завершить тест. Попробуйте ещё раз."),
            });
        }
    };

    const addBlockToChanged = (blockId: number) => {
        setTimeout(() => window.scrollTo(0, 0), 0);
        if (!changedBlocks.includes(blockId)) {
            setChangedBlocks((prev) => [...prev, blockId]);
        }

        const validationFieldsFilledResult = validateStudentAssessmentTasksFilled(items);
        if (validationFieldsFilledResult !== undefined) {
            setErrors(validationFieldsFilledResult);
        } else {
            setErrors({ errors: {}, message: "" });
        }
    };

    const setBlockId = (newBlockId: number) => {
        addBlockToChanged(blockIdCurrent);
        searchParams.set("blockId", newBlockId.toString());
        setSearchParams(searchParams);
    };

    const checkBlockErrors = (cb: () => void) => {
        setBlockHasErrors(() => ({
            isCheckLoading: true,
            isModalOpen: false,
            continueCallback: cb,
        }));
        AjaxPost<{ isOk: boolean }>({
            url: `/api/assessment/${assessmentId}/checkblock`,
            body: { done_tasks: items, blockId: blockIdCurrent },
        })
            .then((data) => {
                // let blockHasErrors = false;
                // for (let i = 0; i < blocks[blockIdCurrent].length; i++) {
                //     if (!!errors.errors[`${blocks[blockIdCurrent][i].itemId}`]) {
                //         blockHasErrors = true;
                //         break;
                //     }
                // }
                // const hasError = !data.isOk; // || blockHasErrors // This commented validation cause error (only here)
                const hasError = false;
                if (!data.isOk && !serverErrorBlockIds.includes(blockIdCurrent)) {
                    setServerErrorBlockIds((prev) => [...prev, blockIdCurrent]);
                } else if (data.isOk && serverErrorBlockIds.includes(blockIdCurrent)) {
                    setServerErrorBlockIds((prev) => prev.filter((id) => id !== blockIdCurrent));
                }
                setBlockHasErrors(() => ({
                    isCheckLoading: false,
                    isModalOpen: hasError,
                    continueCallback: cb,
                }));
                if (!hasError) {
                    cb();
                }
            })
            .catch(() => {
                cb();
            });
    };

    const handleEndAssessment = () => {
        addBlockToChanged(blockIdCurrent);
        checkBlockErrors(endAssessment);
    };

    const handleGoPrevBlock = () => {
        addBlockToChanged(blockIdCurrent);
        checkBlockErrors(() => setBlockId(blockIdCurrent - 1));
    };

    const handleGoNextBlock = () => {
        addBlockToChanged(blockIdCurrent);
        checkBlockErrors(() => setBlockId(blockIdCurrent + 1));
    };

    const handleGoToBlock = (newBlockId: number) => {
        addBlockToChanged(blockIdCurrent);
        checkBlockErrors(() => setBlockId(newBlockId));
    };

    if (isNaN(assessmentId)) {
        navigate("/", { replace: true });
        return null;
    }

    if (blockIdCurrent !== parseInt(searchParams.get("blockId") || "")) {
        searchParams.set("blockId", blockIdCurrent.toString());
        setSearchParams(searchParams);

        return <div> Loading... </div>;
    }

    if (info === undefined || info.try === undefined || info.try === null || items === undefined) {
        return <div> Loading... </div>;
    }

    const toDrawItems = blocks[blockIdCurrent];

    const getItemBlock = (itemId: number) => {
        for (let i = 0; i < blocks.length; i++) {
            for (let j = 0; j < blocks[i].length; j++) {
                if (blocks[i][j].itemId === itemId) {
                    return i;
                }
            }
        }
        return -1;
    };

    const isBlockHasError = (blockId: number) => {
        for (let i = 0; i < blocks[blockId].length; i++) {
            if (errors.errors[`${blocks[blockId][i].itemId}`]) {
                return true;
            }
        }
        return false;
    };

    const isDrawableItem = (task: TAssessmentItemBase) => {
        return task.name !== TAssessmentTaskName.BLOCK_BEGIN && task.name !== TAssessmentTaskName.BLOCK_END;
    };

    const shouldDrawTaskValidation = (itemId: number) => {
        return (
            (isNeedDrawFullValidation || changedBlocks.includes(getItemBlock(itemId))) &&
            errors.errors[`${itemId}`] !== undefined
        );
    };

    return (
        <StudentAssessmentTaskContext value={setAssessmentTaskData}>
            <div className="container pb-5" style={{ maxWidth: "800px" }} {...studyActivity.interactionProps}>
                <StudentAssessmentCheckBlockModal
                    isShow={blockHasErrors.isModalOpen}
                    close={() => setBlockHasErrors({ isModalOpen: false, isCheckLoading: false })}
                    onContinueWithoutFixing={() => {
                        if (blockHasErrors.continueCallback !== undefined) {
                            blockHasErrors.continueCallback();
                        }
                        setBlockHasErrors({ isModalOpen: false, isCheckLoading: false });
                    }}
                />
                <PageTitle title="タスク" urlBack={`/lessons/${info.lesson_id}`} />
                <div className="student-assessment-page mt-3">
                    <div className="student-assessment-header-row mt-2">
                        <div className="d-flex gap-2 flex-wrap student-assessment-block-icons">
                            {blocks.map((_, index) => (
                                <BlockIcon
                                    key={index}
                                    blockId={index}
                                    showUnfinishedMark={isNeedDrawFullValidation && isBlockHasError(index)}
                                    status={getIconStatus(
                                        index,
                                        blockIdCurrent,
                                        isNeedDrawFullValidation || changedBlocks.includes(index),
                                        isBlockHasError(index) || serverErrorBlockIds.includes(index),
                                    )}
                                    onClick={() => {
                                        handleGoToBlock(index);
                                    }}
                                />
                            ))}
                        </div>
                        <div className="student-assessment-deadline">
                            <StudentActivityDeadline activityInfo={info} />
                        </div>
                    </div>
                    <hr className="student-assessment-divider" />
                    <div className="student-assessment-tasks">
                        {toDrawItems.map(({ item, itemId }) => {
                            if (!isDrawableItem(item)) {
                                return null;
                            }

                            const hasTaskValidationError =
                                shouldDrawTaskValidation(itemId) && !isDictationAnswerInProgress(item);

                            return (
                                <React.Fragment key={itemId}>
                                    <div
                                        className={`student-assessment-task__wrapper ${
                                            hasTaskValidationError ? "student-assessment-task__wrapper--unanswered" : ""
                                        }`}
                                    >
                                        {hasTaskValidationError && (
                                            <i
                                                className="bi bi-exclamation-circle-fill student-assessment-task__warning"
                                                aria-label="Ответ не выбран"
                                            />
                                        )}
                                        {item.name !== TAssessmentTaskName.IMG && (
                                            <div className="student-assessment-task-title">
                                                {studentAssessmentTaskRusNameAliases[item.name]}
                                            </div>
                                        )}
                                        <StudentAssessmentTask data={item} taskId={itemId} />
                                    </div>
                                </React.Fragment>
                            );
                        })}
                    </div>
                    <div className="mb-2 d-flex space-between w-100">
                        {blockIdCurrent !== 0 && (
                            <button
                                type="button"
                                className="btn btn-secondary mt-3 me-auto student-assessment-back-btn"
                                onClick={handleGoPrevBlock}
                            >
                                Назад
                            </button>
                        )}
                        {blockIdCurrent === blocks.length - 1 ? (
                            <div className="d-flex align-items-center gap-2 ms-auto mt-3">
                                {isNeedDrawFullValidation && errors.message !== "" && (
                                    <InputError
                                        className="mb-0 student-assessment-end-error"
                                        message={errors.message}
                                    />
                                )}
                                <button type="button" className="btn btn-success" onClick={handleEndAssessment}>
                                    Завершить
                                </button>
                            </div>
                        ) : (
                            <button
                                type="button"
                                className="btn btn-success mt-3 ms-auto"
                                onClick={(event) => {
                                    handleGoNextBlock();
                                    event.currentTarget.blur();
                                }}
                            >
                                Далее
                            </button>
                        )}
                    </div>
                </div>
            </div>
        </StudentAssessmentTaskContext>
    );
};

export default StudentAssessmentPage;

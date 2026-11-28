import React from "react";

import StudentAssessmentDictation from "components/Activities/Assessment/Types/StudentAssessmentDictation";
import {
    TAssessmentItemBase,
    TAssessmentTaskName,
    TGetAssessmentStudentTypeByName,
    TStudentAssessmentAnyItem,
} from "models/Activity/Items/TAssessmentItems";

import { withStudentAssessmentImageAttachment } from "./AssessmentTaskImageWrappers";
import StudentAssessmentAudio from "./Types/StudentAssessmentAudio";
import StudentAssessmentClassification from "./Types/StudentAssessmentClassification";
import StudentAssessmentCreateSentence from "./Types/StudentAssessmentCreateSentence";
import StudentAssessmentFillSpacesByHand from "./Types/StudentAssessmentFillSpacesByHand";
import StudentAssessmentFillSpacesExists from "./Types/StudentAssessmentFillSpacesExists";
import StudentAssessmentFindPair from "./Types/StudentAssessmentFindPair";
import StudentAssessmentImg from "./Types/StudentAssessmentImg";
import StudentAssessmentOpenQuestion from "./Types/StudentAssessmentOpenQuestion";
import StudentAssessmentSentenceOrder from "./Types/StudentAssessmentSentenceOrder";
import StudentAssessmentTestMulti from "./Types/StudentAssessmentTestMulti";
import StudentAssessmentTestSingle from "./Types/StudentAssessmentTestSingle";
import StudentAssessmentText from "./Types/StudentAssessmentText";
import { StudentAssessmentTypeProps } from "./Types/StudentAssessmentTypeProps";

type TAliasProp<T extends TAssessmentItemBase> = (props: StudentAssessmentTypeProps<T>) => React.JSX.Element;

type TAliases = {
    [key in TAssessmentTaskName]: TAliasProp<TGetAssessmentStudentTypeByName[key]>;
};

const aliases: TAliases = {
    text: StudentAssessmentText,
    test_single: withStudentAssessmentImageAttachment(StudentAssessmentTestSingle),
    test_multi: withStudentAssessmentImageAttachment(StudentAssessmentTestMulti),
    find_pair: withStudentAssessmentImageAttachment(StudentAssessmentFindPair),
    create_sentence: StudentAssessmentCreateSentence,
    fill_spaces_exists: withStudentAssessmentImageAttachment(StudentAssessmentFillSpacesExists),
    fill_spaces_by_hand: withStudentAssessmentImageAttachment(StudentAssessmentFillSpacesByHand),
    classification: withStudentAssessmentImageAttachment(StudentAssessmentClassification),
    sentence_order: StudentAssessmentSentenceOrder,
    open_question: withStudentAssessmentImageAttachment(StudentAssessmentOpenQuestion),
    img: StudentAssessmentImg,
    audio: withStudentAssessmentImageAttachment(StudentAssessmentAudio),
    dictation: StudentAssessmentDictation,
    block_begin: () => <></>,
    block_end: () => <></>,
};

export const StudentAssessmentTask = <T extends TStudentAssessmentAnyItem>({
    data,
    taskId,
}: StudentAssessmentTypeProps<T>) => {
    const component = aliases[data.name] as TAliasProp<T>;
    // Some task components mutate their props while assembling an answer.
    return React.createElement(component, { data: structuredClone(data), taskId });
};

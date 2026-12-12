import { TAssessmentTry } from "./Activity/Try/TAssessmentTry";
import { TLexisTry } from "./Activity/Try/TLexisTry";
import { TCourse } from "./TCourse";
import { TLesson } from "./TLesson";
import { TQuizletDrawingMode, TQuizletPairMode, TQuizletQuizType, TQuizletWritingMode } from "./TQuizlet";
import { TUserData } from "./TUser";

type TNotificationAssessmentType = Pick<TAssessmentTry, "id" | "base_id" | "start_datetime" | "end_datetime"> & {
    mistakes_count: number | null;
    correct_answers?: number | null;
    elapsed_seconds?: number | null;
};

type TNotificationLexisType = Pick<TLexisTry, "id" | "start_datetime" | "end_datetime">;

type TNotificationQuizletType = TNotificationAssessmentType & {
    dictionaries?: { id: number; title: string; student_id: number | null }[];
    session_id?: number;
    correct_answers: number;
    skipped_words: number;
    elapsed_seconds: number;
    // Необязательны: старый сервер их не присылает.
    total_words?: number;
    quiz_type?: TQuizletQuizType;
    pair_mode?: TQuizletPairMode | null;
    writing_mode?: TQuizletWritingMode | null;
    drawing_mode?: TQuizletDrawingMode | null;
    translation_direction?: "jp_to_ru" | "ru_to_jp";
};

export interface TNotificationBase {
    id: number;
    creation_datetime: string;
    message?: string;
    viewed: boolean;
    deleted: boolean;
}

type TTeacherNotificationActivity = {
    activity_try_id: number;
    lesson: TLesson;
    user: TUserData;
} & (
    | {
          type: "drilling_try" | "hieroglyph_try";
          activity_try: TNotificationLexisType;
      }
    | {
          type: "assessment_try" | "final_boss_try";
          activity_try: TNotificationAssessmentType;
      }
    | {
          type: "quizlet_assignment_result";
          activity_try: TNotificationQuizletType;
      }
    | {
          // Самостоятельная тренировка Quizlet или повтор уже выполненного задания.
          type: "quizlet_session";
          activity_try: TNotificationQuizletType & {
              is_assignment_retry: boolean;
          };
      }
    | {
          type: "homework_try";
          activity_try: TNotificationAssessmentType & {
              elapsed_seconds?: number | null;
          };
      }
);

interface TStudentNotificationShareLesson {
    type: "lesson";
    lesson: TLesson;
    lesson_id: number;
}

interface TStudentNotificationShareCourse {
    type: "course";
    course: TCourse;
    course_id: number;
}

interface TStudentNotificationQuizletAssignment {
    type: "quizlet_assignment";
    assignment_id: number;
    quizlet_assignment?: {
        id: number;
        title: string;
        quiz_type?: TQuizletQuizType;
        pair_mode?: TQuizletPairMode | null;
        writing_mode?: TQuizletWritingMode | null;
        drawing_mode?: TQuizletDrawingMode | null;
        translation_direction?: "jp_to_ru" | "ru_to_jp";
    };
}

interface TStudentNotificationHomeworkAssignment {
    type: "homework_assignment";
    assignment_id: number;
    homework_assignment?: {
        id: number;
        title: string;
    };
}

interface TStudentNotificationQuizletPersonalDictionaryUpdate {
    type: "quizlet_personal_dictionary_update";
    quizlet_dictionary_link: string;
    quizlet_dictionary_title: string;
}

interface TStudentNotificationQuizletPersonalDictionaryTopicCreated {
    type: "quizlet_personal_dictionary_topic_created";
    quizlet_dictionary_link: string;
    quizlet_dictionary_title: string;
}

interface TStudentNotificationQuizletPersonalDictionaryTopicUpdated {
    type: "quizlet_personal_dictionary_topic_updated";
    quizlet_dictionary_link: string;
    quizlet_dictionary_title: string;
}

interface TStudentNotificationQuizletPersonalDictionaryTopicDeleted {
    type: "quizlet_personal_dictionary_topic_deleted";
    quizlet_dictionary_link: string;
    quizlet_dictionary_title: string;
}

export type TStudentNotificationShareAny = TNotificationBase &
    (
        | TStudentNotificationShareLesson
        | TStudentNotificationShareCourse
        | TStudentNotificationQuizletAssignment
        | TStudentNotificationHomeworkAssignment
        | TStudentNotificationQuizletPersonalDictionaryUpdate
        | TStudentNotificationQuizletPersonalDictionaryTopicCreated
        | TStudentNotificationQuizletPersonalDictionaryTopicUpdated
        | TStudentNotificationQuizletPersonalDictionaryTopicDeleted
    );

type TStudentNotificationActivityBase = {
    activity_try_id: number;
    lesson: TLesson;
    type: "assessment_try" | "final_boss_try";
    activity_try: TNotificationAssessmentType;
};

export type TStudentNotificationActivity = TNotificationBase & TStudentNotificationActivityBase;

export type TTeacherNotificationWithActivity = TNotificationBase & TTeacherNotificationActivity;
export type TTeacherNotification = (TNotificationBase & { type: null }) | TTeacherNotificationWithActivity;

export type TStudentNotificationCustom = TStudentNotificationShareAny | TStudentNotificationActivity;
export type TStudentNotification = (TNotificationBase & { type: null }) | TStudentNotificationCustom;

export type TAnyNotifications = TStudentNotification[] | TTeacherNotification[];

import type { TQuizletDrawingMode, TQuizletPairMode, TQuizletWritingMode } from "./TQuizlet";
import { TUserData } from "./TUser";

export type TTeacherHistoryStatus = "completed" | "started";
export type TTeacherHistoryTrainingKind = "quizlet" | "test" | "practice" | "dictionary";

export type TTeacherHistoryStudent = TUserData & {
    is_hidden?: boolean;
};

export interface TTeacherHistoryEvent {
    id: string;
    event_type: string;
    action_type: string;
    action_label: string;
    status: TTeacherHistoryStatus;
    created_at: string;
    started_at?: string | null;
    completed_at?: string | null;
    elapsed_seconds?: number | null;
    mistakes_count?: number | null;
    correct_answers?: number | null;
    skipped_words?: number | null;
    training_kind: TTeacherHistoryTrainingKind;
    target_name: string;
    target_url?: string | null;
    session_id?: number | null;
    student: TTeacherHistoryStudent;
    quiz_type?: string;
    pair_mode?: TQuizletPairMode | null;
    writing_mode?: TQuizletWritingMode | null;
    drawing_mode?: TQuizletDrawingMode | null;
    translation_direction?: "jp_to_ru" | "ru_to_jp" | string;
    total_words?: number | null;
    topic_titles?: string[];
    is_assignment?: boolean;
}

export type TTeacherHistoryStudentWithCount = TTeacherHistoryStudent & {
    actions_count: number;
};

export interface TTeacherHistoryStudentsResponse {
    students: TTeacherHistoryStudentWithCount[];
}

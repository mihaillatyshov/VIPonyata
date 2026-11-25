import { AjaxGet } from "libs/ServerAPI";
import { TAssessmentTaskName } from "models/Activity/Items/TAssessmentItems";

import { queryOptions } from "@tanstack/react-query";

export interface TAssessmentAssignment {
    id: number;
    lesson: { id: number; name: string; number: number };
    task_types: TAssessmentTaskName[];
    targets: Array<{
        student: { id: number; name: string; nickname: string };
        assigned_at: string | null;
        status: "pending" | "in_progress" | "completed";
        latest_try: null | {
            id: number;
            try_number: number;
            started_at: string;
            completed_at: string | null;
            is_checked: boolean;
            mistakes_count: number;
        };
    }>;
}

export const assessmentAssignmentsQuery = () =>
    queryOptions({
        queryKey: ["assessment", "assignments"],
        queryFn: ({ signal }) =>
            AjaxGet<{ assignments: TAssessmentAssignment[] }>({ url: "/api/assessment/assignments", signal }),
    });

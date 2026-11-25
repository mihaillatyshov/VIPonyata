export interface IActivityTry {
    id: number;
    try_number: number;
    start_datetime: string;
    end_datetime: string | null;
    elapsed_seconds?: number | null;
}

export interface IActivityDoneTry {
    id: number;
    try_number: number;
    start_datetime: string;
    end_datetime: string;
    elapsed_seconds?: number | null;
    mistakes_count: number;
    is_checked: boolean;
}

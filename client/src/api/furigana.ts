import { AjaxPost } from "libs/ServerAPI";

export const getFuriganaReading = (text: string, signal: AbortSignal) =>
    AjaxPost<{ reading: string | null }>({ url: "/api/furigana/reading", body: { text }, signal });

export type RecognitionRequest = { type: "load" } | { type: "recognize"; data: Float32Array; width: number };

export type RecognitionResponse =
    | { type: "ready" }
    | { type: "result"; text: string; milliseconds: number }
    | { type: "error"; message: string };

import type { PreparedImage } from "./recognition";

// DaKanji v2 accepts raw grayscale NCHW pixels. Resize and normalization
// are part of the published ONNX graph; retain the square drawing surface.
// ETL/DaKanji expects light ink on black, opposite to our visible canvas.
export function prepareJapaneseImage(rgba: Uint8ClampedArray, width: number, height: number): PreparedImage | null {
    const data = new Float32Array(width * height);
    const preview = new Uint8ClampedArray(width * height * 4);
    let hasInk = false;
    for (let i = 0; i < data.length; i++) {
        const alpha = rgba[i * 4 + 3] / 255;
        const gray = ((rgba[i * 4] + rgba[i * 4 + 1] + rgba[i * 4 + 2]) / 3) * alpha + 255 * (1 - alpha);
        data[i] = 255 - gray;
        if (gray < 250) hasInk = true;
        preview.set([255 - gray, 255 - gray, 255 - gray, 255], i * 4);
    }
    return hasInk ? { data, width, height, preview } : null;
}

export function readJapaneseCharacters(dictionary: string): string[] {
    // Release labels are a single UTF-8 string, in output-class order.
    return Array.from(dictionary.replace(/^\uFEFF/, "").trim());
}

export function decodeJapaneseCharacter(probabilities: Float32Array, characters: string[]): string {
    if (!characters.length || probabilities.length !== characters.length) {
        throw new Error("Размер выхода DaKanji не совпадает со словарём символов.");
    }
    let best = 0;
    for (let i = 0; i < probabilities.length; i++) {
        if (!Number.isFinite(probabilities[i])) throw new Error("DaKanji вернула некорректные вероятности.");
        if (probabilities[i] > probabilities[best]) best = i;
    }
    // Always use the model's top prediction, without consulting the target answer.
    return characters[best];
}

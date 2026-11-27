// Port of VerifiedIdiot/korean-handwriting-rec/convert_check.py.
// Canvas-specific cropping precedes the model's BGR / CHW / [-1, 1] preprocessing.
export const MODEL_HEIGHT = 48;

export interface PreparedImage {
    data: Float32Array;
    width: number;
    height: number;
    preview: Uint8ClampedArray<ArrayBuffer>;
}

export function prepareImage(rgba: Uint8ClampedArray, width: number, height: number): PreparedImage | null {
    let left = width;
    let right = -1;
    let top = height;
    let bottom = -1;
    // Composite transparency onto white, matching the visible drawing surface.
    const rgb = new Uint8ClampedArray(width * height * 3);
    for (let i = 0; i < width * height; i++) {
        const alpha = rgba[i * 4 + 3] / 255;
        for (let c = 0; c < 3; c++) rgb[i * 3 + c] = rgba[i * 4 + c] * alpha + 255 * (1 - alpha);
        if (Math.min(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]) < 250) {
            left = Math.min(left, i % width);
            right = Math.max(right, i % width);
            top = Math.min(top, Math.floor(i / width));
            bottom = Math.max(bottom, Math.floor(i / width));
        }
    }
    if (right < left) return null;

    const padding = Math.max(4, Math.ceil((bottom - top + 1) * 0.08));
    const cropWidth = right - left + 1 + padding * 2;
    const cropHeight = bottom - top + 1 + padding * 2;
    const resizedWidth = Math.max(8, Math.ceil((MODEL_HEIGHT * cropWidth) / cropHeight));
    const plane = resizedWidth * MODEL_HEIGHT;
    const data = new Float32Array(plane * 3);
    const preview = new Uint8ClampedArray(plane * 4);
    const sample = (x: number, y: number, c: number) => {
        const sourceX = left - padding + x;
        const sourceY = top - padding + y;
        return sourceX < 0 || sourceY < 0 || sourceX >= width || sourceY >= height
            ? 255
            : rgb[(sourceY * width + sourceX) * 3 + c];
    };
    // OpenCV INTER_LINEAR uses half-pixel coordinates. Do not use drawImage's
    // browser-dependent downsampling filter or stretch a word to a square.
    for (let y = 0; y < MODEL_HEIGHT; y++) {
        const sourceY = Math.max(0, (y + 0.5) * (cropHeight / MODEL_HEIGHT) - 0.5);
        const y0 = Math.floor(sourceY);
        const y1 = Math.min(y0 + 1, cropHeight - 1);
        const fy = sourceY - y0;
        for (let x = 0; x < resizedWidth; x++) {
            const sourceX = Math.max(0, (x + 0.5) * (cropWidth / resizedWidth) - 0.5);
            const x0 = Math.floor(sourceX);
            const x1 = Math.min(x0 + 1, cropWidth - 1);
            const fx = sourceX - x0;
            const pixel = y * resizedWidth + x;
            for (let c = 0; c < 3; c++) {
                const upper = sample(x0, y0, c) * (1 - fx) + sample(x1, y0, c) * fx;
                const lower = sample(x0, y1, c) * (1 - fx) + sample(x1, y1, c) * fx;
                const value = Math.round(upper * (1 - fy) + lower * fy);
                const normalized = Math.fround((Math.fround(value / 255) - 0.5) / 0.5);
                data[(2 - c) * plane + pixel] = normalized; // RGB -> BGR, NCHW
                // Render the actual input tensor back into RGB for inspection.
                preview[pixel * 4 + c] = Math.round(((normalized + 1) / 2) * 255);
            }
            preview[pixel * 4 + 3] = 255;
        }
    }
    return { data, width: resizedWidth, height: MODEL_HEIGHT, preview };
}

export function readCharacters(dictionary: string): string[] {
    // Keep dictionary order and the final literal space. Blank is index zero.
    const lines = dictionary.replace(/^\uFEFF/, "").split(/\r?\n/);
    if (lines.at(-1) === "") lines.pop();
    return ["", ...lines, " "];
}

export function decodeCTC(probabilities: Float32Array, steps: number, classes: number, characters: string[]): string {
    if (classes !== characters.length || probabilities.length !== steps * classes) {
        throw new Error("Размер выхода модели не совпадает со словарём символов.");
    }
    const result: string[] = [];
    let previous = 0;
    for (let t = 0; t < steps; t++) {
        let index = 0;
        for (let c = 1; c < classes; c++) {
            if (probabilities[t * classes + c] > probabilities[t * classes + index]) index = c;
        }
        if (index !== 0 && index !== previous) result.push(characters[index]);
        previous = index;
    }
    return result.join("");
}

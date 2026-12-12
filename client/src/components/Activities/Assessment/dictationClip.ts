// A transient browser-only playback buffer. The uploaded audio and saved time ranges stay unchanged.
export function createDictationClip(buffer: AudioBuffer, startMs: number, endMs: number): Blob {
    return createDictationAudio(buffer, [{ startMs, endMs }]);
}

// Concatenate retained ranges into a WAV that can be saved as the exercise audio.
export function createDictationAudio(buffer: AudioBuffer, ranges: { startMs: number; endMs: number }[]): Blob {
    const spans = ranges
        .map(({ startMs, endMs }) => ({
            first: Math.max(0, Math.min(buffer.length, Math.round((startMs * buffer.sampleRate) / 1000))),
            last: Math.max(0, Math.min(buffer.length, Math.round((endMs * buffer.sampleRate) / 1000))),
        }))
        .filter(({ first, last }) => last > first);
    const frames = spans.reduce((total, { first, last }) => total + last - first, 0);
    const channels = buffer.numberOfChannels;
    const bytes = new ArrayBuffer(44 + frames * channels * 2);
    const view = new DataView(bytes);
    const label = (offset: number, value: string) => {
        for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
    };
    label(0, "RIFF");
    view.setUint32(4, bytes.byteLength - 8, true);
    label(8, "WAVE");
    label(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, channels, true);
    view.setUint32(24, buffer.sampleRate, true);
    view.setUint32(28, buffer.sampleRate * channels * 2, true);
    view.setUint16(32, channels * 2, true);
    view.setUint16(34, 16, true);
    label(36, "data");
    view.setUint32(40, frames * channels * 2, true);
    const samples = Array.from({ length: channels }, (_, channel) => buffer.getChannelData(channel));
    let offset = 44;
    for (const { first, last } of spans)
        for (let frame = first; frame < last; frame++) {
            for (const channel of samples) {
                const value = Math.max(-1, Math.min(1, channel[frame]));
                view.setInt16(offset, Math.round(value * (value < 0 ? 32768 : 32767)), true);
                offset += 2;
            }
        }
    return new Blob([bytes], { type: "audio/wav" });
}

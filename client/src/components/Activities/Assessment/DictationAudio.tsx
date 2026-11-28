import { RefObject, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";

import { DictationSegment } from "models/Activity/Items/TAssessmentItems";

import { createDictationClip } from "./dictationClip";
import { dictationTime } from "./dictationUtils";

import "./Dictation.css";

export interface DictationAudioControls {
    playSegment: (segment: DictationSegment) => void;
}

interface Props {
    controlsRef?: RefObject<DictationAudioControls | null>;
    url: string;
    range?: DictationSegment;
    segments?: DictationSegment[];
    editing?: boolean;
    onDuration?: (duration: number) => void;
    onSplit?: (position: number) => void;
    onMove?: (index: number, position: number) => void;
    onMoveStart?: () => void;
    onRemove?: (index: number) => void;
}

export default function DictationAudio({
    controlsRef,
    url,
    range,
    segments = [],
    editing,
    onDuration,
    onSplit,
    onMove,
    onMoveStart,
    onRemove,
}: Props) {
    const audio = useRef<HTMLAudioElement>(null);
    const waveform = useRef<HTMLDivElement>(null);
    const playback = useRef<AudioBuffer | null>(null);
    const clip = useRef<{ segment: DictationSegment; url: string } | null>(null);
    const playPending = useRef(false);
    const rangeGeneration = useRef(0);
    const [duration, setDuration] = useState(0);
    const [position, setPosition] = useState(0);
    const [playing, setPlaying] = useState(false);
    const [speed, setSpeed] = useState(1);
    const [zoom, setZoom] = useState(1);
    const [peaks, setPeaks] = useState<number[]>([]);
    const [error, setError] = useState("");
    const [waveError, setWaveError] = useState(false);
    const start = range?.startMs ?? 0;
    const end = range?.endMs ?? duration;
    const wavePath = useMemo(
        () =>
            peaks
                .flatMap((peak, index) => {
                    const time = (index / peaks.length) * duration;
                    if (time < start || time > end) return [];
                    const x = ((time - start) / Math.max(1, end - start)) * 1200;
                    const height = Math.max(1, peak * 55);
                    return [`M${x.toFixed(2)},${(60 - height).toFixed(2)}V${(60 + height).toFixed(2)}`];
                })
                .join(""),
        [peaks, duration, start, end],
    );
    const callbacks = useRef({ onDuration });
    callbacks.current = { onDuration };

    useEffect(() => {
        if (typeof window === "undefined") return;
        const stopOtherPlayer = (event: Event) => {
            if ((event as CustomEvent).detail === audio.current) return;
            audio.current?.pause();

            setPlaying(false);
        };
        window.addEventListener("dictation-play", stopOtherPlayer);
        return () => window.removeEventListener("dictation-play", stopOtherPlayer);
    }, []);

    useEffect(() => {
        const controller = new AbortController();
        const player = audio.current;
        let active = true;
        let context: AudioContext | undefined;
        setPeaks([]);
        setError("");
        setWaveError(false);
        (async () => {
            try {
                const response = await fetch(url, { signal: controller.signal });
                if (!response.ok) throw new Error("audio");
                context = new AudioContext();
                const buffer = await context.decodeAudioData(await response.arrayBuffer());
                const count = Math.min(2400, buffer.length);
                const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
                const values = Array.from({ length: count }, (_, i) => {
                    const from = Math.floor((i * buffer.length) / count);
                    const to = Math.floor(((i + 1) * buffer.length) / count);
                    let max = 0;
                    for (const samples of channels)
                        for (let j = from; j < to; j += Math.max(1, Math.floor((to - from) / 100)))
                            max = Math.max(max, Math.abs(samples[j]));
                    return max;
                });
                if (active) {
                    playback.current = buffer;
                    setPeaks(values);
                }
            } catch {
                if (active) setWaveError(true);
            } finally {
                if (context?.state !== "closed") await context?.close();
            }
        })();
        return () => {
            active = false;
            controller.abort();
            player?.pause();
            if (clip.current) {
                URL.revokeObjectURL(clip.current.url);
                clip.current = null;
            }
            playback.current = null;
            if (context && context.state !== "closed") void context.close();
        };
    }, [url]);

    useEffect(() => {
        rangeGeneration.current += 1;
        const player = audio.current;
        if (!player) return;

        player.pause();
        if (clip.current) {
            URL.revokeObjectURL(clip.current.url);
            clip.current = null;
            player.src = url;
        }
        player.currentTime = start / 1000;
        setPosition(start);
        setPlaying(false);
    }, [url, start, end, range?.id]);

    useEffect(() => {
        if (!playing) return;
        let frame = 0;
        const tick = () => {
            const player = audio.current;
            if (!player) return;
            const now = (clip.current?.segment.startMs ?? 0) + player.currentTime * 1000;
            setPosition(Math.min(now, end));
            if (now >= end) {
                player.pause();
                player.currentTime = (end - (clip.current?.segment.startMs ?? 0)) / 1000;
                setPlaying(false);
            } else frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(frame);
    }, [playing, end]);

    const seek = (ms: number) => {
        const value = Math.max(start, Math.min(end, ms));
        const player = audio.current;
        if (player) {
            if (clip.current && (value < clip.current.segment.startMs || value >= clip.current.segment.endMs)) {
                player.pause();
                URL.revokeObjectURL(clip.current.url);
                clip.current = null;
                player.src = url;
                setPlaying(false);
            }
            player.currentTime = (value - (clip.current?.segment.startMs ?? 0)) / 1000;
        }
        setPosition(value);
    };
    const playFragment = async (fragment: DictationSegment, offset = fragment.startMs) => {
        const player = audio.current;
        const buffer = playback.current;
        if (!player || !buffer) return;
        const generation = ++rangeGeneration.current;
        player.pause();
        try {
            if (typeof window !== "undefined")
                window.dispatchEvent(new CustomEvent("dictation-play", { detail: player }));
            if (
                !clip.current ||
                clip.current.segment.startMs !== fragment.startMs ||
                clip.current.segment.endMs !== fragment.endMs
            ) {
                if (clip.current) URL.revokeObjectURL(clip.current.url);
                const clipUrl = URL.createObjectURL(createDictationClip(buffer, fragment.startMs, fragment.endMs));
                clip.current = { segment: fragment, url: clipUrl };
                player.src = clipUrl;
            }
            player.currentTime = (offset - fragment.startMs) / 1000;
            player.preservesPitch = true;
            player.playbackRate = speed;
            setPosition(offset);
            await player.play();
            if (audio.current !== player || generation !== rangeGeneration.current) return;
            setPlaying(true);
            setError("");
        } catch {
            setError("Не удалось воспроизвести фрагмент. Попробуйте ещё раз.");
        }
    };
    useImperativeHandle(controlsRef, () => ({
        playSegment: (segment) => {
            void playFragment(segment);
        },
    }));
    const toggle = async () => {
        const player = audio.current;
        if (!player) return;
        if (!player.paused) {
            player.pause();
            setPlaying(false);
            return;
        }
        if (range && playback.current) {
            if (playPending.current) return;
            playPending.current = true;
            try {
                const offset = position >= end - 20 || position < start ? start : position;
                await playFragment(range, offset);
            } finally {
                playPending.current = false;
            }
            return;
        }
        const activeStart = clip.current?.segment.startMs ?? start;
        const activeEnd = clip.current?.segment.endMs ?? end;
        const absolute = (clip.current?.segment.startMs ?? 0) + player.currentTime * 1000;
        if (absolute >= activeEnd - 20 || absolute < activeStart) player.currentTime = clip.current ? 0 : start / 1000;
        player.preservesPitch = true;
        player.playbackRate = speed;
        try {
            if (typeof window !== "undefined")
                window.dispatchEvent(new CustomEvent("dictation-play", { detail: player }));
            await player.play();
            setError("");
        } catch {
            setError("Не удалось воспроизвести аудио. Попробуйте ещё раз.");
        }
    };
    const relativePosition = Math.max(0, position - start);
    return (
        <div
            className="dictation-audio"
            tabIndex={editing ? 0 : undefined}
            onKeyDown={(event) => {
                if (
                    !editing ||
                    event.repeat ||
                    event.ctrlKey ||
                    event.metaKey ||
                    event.altKey ||
                    (event.target as HTMLElement).closest("input,textarea,select,button,[contenteditable=true]")
                )
                    return;
                if (event.code === "Space") {
                    event.preventDefault();
                    void toggle();
                }
                if (event.code === "KeyM") {
                    event.preventDefault();
                    onSplit?.((clip.current?.segment.startMs ?? 0) + (audio.current?.currentTime ?? 0) * 1000);
                }
                if (event.code === "ArrowLeft" || event.code === "ArrowRight") {
                    event.preventDefault();
                    seek(position + (event.code === "ArrowLeft" ? -500 : 500));
                }
            }}
        >
            <audio
                ref={audio}
                src={url}
                preload="metadata"
                onLoadedMetadata={() => {
                    if (clip.current) return;
                    const value = Math.round((audio.current?.duration ?? 0) * 1000);
                    if (Number.isFinite(value) && value > 0) {
                        setDuration(value);
                        callbacks.current.onDuration?.(value);
                    }
                }}
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onEnded={() => {
                    setPosition(clip.current?.segment.endMs ?? end);
                    setPlaying(false);
                }}
                onError={() => setError("Не удалось загрузить аудио.")}
            />
            <div className="dictation-wave-scroll">
                <div
                    ref={waveform}
                    className="dictation-wave"
                    style={{ width: `${zoom * 100}%` }}
                    onClick={(event) => {
                        if (editing)
                            (event.currentTarget.closest(".dictation-audio") as HTMLElement | null)?.focus({
                                preventScroll: true,
                            });
                        const box = event.currentTarget.getBoundingClientRect();
                        seek(start + ((event.clientX - box.left) / box.width) * (end - start));
                    }}
                >
                    <svg viewBox="0 0 1200 120" preserveAspectRatio="none" aria-label="Звуковая дорожка" role="img">
                        <path d={wavePath} stroke="currentColor" strokeWidth="2" fill="none" />
                    </svg>
                    <div
                        className="dictation-playhead"
                        style={{ left: `${(relativePosition / Math.max(1, end - start)) * 100}%` }}
                    />
                    {editing &&
                        segments.slice(0, -1).map((segment, index) => (
                            <button
                                type="button"
                                key={segment.id}
                                className="dictation-marker"
                                style={{ left: `${(segment.endMs / Math.max(1, duration)) * 100}%` }}
                                aria-label={`Граница предложений ${index + 1} и ${index + 2}`}
                                title="Перетащите для изменения границы; Delete — объединить"
                                onClick={(event) => event.stopPropagation()}
                                onPointerDown={(event) => {
                                    event.stopPropagation();
                                    onMoveStart?.();
                                    event.currentTarget.setPointerCapture(event.pointerId);
                                }}
                                onPointerMove={(event) => {
                                    if (!event.currentTarget.hasPointerCapture(event.pointerId) || !waveform.current)
                                        return;
                                    const box = waveform.current.getBoundingClientRect();
                                    onMove?.(index, Math.round(((event.clientX - box.left) / box.width) * duration));
                                }}
                                onKeyDown={(event) => {
                                    if (event.key === "Delete" || event.key === "Backspace") {
                                        event.preventDefault();
                                        onRemove?.(index);
                                    }
                                    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                                        event.preventDefault();
                                        onMoveStart?.();
                                        onMove?.(index, segment.endMs + (event.key === "ArrowLeft" ? -100 : 100));
                                    }
                                }}
                            >
                                <span>{index + 1}</span>
                            </button>
                        ))}
                </div>
            </div>
            {waveError && (
                <div className="small text-muted">
                    {range
                        ? "Не удалось подготовить фрагмент. Попробуйте открыть упражнение ещё раз."
                        : "Волна недоступна. Воспроизведение и разметка по времени доступны."}
                </div>
            )}
            <input
                className="form-range"
                type="range"
                min={start}
                max={Math.max(start + 1, end)}
                step={10}
                value={Math.max(start, Math.min(end, position))}
                aria-label="Позиция воспроизведения"
                onChange={(e) => seek(Number(e.target.value))}
            />
            <div className="d-flex gap-2 align-items-center flex-wrap">
                <button
                    type="button"
                    className="btn btn-outline-secondary"
                    disabled={!duration || (!!range && !playback.current)}
                    onClick={() => void toggle()}
                    aria-label={playing ? "Пауза" : "Воспроизвести"}
                >
                    <i className={`bi bi-${playing ? "pause" : "play"}-fill`} />
                </button>
                <button
                    type="button"
                    className="btn btn-outline-secondary"
                    onClick={() => seek(start)}
                    aria-label="В начало фрагмента"
                >
                    <i className="bi bi-arrow-counterclockwise" />
                </button>
                <span className="small text-muted">
                    {dictationTime(relativePosition)} / {dictationTime(end - start)}
                </span>
                <label className="dictation-speed ms-auto d-flex gap-2 align-items-center">
                    <input
                        type="range"
                        className="form-range mb-0"
                        min={0.5}
                        max={2}
                        step={0.01}
                        value={speed}
                        aria-label="Скорость воспроизведения"
                        onChange={(event) => {
                            const value = Number(event.target.value);
                            setSpeed(value);
                            if (audio.current) {
                                audio.current.preservesPitch = true;
                                audio.current.playbackRate = value;
                            }
                        }}
                    />
                    <span className="small text-nowrap dictation-speed-value">{speed.toFixed(2)}×</span>
                </label>
                {editing && (
                    <>
                        <button type="button" className="btn btn-outline-primary" onClick={() => onSplit?.(position)}>
                            Добавить маркер
                        </button>
                        <label className="small">
                            Масштаб{" "}
                            <input
                                type="range"
                                min="1"
                                max="8"
                                step="0.5"
                                value={zoom}
                                onChange={(e) => setZoom(Number(e.target.value))}
                            />
                        </label>
                    </>
                )}
            </div>
            {editing && (
                <div className="small text-muted mt-2">
                    Нажмите на дорожку: Space — пауза / воспроизведение; M — маркер; ← / → — 0,5 с. Маркер можно
                    перетащить или удалить клавишей Delete.
                </div>
            )}
            {error && (
                <div role="alert" className="text-danger mt-2">
                    {error}
                </div>
            )}
        </div>
    );
}

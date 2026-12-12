import { RefObject, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { Dropdown } from "react-bootstrap";

import { DictationSegment } from "models/Activity/Items/TAssessmentItems";

import { createDictationAudio, createDictationClip } from "./dictationClip";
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
    student?: boolean;
    compact?: boolean;
    fileName?: string;
    uploadInputId?: string;
    onDuration?: (duration: number) => void;
    onSplit?: (position: number) => void;
    onMove?: (index: number, position: number) => void;
    onMoveStart?: () => void;
    onRemove?: (index: number) => void;
    onEditAudio?: (blob: Blob, startMs: number, endMs: number, keep: boolean) => Promise<void>;
}

export default function DictationAudio({
    controlsRef,
    url,
    range,
    segments = [],
    editing,
    student,
    compact,
    fileName,
    uploadInputId,
    onDuration,
    onSplit,
    onMove,
    onMoveStart,
    onRemove,
    onEditAudio,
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
    const [selectedMarker, setSelectedMarker] = useState<string>();
    const [peaks, setPeaks] = useState<number[]>([]);
    const [error, setError] = useState("");
    const [waveError, setWaveError] = useState(false);
    const [selection, setSelection] = useState<{ startMs: number; endMs: number }>();
    const [savingEdit, setSavingEdit] = useState(false);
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
    const selectedMarkerIndex = segments.slice(0, -1).findIndex((segment) => segment.id === selectedMarker);
    const displayName = fileName || "Аудиофайл.mp3";
    const validSelection =
        !!selection &&
        selection.startMs >= 0 &&
        selection.endMs <= duration &&
        selection.endMs - selection.startMs >= 100;
    const applyEdit = async (keep: boolean) => {
        if (!playback.current || !selection || !validSelection || savingEdit) return;
        if (!keep && duration - (selection.endMs - selection.startMs) < 100) return;
        audio.current?.pause();
        setSavingEdit(true);
        setError("");
        try {
            const ranges = keep
                ? [selection]
                : [
                      { startMs: 0, endMs: selection.startMs },
                      { startMs: selection.endMs, endMs: duration },
                  ];
            await onEditAudio?.(
                createDictationAudio(playback.current, ranges),
                selection.startMs,
                selection.endMs,
                keep,
            );
        } catch {
            setError("Не удалось обработать аудио. Попробуйте ещё раз.");
        } finally {
            setSavingEdit(false);
        }
    };
    return (
        <div
            className={`dictation-audio${editing ? " dictation-audio--editor" : student ? " dictation-audio--student" : compact ? " dictation-audio--compact" : ""}`}
            tabIndex={editing ? 0 : undefined}
            onKeyDown={(event) => {
                if (
                    !editing ||
                    event.defaultPrevented ||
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
            {editing && (
                <header className="dictation-editor-header">
                    <h3>
                        <i className="bi bi-headphones" aria-hidden="true" />
                        Разметка аудио
                    </h3>
                    <span className="dictation-file-badge" title={displayName}>
                        <i className="bi bi-music-note-beamed" aria-hidden="true" />
                        <span className="dictation-file-name">{displayName}</span>
                    </span>
                    <span className="dictation-total-duration">{dictationTime(duration)}</span>
                    {uploadInputId && (
                        <label
                            className="dictation-file-menu"
                            htmlFor={uploadInputId}
                            title="Заменить аудио"
                            aria-label="Заменить аудио"
                            role="button"
                            tabIndex={0}
                            onKeyDown={(event) => {
                                if (event.key === "Enter" || event.key === " ") {
                                    event.preventDefault();
                                    document.getElementById(uploadInputId)?.click();
                                }
                            }}
                        >
                            <i className="bi bi-three-dots" aria-hidden="true" />
                        </label>
                    )}
                </header>
            )}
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
                    {editing &&
                        segments.map((segment, index) => (
                            <div
                                key={segment.id}
                                className={`dictation-segment-shade dictation-segment-shade--${index % 3}`}
                                style={{
                                    left: `${(segment.startMs / Math.max(1, duration)) * 100}%`,
                                    width: `${((segment.endMs - segment.startMs) / Math.max(1, duration)) * 100}%`,
                                }}
                            />
                        ))}
                    <svg viewBox="0 0 1200 120" preserveAspectRatio="none" aria-label="Звуковая дорожка" role="img">
                        <path d={wavePath} stroke="currentColor" strokeWidth="2" fill="none" />
                    </svg>
                    <div
                        className="dictation-playhead"
                        style={{ left: `${(relativePosition / Math.max(1, end - start)) * 100}%` }}
                    />
                    {editing && selection && (
                        <>
                            <div
                                className="dictation-audio-selection"
                                style={{
                                    left: `${(selection.startMs / Math.max(1, duration)) * 100}%`,
                                    width: `${((selection.endMs - selection.startMs) / Math.max(1, duration)) * 100}%`,
                                }}
                            />
                            {(["startMs", "endMs"] as const).map((edge) => (
                                <button
                                    type="button"
                                    key={edge}
                                    className="dictation-selection-handle"
                                    aria-label={edge === "startMs" ? "Начало выделения" : "Конец выделения"}
                                    style={{ left: `${(selection[edge] / Math.max(1, duration)) * 100}%` }}
                                    onClick={(event) => event.stopPropagation()}
                                    onPointerDown={(event) => {
                                        event.stopPropagation();
                                        event.currentTarget.setPointerCapture(event.pointerId);
                                    }}
                                    onPointerMove={(event) => {
                                        if (
                                            !event.currentTarget.hasPointerCapture(event.pointerId) ||
                                            !waveform.current
                                        )
                                            return;
                                        const box = waveform.current.getBoundingClientRect();
                                        const value = Math.round(((event.clientX - box.left) / box.width) * duration);
                                        setSelection(
                                            (current) =>
                                                current && {
                                                    ...current,
                                                    [edge]:
                                                        edge === "startMs"
                                                            ? Math.max(0, Math.min(current.endMs - 100, value))
                                                            : Math.min(
                                                                  duration,
                                                                  Math.max(current.startMs + 100, value),
                                                              ),
                                                },
                                        );
                                    }}
                                    onKeyDown={(event) => {
                                        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
                                        event.preventDefault();
                                        event.stopPropagation();
                                        const value = selection[edge] + (event.key === "ArrowLeft" ? -100 : 100);
                                        setSelection({
                                            ...selection,
                                            [edge]:
                                                edge === "startMs"
                                                    ? Math.max(0, Math.min(selection.endMs - 100, value))
                                                    : Math.min(duration, Math.max(selection.startMs + 100, value)),
                                        });
                                    }}
                                />
                            ))}
                        </>
                    )}
                    {editing &&
                        segments.slice(0, -1).map((segment, index) => (
                            <button
                                type="button"
                                key={segment.id}
                                className={`dictation-marker${selectedMarker === segment.id ? " dictation-marker--selected" : ""}`}
                                style={{ left: `${(segment.endMs / Math.max(1, duration)) * 100}%` }}
                                aria-label={`Граница предложений ${index + 1} и ${index + 2}`}
                                title="Перетащите для изменения границы; Delete — объединить"
                                onClick={(event) => {
                                    event.stopPropagation();
                                    setSelectedMarker(segment.id);
                                }}
                                onFocus={() => setSelectedMarker(segment.id)}
                                onPointerDown={(event) => {
                                    event.stopPropagation();
                                    setSelectedMarker(segment.id);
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
                <div className="dictation-wave-error small text-muted">
                    {range
                        ? "Не удалось подготовить фрагмент. Попробуйте открыть упражнение ещё раз."
                        : "Волна недоступна. Воспроизведение и разметка по времени доступны."}
                </div>
            )}
            <div className="dictation-seek-row">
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
                {(editing || student) && (
                    <span className="dictation-current-time">
                        {dictationTime(relativePosition)} / {dictationTime(end - start)}
                    </span>
                )}
            </div>
            <div className="dictation-transport d-flex gap-2 align-items-center flex-wrap">
                <button
                    type="button"
                    className={`btn btn-outline-secondary${editing || student ? " dictation-play-button" : ""}`}
                    disabled={!duration || (!!range && !playback.current)}
                    onClick={() => void toggle()}
                    aria-label={playing ? "Пауза" : "Воспроизвести"}
                >
                    <i className={`bi bi-${playing ? "pause" : "play"}-fill`} />
                </button>
                {!student && !compact && (
                    <button
                        type="button"
                        className="btn btn-outline-secondary dictation-restart-button"
                        onClick={() => {
                            audio.current?.pause();
                            setPlaying(false);
                            seek(start);
                        }}
                        aria-label="В начало фрагмента"
                    >
                        <i className={`bi ${editing ? "bi-stop-circle" : "bi-arrow-counterclockwise"}`} />
                    </button>
                )}
                {editing && (
                    <div className="dictation-skip-controls">
                        <button
                            type="button"
                            className="btn"
                            aria-label="Назад на 0,5 секунды"
                            onClick={() => seek(position - 500)}
                        >
                            ← −0,5с
                        </button>
                        <button
                            type="button"
                            className="btn"
                            aria-label="Вперёд на 0,5 секунды"
                            onClick={() => seek(position + 500)}
                        >
                            → +0,5с
                        </button>
                    </div>
                )}
                {!editing && !student && !compact && (
                    <span className="small text-muted">
                        {dictationTime(relativePosition)} / {dictationTime(end - start)}
                    </span>
                )}
                {!compact && (
                    <div className={`dictation-speed d-flex gap-2 align-items-center${editing ? "" : " ms-auto"}`}>
                        {student ? (
                            <Dropdown className="dictation-speed-dropdown">
                                <Dropdown.Toggle
                                    className="dictation-speed-toggle"
                                    variant="light"
                                    aria-label={`Скорость воспроизведения: ${speed.toFixed(2)}`}
                                >
                                    <i className="bi bi-speedometer2 dictation-speed-icon" aria-hidden="true" />
                                    <span>{speed.toFixed(2)}</span>
                                    <i className="bi bi-chevron-down dictation-speed-chevron" aria-hidden="true" />
                                </Dropdown.Toggle>
                                <Dropdown.Menu className="dictation-speed-menu" align="end" role="menu">
                                    <Dropdown.Header>Скорость</Dropdown.Header>
                                    {[0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((value) => (
                                        <Dropdown.Item
                                            key={value}
                                            as="button"
                                            role="menuitemradio"
                                            aria-checked={speed === value}
                                            active={speed === value}
                                            onClick={() => {
                                                setSpeed(value);
                                                if (audio.current) {
                                                    audio.current.preservesPitch = true;
                                                    audio.current.playbackRate = value;
                                                }
                                            }}
                                        >
                                            <span>{value.toFixed(2)}</span>
                                            {speed === value && <i className="bi bi-check2" aria-hidden="true" />}
                                        </Dropdown.Item>
                                    ))}
                                </Dropdown.Menu>
                            </Dropdown>
                        ) : (
                            <>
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
                            </>
                        )}
                    </div>
                )}
                {editing && (
                    <>
                        <div className="dictation-marker-controls">
                            <button
                                type="button"
                                className="btn btn-outline-primary dictation-add-marker"
                                onClick={() => onSplit?.(position)}
                            >
                                <i className="bi bi-bookmark-plus" aria-hidden="true" />
                                Добавить маркер
                            </button>
                            <button
                                type="button"
                                className="btn"
                                aria-label="Удалить выбранный маркер"
                                disabled={selectedMarkerIndex < 0}
                                onClick={() => {
                                    if (selectedMarkerIndex >= 0) {
                                        onRemove?.(selectedMarkerIndex);
                                        setSelectedMarker(undefined);
                                    }
                                }}
                            >
                                <i className="bi bi-trash3" />
                            </button>
                        </div>
                        <div className="dictation-zoom-controls">
                            <span>Масштаб</span>
                            <button
                                type="button"
                                className="btn"
                                aria-label="Уменьшить масштаб"
                                disabled={zoom <= 1}
                                onClick={() => setZoom((value) => Math.max(1, value - 0.5))}
                            >
                                −
                            </button>
                            <input
                                className="form-range mb-0"
                                aria-label="Масштаб звуковой дорожки"
                                type="range"
                                min="1"
                                max="8"
                                step="0.5"
                                value={zoom}
                                onChange={(e) => setZoom(Number(e.target.value))}
                            />
                            <button
                                type="button"
                                className="btn"
                                aria-label="Увеличить масштаб"
                                disabled={zoom >= 8}
                                onClick={() => setZoom((value) => Math.min(8, value + 0.5))}
                            >
                                +
                            </button>
                        </div>
                    </>
                )}
            </div>
            {editing && onEditAudio && (
                <div className="dictation-audio-edit">
                    <button
                        type="button"
                        className="btn btn-outline-primary"
                        disabled={!peaks.length || duration < 100 || savingEdit}
                        onClick={() => setSelection(selection ? undefined : { startMs: 0, endMs: duration })}
                    >
                        <i className="bi bi-scissors me-2" />
                        {selection ? "Закрыть обрезку" : "Обрезать / вырезать аудио"}
                    </button>
                    {selection && (
                        <>
                            <p className="mb-0">
                                Перетащите края выделения или задайте время в секундах. Текст оставшихся предложений
                                сохранится — проверьте его после обрезки.
                            </p>
                            <div className="dictation-audio-edit-fields">
                                {(["startMs", "endMs"] as const).map((edge) => (
                                    <label key={edge}>
                                        {edge === "startMs" ? "От, с" : "До, с"}
                                        <input
                                            type="number"
                                            className="form-control"
                                            min={0}
                                            max={duration / 1000}
                                            step={0.001}
                                            value={selection[edge] / 1000}
                                            onChange={(event) =>
                                                setSelection({
                                                    ...selection,
                                                    [edge]: Math.round(Number(event.target.value) * 1000),
                                                })
                                            }
                                        />
                                        <button
                                            type="button"
                                            className="btn btn-sm btn-outline-secondary"
                                            onClick={() => setSelection({ ...selection, [edge]: Math.round(position) })}
                                        >
                                            По курсору
                                        </button>
                                    </label>
                                ))}
                                <button
                                    type="button"
                                    className="btn btn-outline-secondary"
                                    disabled={!validSelection || savingEdit}
                                    onClick={() => void playFragment({ id: "selection", ...selection })}
                                >
                                    Прослушать выделение
                                </button>
                                <button
                                    type="button"
                                    className="btn btn-outline-danger"
                                    disabled={
                                        !validSelection ||
                                        savingEdit ||
                                        duration - (selection.endMs - selection.startMs) < 100
                                    }
                                    onClick={() => void applyEdit(false)}
                                >
                                    Вырезать выделенное
                                </button>
                                <button
                                    type="button"
                                    className="btn btn-outline-primary"
                                    disabled={!validSelection || savingEdit}
                                    onClick={() => void applyEdit(true)}
                                >
                                    Оставить только выделенное
                                </button>
                            </div>
                            {!validSelection && (
                                <div role="alert">Выберите диапазон внутри аудио длительностью от 0,1 с.</div>
                            )}
                        </>
                    )}
                </div>
            )}
            {editing && (
                <div className="dictation-shortcuts">
                    <span>
                        <i className="bi bi-keyboard" aria-hidden="true" />
                        Горячие клавиши:
                    </span>
                    <span>
                        <kbd>Space</kbd> — пауза / воспроизведение
                    </span>
                    <span>
                        <kbd>M</kbd> — маркер
                    </span>
                    <span>
                        <kbd>← / →</kbd> — перемотка на 0,5 с
                    </span>
                    <span>
                        <kbd>Delete</kbd> — удалить маркер
                    </span>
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

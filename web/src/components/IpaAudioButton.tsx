import { useEffect, useRef, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { cn } from "@/lib/utils";
import { detectAudioSupport } from "@/components/shared/audio-gallery-utils";
import type { MediaManifestAsset } from "@/lib/media-manifest";
import { resolveSpeechText, type SpeechTarget } from "@/lib/audio/ipa-speech";
import {
  useSpeechController,
  useReducedMotion,
} from "@/lib/audio/use-speech-controller";

interface IpaAudioButtonProps extends SpeechTarget {
  /**
   * Human-readable description of what is spoken, for the accessible label
   * (e.g. the word or language name). Falls back to the spoken text.
   */
  label?: string;
  className?: string;
  /** A licence-clean recording for this exact form, when the manifest has one. */
  recording?: Pick<
    MediaManifestAsset,
    "url" | "title" | "license" | "attribution" | "sourceUrl"
  >;
  /** Icon size in px (default 14). */
  size?: number;
}

/**
 * Accessible speaker button that plays an IPA transcription / word form via the
 * Web Speech API. Renders as a disabled, clearly-labelled control when speech
 * is unsupported or there is nothing pronounceable (graceful fallback).
 */
export default function IpaAudioButton({
  form,
  ipa,
  lang,
  label,
  className,
  recording,
  size = 14,
}: IpaAudioButtonProps) {
  const controller = useSpeechController();
  const reducedMotion = useReducedMotion();
  const audioRef = useRef<HTMLAudioElement>(null);
  const [speaking, setSpeaking] = useState(false);
  const [recordingPlaying, setRecordingPlaying] = useState(false);

  const target: SpeechTarget = { form, ipa, lang };
  const hasContent = resolveSpeechText(target) !== null;
  const recordingSupported = Boolean(
    recording &&
      detectAudioSupport(typeof document === "undefined" ? null : document),
  );
  const available = recordingSupported || (controller.supported && hasContent);
  const spokenLabel = label ?? resolveSpeechText(target) ?? "";
  const playing = recordingPlaying || speaking;

  // Cancel any in-progress speech or recording if this control unmounts.
  useEffect(
    () => () => {
      controller.stop();
      audioRef.current?.pause();
    },
    [controller],
  );

  const handleClick = () => {
    if (!available) return;
    if (recordingSupported && recording) {
      const audio = audioRef.current;
      if (!audio) return;
      if (recordingPlaying) {
        audio.pause();
        setRecordingPlaying(false);
        return;
      }
      if (audio.src !== recording.url) audio.src = recording.url;
      const started = audio.play();
      if (started && typeof started.catch === "function") {
        started.catch(() => {
          setRecordingPlaying(false);
          const fallbackStarted = controller.play(target, {
            onStart: () => setSpeaking(true),
            onEnd: () => setSpeaking(false),
          });
          if (!fallbackStarted) setSpeaking(false);
        });
      }
      setRecordingPlaying(true);
      return;
    }
    if (speaking) {
      controller.stop();
      setSpeaking(false);
      return;
    }
    const started = controller.play(target, {
      onStart: () => setSpeaking(true),
      onEnd: () => setSpeaking(false),
    });
    if (!started) setSpeaking(false);
  };

  const title = !available
    ? "Pronunciation audio not supported in this browser"
    : !hasContent && !recordingSupported
      ? "No pronunciation available"
      : playing
        ? `Stop ${spokenLabel}`
        : recordingSupported
          ? `Play recorded pronunciation of ${spokenLabel}`
          : `Play pronunciation of ${spokenLabel}`;

  return (
    <>
    <button
      type="button"
      onClick={handleClick}
      disabled={!available}
      aria-label={title}
      aria-pressed={playing}
      title={title}
      className={cn(
        "inline-flex items-center justify-center rounded p-0.5 align-middle text-gray-500 transition-colors",
        available
          ? "cursor-pointer hover:bg-gray-100 hover:text-gray-900 dark:hover:bg-gray-800 dark:hover:text-gray-100"
          : "cursor-not-allowed opacity-40",
        playing && !reducedMotion && "animate-pulse text-blue-600",
        playing && reducedMotion && "text-blue-600",
        className,
      )}
    >
      {available ? (
        <Volume2 style={{ width: size, height: size }} />
      ) : (
        <VolumeX style={{ width: size, height: size }} />
      )}
    </button>
    {recording && (
      <span
        className="ml-1 text-[10px] text-gray-500 dark:text-gray-400"
        data-testid="recording-attribution"
      >
        Recorded · {recording.license}
        {recording.attribution ? ` · ${recording.attribution}` : ""}
      </span>
    )}
    {recording && (
      <audio
        ref={audioRef}
        onEnded={() => setRecordingPlaying(false)}
        onPause={() => setRecordingPlaying(false)}
        onPlay={() => setRecordingPlaying(true)}
        preload="none"
        className="hidden"
        aria-label={recording.title}
      />
    )}
    </>
  );
}

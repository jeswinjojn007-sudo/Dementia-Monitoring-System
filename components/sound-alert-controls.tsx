"use client";

import { useState } from "react";
import { useTheme } from "@/components/theme-provider";
import { useAuth } from "@/components/auth-provider";
import { useDashboard } from "@/components/dashboard-shell";

function SpeakerOnIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      className="h-4 w-4"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M11 5 6 9H3v6h3l5 4V5Zm4.5 3.5a5 5 0 0 1 0 7m2.8-9.8a9 9 0 0 1 0 12.6"
      />
    </svg>
  );
}

function SpeakerMuteIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      className="h-4 w-4"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M11 5 6 9H3v6h3l5 4V5Zm11 4-6 6m0-6 6 6"
      />
    </svg>
  );
}

function StopSquareIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="currentColor"
      className="h-4 w-4"
    >
      <rect x="6" y="6" width="12" height="12" rx="2" />
    </svg>
  );
}

export function SoundAlertControls() {
  const { isDark } = useTheme();
  const { user, profile } = useAuth();
  const {
    audioState,
    stopAbnormalAlert,
    enableAlertSound,
    disableAlertSound,
    setAlertVolume,
    commitAlertVolume,
  } = useDashboard();

  const [savingPreference, setSavingPreference] = useState(false);
  const [isDraggingSlider, setIsDraggingSlider] = useState(false);
  const [sliderDraft, setSliderDraft] = useState<number>(70);

  if (!user || !profile) {
    return null;
  }

  const displayedVolume = isDraggingSlider ? sliderDraft : audioState.volume;

  const handleEnable = async () => {
    setSavingPreference(true);
    try {
      await enableAlertSound();
    } finally {
      setSavingPreference(false);
    }
  };

  const handleMute = async () => {
    setSavingPreference(true);
    try {
      await disableAlertSound();
    } finally {
      setSavingPreference(false);
    }
  };

  const getStatusBadgeClasses = () => {
    switch (audioState.status) {
      case "SOUND PLAYING":
        return "border-rose-500 bg-rose-500/20 text-rose-500";
      case "SOUND STOPPED":
        return isDark
          ? "border-amber-500/50 bg-amber-500/15 text-amber-300"
          : "border-amber-400 bg-amber-100 text-amber-900";
      case "SOUND MUTED":
        return isDark
          ? "border-[#38463a] bg-[#202820] text-[#9aa599]"
          : "border-[#c9c5b8] bg-[#eae7de] text-[#555a52]";
      case "SOUND BLOCKED":
      case "SOUND ERROR":
        return isDark
          ? "border-rose-500/50 bg-rose-500/15 text-rose-300"
          : "border-rose-300 bg-rose-50 text-rose-800";
      case "SOUND ENABLED":
      default:
        return isDark
          ? "border-[#378d6b] bg-[#183326] text-[#8ce0b8]"
          : "border-[#8ecba9] bg-[#dff2e9] text-[#1a5e42]";
    }
  };

  const cardSurface = isDark
    ? "border-[#2c352d] bg-[#1a201b]"
    : "border-[#d8d5ca] bg-[#f8f6f0]";

  const subSurface = isDark
    ? "border-[#2c352d] bg-[#141915]"
    : "border-[#e3e0d6] bg-[#f2efe8]";

  return (
    <section
      aria-labelledby="sound-alert-controls-heading"
      className={`rounded-2xl border p-6 sm:p-7 ${cardSurface}`}
    >
      {/* Header Row */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <p
            className={`text-xs font-bold uppercase tracking-[0.2em] ${
              isDark ? "text-[#6eb795]" : "text-[#378d6b]"
            }`}
          >
            Caregiver Audio Controls
          </p>
          <h2
            id="sound-alert-controls-heading"
            className="mt-1 text-xl font-semibold tracking-tight"
          >
            Sound Alert Controls
          </h2>
        </div>

        <span
          role="status"
          aria-live="polite"
          className={`inline-flex items-center gap-2 self-start rounded-full border px-3.5 py-1.5 font-mono text-xs font-bold tracking-wide sm:self-auto ${getStatusBadgeClasses()}`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              audioState.status === "SOUND PLAYING"
                ? "bg-rose-500"
                : audioState.enabled && audioState.status !== "SOUND BLOCKED"
                  ? "bg-[#46a77e]"
                  : "bg-current opacity-65"
            }`}
          />
          {audioState.status}
        </span>
      </div>

      {/* Status & Preference Readout */}
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <div className={`rounded-xl border px-4 py-3 ${subSurface}`}>
          <p
            className={`text-[11px] font-bold uppercase tracking-wider ${
              isDark ? "text-[#8b948a]" : "text-[#62665e]"
            }`}
          >
            Sound Status
          </p>
          <p className="mt-1 font-mono text-sm font-bold">
            {audioState.status.replace(/^SOUND\s+/, "")}
          </p>
        </div>

        <div className={`rounded-xl border px-4 py-3 ${subSurface}`}>
          <p
            className={`text-[11px] font-bold uppercase tracking-wider ${
              isDark ? "text-[#8b948a]" : "text-[#62665e]"
            }`}
          >
            Alert Sound Preference
          </p>
          <p
            className={`mt-1 font-mono text-sm font-bold ${
              audioState.enabled
                ? isDark
                  ? "text-[#7ee0b4]"
                  : "text-[#1a5e42]"
                : isDark
                  ? "text-[#9aa599]"
                  : "text-[#62665e]"
            }`}
          >
            {audioState.enabled ? "SOUND ENABLED" : "SOUND DISABLED"}
          </p>
        </div>
      </div>

      {/* Browser Autoplay Blocked or Firebase Preference Error Notice */}
      {audioState.status === "SOUND BLOCKED" && (
        <div
          role="alert"
          className={`mt-4 rounded-xl border px-4 py-3 text-xs leading-relaxed ${
            isDark
              ? "border-amber-500/45 bg-amber-500/15 text-amber-200"
              : "border-amber-300 bg-amber-50 text-amber-900"
          }`}
        >
          <strong>Browser Autoplay Restricted:</strong> Visual alerts remain
          active, but your browser requires a direct click before playing audio.
          Click <strong>Enable Sound</strong> below to unlock alert audio for
          future abnormal events.
        </div>
      )}

      {audioState.errorMessage && (
        <div
          role="alert"
          className={`mt-4 rounded-xl border px-4 py-3 text-xs leading-relaxed ${
            isDark
              ? "border-rose-500/50 bg-rose-500/15 text-rose-300"
              : "border-rose-300 bg-rose-50 text-rose-800"
          }`}
        >
          {audioState.errorMessage}
        </div>
      )}

      {/* Action Buttons: Stop Sound (temporary), Mute Sound (persistent off), Enable Sound (persistent on) */}
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={stopAbnormalAlert}
          disabled={!audioState.isPlaying}
          title="Immediately stop the currently playing alarm while keeping future abnormal alerts enabled"
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-wider transition-colors ${
            audioState.isPlaying
              ? "bg-rose-600 text-white shadow-xs hover:bg-rose-500"
              : isDark
                ? "cursor-not-allowed border border-[#2c352d] bg-[#141915] text-[#6d766c]"
                : "cursor-not-allowed border border-[#d8d5ca] bg-[#efece3] text-[#8f938a]"
          }`}
        >
          <StopSquareIcon />
          Stop Sound
        </button>

        {audioState.enabled ? (
          <button
            type="button"
            disabled={savingPreference}
            onClick={handleMute}
            title="Stop any active sound and disable future automatic alert sounds"
            className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-60 ${
              isDark
                ? "border-[#38463a] bg-[#202820] text-[#f2efe8] hover:border-amber-400 hover:text-amber-300"
                : "border-[#252923]/30 bg-white text-[#171916] hover:border-amber-600 hover:text-amber-800"
            }`}
          >
            <SpeakerMuteIcon />
            Mute Sound
          </button>
        ) : null}

        {(!audioState.enabled ||
          audioState.status === "SOUND BLOCKED" ||
          audioState.status === "SOUND ERROR") && (
          <button
            type="button"
            disabled={savingPreference}
            onClick={handleEnable}
            title="Enable and unlock sound playback for future abnormal events"
            className="inline-flex items-center gap-2 rounded-xl bg-[#378d6b] px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-wider text-white transition-colors hover:bg-[#2c7558] disabled:opacity-60"
          >
            <SpeakerOnIcon />
            Enable Sound
          </button>
        )}
      </div>

      {/* Volume Slider (0% - 100%) */}
      <div className={`mt-5 rounded-xl border p-4 ${subSurface}`}>
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="caregiver-alert-volume"
            className="text-xs font-bold uppercase tracking-wider"
          >
            Alarm Volume
          </label>
          <span className="font-mono text-xs font-bold">
            {displayedVolume}%
          </span>
        </div>

        <input
          id="caregiver-alert-volume"
          type="range"
          min={0}
          max={100}
          step={1}
          value={displayedVolume}
          onChange={(e) => {
            const next = Number(e.target.value);
            setIsDraggingSlider(true);
            setSliderDraft(next);
            setAlertVolume(next);
          }}
          onPointerUp={() => {
            if (isDraggingSlider) {
              setIsDraggingSlider(false);
              void commitAlertVolume(sliderDraft);
            }
          }}
          onBlur={() => {
            if (isDraggingSlider) {
              setIsDraggingSlider(false);
              void commitAlertVolume(sliderDraft);
            }
          }}
          onKeyUp={(e) => {
            if (
              e.key === "ArrowLeft" ||
              e.key === "ArrowRight" ||
              e.key === "ArrowUp" ||
              e.key === "ArrowDown" ||
              e.key === "Home" ||
              e.key === "End"
            ) {
              setIsDraggingSlider(false);
              void commitAlertVolume(displayedVolume);
            }
          }}
          className="mt-2.5 h-2 w-full cursor-pointer appearance-none rounded-lg bg-[#378d6b]/30 accent-[#378d6b]"
        />

        <div
          className={`mt-1.5 flex justify-between font-mono text-[10px] ${
            isDark ? "text-[#8b948a]" : "text-[#62665e]"
          }`}
        >
          <span>0%</span>
          <span>50%</span>
          <span>100%</span>
        </div>
      </div>

      <p
        className={`mt-4 text-xs leading-relaxed ${
          isDark ? "text-[#8b948a]" : "text-[#62665e]"
        }`}
      >
        <strong>Stop Sound</strong> silences the active alarm for this event
        while keeping future alerts enabled. <strong>Mute Sound</strong>{" "}
        silences current and future alarms without disabling visual alerts or
        LSTM monitoring.
      </p>
    </section>
  );
}

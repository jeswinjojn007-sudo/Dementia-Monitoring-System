"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ref, onValue, update } from "firebase/database";
import { db } from "@/lib/firebase";
import { useTheme } from "@/components/theme-provider";
import { useAuth } from "@/components/auth-provider";
import {
  DWELL_ROOMS,
  MIN_DWELL_SECONDS,
  convertAndValidateDwellInput,
  formatSecondsForDisplay,
  type DwellRoomKey,
  type DwellThresholds,
  type DwellUnit,
} from "@/lib/dwell-time";

interface RoomDraftState {
  inputValue: string;
  unit: DwellUnit;
  dirty: boolean;
}

interface RoomStatusState {
  saving: boolean;
  error: string | null;
  success: string | null;
}

interface Esp32EchoState {
  connected: boolean;
  w_thresh?: number;
  l_thresh?: number;
  k_thresh?: number;
}

function RoomIcon({ roomKey }: { roomKey: DwellRoomKey }) {
  if (roomKey === "washroom") {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        className="h-5 w-5"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M12 3.5c-3.5 4.3-5.5 7.2-5.5 10a5.5 5.5 0 0 0 11 0c0-2.8-2-5.7-5.5-10Z"
        />
      </svg>
    );
  }
  if (roomKey === "living_room") {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        className="h-5 w-5"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M4 11V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3M3 11h18v5H3v-5Zm2 5v2m14-2v2"
        />
      </svg>
    );
  }
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      className="h-5 w-5"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M5 10h14M6 10v7a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-7M9 6h6m-3-2v2"
      />
    </svg>
  );
}

interface DwellTimeSettingsViewProps {
  /** Compact mode when embedded inside AdminCommandCenter */
  embedded?: boolean;
}

export function DwellTimeSettingsView({
  embedded = false,
}: DwellTimeSettingsViewProps) {
  const { isDark } = useTheme();
  const { user, profile, registerCleanup } = useAuth();

  const isAuthorizedAdmin = Boolean(
    user && profile && profile.active && profile.role === "admin",
  );

  const [savedThresholds, setSavedThresholds] = useState<DwellThresholds>({
    washroom: 60,
    living_room: 60,
    kitchen: 60,
  });

  const [drafts, setDrafts] = useState<Record<DwellRoomKey, RoomDraftState>>({
    washroom: { inputValue: "1", unit: "minutes", dirty: false },
    living_room: { inputValue: "1", unit: "minutes", dirty: false },
    kitchen: { inputValue: "1", unit: "minutes", dirty: false },
  });

  const [roomStatus, setRoomStatus] = useState<
    Record<DwellRoomKey, RoomStatusState>
  >({
    washroom: { saving: false, error: null, success: null },
    living_room: { saving: false, error: null, success: null },
    kitchen: { saving: false, error: null, success: null },
  });

  const [esp32Echo, setEsp32Echo] = useState<Esp32EchoState>({
    connected: false,
  });

  const [loadingInitial, setLoadingInitial] = useState(true);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [dataWarning, setDataWarning] = useState<string | null>(null);
  const [listenerGeneration, setListenerGeneration] = useState(0);

  const draftsRef = useRef(drafts);
  useEffect(() => {
    draftsRef.current = drafts;
  }, [drafts]);

  const parseThresholdField = useCallback(
    (raw: unknown, fallback: number): { value: number; invalid: boolean } => {
      const num = Number(raw);
      if (Number.isFinite(num) && num >= MIN_DWELL_SECONDS) {
        return { value: Math.round(num), invalid: false };
      }
      return { value: fallback, invalid: raw !== undefined && raw !== null };
    },
    [],
  );

  useEffect(() => {
    const thresholdsRef = ref(db, "Dementia2k26/thresholds");
    const sensorDataRef = ref(db, "Dementia2k26/data");

    const unsubThresholds = onValue(
      thresholdsRef,
      (snap) => {
        const val = snap.val() as Record<string, unknown> | null;
        setConnectionError(null);

        if (!val || typeof val !== "object") {
          setDataWarning(
            "No saved thresholds found in Dementia2k26/thresholds. Showing default 60-second baselines until saved.",
          );
          setLoadingInitial(false);
          return;
        }

        const wParsed = parseThresholdField(val.washroom, 60);
        const lRaw =
          val.living_room !== undefined ? val.living_room : val.living;
        const lParsed = parseThresholdField(lRaw, 60);
        const kParsed = parseThresholdField(val.kitchen, 60);

        if (wParsed.invalid || lParsed.invalid || kParsed.invalid) {
          setDataWarning(
            "One or more Firebase threshold values were missing or malformed and fell back safely to 60 seconds.",
          );
        } else {
          setDataWarning(null);
        }

        const nextSaved: DwellThresholds = {
          washroom: wParsed.value,
          living_room: lParsed.value,
          kitchen: kParsed.value,
        };

        setSavedThresholds(nextSaved);

        setDrafts((prev) => {
          const updated = { ...prev };
          (Object.keys(nextSaved) as DwellRoomKey[]).forEach((roomKey) => {
            if (!prev[roomKey].dirty) {
              const formatted = formatSecondsForDisplay(nextSaved[roomKey]);
              updated[roomKey] = {
                inputValue: formatted.inputValue,
                unit: formatted.unit,
                dirty: false,
              };
            }
          });
          return updated;
        });

        setLoadingInitial(false);
      },
      (err) => {
        setLoadingInitial(false);
        setConnectionError(
          `Unable to connect to Firebase Realtime Database (${err.message}). Check your network connection and retry.`,
        );
      },
    );

    const unsubSensorData = onValue(
      sensorDataRef,
      (snap) => {
        const val = snap.val() as Record<string, unknown> | null;
        if (!val || typeof val !== "object") {
          setEsp32Echo({ connected: false });
          return;
        }
        setEsp32Echo({
          connected: true,
          w_thresh: typeof val.w_thresh === "number" ? val.w_thresh : undefined,
          l_thresh: typeof val.l_thresh === "number" ? val.l_thresh : undefined,
          k_thresh: typeof val.k_thresh === "number" ? val.k_thresh : undefined,
        });
      },
      () => {
        setEsp32Echo({ connected: false });
      },
    );

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      unsubThresholds();
      unsubSensorData();
    };

    const unregister = registerCleanup(cleanup);
    return () => {
      unregister();
      cleanup();
    };
  }, [listenerGeneration, parseThresholdField, registerCleanup]);

  const handleRetryConnection = () => {
    setLoadingInitial(true);
    setConnectionError(null);
    setListenerGeneration((n) => n + 1);
  };

  const handleInputChange = (roomKey: DwellRoomKey, nextValue: string) => {
    setDrafts((prev) => ({
      ...prev,
      [roomKey]: {
        ...prev[roomKey],
        inputValue: nextValue,
        dirty: true,
      },
    }));
    setRoomStatus((prev) => ({
      ...prev,
      [roomKey]: { ...prev[roomKey], error: null, success: null },
    }));
  };

  const handleUnitChange = (roomKey: DwellRoomKey, nextUnit: DwellUnit) => {
    setDrafts((prev) => ({
      ...prev,
      [roomKey]: {
        ...prev[roomKey],
        unit: nextUnit,
        dirty: true,
      },
    }));
    setRoomStatus((prev) => ({
      ...prev,
      [roomKey]: { ...prev[roomKey], error: null, success: null },
    }));
  };

  const handleSaveRoom = async (roomKey: DwellRoomKey, roomTitle: string) => {
    if (!isAuthorizedAdmin) {
      setRoomStatus((prev) => ({
        ...prev,
        [roomKey]: {
          saving: false,
          error:
            "Access denied: only authorized Admin accounts can modify dwell-time thresholds.",
          success: null,
        },
      }));
      return;
    }

    if (roomStatus[roomKey].saving) return;

    const currentDraft = draftsRef.current[roomKey];
    const validation = convertAndValidateDwellInput(
      currentDraft.inputValue,
      currentDraft.unit,
    );

    if (!validation.valid) {
      setRoomStatus((prev) => ({
        ...prev,
        [roomKey]: {
          saving: false,
          error: validation.error,
          success: null,
        },
      }));
      return;
    }

    setRoomStatus((prev) => ({
      ...prev,
      [roomKey]: {
        saving: true,
        error: null,
        success: null,
      },
    }));

    try {
      await update(ref(db, "Dementia2k26/thresholds"), {
        [roomKey]: validation.seconds,
      });

      setSavedThresholds((prev) => ({
        ...prev,
        [roomKey]: validation.seconds,
      }));

      setDrafts((prev) => ({
        ...prev,
        [roomKey]: {
          inputValue: String(validation.numericInput),
          unit: validation.unit,
          dirty: false,
        },
      }));

      setRoomStatus((prev) => ({
        ...prev,
        [roomKey]: {
          saving: false,
          error: null,
          success: `${roomTitle} threshold saved as ${validation.seconds} Seconds.`,
        },
      }));
    } catch (err) {
      const message =
        err instanceof Error && err.message.includes("PERMISSION_DENIED")
          ? "Permission denied by Firebase Security Rules. Only active Admins can update thresholds."
          : "Unable to save the threshold. Please check your connection.";

      setRoomStatus((prev) => ({
        ...prev,
        [roomKey]: {
          saving: false,
          error: message,
          success: null,
        },
      }));
    }
  };

  const getEsp32RoomConfirmation = (
    roomKey: DwellRoomKey,
    savedSeconds: number,
  ): { confirmed: boolean; label: string } => {
    if (!esp32Echo.connected) {
      return {
        confirmed: false,
        label: "ESP32 offline · Saved in Firebase (will apply on reconnect)",
      };
    }

    const echoed =
      roomKey === "washroom"
        ? esp32Echo.w_thresh
        : roomKey === "living_room"
          ? esp32Echo.l_thresh
          : esp32Echo.k_thresh;

    if (echoed === savedSeconds) {
      return {
        confirmed: true,
        label: `Confirmed active on ESP32 (${echoed}s)`,
      };
    }

    return {
      confirmed: false,
      label:
        echoed !== undefined
          ? `Awaiting ESP32 sync (node currently reports ${echoed}s)`
          : "Saved in Firebase · Awaiting ESP32 confirmation",
    };
  };

  const cardSurface = isDark
    ? "border-[#26332a] bg-[#161e18]"
    : "border-[#d8dcd2] bg-[#fafbf8] shadow-xs";

  const subSurface = isDark
    ? "border-[#26332a] bg-[#111713]"
    : "border-[#d8dcd2] bg-[#f4f6f1]";

  const inputSurface = isDark
    ? "border-[#2c3b30] bg-[#111713] text-[#eef2ec] placeholder:text-[#6e8073] focus:border-[#46a77e]"
    : "border-[#cfd5c8] bg-white text-[#171d18] placeholder:text-[#869188] focus:border-[#378d6b]";

  return (
    <div className="space-y-6">
      {/* Header */}
      {!embedded && (
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p
              className={`font-mono text-xs font-bold uppercase tracking-[0.2em] ${
                isDark ? "text-[#6eb795]" : "text-[#2f7d5d]"
              }`}
            >
              Room Threshold Configuration
            </p>
            <h1 className="mt-1.5 text-3xl font-bold tracking-tight">
              Dwell Time Settings
            </h1>
            <p
              className={`mt-2 max-w-2xl text-sm leading-relaxed ${
                isDark ? "text-[#a8b0a7]" : "text-[#555a52]"
              }`}
            >
              {isAuthorizedAdmin
                ? "Configure the maximum time a patient can spend in each monitored room before a dwell-time alert is generated."
                : "Active maximum dwell-time limits configured per monitored room before a dwell-time alert is generated."}
            </p>
          </div>

          <div
            className={`inline-flex items-center gap-2 self-start rounded-xl border px-3.5 py-2 font-mono text-xs ${subSurface}`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                esp32Echo.connected
                  ? "animate-pulse bg-[#46a77e]"
                  : "bg-amber-500"
              }`}
            />
            <span>
              {esp32Echo.connected
                ? "ESP32 Telemetry Online"
                : "ESP32 Offline · Firebase Ready"}
            </span>
          </div>
        </div>
      )}

      {/* Role Permission Notice for Caregivers */}
      {!isAuthorizedAdmin && (
        <div
          role="note"
          className={`rounded-xl border px-4 py-3 text-xs leading-relaxed ${
            isDark
              ? "border-[#2c3b30] bg-[#161e18] text-[#b7cfc0]"
              : "border-[#cfd5c8] bg-[#f4f6f1] text-[#3c473e]"
          }`}
        >
          <strong className="font-mono uppercase">Read-Only View:</strong> You
          are signed in as a <strong>Caregiver</strong>. You can monitor the
          active room dwell-time limits below; only authorized{" "}
          <strong>Admin</strong> accounts can modify and save thresholds.
        </div>
      )}

      {/* Firebase Connection Error with Retry */}
      {connectionError && (
        <div
          role="alert"
          className={`flex flex-col justify-between gap-3 rounded-xl border px-4 py-3.5 text-sm sm:flex-row sm:items-center ${
            isDark
              ? "border-rose-500/50 bg-rose-500/15 text-rose-300"
              : "border-rose-300 bg-rose-50 text-rose-800"
          }`}
        >
          <span>{connectionError}</span>
          <button
            type="button"
            onClick={handleRetryConnection}
            className="shrink-0 rounded-lg bg-rose-600 px-3.5 py-1.5 font-mono text-xs font-bold uppercase text-white hover:bg-rose-500"
          >
            Retry Connection
          </button>
        </div>
      )}

      {/* Malformed / Missing Data Warning */}
      {dataWarning && !connectionError && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-xs ${
            isDark
              ? "border-amber-500/40 bg-amber-500/10 text-amber-200"
              : "border-amber-300 bg-amber-50 text-amber-900"
          }`}
        >
          {dataWarning}
        </div>
      )}

      {/* Loading Indicator */}
      {loadingInitial ? (
        <div className="grid gap-5 md:grid-cols-3">
          {DWELL_ROOMS.map((room) => (
            <div
              key={room.key}
              className={`animate-pulse rounded-2xl border p-6 ${cardSurface}`}
            >
              <div className="h-4 w-32 rounded bg-current/10" />
              <div className="mt-5 h-24 w-full rounded-xl bg-current/10" />
            </div>
          ))}
        </div>
      ) : (
        /* Three Room Configuration Cards */
        <div className="grid gap-6 md:grid-cols-3">
          {DWELL_ROOMS.map((room) => {
            const draft = drafts[room.key];
            const status = roomStatus[room.key];
            const savedSeconds = savedThresholds[room.key];
            const formattedSaved = formatSecondsForDisplay(savedSeconds);
            const preview = convertAndValidateDwellInput(
              draft.inputValue,
              draft.unit,
            );
            const espSync = getEsp32RoomConfirmation(room.key, savedSeconds);

            return (
              <article
                key={room.key}
                className={`flex flex-col justify-between rounded-2xl border p-6 transition-colors ${cardSurface}`}
              >
                <div>
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                          isDark
                            ? "border-[#378d6b]/40 bg-[#1a3326] text-[#7ee0b4]"
                            : "border-[#9fd1ba] bg-[#e4f2eb] text-[#1d5c43]"
                        }`}
                      >
                        <RoomIcon roomKey={room.key} />
                      </span>
                      <div>
                        <h2 className="font-mono text-xs font-bold tracking-wider text-[#378d6b] dark:text-[#6eb795]">
                          {room.uppercaseTitle}
                        </h2>
                        <p className="text-lg font-bold tracking-tight">
                          {room.title}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold ${subSurface}`}
                    >
                      {room.gpio}
                    </span>
                  </div>

                  {/* Admin-Only Duration & Unit Inputs */}
                  {isAuthorizedAdmin && (
                    <div className="mt-5 space-y-4">
                      <div>
                        <label
                          htmlFor={`dwell-duration-${room.key}`}
                          className="block text-xs font-bold uppercase tracking-wider"
                        >
                          Enter Duration:
                        </label>
                        <input
                          id={`dwell-duration-${room.key}`}
                          type="number"
                          inputMode="decimal"
                          step="any"
                          min="0"
                          disabled={status.saving}
                          value={draft.inputValue}
                          onChange={(e) =>
                            handleInputChange(room.key, e.target.value)
                          }
                          placeholder="e.g. 60 or 2"
                          className={`mt-1.5 w-full rounded-xl border px-3.5 py-2.5 font-mono text-sm font-bold outline-none transition-colors disabled:cursor-not-allowed disabled:opacity-65 ${inputSurface}`}
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={`dwell-unit-${room.key}`}
                          className="block text-xs font-bold uppercase tracking-wider"
                        >
                          Select Unit:
                        </label>
                        <select
                          id={`dwell-unit-${room.key}`}
                          disabled={status.saving}
                          value={draft.unit}
                          onChange={(e) =>
                            handleUnitChange(
                              room.key,
                              e.target.value as DwellUnit,
                            )
                          }
                          className={`mt-1.5 w-full rounded-xl border px-3.5 py-2.5 text-sm font-semibold outline-none transition-colors disabled:cursor-not-allowed disabled:opacity-65 ${inputSurface}`}
                        >
                          <option value="seconds">Seconds</option>
                          <option value="minutes">Minutes</option>
                        </select>
                      </div>

                      {/* Live Conversion Preview */}
                      <div
                        className={`flex items-center justify-between rounded-lg border px-3 py-2 font-mono text-xs ${subSurface}`}
                      >
                        <span className="opacity-75">Converted Value:</span>
                        <span
                          className={`font-bold ${
                            preview.valid
                              ? isDark
                                ? "text-[#7ee0b4]"
                                : "text-[#1a5e42]"
                              : "text-rose-500"
                          }`}
                        >
                          {preview.valid
                            ? `${preview.seconds} Seconds`
                            : "Invalid input"}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Duration Summary & ESP32 Sync Status (Shown to Both Admin & Caregiver) */}
                  <div
                    className={`mt-5 space-y-2.5 rounded-xl border p-4 ${subSurface}`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span
                        className={`text-xs font-semibold ${
                          isDark ? "text-[#8fa093]" : "text-[#58635a]"
                        }`}
                      >
                        Configured Duration:
                      </span>
                      <span className="font-mono text-base font-bold">
                        {formattedSaved.humanLabel}
                      </span>
                    </div>

                    <div className="flex items-baseline justify-between gap-2">
                      <span
                        className={`text-xs font-semibold ${
                          isDark ? "text-[#8fa093]" : "text-[#58635a]"
                        }`}
                      >
                        Current Threshold:
                      </span>
                      <span
                        className={`font-mono text-sm font-bold ${
                          isDark ? "text-[#7ee0b4]" : "text-[#1a5e42]"
                        }`}
                      >
                        {savedSeconds} Seconds
                      </span>
                    </div>

                    <div
                      className={`mt-2 flex items-center gap-2 border-t pt-2.5 font-mono text-[11px] ${
                        isDark ? "border-[#26332a]" : "border-[#d8dcd2]"
                      }`}
                    >
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          espSync.confirmed ? "bg-[#46a77e]" : "bg-amber-500"
                        }`}
                      />
                      <span className="opacity-85">{espSync.label}</span>
                    </div>
                  </div>

                  {/* Admin Validation / Save Feedback */}
                  {isAuthorizedAdmin && status.error && (
                    <p
                      role="alert"
                      className={`mt-3 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                        isDark
                          ? "border-rose-500/50 bg-rose-500/15 text-rose-300"
                          : "border-rose-300 bg-rose-50 text-rose-800"
                      }`}
                    >
                      {status.error}
                    </p>
                  )}

                  {isAuthorizedAdmin && status.success && (
                    <p
                      role="status"
                      className={`mt-3 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                        isDark
                          ? "border-[#378d6b] bg-[#173024] text-[#8ce0b8]"
                          : "border-[#8ecba9] bg-[#dff2e9] text-[#1a5e42]"
                      }`}
                    >
                      {status.success}
                    </p>
                  )}
                </div>

                {/* Admin Save Button */}
                {isAuthorizedAdmin && (
                  <button
                    type="button"
                    disabled={status.saving}
                    onClick={() => handleSaveRoom(room.key, room.title)}
                    className="mt-5 w-full rounded-xl bg-[#378d6b] px-4 py-3 font-mono text-xs font-bold uppercase tracking-wider text-white transition-colors hover:bg-[#2c7558] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {status.saving
                      ? `SAVING ${room.title.toUpperCase()}...`
                      : "SAVE SETTINGS"}
                  </button>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

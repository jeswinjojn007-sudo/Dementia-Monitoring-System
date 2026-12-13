"use client";

import Link from "next/link";
import {
  MovementRouteTimeline,
  RoomGlyph,
} from "@/components/movement-route-timeline";
import {
  formatInboxTimestamp,
  formatLstmScore,
  REASON_UNAVAILABLE_TEXT,
  resolveInboxRoomDisplay,
  resolveSynchronizedEventRoom,
  type InboxAlertRecord,
} from "@/lib/alert-inbox";
import type { AssessmentData, SensorData } from "@/components/dashboard-shell";

interface AbnormalAlertPanelProps {
  isDark: boolean;
  assessment: AssessmentData | null;
  sensorData: SensorData | null;
  eventRecord: InboxAlertRecord | null;
  isDwellAlert: boolean;
  isPlayingSound: boolean;
  onStopSound: () => void;
  onAcknowledge: () => void;
}

export function AbnormalAlertPanel({
  isDark,
  assessment,
  sensorData,
  eventRecord,
  isDwellAlert,
  isPlayingSound,
  onStopSound,
  onAcknowledge,
}: AbnormalAlertPanelProps) {
  const classification = (
    eventRecord?.final_prediction ||
    assessment?.final_prediction ||
    (isDwellAlert ? "DWELL ALERT" : "ABNORMAL")
  )
    .trim()
    .toUpperCase();

  const isHighAbnormal = classification === "ABNORMAL";
  const isHighSeverity = isHighAbnormal || isDwellAlert;

  // Prefer the frozen event record from Dementia2k26/inbox so subsequent room transitions
  // never overwrite the room/route of the active abnormal event.
  const effectiveRoute = eventRecord?.route ?? assessment?.route ?? null;
  const effectiveRawRoom =
    eventRecord?.current_room !== undefined
      ? eventRecord.current_room
      : resolveSynchronizedEventRoom(sensorData?.c_pos ?? null, effectiveRoute);

  const roomDisplay = resolveInboxRoomDisplay(effectiveRawRoom);
  const advisoryText =
    eventRecord?.lstm_advisory ?? assessment?.lstm_advisory ?? "Not available";
  const normalScoreText = formatLstmScore(
    eventRecord?.lstm_normal_score ?? assessment?.lstm_normal_score ?? null,
  );
  const abnormalScoreText = formatLstmScore(
    eventRecord?.lstm_abnormal_score ?? assessment?.lstm_abnormal_score ?? null,
  );
  const reasonText =
    eventRecord?.reason ??
    assessment?.reason ??
    (isDwellAlert
      ? `Extended dwell detected in ${sensorData?.c_pos ?? "room"} (${sensorData?.t_spend ?? 0}s).`
      : REASON_UNAVAILABLE_TEXT);
  const timestampText = formatInboxTimestamp(
    eventRecord?.timestamp ?? assessment?.updated_at ?? null,
  );

  const subCardClass = isHighSeverity
    ? isDark
      ? "border-[#5e2b2b] bg-[#1b1111]"
      : "border-[#e6b3b3] bg-white"
    : isDark
      ? "border-[#634b1e] bg-[#1c180e]"
      : "border-[#e6cf98] bg-white";

  return (
    <section
      role="alert"
      aria-labelledby="abnormal-alert-heading"
      className={`rounded-3xl border-2 p-5 shadow-md sm:p-7 print:hidden ${
        isHighSeverity
          ? isDark
            ? "border-[#d64545] bg-[#261414] text-[#f7d4d4]"
            : "border-[#d64545] bg-[#fdf3f3] text-[#6e1414]"
          : isDark
            ? "border-[#c9932c] bg-[#261f11] text-[#f7e4b2]"
            : "border-[#c9932c] bg-[#fef9ec] text-[#5e4106]"
      }`}
    >
      {/* Top Header: Title, Priority & Actions */}
      <div className="flex flex-col justify-between gap-4 border-b border-current/15 pb-5 lg:flex-row lg:items-start">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-full px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider ${
                isHighSeverity
                  ? "bg-[#d64545] text-white"
                  : "bg-[#e8b44c] text-[#291d05]"
              }`}
            >
              {isHighSeverity ? "HIGH PRIORITY" : "MEDIUM PRIORITY"}
            </span>

            <span
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider ${
                isHighSeverity
                  ? "border-[#d64545]/50 bg-[#d64545]/15 text-[#d64545]"
                  : "border-[#c9932c]/50 bg-[#c9932c]/15 text-[#b57f19]"
              }`}
            >
              Alert Type: {classification}
            </span>

            <span className="rounded-full border border-current/25 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider opacity-85">
              Status:{" "}
              {eventRecord?.acknowledged ? "ACKNOWLEDGED" : "UNACKNOWLEDGED"}
            </span>
          </div>

          <h2
            id="abnormal-alert-heading"
            className="pt-1 text-xl font-extrabold tracking-tight sm:text-2xl"
          >
            {isHighAbnormal
              ? "ABNORMAL MOVEMENT DETECTED"
              : isDwellAlert
                ? "ABNORMAL DWELL ALERT DETECTED"
                : "MEDIUM ABNORMAL MOVEMENT DETECTED"}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/dashboard/inbox"
            className={`rounded-full border px-4 py-2 text-xs font-bold uppercase tracking-wider transition-colors ${
              isDark
                ? "border-current/30 bg-black/20 hover:bg-black/40"
                : "border-current/30 bg-white/80 hover:bg-white"
            }`}
          >
            View in Inbox
          </Link>

          {isPlayingSound && (
            <button
              type="button"
              onClick={onStopSound}
              className="rounded-full border border-rose-500/70 bg-rose-500/20 px-4 py-2 text-xs font-bold uppercase tracking-wider text-rose-500 transition-colors hover:bg-rose-500 hover:text-white"
            >
              Stop Sound
            </button>
          )}

          <button
            type="button"
            onClick={onAcknowledge}
            className="rounded-full bg-[#d64545] px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white shadow-sm transition-colors hover:bg-[#b03030]"
          >
            Acknowledge Alert
          </button>
        </div>
      </div>

      {/* Main Content Grid: Current Room + Classification Info on Left, Complete Route Timeline on Right */}
      <div className="mt-5 grid gap-5 lg:grid-cols-12">
        {/* Left Column: Current Room, Classification, Reason & Timestamp */}
        <div className="space-y-4 lg:col-span-6">
          {/* Prominent Current Room Box */}
          <div className={`rounded-2xl border-2 p-4 sm:p-5 ${subCardClass}`}>
            <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] opacity-75">
              CURRENT ROOM
            </p>
            <div className="mt-2.5 flex items-center gap-3.5">
              <div
                className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${
                  isHighSeverity
                    ? "bg-[#d64545] text-white"
                    : "bg-[#e8b44c] text-[#291d05]"
                }`}
              >
                <RoomGlyph kind={roomDisplay.iconKind} className="h-6 w-6" />
              </div>
              <div>
                <p className="text-xl font-extrabold tracking-tight sm:text-2xl">
                  {roomDisplay.label}
                </p>
                <p className="text-xs opacity-75">
                  Patient location recorded for this alert event
                </p>
              </div>
            </div>
          </div>

          {/* Classification & LSTM Information */}
          <div className={`rounded-2xl border p-4 sm:p-5 ${subCardClass}`}>
            <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] opacity-75">
              CLASSIFICATION INFORMATION
            </p>

            <dl className="mt-3 grid grid-cols-2 gap-3 text-xs">
              <div>
                <dt className="font-bold uppercase opacity-70">
                  LSTM Advisory
                </dt>
                <dd className="mt-0.5 font-extrabold">{advisoryText}</dd>
              </div>

              <div>
                <dt className="font-bold uppercase opacity-70">Final Status</dt>
                <dd className="mt-0.5 font-extrabold">{classification}</dd>
              </div>

              <div>
                <dt className="font-bold uppercase opacity-70">
                  LSTM Normal Score
                </dt>
                <dd className="mt-0.5 font-mono font-semibold">
                  {normalScoreText}
                </dd>
              </div>

              <div>
                <dt className="font-bold uppercase opacity-70">
                  LSTM Abnormal Score
                </dt>
                <dd className="mt-0.5 font-mono font-semibold">
                  {abnormalScoreText}
                </dd>
              </div>
            </dl>
          </div>

          {/* Reason & Alert Timestamp */}
          <div className={`rounded-2xl border p-4 sm:p-5 ${subCardClass}`}>
            <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] opacity-75">
              REASON
            </p>
            <p className="mt-1.5 text-sm font-semibold leading-relaxed">
              {reasonText}
            </p>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-current/15 pt-3 text-xs">
              <span className="font-bold uppercase opacity-75">
                ALERT TIME:
              </span>
              <span className="font-mono font-bold">{timestampText}</span>
            </div>
          </div>
        </div>

        {/* Right Column: Complete Movement Route Timeline */}
        <div
          className={`rounded-2xl border p-4 sm:p-5 lg:col-span-6 ${subCardClass}`}
        >
          <p className="mb-3 text-[11px] font-extrabold uppercase tracking-[0.18em] opacity-75">
            COMPLETE MOVEMENT ROUTE
          </p>

          <MovementRouteTimeline
            route={effectiveRoute}
            currentRoom={effectiveRawRoom}
            isDark={isDark}
            tone={isHighSeverity ? "high" : "medium"}
            collapseThreshold={6}
          />
        </div>
      </div>
    </section>
  );
}

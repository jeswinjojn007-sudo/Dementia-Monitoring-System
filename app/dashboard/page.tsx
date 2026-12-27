"use client";

import { useMemo } from "react";
import Link from "next/link";
import { useTheme } from "@/components/theme-provider";
import { useAuth } from "@/components/auth-provider";
import { useDashboard } from "@/components/dashboard-shell";
import {
  MovementRouteTimeline,
  RoomGlyph,
} from "@/components/movement-route-timeline";
import {
  formatInboxTimestamp,
  formatLstmScore,
  resolveInboxRoomDisplay,
} from "@/lib/alert-inbox";

type CanonicalRoomKey = "BEDROOM" | "WASHROOM" | "LIVINGROOM" | "KITCHEN";

interface ExtendedSensorFields {
  occupied_b?: number;
  occupied_w?: number;
  occupied_l?: number;
  occupied_k?: number;
  sensor_enable_b?: number;
  sensor_enable_w?: number;
  sensor_enable_l?: number;
  sensor_enable_k?: number;
  last_transition?: string;
  transition_count?: number;
}

const HOUSE_TOPOLOGY: {
  key: CanonicalRoomKey;
  label: string;
  shortLabel: string;
}[] = [
  { key: "WASHROOM", label: "Washroom", shortLabel: "Washroom" },
  { key: "BEDROOM", label: "Bedroom", shortLabel: "Bedroom" },
  { key: "LIVINGROOM", label: "Living Room", shortLabel: "Living Room" },
  { key: "KITCHEN", label: "Kitchen", shortLabel: "Kitchen" },
];

function normalizeRoomKey(raw?: string | null): CanonicalRoomKey | null {
  if (!raw) return null;
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/[\s_-]+/g, "");
  if (cleaned === "BEDROOM" || cleaned === "BED") return "BEDROOM";
  if (cleaned === "WASHROOM" || cleaned === "BATHROOM" || cleaned === "TOILET")
    return "WASHROOM";
  if (cleaned === "LIVINGROOM" || cleaned === "LIVING" || cleaned === "HALL")
    return "LIVINGROOM";
  if (cleaned === "KITCHEN") return "KITCHEN";
  return null;
}

// Matches the 5 Route-Based Sensor Activation Rules:
// NIL -> [BEDROOM]
// BEDROOM -> [WASHROOM, LIVINGROOM]
// WASHROOM -> [BEDROOM]
// LIVINGROOM -> [BEDROOM, KITCHEN]
// KITCHEN -> [LIVINGROOM]
function getAllowedNextRooms(
  currentRoom: CanonicalRoomKey | null,
): CanonicalRoomKey[] {
  switch (currentRoom) {
    case "BEDROOM":
      return ["WASHROOM", "LIVINGROOM"];
    case "WASHROOM":
      return ["BEDROOM"];
    case "LIVINGROOM":
      return ["BEDROOM", "KITCHEN"];
    case "KITCHEN":
      return ["LIVINGROOM"];
    default:
      return ["BEDROOM"];
  }
}

function getRouteRuleSummary(currentRoom: CanonicalRoomKey | null): string {
  switch (currentRoom) {
    case "BEDROOM":
      return "Patient is in Bedroom → Washroom and Living Room sensors are ENABLED. Kitchen is DISABLED.";
    case "WASHROOM":
      return "Patient is in Washroom → Only Bedroom sensor is ENABLED to detect return.";
    case "LIVINGROOM":
      return "Patient is in Living Room → Bedroom and Kitchen sensors are ENABLED. Washroom is DISABLED.";
    case "KITCHEN":
      return "Patient is in Kitchen → Only Living Room sensor is ENABLED to detect return.";
    default:
      return "Monitoring not started (NIL) → Only Bedroom sensor is ENABLED to begin tracking.";
  }
}

function toUnitProbability(score?: number): number | null {
  if (typeof score !== "number" || !Number.isFinite(score)) return null;
  if (score >= 0 && score <= 1) return Math.round(score * 100);
  if (score > 1 && score <= 100) return Math.round(score);
  return null;
}

export default function CaregiverDashboardPage() {
  const { isDark } = useTheme();
  const { user, profile, loading: authLoading } = useAuth();
  const {
    sensorData,
    assessment,
    thresholds,
    settings,
    history,
    unreadInboxCount,
    isDwellAlert,
    getStatusBadgeStyle,
  } = useDashboard();

  const isAuthorized =
    Boolean(user && profile) &&
    (profile?.role === "caregiver" || profile?.role === "admin");

  const extendedSensor = sensorData as
    | (typeof sensorData & ExtendedSensorFields)
    | null;

  const activeRoomKey = useMemo(
    () => normalizeRoomKey(sensorData?.c_pos),
    [sensorData?.c_pos],
  );

  const allowedNextRooms = useMemo(
    () => getAllowedNextRooms(activeRoomKey),
    [activeRoomKey],
  );

  const rooms = useMemo(() => {
    const currentDwell = Number(sensorData?.t_spend ?? 0);

    const isSensorEnabled = (
      key: CanonicalRoomKey,
      espFlag?: number,
    ): boolean => {
      if (typeof espFlag === "number") {
        return espFlag === 1;
      }
      return allowedNextRooms.includes(key);
    };

    return [
      {
        key: "BEDROOM" as CanonicalRoomKey,
        title: "Bedroom",
        subtitle: "Baseline Rest Zone (GPIO 13)",
        rawPirHigh: Number(sensorData?.b ?? 0) === 1,
        isCurrent:
          activeRoomKey === "BEDROOM" ||
          Number(extendedSensor?.occupied_b ?? 0) === 1,
        isPathEnabled: isSensorEnabled(
          "BEDROOM",
          extendedSensor?.sensor_enable_b,
        ),
        dwellSeconds: activeRoomKey === "BEDROOM" ? currentDwell : 0,
        limitSeconds: settings.bedroom_reset_seconds,
        limitLabel: `${settings.bedroom_reset_seconds}s reset window`,
        isSafeZone: true,
        iconKind: resolveInboxRoomDisplay("BEDROOM").iconKind,
      },
      {
        key: "WASHROOM" as CanonicalRoomKey,
        title: "Washroom",
        subtitle: "Connected to Bedroom (GPIO 23)",
        rawPirHigh: Number(sensorData?.w ?? 0) === 1,
        isCurrent:
          activeRoomKey === "WASHROOM" ||
          Number(extendedSensor?.occupied_w ?? 0) === 1,
        isPathEnabled: isSensorEnabled(
          "WASHROOM",
          extendedSensor?.sensor_enable_w,
        ),
        dwellSeconds: activeRoomKey === "WASHROOM" ? currentDwell : 0,
        limitSeconds: thresholds.washroom,
        limitLabel: `${thresholds.washroom}s max dwell`,
        isSafeZone: false,
        iconKind: resolveInboxRoomDisplay("WASHROOM").iconKind,
      },
      {
        key: "LIVINGROOM" as CanonicalRoomKey,
        title: "Living Room",
        subtitle: "Hub: Bedroom ↔ Kitchen (GPIO 22)",
        rawPirHigh: Number(sensorData?.l ?? 0) === 1,
        isCurrent:
          activeRoomKey === "LIVINGROOM" ||
          Number(extendedSensor?.occupied_l ?? 0) === 1,
        isPathEnabled: isSensorEnabled(
          "LIVINGROOM",
          extendedSensor?.sensor_enable_l,
        ),
        dwellSeconds: activeRoomKey === "LIVINGROOM" ? currentDwell : 0,
        limitSeconds: thresholds.living_room,
        limitLabel: `${thresholds.living_room}s max dwell`,
        isSafeZone: false,
        iconKind: resolveInboxRoomDisplay("LIVINGROOM").iconKind,
      },
      {
        key: "KITCHEN" as CanonicalRoomKey,
        title: "Kitchen",
        subtitle: "Connected to Living Room (GPIO 21)",
        rawPirHigh: Number(sensorData?.k ?? 0) === 1,
        isCurrent:
          activeRoomKey === "KITCHEN" ||
          Number(extendedSensor?.occupied_k ?? 0) === 1,
        isPathEnabled: isSensorEnabled(
          "KITCHEN",
          extendedSensor?.sensor_enable_k,
        ),
        dwellSeconds: activeRoomKey === "KITCHEN" ? currentDwell : 0,
        limitSeconds: thresholds.kitchen,
        limitLabel: `${thresholds.kitchen}s max dwell`,
        isSafeZone: false,
        iconKind: resolveInboxRoomDisplay("KITCHEN").iconKind,
      },
    ];
  }, [
    sensorData,
    extendedSensor,
    activeRoomKey,
    allowedNextRooms,
    settings.bedroom_reset_seconds,
    thresholds.washroom,
    thresholds.living_room,
    thresholds.kitchen,
  ]);

  const cardSurface = isDark
    ? "border-[#2c352d] bg-[#1a201b]"
    : "border-[#d8d5ca] bg-[#f8f6f0]";

  const subSurface = isDark
    ? "border-[#2c352d] bg-[#141915]"
    : "border-[#e3e0d6] bg-[#f2efe8]";

  if (!authLoading && !isAuthorized) {
    return (
      <div
        role="alert"
        className={`rounded-2xl border-2 p-8 text-center ${
          isDark
            ? "border-[#8f3232] bg-[#2a1515] text-[#f5bcbc]"
            : "border-[#e0a8a8] bg-[#fdf2f2] text-[#8c1d1d]"
        }`}
      >
        <p className="text-xs font-bold uppercase tracking-[0.2em]">
          Access Denied
        </p>
        <h1 className="mt-2 text-2xl font-semibold">
          Authorized Caregiver or Admin Access Required
        </h1>
        <p className="mt-2 text-sm opacity-85">
          Sign in with an authorized account to monitor live room telemetry and
          LSTM predictions.
        </p>
      </div>
    );
  }

  const activeRoomDisplay = resolveInboxRoomDisplay(sensorData?.c_pos ?? null);
  const prediction = assessment?.final_prediction ?? "MONITORING";
  const isAbnormal = prediction === "ABNORMAL";
  const isMedium = prediction === "MEDIUM ABNORMAL";

  const normalPct = toUnitProbability(assessment?.lstm_normal_score);
  const abnormalPct = toUnitProbability(assessment?.lstm_abnormal_score);
  const lastUpdatedText = assessment?.updated_at
    ? formatInboxTimestamp(assessment.updated_at)
    : "Live ESP32 sync";

  const effectiveRoute =
    assessment?.route && assessment.route.trim().length > 0
      ? assessment.route
      : extendedSensor?.last_transition &&
          extendedSensor.last_transition !== "NIL"
        ? extendedSensor.last_transition.replace(/>/g, " -> ")
        : sensorData?.c_pos && sensorData.c_pos !== "NIL"
          ? sensorData.c_pos
          : undefined;

  return (
    <div className="space-y-8">
      {/* Top Command Header */}
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <p
            className={`text-xs font-bold uppercase tracking-[0.2em] ${
              isDark ? "text-[#6eb795]" : "text-[#378d6b]"
            }`}
          >
            Real-Time Spatial &amp; Route-Filtered Telemetry
          </p>
          <h1 className="mt-1.5 text-3xl font-semibold tracking-[-0.03em]">
            Live Monitoring Command Center
          </h1>
          <p
            className={`mt-1.5 text-sm ${
              isDark ? "text-[#a8b0a7]" : "text-[#555a52]"
            }`}
          >
            Active night window{" "}
            <span className="font-mono font-semibold">
              {settings.night_window_start} – {settings.night_window_end}
            </span>{" "}
            · ESP32 status:{" "}
            <span className="font-semibold">
              {sensorData ? "Streaming Live" : "Waiting for Sensor Signal"}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/dashboard/inbox"
            className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-bold uppercase tracking-wider transition-colors ${
              unreadInboxCount > 0
                ? "border-[#d64545] bg-[#d64545] text-white hover:bg-[#b03030]"
                : isDark
                  ? "border-[#2c352d] bg-[#1a201b] text-[#f2efe8] hover:border-[#46a77e]"
                  : "border-[#d8d5ca] bg-[#f8f6f0] text-[#171916] hover:border-[#378d6b]"
            }`}
          >
            <span>Alert Inbox</span>
            {unreadInboxCount > 0 && (
              <span className="rounded-full bg-white/20 px-2 py-0.5 text-[11px]">
                {unreadInboxCount}
              </span>
            )}
          </Link>

          <Link
            href="/dashboard/analytics"
            className={`rounded-xl border px-4 py-2.5 text-xs font-bold uppercase tracking-wider transition-colors ${
              isDark
                ? "border-[#2c352d] bg-[#1a201b] text-[#f2efe8] hover:border-[#46a77e]"
                : "border-[#d8d5ca] bg-[#f8f6f0] text-[#171916] hover:border-[#378d6b]"
            }`}
          >
            Analytics
          </Link>

          <Link
            href="/dashboard/settings"
            className={`rounded-xl border px-4 py-2.5 text-xs font-bold uppercase tracking-wider transition-colors ${
              isDark
                ? "border-[#2c352d] bg-[#1a201b] text-[#f2efe8] hover:border-[#46a77e]"
                : "border-[#d8d5ca] bg-[#f8f6f0] text-[#171916] hover:border-[#378d6b]"
            }`}
          >
            Dwell Settings
          </Link>
        </div>
      </div>

      {/* Live Snapshot Strip */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <article className={`rounded-2xl border p-5 ${cardSurface}`}>
          <p
            className={`text-[11px] font-bold uppercase tracking-wider ${
              isDark ? "text-[#8b948a]" : "text-[#62665e]"
            }`}
          >
            Current Latched Room
          </p>
          <div className="mt-2.5 flex items-center gap-3">
            <span
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                isDwellAlert || isAbnormal
                  ? "bg-[#d64545]/15 text-[#d64545]"
                  : "bg-[#46a77e]/15 text-[#46a77e]"
              }`}
            >
              <RoomGlyph
                kind={activeRoomDisplay.iconKind}
                className="h-5 w-5"
              />
            </span>
            <div>
              <p className="text-xl font-bold tracking-tight">
                {sensorData?.c_pos === "NIL"
                  ? "Awaiting Bedroom"
                  : activeRoomDisplay.label}
              </p>
              <p
                className={`text-xs ${
                  isDark ? "text-[#8b948a]" : "text-[#62665e]"
                }`}
              >
                Next allowed:{" "}
                {allowedNextRooms
                  .map((r) => resolveInboxRoomDisplay(r).label)
                  .join(", ")}
              </p>
            </div>
          </div>
        </article>

        <article className={`rounded-2xl border p-5 ${cardSurface}`}>
          <p
            className={`text-[11px] font-bold uppercase tracking-wider ${
              isDark ? "text-[#8b948a]" : "text-[#62665e]"
            }`}
          >
            Continuous Dwell Timer
          </p>
          <p
            className={`mt-2 font-mono text-3xl font-bold ${
              isDwellAlert
                ? "text-[#d64545]"
                : isDark
                  ? "text-[#f2efe8]"
                  : "text-[#171916]"
            }`}
          >
            {sensorData?.t_spend ?? 0}s
          </p>
          <p
            className={`mt-1 text-xs ${
              isDwellAlert
                ? "font-semibold text-[#d64545]"
                : isDark
                  ? "text-[#8b948a]"
                  : "text-[#62665e]"
            }`}
          >
            {isDwellAlert
              ? "Dwell threshold exceeded!"
              : "Counts continuously until next valid room"}
          </p>
        </article>

        <article className={`rounded-2xl border p-5 ${cardSurface}`}>
          <p
            className={`text-[11px] font-bold uppercase tracking-wider ${
              isDark ? "text-[#8b948a]" : "text-[#62665e]"
            }`}
          >
            Valid Route Transitions
          </p>
          <p className="mt-2 font-mono text-3xl font-bold">
            {extendedSensor?.transition_count ?? assessment?.room_visits ?? 0}
          </p>
          <p
            className={`mt-1 truncate text-xs ${
              isDark ? "text-[#8b948a]" : "text-[#62665e]"
            }`}
          >
            Last: {extendedSensor?.last_transition ?? "NIL"}
          </p>
        </article>

        <article className={`rounded-2xl border p-5 ${cardSurface}`}>
          <p
            className={`text-[11px] font-bold uppercase tracking-wider ${
              isDark ? "text-[#8b948a]" : "text-[#62665e]"
            }`}
          >
            Behavior Classification
          </p>
          <div className="mt-2.5">
            <span
              className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider ${getStatusBadgeStyle(
                assessment?.final_prediction,
              )}`}
            >
              <span className="h-2 w-2 rounded-full bg-current" />
              {prediction}
            </span>
          </div>
          <p
            className={`mt-2 text-xs ${
              isDark ? "text-[#8b948a]" : "text-[#62665e]"
            }`}
          >
            Rule engine: {assessment?.rule_status ?? "Standby"}
          </p>
        </article>
      </section>

      {/* Route-Based Sensor Activation Topology */}
      <section className={`rounded-3xl border p-5 sm:p-6 ${cardSurface}`}>
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <div>
            <p
              className={`text-[11px] font-bold uppercase tracking-[0.18em] ${
                isDark ? "text-[#6eb795]" : "text-[#378d6b]"
              }`}
            >
              Route-Based Sensor Activation Logic
            </p>
            <h2 className="mt-0.5 text-lg font-bold tracking-tight">
              Allowed House Path &amp; Live 4-Room Dwell Monitors
            </h2>
          </div>
          <span
            className={`font-mono text-xs ${
              isDark ? "text-[#8b948a]" : "text-[#62665e]"
            }`}
          >
            {lastUpdatedText}
          </span>
        </div>

        {/* Active Route Rule Banner */}
        <div
          className={`mt-4 rounded-2xl border px-4 py-3 text-xs font-medium ${subSurface}`}
        >
          <span className="font-bold uppercase tracking-wider text-[#46a77e]">
            Active Path Rule:{" "}
          </span>
          <span>{getRouteRuleSummary(activeRoomKey)}</span>
        </div>

        {/* Connected Floorplan Path Strip: Washroom <-> Bedroom <-> Living Room <-> Kitchen */}
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2 sm:gap-3">
          {HOUSE_TOPOLOGY.map((node, index) => {
            const isOccupied = activeRoomKey === node.key;
            const isEnabled = allowedNextRooms.includes(node.key);
            return (
              <div key={node.key} className="flex items-center gap-2 sm:gap-3">
                <div
                  className={`flex items-center gap-2 rounded-xl border-2 px-3.5 py-2 text-xs font-bold transition-all ${
                    isOccupied
                      ? "border-[#46a77e] bg-[#46a77e] text-[#10251b] shadow-sm"
                      : isEnabled
                        ? isDark
                          ? "border-[#46a77e]/60 bg-[#17281f] text-[#9be0be]"
                          : "border-[#378d6b]/60 bg-[#e6f4ed] text-[#1d5c43]"
                        : isDark
                          ? "border-[#2c352d] bg-[#141915] text-[#6d756c] opacity-65"
                          : "border-[#e3e0d6] bg-[#f2efe8] text-[#8a8e85] opacity-70"
                  }`}
                >
                  <RoomGlyph
                    kind={resolveInboxRoomDisplay(node.key).iconKind}
                    className="h-4 w-4"
                  />
                  <span>{node.shortLabel}</span>
                  <span className="rounded px-1.5 py-0.5 text-[9px] uppercase tracking-wider bg-black/10">
                    {isOccupied
                      ? "Current"
                      : isEnabled
                        ? "Enabled"
                        : "Disabled"}
                  </span>
                </div>

                {index < HOUSE_TOPOLOGY.length - 1 && (
                  <span
                    aria-hidden="true"
                    className={`font-mono text-sm font-bold ${
                      isDark ? "text-[#6eb795]" : "text-[#378d6b]"
                    }`}
                  >
                    ↔
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* 4 Room Cards */}
        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {rooms.map((room) => {
            const ratio =
              room.limitSeconds > 0
                ? Math.min(
                    100,
                    Math.round((room.dwellSeconds / room.limitSeconds) * 100),
                  )
                : 0;
            const isOverLimit =
              !room.isSafeZone &&
              room.isCurrent &&
              room.dwellSeconds >= room.limitSeconds;
            const isWarning =
              !room.isSafeZone && room.isCurrent && !isOverLimit && ratio >= 75;

            return (
              <article
                key={room.key}
                className={`flex flex-col justify-between rounded-2xl border-2 p-4 transition-all ${
                  room.isCurrent
                    ? isOverLimit
                      ? isDark
                        ? "border-[#d64545] bg-[#241616]"
                        : "border-[#d64545] bg-[#fdf4f4]"
                      : isWarning
                        ? isDark
                          ? "border-[#c9932c] bg-[#221e14]"
                          : "border-[#c9932c] bg-[#fefbf2]"
                        : isDark
                          ? "border-[#46a77e] bg-[#16241d]"
                          : "border-[#378d6b] bg-[#ebf6f0]"
                    : room.isPathEnabled
                      ? isDark
                        ? "border-[#2e493b] bg-[#161e18]"
                        : "border-[#a7d4be] bg-[#f4faf6]"
                      : `${subSurface} border-transparent opacity-75`
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                          room.isCurrent
                            ? isOverLimit
                              ? "bg-[#d64545] text-white"
                              : "bg-[#46a77e] text-[#10251b]"
                            : room.isPathEnabled
                              ? "bg-[#46a77e]/20 text-[#46a77e]"
                              : isDark
                                ? "bg-[#222a23] text-[#8b948a]"
                                : "bg-[#e5e2d8] text-[#555a52]"
                        }`}
                      >
                        <RoomGlyph kind={room.iconKind} className="h-4 w-4" />
                      </span>
                      <div>
                        <h3 className="text-sm font-bold">{room.title}</h3>
                        <p
                          className={`text-[11px] ${
                            isDark ? "text-[#8b948a]" : "text-[#62665e]"
                          }`}
                        >
                          {room.subtitle}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                        room.isCurrent
                          ? isOverLimit
                            ? "bg-[#d64545] text-white"
                            : "bg-[#46a77e] text-[#10251b]"
                          : room.isPathEnabled
                            ? "bg-[#46a77e]/20 text-[#46a77e]"
                            : isDark
                              ? "bg-[#222a23] text-[#8b948a]"
                              : "bg-[#e5e2d8] text-[#62665e]"
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          room.isCurrent
                            ? isOverLimit
                              ? "animate-ping bg-white"
                              : "animate-pulse bg-[#10251b]"
                            : room.isPathEnabled
                              ? "bg-[#46a77e]"
                              : "bg-current opacity-50"
                        }`}
                      />
                      {room.isCurrent
                        ? "OCCUPIED"
                        : room.isPathEnabled
                          ? "ENABLED"
                          : "DISABLED"}
                    </span>
                  </div>

                  <div className="mt-4 flex items-baseline justify-between">
                    <span className="font-mono text-2xl font-bold">
                      {room.dwellSeconds}s
                    </span>
                    <span
                      className={`text-[11px] font-medium ${
                        isDark ? "text-[#8b948a]" : "text-[#62665e]"
                      }`}
                    >
                      {room.limitLabel}
                    </span>
                  </div>

                  <p
                    className={`mt-1 text-[10px] font-medium ${
                      isDark ? "text-[#8b948a]" : "text-[#62665e]"
                    }`}
                  >
                    PIR Pulse:{" "}
                    {room.rawPirHigh ? "HIGH (Motion)" : "LOW (Idle)"}
                  </p>
                </div>

                <div className="mt-3">
                  <div
                    className={`h-2 w-full overflow-hidden rounded-full ${
                      isDark ? "bg-[#263027]" : "bg-[#dcd9ce]"
                    }`}
                  >
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        isOverLimit
                          ? "bg-[#d64545]"
                          : isWarning
                            ? "bg-[#e8b44c]"
                            : "bg-[#46a77e]"
                      }`}
                      style={{
                        width: `${room.isCurrent ? Math.max(6, ratio) : 0}%`,
                      }}
                    />
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* LSTM Assessment & Current Episode Route */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <article
          className={`flex flex-col justify-between rounded-3xl border p-5 sm:p-6 lg:col-span-6 ${cardSurface}`}
        >
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p
                  className={`text-[11px] font-bold uppercase tracking-[0.18em] ${
                    isDark ? "text-[#6eb795]" : "text-[#378d6b]"
                  }`}
                >
                  Sequence Intelligence
                </p>
                <h2 className="mt-0.5 text-lg font-bold tracking-tight">
                  LSTM Model &amp; Rule Evaluation
                </h2>
              </div>

              <span
                className={`rounded-full px-3 py-1 text-[11px] font-bold uppercase ${
                  settings.lstm_enabled
                    ? "bg-[#46a77e]/20 text-[#46a77e]"
                    : "bg-[#e8b44c]/20 text-[#c9932c]"
                }`}
              >
                {settings.lstm_enabled ? "LSTM Online" : "LSTM Paused"}
              </span>
            </div>

            <div className={`mt-4 rounded-2xl border p-4 ${subSurface}`}>
              <p
                className={`text-[10px] font-bold uppercase tracking-wider ${
                  isDark ? "text-[#8b948a]" : "text-[#62665e]"
                }`}
              >
                Assessment Reasoning
              </p>
              <p className="mt-1 text-sm leading-relaxed">
                {assessment?.reason ||
                  "Monitoring nighttime room sequence for abnormal wandering or prolonged dwell."}
              </p>
              {assessment?.lstm_advisory && (
                <p
                  className={`mt-2 border-t pt-2 text-xs font-medium ${
                    isDark
                      ? "border-[#2c352d] text-[#6eb795]"
                      : "border-[#e3e0d6] text-[#378d6b]"
                  }`}
                >
                  LSTM Advisory: {assessment.lstm_advisory}
                </p>
              )}
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <div className="flex justify-between text-xs font-semibold">
                  <span>Normal Pattern Confidence</span>
                  <span className="font-mono">
                    {formatLstmScore(assessment?.lstm_normal_score)}
                  </span>
                </div>
                <div
                  className={`mt-1.5 h-2.5 w-full overflow-hidden rounded-full ${
                    isDark ? "bg-[#141915]" : "bg-[#e3e0d6]"
                  }`}
                >
                  <div
                    className="h-full rounded-full bg-[#46a77e] transition-all duration-300"
                    style={{ width: `${normalPct ?? 0}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs font-semibold">
                  <span>Abnormal Anomaly Score</span>
                  <span className="font-mono">
                    {formatLstmScore(assessment?.lstm_abnormal_score)}
                  </span>
                </div>
                <div
                  className={`mt-1.5 h-2.5 w-full overflow-hidden rounded-full ${
                    isDark ? "bg-[#141915]" : "bg-[#e3e0d6]"
                  }`}
                >
                  <div
                    className="h-full rounded-full bg-[#d64545] transition-all duration-300"
                    style={{ width: `${abnormalPct ?? 0}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div
            className={`mt-5 flex flex-wrap items-center justify-between gap-2 border-t pt-3.5 text-xs ${
              isDark
                ? "border-[#2c352d] text-[#8b948a]"
                : "border-[#e3e0d6] text-[#62665e]"
            }`}
          >
            <span>
              Decision Threshold:{" "}
              <strong className="font-mono text-current">
                {assessment?.lstm_threshold ?? "Auto"}
              </strong>
            </span>
            <span>
              Rule Status:{" "}
              <strong className="text-current">
                {assessment?.rule_status ?? "NORMAL"}
              </strong>
            </span>
          </div>
        </article>

        <article
          className={`flex flex-col justify-between rounded-3xl border p-5 sm:p-6 lg:col-span-6 ${cardSurface}`}
        >
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p
                  className={`text-[11px] font-bold uppercase tracking-[0.18em] ${
                    isDark ? "text-[#6eb795]" : "text-[#378d6b]"
                  }`}
                >
                  Active Episode Path
                </p>
                <h2 className="mt-0.5 text-lg font-bold tracking-tight">
                  Current Movement Sequence
                </h2>
              </div>

              <Link
                href="/dashboard/inbox"
                className={`text-xs font-bold underline-offset-4 hover:underline ${
                  isDark ? "text-[#6eb795]" : "text-[#378d6b]"
                }`}
              >
                View Past Alert Snapshots →
              </Link>
            </div>

            <p
              className={`mt-1.5 text-xs ${
                isDark ? "text-[#8b948a]" : "text-[#62665e]"
              }`}
            >
              Live progression of valid route-filtered room visits. Resets
              automatically after {settings.bedroom_reset_seconds}s in the
              Bedroom.
            </p>

            <div className={`mt-4 rounded-2xl border p-4 ${subSurface}`}>
              <MovementRouteTimeline
                route={effectiveRoute}
                currentRoom={sensorData?.c_pos}
                isDark={isDark}
                tone={isAbnormal ? "high" : "medium"}
                collapseThreshold={8}
              />
            </div>
          </div>

          <div
            className={`mt-5 flex flex-wrap items-center justify-between gap-2 border-t pt-3.5 text-xs ${
              isDark
                ? "border-[#2c352d] text-[#8b948a]"
                : "border-[#e3e0d6] text-[#62665e]"
            }`}
          >
            <span>
              Raw Route:{" "}
              <strong className="font-mono text-current">
                {effectiveRoute || "Awaiting transition"}
              </strong>
            </span>
            {isMedium || isAbnormal ? (
              <span className="font-bold text-[#d64545]">
                Attention Required
              </span>
            ) : (
              <span className="font-semibold text-[#46a77e]">
                Routine Trajectory
              </span>
            )}
          </div>
        </article>
      </section>

      {/* Live Console Output & Recent Room Transitions */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <article
          className={`rounded-3xl border p-5 sm:p-6 lg:col-span-7 ${cardSurface}`}
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold tracking-tight">
                Live Assessment Console
              </h2>
              <p
                className={`text-xs ${
                  isDark ? "text-[#8b948a]" : "text-[#62665e]"
                }`}
              >
                Direct output stream from the LSTM inference &amp; rule pipeline
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#46a77e]/15 px-3 py-1 font-mono text-[11px] font-bold text-[#46a77e]">
              <span className="h-2 w-2 animate-pulse rounded-full bg-[#46a77e]" />
              LIVE STREAM
            </span>
          </div>

          <pre className="mt-4 max-h-64 overflow-auto rounded-2xl border border-[#2c352d] bg-[#101411] p-4 font-mono text-xs leading-relaxed text-[#b7e4cc]">
            {assessment?.terminal_output?.trim()
              ? assessment.terminal_output
              : `[SYSTEM] Connected to Dementia2k26/data & assessment\n[STATE]  Latched Room: ${sensorData?.c_pos ?? "WAITING"} | Dwell: ${sensorData?.t_spend ?? 0}s\n[PATH]   Next Enabled: ${allowedNextRooms.join(", ")}\n[MODEL]  Prediction: ${prediction}`}
          </pre>
        </article>

        <article
          className={`flex flex-col justify-between rounded-3xl border p-5 sm:p-6 lg:col-span-5 ${cardSurface}`}
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold tracking-tight">
                  Recent Room Transitions
                </h2>
                <p
                  className={`text-xs ${
                    isDark ? "text-[#8b948a]" : "text-[#62665e]"
                  }`}
                >
                  Latest live movement steps
                </p>
              </div>
              <Link
                href="/dashboard/history"
                className={`text-xs font-bold underline-offset-4 hover:underline ${
                  isDark ? "text-[#6eb795]" : "text-[#378d6b]"
                }`}
              >
                Full Log →
              </Link>
            </div>

            {history.length === 0 ? (
              <div
                className={`mt-4 rounded-2xl border p-6 text-center text-xs ${subSurface} ${
                  isDark ? "text-[#8b948a]" : "text-[#62665e]"
                }`}
              >
                No room transitions recorded in this session yet. Movement steps
                appear here automatically as the patient moves along enabled
                paths.
              </div>
            ) : (
              <ul className="mt-4 space-y-2.5">
                {history.slice(0, 5).map((item) => (
                  <li
                    key={item.id}
                    className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs ${subSurface}`}
                  >
                    <div className="min-w-0">
                      <p className="truncate font-bold">{item.route}</p>
                      <p
                        className={`mt-0.5 text-[11px] ${
                          isDark ? "text-[#8b948a]" : "text-[#62665e]"
                        }`}
                      >
                        Room: {item.room} · {item.time}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${getStatusBadgeStyle(
                        item.status,
                      )}`}
                    >
                      {item.status}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </article>
      </section>
    </div>
  );
}

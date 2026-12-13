"use client";

import { useState } from "react";
import { useTheme } from "@/components/theme-provider";
import { useAuth } from "@/components/auth-provider";
import {
  useDashboard,
  type MovementHistoryItem,
} from "@/components/dashboard-shell";

type RoomKey = "Bedroom" | "Washroom" | "Living Room" | "Kitchen";

interface RoomAnalytics {
  room: RoomKey;
  visits: number;
  alerts: number;
  liveDwellSeconds: number;
  thresholdSeconds: number | null;
  isCurrentlyActive: boolean;
}

interface DayTrendBucket {
  label: string;
  normal: number;
  mediumAbnormal: number;
  abnormal: number;
  total: number;
}

const ROOM_ORDER: RoomKey[] = ["Bedroom", "Washroom", "Living Room", "Kitchen"];

function normalizeRoomName(raw?: string): RoomKey | null {
  if (!raw) return null;
  const cleaned = raw.trim().toUpperCase();
  if (cleaned === "B" || cleaned.includes("BED")) return "Bedroom";
  if (cleaned === "W" || cleaned.includes("WASH") || cleaned.includes("BATH")) {
    return "Washroom";
  }
  if (cleaned === "L" || cleaned.includes("LIVING")) return "Living Room";
  if (cleaned === "K" || cleaned.includes("KITCHEN")) return "Kitchen";
  return null;
}

function normalizeClassification(
  raw?: string,
): "NORMAL" | "MEDIUM ABNORMAL" | "ABNORMAL" | "OTHER" {
  const upper = (raw ?? "").trim().toUpperCase();
  if (upper === "NORMAL") return "NORMAL";
  if (upper === "MEDIUM ABNORMAL") return "MEDIUM ABNORMAL";
  if (upper === "ABNORMAL" || upper === "DWELL ALERT") return "ABNORMAL";
  return "OTHER";
}

function extractBucketLabel(timestamp?: string): string {
  if (!timestamp) return "Current Session";
  const trimmed = timestamp.trim();
  const commaParts = trimmed.split(",");
  if (commaParts.length > 1 && commaParts[0].trim()) {
    return commaParts[0].trim();
  }
  const isoMatch = trimmed.match(/^\d{4}-\d{2}-\d{2}/);
  if (isoMatch) {
    return isoMatch[0];
  }
  return "Current Night Session";
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? "");
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function parseConfidenceScore(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  return num <= 1 ? Math.round(num * 1000) / 10 : Math.round(num * 10) / 10;
}

export default function NightlyAnalyticsPage() {
  const { isDark } = useTheme();
  const { profile } = useAuth();
  const {
    sensorData,
    assessment,
    thresholds,
    settings,
    history,
    alertLogs,
    getStatusBadgeStyle,
  } = useDashboard();

  const [classificationFilter, setClassificationFilter] = useState<
    "ALL" | "NORMAL" | "MEDIUM ABNORMAL" | "ABNORMAL"
  >("ALL");
  const [exportStatus, setExportStatus] = useState<string | null>(null);

  const cardSurface = isDark
    ? "border-[#2c352d] bg-[#1a201b]"
    : "border-[#d8d5ca] bg-[#f8f6f0]";

  const subSurface = isDark
    ? "border-[#2c352d] bg-[#141915]"
    : "border-[#e3e0d6] bg-[#f2efe8]";

  // 1. Compute Room Visit & Dwell Breakdown from history, alerts, and live sensor telemetry
  const visitCounts: Record<RoomKey, number> = {
    Bedroom: 0,
    Washroom: 0,
    "Living Room": 0,
    Kitchen: 0,
  };

  const alertCounts: Record<RoomKey, number> = {
    Bedroom: 0,
    Washroom: 0,
    "Living Room": 0,
    Kitchen: 0,
  };

  for (const item of history) {
    const routeSteps = (item.route ?? "")
      .split(/->|→|>/)
      .map((step) => normalizeRoomName(step))
      .filter((r): r is RoomKey => r !== null);

    if (routeSteps.length > 1) {
      for (let i = 1; i < routeSteps.length; i += 1) {
        visitCounts[routeSteps[i]] += 1;
      }
    } else if (routeSteps.length === 1) {
      visitCounts[routeSteps[0]] += 1;
    } else {
      const singleRoom = normalizeRoomName(item.room);
      if (singleRoom) {
        visitCounts[singleRoom] += 1;
      }
    }
  }

  for (const alert of alertLogs) {
    const alertRoom = normalizeRoomName(alert.room);
    if (alertRoom) {
      alertCounts[alertRoom] += 1;
    }
  }

  const activeLiveRoom = normalizeRoomName(sensorData?.c_pos);
  const liveDwellSec = Math.max(0, Number(sensorData?.t_spend) || 0);

  if (history.length === 0 && activeLiveRoom) {
    visitCounts[activeLiveRoom] = 1;
  }

  const roomAnalytics: RoomAnalytics[] = ROOM_ORDER.map((room) => {
    const thresholdSeconds =
      room === "Washroom"
        ? thresholds.washroom
        : room === "Living Room"
          ? thresholds.living_room
          : room === "Kitchen"
            ? thresholds.kitchen
            : null;

    return {
      room,
      visits: visitCounts[room],
      alerts: alertCounts[room],
      liveDwellSeconds: activeLiveRoom === room ? liveDwellSec : 0,
      thresholdSeconds,
      isCurrentlyActive: activeLiveRoom === room,
    };
  });

  const maxRoomVisits = Math.max(
    1,
    ...roomAnalytics.map((entry) => entry.visits),
  );
  const totalRoomVisits = roomAnalytics.reduce(
    (sum, entry) => sum + entry.visits,
    0,
  );

  // 2. Compute Classification Summary (NORMAL, MEDIUM ABNORMAL, ABNORMAL)
  let normalCount = 0;
  let mediumAbnormalCount = 0;
  let abnormalCount = 0;

  for (const item of history) {
    const cls = normalizeClassification(item.status);
    if (cls === "NORMAL") normalCount += 1;
    else if (cls === "MEDIUM ABNORMAL") mediumAbnormalCount += 1;
    else if (cls === "ABNORMAL") abnormalCount += 1;
  }

  if (history.length === 0 && assessment?.final_prediction) {
    const liveCls = normalizeClassification(assessment.final_prediction);
    if (liveCls === "NORMAL") normalCount += 1;
    else if (liveCls === "MEDIUM ABNORMAL") mediumAbnormalCount += 1;
    else if (liveCls === "ABNORMAL") abnormalCount += 1;
  }

  const totalClassified = normalCount + mediumAbnormalCount + abnormalCount;
  const normalPct =
    totalClassified > 0 ? Math.round((normalCount / totalClassified) * 100) : 0;
  const mediumPct =
    totalClassified > 0
      ? Math.round((mediumAbnormalCount / totalClassified) * 100)
      : 0;
  const abnormalPct =
    totalClassified > 0 ? Math.max(0, 100 - normalPct - mediumPct) : 0;

  // 3. Group Trends by Night / Date Bucket
  const bucketMap = new Map<string, DayTrendBucket>();
  for (const item of history) {
    const cls = normalizeClassification(item.status);
    if (cls === "OTHER") continue;
    const label = extractBucketLabel(item.time);
    const existing = bucketMap.get(label) ?? {
      label,
      normal: 0,
      mediumAbnormal: 0,
      abnormal: 0,
      total: 0,
    };
    if (cls === "NORMAL") existing.normal += 1;
    if (cls === "MEDIUM ABNORMAL") existing.mediumAbnormal += 1;
    if (cls === "ABNORMAL") existing.abnormal += 1;
    existing.total += 1;
    bucketMap.set(label, existing);
  }
  const trendBuckets = Array.from(bucketMap.values()).slice(0, 7);

  // 4. Identify Top Route Patterns
  const routeFrequency = new Map<
    string,
    { route: string; count: number; lastStatus: string }
  >();
  for (const item of history) {
    const routeText = (item.route || "").trim();
    if (!routeText || routeText === "-") continue;
    const prev = routeFrequency.get(routeText);
    if (prev) {
      prev.count += 1;
    } else {
      routeFrequency.set(routeText, {
        route: routeText,
        count: 1,
        lastStatus: item.status || "NORMAL",
      });
    }
  }
  const topRoutes = Array.from(routeFrequency.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const acknowledgedAlertsCount = alertLogs.filter(
    (a) => a.acknowledged,
  ).length;
  const unacknowledgedAlertsCount = alertLogs.length - acknowledgedAlertsCount;
  const mostVisitedRoom = [...roomAnalytics].sort(
    (a, b) => b.visits - a.visits,
  )[0];

  const liveNormalPct = parseConfidenceScore(assessment?.lstm_normal_score);
  const liveAbnormalPct = parseConfidenceScore(assessment?.lstm_abnormal_score);

  // Automated Clinical Handover Observations
  const clinicalNotes: string[] = [];
  if (totalClassified === 0) {
    clinicalNotes.push(
      "No completed movement sequences recorded in this shift yet; live PIR telemetry is actively monitoring room transitions.",
    );
  } else {
    clinicalNotes.push(
      `${normalPct}% (${normalCount}/${totalClassified}) of evaluated episodes followed expected nighttime routines, with ${abnormalCount} abnormal wandering and ${mediumAbnormalCount} medium-abnormal episodes.`,
    );
  }
  if (mostVisitedRoom && mostVisitedRoom.visits > 0) {
    clinicalNotes.push(
      `Highest room activity occurred in ${mostVisitedRoom.room} (${mostVisitedRoom.visits} of ${totalRoomVisits} recorded zone visits).`,
    );
  }
  if (unacknowledgedAlertsCount > 0) {
    clinicalNotes.push(
      `Attention needed: ${unacknowledgedAlertsCount} dwell or wandering alert${unacknowledgedAlertsCount === 1 ? "" : "s"} remain unacknowledged.`,
    );
  } else if (alertLogs.length > 0) {
    clinicalNotes.push(
      `All ${alertLogs.length} recorded incident alerts were acknowledged by caregiving staff.`,
    );
  }

  const filteredHistory: MovementHistoryItem[] =
    classificationFilter === "ALL"
      ? history
      : history.filter(
          (item) =>
            normalizeClassification(item.status) === classificationFilter,
        );

  // 5. Export CSV for Doctor / Clinical Handover
  const handleExportCsv = () => {
    const nowIso = new Date().toISOString().slice(0, 10);
    const lines: string[] = [];

    lines.push("DEMENTIA MONITORING - NIGHTTIME MOVEMENT & HANDOVER REPORT");
    lines.push(`Generated At,${escapeCsvCell(new Date().toLocaleString())}`);
    lines.push(`Prepared By,${escapeCsvCell(profile?.name || "Caregiver")}`);
    lines.push(
      `Night Monitoring Window,${escapeCsvCell(`${settings.night_window_start} - ${settings.night_window_end}`)}`,
    );
    lines.push(
      `Configured Dwell Limits (s),Washroom: ${thresholds.washroom} | Living Room: ${thresholds.living_room} | Kitchen: ${thresholds.kitchen}`,
    );
    lines.push(
      `Live LSTM Confidence,Normal: ${liveNormalPct}% | Abnormal: ${liveAbnormalPct}% | Prediction: ${escapeCsvCell(assessment?.final_prediction || "N/A")}`,
    );
    lines.push("");

    lines.push("CLINICAL HANDOVER SUMMARY");
    for (const note of clinicalNotes) {
      lines.push(escapeCsvCell(note));
    }
    lines.push("");

    lines.push("CLASSIFICATION SUMMARY");
    lines.push("Metric,Count,Percentage");
    lines.push(`Normal Episodes,${normalCount},${normalPct}%`);
    lines.push(`Medium Abnormal Episodes,${mediumAbnormalCount},${mediumPct}%`);
    lines.push(`Abnormal Episodes,${abnormalCount},${abnormalPct}%`);
    lines.push(`Total Classified Episodes,${totalClassified},100%`);
    lines.push(
      `Logged Alerts (Acknowledged / Total),${acknowledgedAlertsCount} / ${alertLogs.length},`,
    );
    lines.push("");

    lines.push("ROOM VISIT & DWELL SUMMARY");
    lines.push("Room,Recorded Visits,Logged Alerts,Dwell Threshold (s)");
    for (const r of roomAnalytics) {
      lines.push(
        `${escapeCsvCell(r.room)},${r.visits},${r.alerts},${r.thresholdSeconds ?? "Reset Zone"}`,
      );
    }
    lines.push("");

    lines.push("MOVEMENT EPISODE LOG");
    lines.push("Time,Room,Route Sequence,Classification");
    for (const h of history) {
      lines.push(
        `${escapeCsvCell(h.time)},${escapeCsvCell(h.room)},${escapeCsvCell(h.route)},${escapeCsvCell(h.status)}`,
      );
    }
    lines.push("");

    lines.push("ALERT & ACKNOWLEDGEMENT LOG");
    lines.push("Timestamp,Room,Reason / Type,Severity,Status,Acknowledged By");
    for (const a of alertLogs) {
      lines.push(
        `${escapeCsvCell(a.timestamp)},${escapeCsvCell(a.room)},${escapeCsvCell(a.type)},${escapeCsvCell(a.severity)},${a.acknowledged ? "Acknowledged" : "Pending"},${escapeCsvCell(a.acknowledgedBy || "-")}`,
      );
    }

    const csvContent = lines.join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `dementia-handover-report-${nowIso}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    setExportStatus(
      `Exported dementia-handover-report-${nowIso}.csv (${history.length} movement records, ${alertLogs.length} alerts).`,
    );
  };

  const handlePrintSummary = () => {
    if (typeof window !== "undefined") {
      window.print();
    }
  };

  return (
    <div className="space-y-8">
      {/* Header & Export Actions */}
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <p
            className={`text-xs font-bold uppercase tracking-[0.2em] ${
              isDark ? "text-[#6eb795]" : "text-[#378d6b]"
            }`}
          >
            Clinical Insights & Shift Handover
          </p>
          <h1 className="mt-1.5 text-3xl font-semibold tracking-[-0.03em]">
            Nightly Analytics & Handover Report
          </h1>
          <p
            className={`mt-1.5 text-sm ${
              isDark ? "text-[#a8b0a7]" : "text-[#555a52]"
            }`}
          >
            Window: <strong>{settings.night_window_start}</strong> –{" "}
            <strong>{settings.night_window_end}</strong> · LSTM Engine:{" "}
            <strong>{settings.lstm_enabled ? "Enabled" : "Paused"}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 print:hidden">
          <button
            type="button"
            onClick={handleExportCsv}
            className="rounded-xl bg-[#378d6b] px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-white shadow-xs transition-colors hover:bg-[#2c7558]"
          >
            Export CSV Report
          </button>

          <button
            type="button"
            onClick={handlePrintSummary}
            className={`rounded-xl border px-4 py-2.5 text-xs font-bold uppercase tracking-wider transition-colors ${
              isDark
                ? "border-[#38463a] bg-[#1a201b] text-[#f2efe8] hover:border-[#6eb795]"
                : "border-[#252923]/30 bg-white text-[#171916] hover:border-[#378d6b]"
            }`}
          >
            Print Shift Summary
          </button>
        </div>
      </div>

      {exportStatus && (
        <div
          role="status"
          className={`flex items-center justify-between gap-4 rounded-2xl border px-5 py-3 text-xs font-medium print:hidden ${
            isDark
              ? "border-[#378d6b] bg-[#182e24] text-[#9be0be]"
              : "border-[#9fd1ba] bg-[#e4f2eb] text-[#1d5c43]"
          }`}
        >
          <span>{exportStatus}</span>
          <button
            type="button"
            onClick={() => setExportStatus(null)}
            className="font-bold uppercase opacity-75 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Live LSTM Telemetry & Automated Clinical Handover Brief */}
      <section className={`rounded-2xl border p-5 sm:p-6 ${cardSurface}`}>
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className={`text-xs font-bold uppercase tracking-[0.2em] ${
                  isDark ? "text-[#6eb795]" : "text-[#378d6b]"
                }`}
              >
                Shift Handover Brief
              </span>
              {assessment?.final_prediction && (
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${getStatusBadgeStyle(
                    assessment.final_prediction,
                  )}`}
                >
                  Live: {assessment.final_prediction}
                </span>
              )}
            </div>
            <ul
              className={`space-y-1 text-xs leading-relaxed ${
                isDark ? "text-[#c5d1c7]" : "text-[#3c473e]"
              }`}
            >
              {clinicalNotes.map((note) => (
                <li key={note}>• {note}</li>
              ))}
            </ul>
          </div>

          <div
            className={`flex shrink-0 items-center gap-4 rounded-xl border px-4 py-3 ${subSurface}`}
          >
            <div>
              <p
                className={`text-[10px] font-bold uppercase ${
                  isDark ? "text-[#8b948a]" : "text-[#62665e]"
                }`}
              >
                LSTM Normal
              </p>
              <p className="mt-0.5 font-mono text-base font-bold text-[#46a77e]">
                {liveNormalPct}%
              </p>
            </div>
            <div
              className={`h-8 w-px ${isDark ? "bg-[#2c352d]" : "bg-[#d8d5ca]"}`}
            />
            <div>
              <p
                className={`text-[10px] font-bold uppercase ${
                  isDark ? "text-[#8b948a]" : "text-[#62665e]"
                }`}
              >
                LSTM Abnormal
              </p>
              <p className="mt-0.5 font-mono text-base font-bold text-[#d64545]">
                {liveAbnormalPct}%
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Top KPI Cards */}
      <section className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <article className={`rounded-2xl border p-5 ${cardSurface}`}>
          <p
            className={`text-xs font-bold uppercase tracking-wider ${
              isDark ? "text-[#8b948a]" : "text-[#62665e]"
            }`}
          >
            Tracked Episodes
          </p>
          <p className="mt-2 text-3xl font-bold">{totalClassified}</p>
          <p
            className={`mt-1 text-xs ${
              isDark ? "text-[#6eb795]" : "text-[#378d6b]"
            }`}
          >
            {normalPct}% classified normal
          </p>
        </article>

        <article className={`rounded-2xl border p-5 ${cardSurface}`}>
          <p
            className={`text-xs font-bold uppercase tracking-wider ${
              isDark ? "text-[#8b948a]" : "text-[#62665e]"
            }`}
          >
            Abnormal Wandering
          </p>
          <p className="mt-2 text-3xl font-bold text-[#d64545]">
            {abnormalCount}
          </p>
          <p
            className={`mt-1 text-xs ${
              isDark ? "text-[#a8b0a7]" : "text-[#555a52]"
            }`}
          >
            {mediumAbnormalCount} medium abnormal
          </p>
        </article>

        <article className={`rounded-2xl border p-5 ${cardSurface}`}>
          <p
            className={`text-xs font-bold uppercase tracking-wider ${
              isDark ? "text-[#8b948a]" : "text-[#62665e]"
            }`}
          >
            Most Visited Zone
          </p>
          <p className="mt-2 text-2xl font-bold">
            {mostVisitedRoom && mostVisitedRoom.visits > 0
              ? mostVisitedRoom.room
              : "None Yet"}
          </p>
          <p
            className={`mt-1 text-xs ${
              isDark ? "text-[#a8b0a7]" : "text-[#555a52]"
            }`}
          >
            {mostVisitedRoom?.visits ?? 0} of {totalRoomVisits} transitions
          </p>
        </article>

        <article className={`rounded-2xl border p-5 ${cardSurface}`}>
          <p
            className={`text-xs font-bold uppercase tracking-wider ${
              isDark ? "text-[#8b948a]" : "text-[#62665e]"
            }`}
          >
            Alert Response
          </p>
          <p className="mt-2 text-3xl font-bold">
            {acknowledgedAlertsCount}/{alertLogs.length}
          </p>
          <p
            className={`mt-1 text-xs ${
              isDark ? "text-[#a8b0a7]" : "text-[#555a52]"
            }`}
          >
            Acknowledged caregiver alerts
          </p>
        </article>
      </section>

      {/* Room Dwell & Visit Breakdown + Classification Distribution */}
      <section className="grid gap-6 lg:grid-cols-2">
        {/* Room Dwell & Visit Breakdown */}
        <article className={`rounded-2xl border p-6 sm:p-7 ${cardSurface}`}>
          <div className="flex items-center justify-between gap-2">
            <div>
              <p
                className={`text-xs font-bold uppercase tracking-[0.2em] ${
                  isDark ? "text-[#6eb795]" : "text-[#378d6b]"
                }`}
              >
                Spatial Activity
              </p>
              <h2 className="mt-1 text-xl font-semibold tracking-tight">
                Room Dwell & Visit Breakdown
              </h2>
            </div>
            <span
              className={`rounded-full border px-3 py-1 text-xs font-semibold ${subSurface}`}
            >
              4 PIR Zones
            </span>
          </div>

          <div className="mt-6 space-y-5">
            {roomAnalytics.map((item) => {
              const visitWidthPct =
                item.visits > 0
                  ? Math.max(8, Math.round((item.visits / maxRoomVisits) * 100))
                  : 0;

              const liveDwellPct =
                item.thresholdSeconds && item.liveDwellSeconds > 0
                  ? Math.min(
                      100,
                      Math.round(
                        (item.liveDwellSeconds / item.thresholdSeconds) * 100,
                      ),
                    )
                  : 0;

              return (
                <div
                  key={item.room}
                  className={`rounded-xl border p-4 ${subSurface}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold">{item.room}</span>
                      {item.isCurrentlyActive && (
                        <span className="rounded-full bg-[#46a77e]/20 px-2.5 py-0.5 text-[10px] font-bold uppercase text-[#46a77e]">
                          Active Now ({item.liveDwellSeconds}s)
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-3 text-xs">
                      <span className="font-semibold">
                        {item.visits} {item.visits === 1 ? "visit" : "visits"}
                      </span>
                      {item.alerts > 0 && (
                        <span className="rounded-full bg-[#d64545]/15 px-2 py-0.5 font-bold text-[#d64545]">
                          {item.alerts} {item.alerts === 1 ? "alert" : "alerts"}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Visit Frequency Bar */}
                  <div
                    className={`mt-2.5 h-2.5 w-full overflow-hidden rounded-full ${
                      isDark ? "bg-[#263028]" : "bg-[#e3e0d6]"
                    }`}
                  >
                    <div
                      className="h-full rounded-full bg-[#46a77e] transition-all duration-500"
                      style={{ width: `${visitWidthPct}%` }}
                    />
                  </div>

                  {/* Dwell Limit & Live Dwell Utilization */}
                  <div
                    className={`mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] ${
                      isDark ? "text-[#8b948a]" : "text-[#62665e]"
                    }`}
                  >
                    <span>
                      {item.thresholdSeconds !== null
                        ? `Configured dwell limit: ${item.thresholdSeconds}s`
                        : `Bedroom reset window: ${settings.bedroom_reset_seconds}s`}
                    </span>

                    {item.isCurrentlyActive &&
                      item.thresholdSeconds !== null && (
                        <span
                          className={`font-semibold ${
                            liveDwellPct >= 100
                              ? "text-[#d64545]"
                              : liveDwellPct >= 75
                                ? "text-[#e8b44c]"
                                : "text-[#46a77e]"
                          }`}
                        >
                          Live dwell: {item.liveDwellSeconds}s /{" "}
                          {item.thresholdSeconds}s ({liveDwellPct}%)
                        </span>
                      )}
                  </div>
                </div>
              );
            })}
          </div>
        </article>

        {/* Classification Summary & Multi-Session Trends */}
        <article className={`rounded-2xl border p-6 sm:p-7 ${cardSurface}`}>
          <div>
            <p
              className={`text-xs font-bold uppercase tracking-[0.2em] ${
                isDark ? "text-[#6eb795]" : "text-[#378d6b]"
              }`}
            >
              LSTM & Rule Outcomes
            </p>
            <h2 className="mt-1 text-xl font-semibold tracking-tight">
              Classification Summary
            </h2>
          </div>

          {/* Stacked Proportion Bar */}
          <div className="mt-6">
            <div
              className={`flex h-4 w-full overflow-hidden rounded-full ${
                isDark ? "bg-[#263028]" : "bg-[#e3e0d6]"
              }`}
            >
              {totalClassified > 0 && (
                <>
                  <div
                    style={{ width: `${normalPct}%` }}
                    className="bg-[#46a77e] transition-all duration-500"
                    title={`NORMAL: ${normalCount} (${normalPct}%)`}
                  />
                  <div
                    style={{ width: `${mediumPct}%` }}
                    className="bg-[#e8b44c] transition-all duration-500"
                    title={`MEDIUM ABNORMAL: ${mediumAbnormalCount} (${mediumPct}%)`}
                  />
                  <div
                    style={{ width: `${abnormalPct}%` }}
                    className="bg-[#d64545] transition-all duration-500"
                    title={`ABNORMAL: ${abnormalCount} (${abnormalPct}%)`}
                  />
                </>
              )}
            </div>

            <div className="mt-4 grid grid-cols-3 gap-3">
              <div className={`rounded-xl border p-3.5 ${subSurface}`}>
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#46a77e]" />
                  <span className="text-[11px] font-bold uppercase">
                    Normal
                  </span>
                </div>
                <p className="mt-1.5 text-xl font-bold">{normalCount}</p>
                <p
                  className={`text-xs ${
                    isDark ? "text-[#8b948a]" : "text-[#62665e]"
                  }`}
                >
                  {normalPct}%
                </p>
              </div>

              <div className={`rounded-xl border p-3.5 ${subSurface}`}>
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#e8b44c]" />
                  <span className="text-[11px] font-bold uppercase">
                    Medium
                  </span>
                </div>
                <p className="mt-1.5 text-xl font-bold">
                  {mediumAbnormalCount}
                </p>
                <p
                  className={`text-xs ${
                    isDark ? "text-[#8b948a]" : "text-[#62665e]"
                  }`}
                >
                  {mediumPct}%
                </p>
              </div>

              <div className={`rounded-xl border p-3.5 ${subSurface}`}>
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#d64545]" />
                  <span className="text-[11px] font-bold uppercase">
                    Abnormal
                  </span>
                </div>
                <p className="mt-1.5 text-xl font-bold">{abnormalCount}</p>
                <p
                  className={`text-xs ${
                    isDark ? "text-[#8b948a]" : "text-[#62665e]"
                  }`}
                >
                  {abnormalPct}%
                </p>
              </div>
            </div>
          </div>

          {/* Night / Session Trend Breakdown */}
          <div className="mt-6">
            <h3
              className={`text-xs font-bold uppercase tracking-wider ${
                isDark ? "text-[#8b948a]" : "text-[#62665e]"
              }`}
            >
              Session & Nightly Trend
            </h3>

            {trendBuckets.length === 0 ? (
              <p
                className={`mt-3 rounded-xl border p-4 text-xs ${subSurface} ${
                  isDark ? "text-[#8b948a]" : "text-[#62665e]"
                }`}
              >
                No movement history recorded yet. Trend bars appear
                automatically as routes are evaluated.
              </p>
            ) : (
              <div className="mt-3 space-y-3">
                {trendBuckets.map((bucket) => {
                  const nPct = Math.round((bucket.normal / bucket.total) * 100);
                  const mPct = Math.round(
                    (bucket.mediumAbnormal / bucket.total) * 100,
                  );
                  const aPct = Math.max(0, 100 - nPct - mPct);

                  return (
                    <div
                      key={bucket.label}
                      className={`rounded-xl border p-3.5 ${subSurface}`}
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold">{bucket.label}</span>
                        <span
                          className={
                            isDark ? "text-[#8b948a]" : "text-[#62665e]"
                          }
                        >
                          {bucket.total} episodes ({bucket.abnormal} abnormal)
                        </span>
                      </div>
                      <div
                        className={`mt-2 flex h-2 w-full overflow-hidden rounded-full ${
                          isDark ? "bg-[#263028]" : "bg-[#e3e0d6]"
                        }`}
                      >
                        <div
                          style={{ width: `${nPct}%` }}
                          className="bg-[#46a77e]"
                        />
                        <div
                          style={{ width: `${mPct}%` }}
                          className="bg-[#e8b44c]"
                        />
                        <div
                          style={{ width: `${aPct}%` }}
                          className="bg-[#d64545]"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </article>
      </section>

      {/* Frequent Route Sequences & Filterable Shift Log */}
      <section className="grid gap-6 lg:grid-cols-3">
        {/* Frequent Movement Routes */}
        <article className={`rounded-2xl border p-6 ${cardSurface}`}>
          <p
            className={`text-xs font-bold uppercase tracking-[0.2em] ${
              isDark ? "text-[#6eb795]" : "text-[#378d6b]"
            }`}
          >
            Pathway Patterns
          </p>
          <h2 className="mt-1 text-lg font-semibold tracking-tight">
            Frequent Routes
          </h2>

          {topRoutes.length === 0 ? (
            <p
              className={`mt-4 text-xs leading-relaxed ${
                isDark ? "text-[#8b948a]" : "text-[#62665e]"
              }`}
            >
              No multi-room routes recorded yet. Once the patient moves between
              rooms, frequent paths will be ranked here.
            </p>
          ) : (
            <ul className="mt-4 space-y-3">
              {topRoutes.map((entry) => (
                <li
                  key={entry.route}
                  className={`rounded-xl border p-3.5 text-xs ${subSurface}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold">{entry.count}x</span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${getStatusBadgeStyle(
                        entry.lastStatus,
                      )}`}
                    >
                      {entry.lastStatus}
                    </span>
                  </div>
                  <p className="mt-2 font-mono leading-relaxed">
                    {entry.route}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </article>

        {/* Handover Episode Table */}
        <article
          className={`rounded-2xl border p-6 lg:col-span-2 ${cardSurface}`}
        >
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <p
                className={`text-xs font-bold uppercase tracking-[0.2em] ${
                  isDark ? "text-[#6eb795]" : "text-[#378d6b]"
                }`}
              >
                Shift Review
              </p>
              <h2 className="mt-1 text-lg font-semibold tracking-tight">
                Handover Episode Log
              </h2>
            </div>

            <div className="flex flex-wrap gap-1.5 print:hidden">
              {(["ALL", "NORMAL", "MEDIUM ABNORMAL", "ABNORMAL"] as const).map(
                (filterKey) => {
                  const active = classificationFilter === filterKey;
                  return (
                    <button
                      key={filterKey}
                      type="button"
                      onClick={() => setClassificationFilter(filterKey)}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider transition-colors ${
                        active
                          ? "border-[#378d6b] bg-[#46a77e] text-[#10251b]"
                          : isDark
                            ? "border-[#2c352d] bg-[#141915] text-[#a8b0a7] hover:border-[#378d6b]"
                            : "border-[#d8d5ca] bg-[#f2efe8] text-[#555a52] hover:border-[#378d6b]"
                      }`}
                    >
                      {filterKey}
                    </button>
                  );
                },
              )}
            </div>
          </div>

          <div className="mt-4 overflow-x-auto">
            {filteredHistory.length === 0 ? (
              <p
                className={`rounded-xl border p-5 text-center text-xs ${subSurface} ${
                  isDark ? "text-[#8b948a]" : "text-[#62665e]"
                }`}
              >
                No movement episodes match the selected filter.
              </p>
            ) : (
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr
                    className={`border-b text-[11px] font-bold uppercase tracking-wider ${
                      isDark
                        ? "border-[#2c352d] text-[#8b948a]"
                        : "border-[#d8d5ca] text-[#62665e]"
                    }`}
                  >
                    <th className="py-2.5 pr-3">Time</th>
                    <th className="py-2.5 pr-3">Room</th>
                    <th className="py-2.5 pr-3">Route Sequence</th>
                    <th className="py-2.5 text-right">Status</th>
                  </tr>
                </thead>
                <tbody
                  className={`divide-y ${
                    isDark ? "divide-[#2c352d]" : "divide-[#e3e0d6]"
                  }`}
                >
                  {filteredHistory.slice(0, 15).map((row) => (
                    <tr key={row.id}>
                      <td className="whitespace-nowrap py-3 pr-3 font-mono">
                        {row.time || "-"}
                      </td>
                      <td className="whitespace-nowrap py-3 pr-3 font-semibold">
                        {row.room}
                      </td>
                      <td className="py-3 pr-3 font-mono">{row.route}</td>
                      <td className="whitespace-nowrap py-3 text-right">
                        <span
                          className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold ${getStatusBadgeStyle(
                            row.status,
                          )}`}
                        >
                          {row.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </article>
      </section>
    </div>
  );
}

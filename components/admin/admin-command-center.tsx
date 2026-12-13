"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import Link from "next/link";
import { ref, onValue, update, push, set, remove } from "firebase/database";
import { db } from "@/lib/firebase";
import { Header } from "@/components/header";
import { useTheme } from "@/components/theme-provider";
import { useAuth } from "@/components/auth-provider";
import {
  parsePositiveNumber,
  type AdminWorkspaceTab,
  type AlertLogEntry,
  type AssessmentData,
  type MovementHistoryItem,
  type RuleStatus,
  type SensorData,
  type SystemSettings,
  type ThresholdConfig,
} from "@/components/admin/admin-types";
import {
  FloorplanMatrix,
  LstmRadialGauge,
  RouteFlowStepper,
  ToggleSwitch,
} from "@/components/admin/admin-widgets";
import { DwellTimeSettingsView } from "@/components/dwell-time-settings";

export function AdminCommandCenter() {
  const { isDark } = useTheme();
  const { profile, registerCleanup } = useAuth();

  const [activeTab, setActiveTab] = useState<AdminWorkspaceTab>("overview");
  const [consoleExpanded, setConsoleExpanded] = useState(true);

  const [sensorData, setSensorData] = useState<SensorData | null>(null);
  const [assessment, setAssessment] = useState<AssessmentData | null>(null);
  const [history, setHistory] = useState<MovementHistoryItem[]>([]);
  const [acknowledgedKey, setAcknowledgedKey] = useState<string | null>(null);
  const [soundOverride, setSoundOverride] = useState<boolean | null>(null);

  const [thresholds, setThresholds] = useState<ThresholdConfig>({
    washroom: 60,
    living_room: 60,
    kitchen: 60,
  });

  const [settings, setSettings] = useState<SystemSettings>({
    lstm_enabled: true,
    night_window_start: "21:00",
    night_window_end: "06:00",
    bedroom_reset_seconds: 15,
    audible_alerts_default: true,
  });
  const [savingSettings, setSavingSettings] = useState(false);

  const [alertLogs, setAlertLogs] = useState<AlertLogEntry[]>([]);

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const lastRecordedRouteRef = useRef<string>("");
  const latestRoomRef = useRef<string>("Active");

  const soundEnabled = soundOverride ?? settings.audible_alerts_default;

  const playAlertTone = useCallback(() => {
    if (!soundEnabled || typeof window === "undefined") return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      gain.gain.setValueAtTime(0.14, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.45);
    } catch {
      // Ignore autoplay blocks prior to user gesture
    }
  }, [soundEnabled]);

  useEffect(() => {
    const sensorRef = ref(db, "Dementia2k26/data");
    const assessmentRef = ref(db, "Dementia2k26/assessment");
    const thresholdsRef = ref(db, "Dementia2k26/thresholds");
    const settingsRef = ref(db, "Dementia2k26/settings");
    const alertsRef = ref(db, "Dementia2k26/alerts");
    const historyRef = ref(db, "Dementia2k26/history");

    const handleReadError = (area: string) => (err: Error) => {
      setFeedback({
        type: "error",
        text: `Failed to sync ${area}: ${err.message}`,
      });
    };

    const unsubSensor = onValue(
      sensorRef,
      (snap) => {
        const val = (snap.val() as SensorData | null) ?? null;
        setSensorData(val);
        if (val?.c_pos) {
          latestRoomRef.current = val.c_pos;
        }
      },
      handleReadError("sensor telemetry"),
    );

    const unsubAssessment = onValue(
      assessmentRef,
      (snap) => {
        const val = (snap.val() as AssessmentData | null) ?? null;
        setAssessment(val);

        if (val?.route && val.route !== lastRecordedRouteRef.current) {
          lastRecordedRouteRef.current = val.route;
          setHistory((prev) => [
            {
              id: `live-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              room: latestRoomRef.current,
              route: val.route || "-",
              status: val.final_prediction || "MONITORING",
              time: new Date().toLocaleTimeString(),
            },
            ...prev.slice(0, 29),
          ]);
        }
      },
      handleReadError("LSTM assessment"),
    );

    const unsubThresholds = onValue(
      thresholdsRef,
      (snap) => {
        const val = snap.val() as Record<string, unknown> | null;
        if (val && typeof val === "object") {
          const livingVal =
            val.living_room !== undefined ? val.living_room : val.living;
          setThresholds({
            washroom: parsePositiveNumber(val.washroom, 60),
            living_room: parsePositiveNumber(livingVal, 60),
            kitchen: parsePositiveNumber(val.kitchen, 60),
          });
        }
      },
      handleReadError("dwell thresholds"),
    );

    const unsubSettings = onValue(
      settingsRef,
      (snap) => {
        const val = snap.val() as Partial<SystemSettings> | null;
        if (val && typeof val === "object") {
          setSettings({
            lstm_enabled:
              typeof val.lstm_enabled === "boolean" ? val.lstm_enabled : true,
            night_window_start:
              typeof val.night_window_start === "string" &&
              val.night_window_start
                ? val.night_window_start
                : "21:00",
            night_window_end:
              typeof val.night_window_end === "string" && val.night_window_end
                ? val.night_window_end
                : "06:00",
            bedroom_reset_seconds: parsePositiveNumber(
              val.bedroom_reset_seconds,
              15,
            ),
            audible_alerts_default:
              typeof val.audible_alerts_default === "boolean"
                ? val.audible_alerts_default
                : true,
          });
        }
      },
      handleReadError("system settings"),
    );

    const unsubAlerts = onValue(
      alertsRef,
      (snap) => {
        const val = snap.val() as Record<
          string,
          Partial<Omit<AlertLogEntry, "id">> | null
        > | null;
        if (!val || typeof val !== "object") {
          setAlertLogs([]);
          return;
        }
        const list: AlertLogEntry[] = Object.entries(val)
          .filter(
            (entry): entry is [string, Partial<Omit<AlertLogEntry, "id">>] =>
              Boolean(entry[1] && typeof entry[1] === "object"),
          )
          .map(([id, item]) => ({
            id,
            room:
              typeof item.room === "string" && item.room
                ? item.room
                : "Unknown",
            type:
              typeof item.type === "string" && item.type
                ? item.type
                : "Movement Alert",
            severity:
              typeof item.severity === "string" && item.severity
                ? item.severity
                : "ABNORMAL",
            timestamp:
              typeof item.timestamp === "string" && item.timestamp
                ? item.timestamp
                : "Recent",
            acknowledged: item.acknowledged === true,
            acknowledgedBy:
              typeof item.acknowledgedBy === "string"
                ? item.acknowledgedBy
                : undefined,
          }))
          .reverse();
        setAlertLogs(list);
      },
      handleReadError("alert history"),
    );

    const unsubHistory = onValue(
      historyRef,
      (snap) => {
        const val = snap.val() as Record<
          string,
          Omit<MovementHistoryItem, "id">
        > | null;
        if (val && typeof val === "object") {
          const items = Object.entries(val)
            .map(([id, item]) => ({
              id,
              room: item.room || "Room",
              route: item.route || "-",
              status: item.status || "NORMAL",
              time: item.time || "",
            }))
            .reverse()
            .slice(0, 30);
          setHistory(items);
        }
      },
      handleReadError("movement history"),
    );

    let cleanedUp = false;
    const cleanup = () => {
      if (cleanedUp) return;
      cleanedUp = true;
      unsubSensor();
      unsubAssessment();
      unsubThresholds();
      unsubSettings();
      unsubAlerts();
      unsubHistory();
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };

    const unregister = registerCleanup(cleanup);
    return () => {
      unregister();
      cleanup();
    };
  }, [registerCleanup]);

  const isDwellAlert = Number(sensorData?.alert) === 1;
  const isAbnormalAlert = assessment?.final_prediction === "ABNORMAL";
  const isMediumAbnormalAlert =
    assessment?.final_prediction === "MEDIUM ABNORMAL";

  const activeAlertSignature =
    isDwellAlert || isAbnormalAlert || isMediumAbnormalAlert
      ? `${assessment?.final_prediction || "DWELL"}-${sensorData?.c_pos || ""}-${assessment?.route || ""}`
      : null;

  const isUnacknowledged =
    Boolean(activeAlertSignature) && acknowledgedKey !== activeAlertSignature;

  useEffect(() => {
    if (!isUnacknowledged) return;
    playAlertTone();
    const interval = setInterval(playAlertTone, 5000);
    return () => clearInterval(interval);
  }, [isUnacknowledged, playAlertTone]);

  const handleToggleLstm = async () => {
    const nextState = !settings.lstm_enabled;
    setSettings((prev) => ({ ...prev, lstm_enabled: nextState }));
    try {
      await update(ref(db, "Dementia2k26/settings"), {
        lstm_enabled: nextState,
      });
    } catch {
      setFeedback({ type: "error", text: "Failed to toggle LSTM pipeline." });
    }
  };

  const handleAcknowledgeAlert = async () => {
    if (!activeAlertSignature) return;
    setAcknowledgedKey(activeAlertSignature);

    try {
      if (isDwellAlert) {
        await update(ref(db, "Dementia2k26/data"), { alert: 0 });
      }
      const newAlertRef = push(ref(db, "Dementia2k26/alerts"));
      await set(newAlertRef, {
        room: sensorData?.c_pos || "Unknown",
        type: assessment?.reason || "Extended dwell / abnormal route",
        severity: isDwellAlert
          ? "DWELL ALERT"
          : assessment?.final_prediction || "ABNORMAL",
        timestamp: new Date().toLocaleString(),
        acknowledged: true,
        acknowledgedBy: profile?.name || "Admin",
      });
    } catch {
      setFeedback({
        type: "error",
        text: "Failed to record alert acknowledgement.",
      });
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setFeedback(null);

    const normalized: SystemSettings = {
      ...settings,
      bedroom_reset_seconds: Math.max(
        5,
        parsePositiveNumber(settings.bedroom_reset_seconds, 15),
      ),
    };

    try {
      await set(ref(db, "Dementia2k26/settings"), normalized);
      setSettings(normalized);
      setSoundOverride(null);
      setFeedback({
        type: "success",
        text: "Global system parameters updated.",
      });
    } catch {
      setFeedback({ type: "error", text: "Unable to save system settings." });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleClearAlertHistory = async () => {
    try {
      await remove(ref(db, "Dementia2k26/alerts"));
      setFeedback({ type: "success", text: "Incident audit log cleared." });
    } catch {
      setFeedback({ type: "error", text: "Failed to clear alert history." });
    }
  };

  const getStatusBadgeStyle = (status?: RuleStatus): string => {
    switch (status) {
      case "NORMAL":
        return isDark
          ? "bg-[#46a77e]/20 text-[#7ee0b4] border border-[#46a77e]/45"
          : "bg-[#dff2e9] text-[#1a5e42] border border-[#8ecba9]";
      case "MEDIUM ABNORMAL":
        return isDark
          ? "bg-amber-500/20 text-amber-300 border border-amber-500/45"
          : "bg-amber-100 text-amber-800 border border-amber-300";
      case "ABNORMAL":
        return isDark
          ? "bg-rose-500/20 text-rose-300 border border-rose-500/45"
          : "bg-rose-100 text-rose-800 border border-rose-300";
      case "IN PROGRESS":
        return isDark
          ? "bg-teal-500/20 text-teal-300 border border-teal-500/45"
          : "bg-teal-50 text-teal-800 border border-teal-300";
      default:
        return isDark
          ? "bg-[#1e2821] text-[#92a396] border border-[#2c3b30]"
          : "bg-[#e7ebe2] text-[#4c594f] border border-[#cfd5c8]";
    }
  };

  const panelClass = isDark
    ? "border-[#26332a] bg-[#161e18]"
    : "border-[#d8dcd2] bg-[#fafbf8] shadow-xs";

  const inputClass = isDark
    ? "border-[#2c3b30] bg-[#111713] text-[#eef2ec] placeholder:text-[#6e8073] focus:border-[#46a77e]"
    : "border-[#cfd5c8] bg-white text-[#171d18] placeholder:text-[#869188] focus:border-[#378d6b]";

  const normalScore = parsePositiveNumber(assessment?.lstm_normal_score, 0);
  const abnormalScore = parsePositiveNumber(assessment?.lstm_abnormal_score, 0);
  const openAlertsCount = alertLogs.filter((item) => !item.acknowledged).length;

  return (
    <div
      className={`flex min-h-screen flex-col transition-colors duration-200 ${
        isDark ? "bg-[#0f1411] text-[#eef2ec]" : "bg-[#f2efe8] text-[#171d18]"
      }`}
    >
      <div className="py-3">
        <Header />
      </div>

      {/* Deep Forest Executive Command Bar */}
      <div className="sticky top-0 z-20 border-y border-[#244233] bg-[#14281e] text-[#eef2ec] shadow-sm">
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-3 px-5 py-3.5 sm:px-8 xl:flex-row xl:items-center">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-2 rounded-md border border-[#46a77e]/40 bg-[#1c382a] px-2.5 py-1 font-mono text-xs font-bold uppercase tracking-wider text-[#7ee0b4]">
              <span
                className={`h-2 w-2 rounded-full ${
                  sensorData ? "animate-pulse bg-[#55d69c]" : "bg-amber-400"
                }`}
              />
              {sensorData ? "ESP32 ONLINE" : "NODE STANDBY"}
            </span>
            <h1 className="text-lg font-bold tracking-tight text-white sm:text-xl">
              Admin Command Console
            </h1>
            {profile?.name && (
              <span className="hidden font-mono text-xs text-[#9cb5a4] sm:inline">
                [{profile.name} · ADMIN]
              </span>
            )}
          </div>

          {/* 3-Tab Segmented Workspace Switcher + Hardware/AI Quick Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex flex-wrap rounded-xl border border-[#284737] bg-[#0e1d15] p-1">
              {(
                [
                  { id: "overview", label: "Live Telemetry" },
                  { id: "configuration", label: "Thresholds & Engine" },
                  { id: "logs", label: "Audit & Logs" },
                ] as const
              ).map((tab) => {
                const selected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition-all ${
                      selected
                        ? "bg-[#46a77e] text-[#0c2117] shadow-xs"
                        : "text-[#a9c0b0] hover:text-white"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleToggleLstm}
              className={`rounded-lg border px-2.5 py-1.5 font-mono text-xs font-bold transition-colors ${
                settings.lstm_enabled
                  ? "border-[#46a77e]/50 bg-[#1d3b2c] text-[#8ce0b8]"
                  : "border-[#2a4235] bg-[#102018] text-[#789180]"
              }`}
            >
              LSTM:{settings.lstm_enabled ? "ON" : "OFF"}
            </button>

            <button
              type="button"
              onClick={() => {
                const next = !soundEnabled;
                setSoundOverride(next);
                if (next) playAlertTone();
              }}
              className={`rounded-lg border px-2.5 py-1.5 font-mono text-xs font-bold transition-colors ${
                soundEnabled
                  ? "border-[#2f5240] bg-[#183024] text-[#dce8df]"
                  : "border-rose-500/50 bg-rose-500/20 text-rose-300"
              }`}
            >
              AUDIO:{soundEnabled ? "ON" : "MUTE"}
            </button>
          </div>
        </div>
      </div>

      <main className="mx-auto w-full max-w-7xl flex-1 space-y-6 px-5 py-7 sm:px-8">
        {/* Feedback & Critical Alert Banners */}
        {feedback && (
          <div
            role="status"
            className={`flex items-center justify-between gap-4 rounded-xl border px-4 py-3 text-sm font-medium ${
              feedback.type === "success"
                ? isDark
                  ? "border-[#378d6b] bg-[#173024] text-[#8ce0b8]"
                  : "border-[#8ecba9] bg-[#dff2e9] text-[#1a5e42]"
                : isDark
                  ? "border-rose-500/50 bg-rose-500/15 text-rose-300"
                  : "border-rose-300 bg-rose-50 text-rose-800"
            }`}
          >
            <span>{feedback.text}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="font-mono text-xs font-bold uppercase opacity-75 hover:opacity-100"
            >
              [Dismiss]
            </button>
          </div>
        )}

        {isUnacknowledged && (
          <div
            role="alert"
            className="flex flex-col justify-between gap-4 rounded-xl border-2 border-rose-500 bg-rose-500/15 px-5 py-4 sm:flex-row sm:items-center"
          >
            <div>
              <p className="font-mono text-xs font-bold uppercase tracking-widest text-rose-500">
                {isDwellAlert
                  ? "CRITICAL · EXTENDED ROOM DWELL"
                  : `CRITICAL · ${assessment?.final_prediction || "ABNORMAL"}`}
              </p>
              <p className="mt-1 text-sm font-medium">
                {assessment?.reason ||
                  `Threshold exceeded in ${sensorData?.c_pos ?? "active zone"} (${sensorData?.t_spend ?? 0}s).`}
              </p>
            </div>
            <button
              type="button"
              onClick={handleAcknowledgeAlert}
              className="shrink-0 rounded-lg bg-rose-600 px-4 py-2 font-mono text-xs font-bold uppercase tracking-wider text-white hover:bg-rose-500"
            >
              Acknowledge & Log
            </button>
          </div>
        )}

        {/* 4-Tile Live KPI Ribbon */}
        <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div
            className={`rounded-xl border border-l-4 border-l-[#378d6b] p-4 ${panelClass}`}
          >
            <p
              className={`font-mono text-[11px] uppercase ${
                isDark ? "text-[#8fa093]" : "text-[#58635a]"
              }`}
            >
              Active Zone & Dwell
            </p>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="text-xl font-bold">
                {sensorData?.c_pos ?? "WAITING"}
              </span>
              <span
                className={`font-mono text-sm font-bold ${
                  isDark ? "text-[#6eb795]" : "text-[#2f7d5d]"
                }`}
              >
                {sensorData?.t_spend ?? 0}s
              </span>
            </div>
          </div>

          <div
            className={`rounded-xl border border-l-4 border-l-[#46a77e] p-4 ${panelClass}`}
          >
            <p
              className={`font-mono text-[11px] uppercase ${
                isDark ? "text-[#8fa093]" : "text-[#58635a]"
              }`}
            >
              Final Prediction
            </p>
            <div className="mt-2">
              <span
                className={`inline-block rounded-md px-2.5 py-1 font-mono text-xs font-bold ${getStatusBadgeStyle(
                  assessment?.final_prediction,
                )}`}
              >
                {assessment?.final_prediction ?? "CONNECTING"}
              </span>
            </div>
          </div>

          <div
            className={`rounded-xl border border-l-4 border-l-amber-500 p-4 ${panelClass}`}
          >
            <p
              className={`font-mono text-[11px] uppercase ${
                isDark ? "text-[#8fa093]" : "text-[#58635a]"
              }`}
            >
              LSTM Advisory
            </p>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="text-lg font-bold">
                {settings.lstm_enabled
                  ? (assessment?.lstm_advisory ?? "-")
                  : "PAUSED"}
              </span>
              <span className="font-mono text-xs font-semibold text-amber-500">
                {abnormalScore.toFixed(1)}% abn
              </span>
            </div>
          </div>

          <div
            className={`rounded-xl border border-l-4 border-l-teal-600 p-4 ${panelClass}`}
          >
            <p
              className={`font-mono text-[11px] uppercase ${
                isDark ? "text-[#8fa093]" : "text-[#58635a]"
              }`}
            >
              Incident Audit
            </p>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="text-lg font-bold">
                {alertLogs.length} Logged
              </span>
              <span
                className={`font-mono text-xs font-semibold ${
                  openAlertsCount > 0
                    ? "text-rose-500"
                    : isDark
                      ? "text-[#6eb795]"
                      : "text-[#2f7d5d]"
                }`}
              >
                {openAlertsCount} Open
              </span>
            </div>
          </div>
        </section>

        {/* TAB 1: LIVE TELEMETRY (Bento Grid) */}
        {activeTab === "overview" && (
          <div className="space-y-6">
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="space-y-6 lg:col-span-7">
                <section className={`rounded-2xl border p-6 ${panelClass}`}>
                  <div className="mb-4 flex items-center justify-between">
                    <div>
                      <p
                        className={`font-mono text-xs font-bold uppercase tracking-wider ${
                          isDark ? "text-[#6eb795]" : "text-[#2f7d5d]"
                        }`}
                      >
                        Spatial Telemetry Matrix
                      </p>
                      <h2 className="mt-0.5 text-lg font-bold">
                        4-Zone PIR Hardware State
                      </h2>
                    </div>
                    <span className="font-mono text-xs opacity-65">
                      Visits: {assessment?.room_visits ?? 0}
                    </span>
                  </div>
                  <FloorplanMatrix
                    sensorData={sensorData}
                    thresholds={thresholds}
                    isDark={isDark}
                  />
                </section>

                <section className={`rounded-2xl border p-6 ${panelClass}`}>
                  <div className="mb-3 flex items-center justify-between">
                    <div>
                      <p
                        className={`font-mono text-xs font-bold uppercase tracking-wider ${
                          isDark ? "text-[#6eb795]" : "text-[#2f7d5d]"
                        }`}
                      >
                        Rule Engine Sequence
                      </p>
                      <h2 className="mt-0.5 text-lg font-bold">
                        Live Movement Path
                      </h2>
                    </div>
                    <span
                      className={`rounded-md px-2.5 py-0.5 font-mono text-xs font-bold ${
                        isDwellAlert
                          ? "bg-rose-500/20 text-rose-500"
                          : isDark
                            ? "bg-[#46a77e]/20 text-[#7ee0b4]"
                            : "bg-[#dff2e9] text-[#1a5e42]"
                      }`}
                    >
                      Dwell Flag: {isDwellAlert ? "TRIGGERED" : "OK"}
                    </span>
                  </div>

                  <RouteFlowStepper route={assessment?.route} isDark={isDark} />

                  <p
                    className={`mt-4 rounded-xl border px-4 py-3 text-xs leading-relaxed ${
                      isDark
                        ? "border-[#26332a] bg-[#111713] text-[#c5d1c7]"
                        : "border-[#d8dcd2] bg-[#f4f6f1] text-[#3c473e]"
                    }`}
                  >
                    <strong className="font-mono uppercase">Reason:</strong>{" "}
                    {assessment?.reason || "Waiting for sensor transitions..."}
                  </p>
                </section>
              </div>

              <div className="space-y-6 lg:col-span-5">
                <section className={`rounded-2xl border p-6 ${panelClass}`}>
                  <div className="flex items-center justify-between">
                    <div>
                      <p
                        className={`font-mono text-xs font-bold uppercase tracking-wider ${
                          isDark ? "text-[#6eb795]" : "text-[#2f7d5d]"
                        }`}
                      >
                        Neural Network Inference
                      </p>
                      <h2 className="mt-0.5 text-lg font-bold">
                        LSTM Confidence Gauges
                      </h2>
                    </div>
                    <span className="font-mono text-xs opacity-70">
                      Thresh: {assessment?.lstm_threshold ?? 0.5}
                    </span>
                  </div>

                  <div className="mt-5 grid grid-cols-2 gap-4">
                    <LstmRadialGauge
                      label="Normal Score"
                      percentage={normalScore}
                      accentColor="#378d6b"
                      trackColor={isDark ? "#233027" : "#dce1d6"}
                      isDark={isDark}
                    />
                    <LstmRadialGauge
                      label="Abnormal Score"
                      percentage={abnormalScore}
                      accentColor="#e11d48"
                      trackColor={isDark ? "#233027" : "#dce1d6"}
                      isDark={isDark}
                    />
                  </div>
                </section>

                <section className={`rounded-2xl border p-6 ${panelClass}`}>
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="text-base font-bold">
                      Recent Route Transitions
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab("logs")}
                      className={`font-mono text-xs font-semibold hover:underline ${
                        isDark ? "text-[#6eb795]" : "text-[#2f7d5d]"
                      }`}
                    >
                      Open Audit Logs →
                    </button>
                  </div>

                  {history.length === 0 ? (
                    <p className="text-xs opacity-60">
                      No route sessions logged yet.
                    </p>
                  ) : (
                    <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                      {history.slice(0, 6).map((item) => (
                        <div
                          key={item.id}
                          className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                            isDark
                              ? "border-[#26332a] bg-[#111713]"
                              : "border-[#d8dcd2] bg-[#f4f6f1]"
                          }`}
                        >
                          <div className="truncate">
                            <span className="font-mono font-semibold">
                              {item.route}
                            </span>
                            {item.time && (
                              <span className="ml-2 opacity-60">
                                {item.time}
                              </span>
                            )}
                          </div>
                          <span
                            className={`shrink-0 rounded px-2 py-0.5 font-mono text-[10px] font-bold ${getStatusBadgeStyle(
                              item.status,
                            )}`}
                          >
                            {item.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>

            {/* Collapsible Python Engine Live Console */}
            <section className="overflow-hidden rounded-2xl border border-[#244233] bg-[#0e1913] text-[#eef2ec]">
              <div className="flex items-center justify-between border-b border-[#1f382b] px-5 py-3">
                <div className="flex items-center gap-2.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#46a77e]" />
                  <span className="font-mono text-xs font-bold uppercase tracking-wider text-[#b7cfc0]">
                    Python Engine Stream · Dementia2k26/assessment
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setConsoleExpanded((v) => !v)}
                  className="font-mono text-xs text-[#6eb795] hover:underline"
                >
                  {consoleExpanded ? "[Collapse]" : "[Expand]"}
                </button>
              </div>
              {consoleExpanded && (
                <pre className="max-h-72 overflow-auto p-5 font-mono text-xs leading-relaxed text-[#8ce0b8]">
                  {assessment?.terminal_output ??
                    "Waiting for Python inference stream..."}
                </pre>
              )}
            </section>
          </div>
        )}

        {/* TAB 2: DWELL TIME SETTINGS & AI ENGINE CONFIGURATION */}
        {activeTab === "configuration" && (
          <div className="space-y-6">
            <section className={`rounded-2xl border p-6 ${panelClass}`}>
              <div className="mb-6 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <p
                    className={`font-mono text-xs font-bold uppercase tracking-wider ${
                      isDark ? "text-[#6eb795]" : "text-[#2f7d5d]"
                    }`}
                  >
                    ESP32 Edge Firmware Sync
                  </p>
                  <h2 className="mt-1 text-xl font-bold">
                    Dwell Time Settings
                  </h2>
                  <p
                    className={`mt-1 text-xs ${
                      isDark ? "text-[#8fa093]" : "text-[#58635a]"
                    }`}
                  >
                    Configure the maximum time a patient can spend in each
                    monitored room before a dwell-time alert is generated.
                  </p>
                </div>

                <Link
                  href="/admin/dwell-settings"
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#378d6b]/45 bg-[#183326] px-4 py-2 font-mono text-xs font-bold text-[#8ce0b8] transition-colors hover:bg-[#204232]"
                >
                  Open Full Dwell Time Page ↗
                </Link>
              </div>

              <DwellTimeSettingsView embedded />
            </section>

            <form
              onSubmit={handleSaveSettings}
              className={`flex flex-col justify-between rounded-2xl border p-6 ${panelClass}`}
            >
              <div>
                <p
                  className={`font-mono text-xs font-bold uppercase tracking-wider ${
                    isDark ? "text-[#6eb795]" : "text-[#2f7d5d]"
                  }`}
                >
                  Global Engine Rules
                </p>
                <h2 className="mt-1 text-xl font-bold">
                  Pipeline & Night-Window Controls
                </h2>

                <div className="mt-5 grid gap-4 lg:grid-cols-2">
                  <ToggleSwitch
                    id="admin-lstm-switch"
                    checked={settings.lstm_enabled}
                    onChange={(val) =>
                      setSettings({ ...settings, lstm_enabled: val })
                    }
                    label="LSTM Neural Advisory Pipeline"
                    description="Run sequence classification alongside deterministic route rules."
                    isDark={isDark}
                  />

                  <ToggleSwitch
                    id="admin-audio-switch"
                    checked={settings.audible_alerts_default}
                    onChange={(val) =>
                      setSettings({ ...settings, audible_alerts_default: val })
                    }
                    label="Default Audible Alarm Chime"
                    description="Enable browser alert tones on unacknowledged dwell or wandering events."
                    isDark={isDark}
                  />
                </div>

                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor="admin-night-start"
                      className="block font-mono text-xs font-bold uppercase"
                    >
                      Night Start
                    </label>
                    <input
                      id="admin-night-start"
                      type="time"
                      value={settings.night_window_start}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          night_window_start: e.target.value,
                        })
                      }
                      className={`mt-1.5 w-full rounded-xl border px-3 py-2 font-mono text-xs outline-none ${inputClass}`}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="admin-night-end"
                      className="block font-mono text-xs font-bold uppercase"
                    >
                      Night End
                    </label>
                    <input
                      id="admin-night-end"
                      type="time"
                      value={settings.night_window_end}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          night_window_end: e.target.value,
                        })
                      }
                      className={`mt-1.5 w-full rounded-xl border px-3 py-2 font-mono text-xs outline-none ${inputClass}`}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="admin-reset-grace"
                      className="block font-mono text-xs font-bold uppercase"
                    >
                      Reset Grace (s)
                    </label>
                    <input
                      id="admin-reset-grace"
                      type="number"
                      min={5}
                      max={300}
                      value={settings.bedroom_reset_seconds}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          bedroom_reset_seconds: Number(e.target.value),
                        })
                      }
                      className={`mt-1.5 w-full rounded-xl border px-3 py-2 font-mono text-xs outline-none ${inputClass}`}
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={savingSettings}
                className="mt-6 w-full rounded-xl border border-[#378d6b]/40 bg-[#183326] px-5 py-3 text-sm font-bold text-[#8ce0b8] transition-colors hover:bg-[#204232] disabled:opacity-60"
              >
                {savingSettings
                  ? "Updating Parameters..."
                  : "Save System Configuration"}
              </button>
            </form>
          </div>
        )}

        {/* TAB 3: DEDICATED AUDIT & LOGS */}
        {activeTab === "logs" && (
          <section className="grid gap-6 lg:grid-cols-2">
            <article className={`rounded-2xl border p-6 ${panelClass}`}>
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-mono text-xs font-bold uppercase tracking-wider text-rose-500">
                    Incident Audit
                  </p>
                  <h2 className="mt-0.5 text-xl font-bold">Alert History</h2>
                </div>
                {alertLogs.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearAlertHistory}
                    className="rounded-lg border border-rose-500/40 px-3 py-1.5 font-mono text-xs font-bold text-rose-500 transition-colors hover:bg-rose-500 hover:text-white"
                  >
                    Purge Logs
                  </button>
                )}
              </div>

              {alertLogs.length === 0 ? (
                <p className="mt-4 text-sm opacity-65">
                  No incident alerts recorded.
                </p>
              ) : (
                <div className="mt-4 max-h-[30rem] space-y-2.5 overflow-y-auto pr-1">
                  {alertLogs.map((item) => (
                    <div
                      key={item.id}
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 text-xs ${
                        isDark
                          ? "border-[#26332a] bg-[#111713]"
                          : "border-[#d8dcd2] bg-[#f4f6f1]"
                      }`}
                    >
                      <div>
                        <span className="font-mono font-bold text-rose-500">
                          {item.severity}
                        </span>{" "}
                        · {item.type} in <strong>{item.room}</strong>
                        <span className="ml-2 font-mono opacity-60">
                          ({item.timestamp})
                        </span>
                      </div>
                      <span
                        className={`rounded px-2.5 py-0.5 font-mono text-[10px] font-bold ${
                          item.acknowledged
                            ? isDark
                              ? "bg-[#46a77e]/20 text-[#7ee0b4]"
                              : "bg-[#dff2e9] text-[#1a5e42]"
                            : "bg-rose-500 text-white"
                        }`}
                      >
                        {item.acknowledged
                          ? `ACK${item.acknowledgedBy ? ` · ${item.acknowledgedBy}` : ""}`
                          : "OPEN"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </article>

            <article className={`rounded-2xl border p-6 ${panelClass}`}>
              <p
                className={`font-mono text-xs font-bold uppercase tracking-wider ${
                  isDark ? "text-[#6eb795]" : "text-[#2f7d5d]"
                }`}
              >
                Sequence Stream
              </p>
              <h2 className="mt-0.5 text-xl font-bold">Movement History</h2>

              {history.length === 0 ? (
                <p className="mt-4 text-sm opacity-65">
                  No movement sequences recorded yet.
                </p>
              ) : (
                <div className="mt-4 max-h-[30rem] space-y-2.5 overflow-y-auto pr-1">
                  {history.map((entry) => (
                    <div
                      key={entry.id}
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 text-xs ${
                        isDark
                          ? "border-[#26332a] bg-[#111713]"
                          : "border-[#d8dcd2] bg-[#f4f6f1]"
                      }`}
                    >
                      <div>
                        <span className="font-mono font-semibold">
                          {entry.route}
                        </span>
                        {entry.time && (
                          <span className="ml-2 font-mono opacity-60">
                            ({entry.time})
                          </span>
                        )}
                      </div>
                      <span
                        className={`rounded px-2.5 py-0.5 font-mono text-[10px] font-bold ${getStatusBadgeStyle(
                          entry.status,
                        )}`}
                      >
                        {entry.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </article>
          </section>
        )}
      </main>
    </div>
  );
}

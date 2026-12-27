"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ref,
  onValue,
  update,
  push,
  set,
  remove,
  query,
  orderByChild,
  limitToLast,
} from "firebase/database";
import { db } from "@/lib/firebase";
import { Header } from "@/components/header";
import { AbnormalAlertPanel } from "@/components/abnormal-alert-panel";
import { useTheme } from "@/components/theme-provider";
import { useAuth } from "@/components/auth-provider";
import {
  AbnormalAlertAudioController,
  clampAlertVolume,
  type AlertAudioSnapshot,
} from "@/lib/alert-audio";
import {
  acknowledgeInboxAlertInFirebase,
  buildDeterministicInboxIdentity,
  mirrorAssessmentToInbox,
  parseInboxRecord,
  type InboxAlertRecord,
} from "@/lib/alert-inbox";
import {
  advanceEpisodeState,
  createInitialEpisodeState,
  evaluateLiveAssessment,
  type EpisodeTrackerState,
} from "@/lib/live-route-engine";

export type RuleStatus =
  | "NORMAL"
  | "MEDIUM ABNORMAL"
  | "ABNORMAL"
  | "IN PROGRESS"
  | string;

export interface AssessmentData {
  route?: string;
  room_visits?: number;
  lstm_advisory?: string;
  lstm_normal_score?: number;
  lstm_abnormal_score?: number;
  lstm_threshold?: number;
  rule_status?: RuleStatus;
  reason?: string;
  final_prediction?: RuleStatus;
  terminal_output?: string;
  updated_at?: number;
}

export interface SensorData {
  b: number;
  w: number;
  l: number;
  k: number;
  c_pos: string;
  t_spend: number;
  alert: number;
  w_thresh?: number;
  l_thresh?: number;
  k_thresh?: number;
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

export interface ThresholdConfig {
  washroom: number;
  living_room: number;
  kitchen: number;
}

export interface SystemSettings {
  lstm_enabled: boolean;
  night_window_start: string;
  night_window_end: string;
  bedroom_reset_seconds: number;
  audible_alerts_default: boolean;
}

export interface AlertLogEntry {
  id: string;
  room: string;
  type: string;
  severity: string;
  timestamp: string;
  acknowledged: boolean;
  acknowledgedBy?: string;
}

export interface MovementHistoryItem {
  id: string;
  room: string;
  route: string;
  status: string;
  time: string;
}

interface FeedbackMessage {
  type: "success" | "error";
  text: string;
}

interface InboxFeedState {
  uid: string;
  limit: number;
  alerts: InboxAlertRecord[];
  error: string | null;
}

interface DashboardContextValue {
  sensorData: SensorData | null;
  assessment: AssessmentData | null;
  thresholds: ThresholdConfig;
  setThresholds: React.Dispatch<React.SetStateAction<ThresholdConfig>>;
  settings: SystemSettings;
  setSettings: React.Dispatch<React.SetStateAction<SystemSettings>>;
  alertLogs: AlertLogEntry[];
  history: MovementHistoryItem[];
  inboxAlerts: InboxAlertRecord[];
  unreadInboxCount: number;
  inboxLoading: boolean;
  inboxError: string | null;
  inboxHasMore: boolean;
  loadMoreInboxAlerts: () => void;
  acknowledgeInboxAlert: (alertId: string) => Promise<void>;
  isDwellAlert: boolean;
  audioState: AlertAudioSnapshot;
  stopAbnormalAlert: () => void;
  enableAlertSound: () => Promise<boolean>;
  disableAlertSound: () => Promise<void>;
  setAlertVolume: (volume: number) => void;
  commitAlertVolume: (volume: number) => Promise<void>;
  setFeedback: React.Dispatch<React.SetStateAction<FeedbackMessage | null>>;
  saveThresholds: (next: ThresholdConfig) => Promise<void>;
  saveSettings: (next: SystemSettings) => Promise<void>;
  clearAlertHistory: () => Promise<void>;
  getStatusBadgeStyle: (status?: RuleStatus) => string;
}

const DashboardContext = createContext<DashboardContextValue | null>(null);

export function useDashboard() {
  const ctx = useContext(DashboardContext);
  if (!ctx) {
    throw new Error("useDashboard must be used within DashboardShell");
  }
  return ctx;
}

export function parsePositiveNumber(value: unknown, fallback: number): number {
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? num : fallback;
}

const NAV_ITEMS = [
  {
    href: "/dashboard",
    label: "Dashboard",
    description: "Live rooms, LSTM & console",
  },
  {
    href: "/dashboard/inbox",
    label: "Alert Inbox",
    description: "Abnormal & medium movement alerts",
  },
  {
    href: "/dashboard/history",
    label: "History",
    description: "Movement & alert logs",
  },
  {
    href: "/dashboard/analytics",
    label: "Analytics",
    description: "Room dwell, trends & handover",
  },
  {
    href: "/dashboard/settings",
    label: "Settings",
    description: "Dwell limits & system rules",
  },
];

const INBOX_PAGE_SIZE = 100;

function buildAbnormalEventSignature(
  data: AssessmentData | null,
): string | null {
  if (!data || data.final_prediction !== "ABNORMAL") {
    return null;
  }
  const identity = buildDeterministicInboxIdentity(data);
  if (identity) {
    return identity.eventId;
  }
  return [
    data.final_prediction,
    data.route ?? "",
    data.reason ?? "",
    data.updated_at !== undefined ? String(data.updated_at) : "",
  ].join("|");
}

function getSessionSeenKey(uid: string): string {
  return `dm_seen_abnormal_${uid}`;
}

export function DashboardShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { isDark } = useTheme();
  const { user, profile, registerCleanup } = useAuth();
  const uid = user?.uid ?? null;

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const [sensorData, setSensorData] = useState<SensorData | null>(null);
  const [assessment, setAssessment] = useState<AssessmentData | null>(null);
  const [history, setHistory] = useState<MovementHistoryItem[]>([]);
  const [acknowledgedKey, setAcknowledgedKey] = useState<string | null>(null);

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

  const [alertLogs, setAlertLogs] = useState<AlertLogEntry[]>([]);
  const [inboxLimit, setInboxLimit] = useState<number>(INBOX_PAGE_SIZE);
  const [inboxFeed, setInboxFeed] = useState<InboxFeedState | null>(null);

  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);

  const [audioController] = useState(() => new AbnormalAlertAudioController());
  const [audioState, setAudioState] = useState<AlertAudioSnapshot>(() =>
    audioController.getSnapshot(),
  );

  useEffect(() => {
    return audioController.subscribe((nextSnapshot) => {
      setAudioState(nextSnapshot);
    });
  }, [audioController]);

  const latestRoomRef = useRef<string | null>(null);
  const sensorLoadedRef = useRef<boolean>(false);
  const pendingMirrorAssessmentRef = useRef<AssessmentData | null>(null);
  const mirroredEventIdsRef = useRef<Set<string>>(new Set());

  const episodeStateRef = useRef<EpisodeTrackerState>(
    createInitialEpisodeState(),
  );
  const thresholdsRefLive = useRef<ThresholdConfig>(thresholds);
  const settingsRefLive = useRef<SystemSettings>(settings);
  const lastAssessmentWriteRef = useRef<{
    prediction: string;
    route: string;
    writtenAt: number;
  }>({ prediction: "", route: "", writtenAt: 0 });

  useEffect(() => {
    thresholdsRefLive.current = thresholds;
  }, [thresholds]);

  useEffect(() => {
    settingsRefLive.current = settings;
  }, [settings]);

  const handledAbnormalSignaturesRef = useRef<Set<string>>(new Set());
  const currentAbnormalSignatureRef = useRef<string | null>(null);
  const previousPredictionRef = useRef<RuleStatus | undefined>(undefined);
  const abnormalEpisodeCounterRef = useRef<number>(0);
  const prefsLoadedRef = useRef<boolean>(false);
  const initialInboxLoadedRef = useRef<boolean>(false);

  const markAbnormalEventHandled = useCallback(
    (sig: string | null) => {
      if (!sig) return;
      handledAbnormalSignaturesRef.current.add(sig);
      if (uid && typeof window !== "undefined") {
        try {
          window.sessionStorage.setItem(getSessionSeenKey(uid), sig);
        } catch {
          // Ignore storage restrictions
        }
      }
    },
    [uid],
  );

  const syncAssessmentToInbox = useCallback(
    (assessmentSnapshot: AssessmentData | null) => {
      if (!assessmentSnapshot || !uid) return;
      const identity = buildDeterministicInboxIdentity(assessmentSnapshot);
      if (!identity) return;
      if (mirroredEventIdsRef.current.has(identity.eventId)) return;

      if (!sensorLoadedRef.current) {
        pendingMirrorAssessmentRef.current = assessmentSnapshot;
        return;
      }

      mirroredEventIdsRef.current.add(identity.eventId);
      void mirrorAssessmentToInbox(
        assessmentSnapshot,
        latestRoomRef.current,
      ).catch((err) => {
        mirroredEventIdsRef.current.delete(identity.eventId);
        if (process.env.NODE_ENV === "development") {
          console.error("[AlertInbox] Mirror write failed:", err);
        }
      });
    },
    [uid],
  );

  useEffect(() => {
    if (!uid) {
      audioController.dispose();
      handledAbnormalSignaturesRef.current.clear();
      mirroredEventIdsRef.current.clear();
      pendingMirrorAssessmentRef.current = null;
      sensorLoadedRef.current = false;
      latestRoomRef.current = null;
      episodeStateRef.current = createInitialEpisodeState();
      currentAbnormalSignatureRef.current = null;
      previousPredictionRef.current = undefined;
      prefsLoadedRef.current = false;
      initialInboxLoadedRef.current = false;
      return;
    }

    if (typeof window !== "undefined") {
      try {
        const storedSig = window.sessionStorage.getItem(getSessionSeenKey(uid));
        if (storedSig) {
          handledAbnormalSignaturesRef.current.add(storedSig);
        }
      } catch {
        // Ignore storage restrictions
      }
    }

    const sensorRef = ref(db, "Dementia2k26/data");
    const assessmentRef = ref(db, "Dementia2k26/assessment");
    const thresholdsRef = ref(db, "Dementia2k26/thresholds");
    const settingsRef = ref(db, "Dementia2k26/settings");
    const alertsRef = ref(db, "Dementia2k26/alerts");
    const historyRef = ref(db, "Dementia2k26/history");
    const userPrefsRef = ref(db, `Dementia2k26/users/${uid}/preferences`);

    const handleReadError = (area: string) => (err: Error) => {
      setFeedback({
        type: "error",
        text: `Failed to read ${area}: ${err.message}`,
      });
    };

    const unsubUserPrefs = onValue(
      userPrefsRef,
      (snap) => {
        const val = snap.val() as {
          alert_sound_enabled?: unknown;
          alert_volume?: unknown;
        } | null;

        const enabledPref =
          val && typeof val.alert_sound_enabled === "boolean"
            ? val.alert_sound_enabled
            : true;
        const volumePref =
          val && val.alert_volume !== undefined
            ? clampAlertVolume(val.alert_volume, 70)
            : 70;

        prefsLoadedRef.current = true;
        audioController.setExternalError(null);
        audioController.syncSavedPreferences({
          enabled: enabledPref,
          volume: volumePref,
        });

        const activeSig = currentAbnormalSignatureRef.current;
        if (
          activeSig &&
          enabledPref &&
          !handledAbnormalSignaturesRef.current.has(activeSig)
        ) {
          handledAbnormalSignaturesRef.current.add(activeSig);
          try {
            window.sessionStorage.setItem(getSessionSeenKey(uid), activeSig);
          } catch {
            // Ignore storage restrictions
          }
          void audioController.playAbnormalAlert();
        }
      },
      (err) => {
        audioController.setExternalError(
          `Unable to load sound preferences from Firebase (${err.message}).`,
        );
      },
    );

    const unsubSensor = onValue(
      sensorRef,
      (snap) => {
        const val = (snap.val() as SensorData | null) ?? null;
        setSensorData(val);
        latestRoomRef.current = val?.c_pos ?? null;
        sensorLoadedRef.current = true;

        if (pendingMirrorAssessmentRef.current) {
          const pending = pendingMirrorAssessmentRef.current;
          pendingMirrorAssessmentRef.current = null;
          syncAssessmentToInbox(pending);
        }

        // Built-in Route-Filtered & Dwell-Time Sequence Evaluator
        if (val && settingsRefLive.current.lstm_enabled) {
          const { nextState, didTransition, transitionLabel } =
            advanceEpisodeState(
              episodeStateRef.current,
              val,
              settingsRefLive.current,
            );
          episodeStateRef.current = nextState;

          const nowSec = Math.floor(Date.now() / 1000);
          const computed = evaluateLiveAssessment(
            nextState,
            val,
            thresholdsRefLive.current,
            settingsRefLive.current,
            nowSec,
          );

          if (didTransition && transitionLabel) {
            setHistory((prev) => [
              {
                id: `live-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                room: val.c_pos || "Active",
                route: transitionLabel,
                status: computed.final_prediction,
                time: new Date().toLocaleTimeString(),
              },
              ...prev.slice(0, 99),
            ]);
          }

          setAssessment((prev) => ({
            ...computed,
            updated_at:
              prev &&
              prev.final_prediction === computed.final_prediction &&
              prev.route === computed.route &&
              prev.updated_at
                ? prev.updated_at
                : nowSec,
          }));

          const lastWrite = lastAssessmentWriteRef.current;
          const classificationChanged =
            lastWrite.prediction !== computed.final_prediction;
          const routeChanged = lastWrite.route !== computed.route;
          const periodicRefreshDue =
            (computed.final_prediction === "ABNORMAL" ||
              computed.final_prediction === "MEDIUM ABNORMAL") &&
            nowSec - lastWrite.writtenAt >= 10;

          if (
            didTransition ||
            classificationChanged ||
            routeChanged ||
            periodicRefreshDue
          ) {
            const eventTimestamp =
              classificationChanged || routeChanged || !lastWrite.writtenAt
                ? nowSec
                : lastWrite.writtenAt;

            lastAssessmentWriteRef.current = {
              prediction: computed.final_prediction,
              route: computed.route,
              writtenAt: eventTimestamp,
            };

            const payload: AssessmentData = {
              ...computed,
              updated_at: eventTimestamp,
            };

            void set(assessmentRef, payload).catch(() => {});
          }
        }
      },
      (err) => {
        sensorLoadedRef.current = true;
        handleReadError("sensor data")(err);
      },
    );

    const unsubAssessment = onValue(
      assessmentRef,
      (snap) => {
        const val = (snap.val() as AssessmentData | null) ?? null;
        if (!val) return;
        setAssessment(val);

        syncAssessmentToInbox(val);

        const nextPrediction = val?.final_prediction;
        const baseSig = buildAbnormalEventSignature(val);

        if (!baseSig) {
          currentAbnormalSignatureRef.current = null;
          previousPredictionRef.current = nextPrediction;
          audioController.stopAbnormalAlert(false);
          audioController.clearStoppedFlag();
          return;
        }

        if (
          previousPredictionRef.current !== undefined &&
          previousPredictionRef.current !== "ABNORMAL"
        ) {
          abnormalEpisodeCounterRef.current += 1;
        }
        previousPredictionRef.current = nextPrediction;

        const identity = buildDeterministicInboxIdentity(val);
        const eventSig = identity
          ? identity.eventId
          : `${baseSig}|ep:${abnormalEpisodeCounterRef.current}`;
        currentAbnormalSignatureRef.current = eventSig;

        if (
          prefsLoadedRef.current &&
          !handledAbnormalSignaturesRef.current.has(eventSig)
        ) {
          handledAbnormalSignaturesRef.current.add(eventSig);
          try {
            window.sessionStorage.setItem(getSessionSeenKey(uid), eventSig);
          } catch {
            // Ignore storage restrictions
          }
          void audioController.playAbnormalAlert();
        }
      },
      handleReadError("assessment data"),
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
      handleReadError("thresholds"),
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
            .slice(0, 100);
          setHistory(items);
        }
      },
      handleReadError("movement history"),
    );

    let cleanedUp = false;
    const cleanup = () => {
      if (cleanedUp) return;
      cleanedUp = true;
      unsubUserPrefs();
      unsubSensor();
      unsubAssessment();
      unsubThresholds();
      unsubSettings();
      unsubAlerts();
      unsubHistory();
      audioController.dispose();
    };

    const unregister = registerCleanup(cleanup);

    return () => {
      unregister();
      cleanup();
    };
  }, [audioController, registerCleanup, syncAssessmentToInbox, uid]);

  // Real-time Firebase Alert Inbox listener (Dementia2k26/inbox)
  useEffect(() => {
    if (!uid) {
      return;
    }

    const inboxQuery = query(
      ref(db, "Dementia2k26/inbox"),
      orderByChild("timestamp"),
      limitToLast(inboxLimit),
    );

    const unsubInbox = onValue(
      inboxQuery,
      (snap) => {
        const rawVal = snap.val() as Record<string, unknown> | null;
        if (!rawVal || typeof rawVal !== "object") {
          initialInboxLoadedRef.current = true;
          setInboxFeed({
            uid,
            limit: inboxLimit,
            alerts: [],
            error: null,
          });
          return;
        }

        const dedupMap = new Map<string, InboxAlertRecord>();
        for (const [key, entry] of Object.entries(rawVal)) {
          const parsed = parseInboxRecord(key, entry);
          if (!parsed) continue;
          if (parsed.event_id) {
            mirroredEventIdsRef.current.add(parsed.event_id);
          }
          if (!dedupMap.has(parsed.alert_id)) {
            dedupMap.set(parsed.alert_id, parsed);
          }
        }

        const records = Array.from(dedupMap.values()).sort(
          (a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0),
        );

        if (!initialInboxLoadedRef.current) {
          initialInboxLoadedRef.current = true;
          for (const rec of records) {
            if (rec.event_id) {
              handledAbnormalSignaturesRef.current.add(rec.event_id);
            }
          }
        } else {
          for (const rec of records) {
            if (
              !rec.acknowledged &&
              rec.type === "ABNORMAL" &&
              rec.event_id &&
              !handledAbnormalSignaturesRef.current.has(rec.event_id)
            ) {
              handledAbnormalSignaturesRef.current.add(rec.event_id);
              currentAbnormalSignatureRef.current = rec.event_id;
              try {
                window.sessionStorage.setItem(
                  getSessionSeenKey(uid),
                  rec.event_id,
                );
              } catch {
                // Ignore storage restrictions
              }
              if (prefsLoadedRef.current) {
                void audioController.playAbnormalAlert();
              }
              break;
            }
          }
        }

        setInboxFeed({
          uid,
          limit: inboxLimit,
          alerts: records,
          error: null,
        });
      },
      (err) => {
        setInboxFeed((prev) => ({
          uid,
          limit: inboxLimit,
          alerts: prev?.uid === uid ? prev.alerts : [],
          error: `Unable to sync Alert Inbox from Firebase (${err.message}). Check your connection or permissions.`,
        }));
      },
    );

    const unregister = registerCleanup(() => unsubInbox());
    return () => {
      unregister();
      unsubInbox();
    };
  }, [audioController, inboxLimit, registerCleanup, uid]);

  const inboxAlerts = useMemo(
    () => (Boolean(uid) && inboxFeed?.uid === uid ? inboxFeed.alerts : []),
    [uid, inboxFeed],
  );

  const inboxLoading =
    Boolean(uid) &&
    (inboxFeed === null ||
      inboxFeed.uid !== uid ||
      inboxFeed.limit !== inboxLimit);

  const inboxError =
    Boolean(uid) && inboxFeed?.uid === uid ? inboxFeed.error : null;

  const unreadInboxCount = useMemo(
    () => inboxAlerts.filter((item) => !item.acknowledged).length,
    [inboxAlerts],
  );

  const inboxHasMore = inboxAlerts.length >= inboxLimit;

  const loadMoreInboxAlerts = useCallback(() => {
    setInboxLimit((prev) => prev + INBOX_PAGE_SIZE);
  }, []);

  const acknowledgeInboxAlert = useCallback(
    async (alertId: string): Promise<void> => {
      if (!uid) {
        throw new Error("You must be signed in to acknowledge alerts.");
      }
      await acknowledgeInboxAlertInFirebase(
        alertId,
        uid,
        profile?.name || user?.email || "Caregiver",
      );
    },
    [profile?.name, uid, user?.email],
  );

  const stopAbnormalAlert = useCallback(() => {
    markAbnormalEventHandled(currentAbnormalSignatureRef.current);
    audioController.stopAbnormalAlert(true);
  }, [audioController, markAbnormalEventHandled]);

  const enableAlertSound = useCallback(async (): Promise<boolean> => {
    markAbnormalEventHandled(currentAbnormalSignatureRef.current);

    const ready = await audioController.enableAlertSound();
    if (uid) {
      try {
        await update(ref(db, `Dementia2k26/users/${uid}/preferences`), {
          alert_sound_enabled: true,
        });
      } catch (err) {
        audioController.setExternalError(
          err instanceof Error
            ? `Failed to save sound preference: ${err.message}`
            : "Failed to save sound preference.",
        );
      }
    }
    return ready;
  }, [audioController, markAbnormalEventHandled, uid]);

  const disableAlertSound = useCallback(async (): Promise<void> => {
    markAbnormalEventHandled(currentAbnormalSignatureRef.current);
    audioController.disableAlertSound();

    if (uid) {
      try {
        await update(ref(db, `Dementia2k26/users/${uid}/preferences`), {
          alert_sound_enabled: false,
        });
      } catch (err) {
        audioController.setExternalError(
          err instanceof Error
            ? `Failed to save mute preference: ${err.message}`
            : "Failed to save mute preference.",
        );
      }
    }
  }, [audioController, markAbnormalEventHandled, uid]);

  const setAlertVolume = useCallback(
    (volume: number) => {
      audioController.setAlertVolume(volume);
    },
    [audioController],
  );

  const commitAlertVolume = useCallback(
    async (volume: number): Promise<void> => {
      const clamped = audioController.setAlertVolume(volume);

      if (uid) {
        try {
          await update(ref(db, `Dementia2k26/users/${uid}/preferences`), {
            alert_volume: clamped,
          });
        } catch (err) {
          audioController.setExternalError(
            err instanceof Error
              ? `Failed to save volume preference: ${err.message}`
              : "Failed to save volume preference.",
          );
        }
      }
    },
    [audioController, uid],
  );

  const isDwellAlert = Number(sensorData?.alert) === 1;
  const isAbnormalAlert = assessment?.final_prediction === "ABNORMAL";
  const isMediumAbnormalAlert =
    assessment?.final_prediction === "MEDIUM ABNORMAL";

  const activeAssessmentIdentity = useMemo(
    () => (assessment ? buildDeterministicInboxIdentity(assessment) : null),
    [assessment],
  );

  const activeEventRecord = useMemo(() => {
    if (!activeAssessmentIdentity) return null;
    return (
      inboxAlerts.find(
        (item) => item.alert_id === activeAssessmentIdentity.alertId,
      ) ?? null
    );
  }, [activeAssessmentIdentity, inboxAlerts]);

  const activeAlertSignature =
    isDwellAlert || isAbnormalAlert || isMediumAbnormalAlert
      ? activeAssessmentIdentity
        ? activeAssessmentIdentity.eventId
        : `${assessment?.final_prediction || "DWELL"}-${assessment?.updated_at ?? ""}-${assessment?.route || ""}`
      : null;

  const isUnacknowledged =
    Boolean(activeAlertSignature) &&
    acknowledgedKey !== activeAlertSignature &&
    activeEventRecord?.acknowledged !== true;

  const handleToggleLstm = async () => {
    const nextState = !settings.lstm_enabled;
    setSettings((prev) => ({ ...prev, lstm_enabled: nextState }));
    try {
      await update(ref(db, "Dementia2k26/settings"), {
        lstm_enabled: nextState,
      });
    } catch {
      setFeedback({
        type: "error",
        text: "Failed to toggle LSTM status.",
      });
    }
  };

  const handleAcknowledgeAlert = async () => {
    if (!activeAlertSignature) return;
    setAcknowledgedKey(activeAlertSignature);
    stopAbnormalAlert();

    try {
      if (isDwellAlert) {
        await update(ref(db, "Dementia2k26/data"), { alert: 0 });
      }

      const newAlertRef = push(ref(db, "Dementia2k26/alerts"));
      await set(newAlertRef, {
        room: activeEventRecord?.current_room || sensorData?.c_pos || "Unknown",
        type:
          activeEventRecord?.reason ||
          assessment?.reason ||
          "Extended dwell / abnormal route",
        severity: isDwellAlert
          ? "DWELL ALERT"
          : assessment?.final_prediction || "ABNORMAL",
        timestamp: new Date().toLocaleString(),
        acknowledged: true,
        acknowledgedBy: profile?.name || "Caregiver",
      });

      if (uid && activeAssessmentIdentity) {
        await acknowledgeInboxAlertInFirebase(
          activeAssessmentIdentity.alertId,
          uid,
          profile?.name || user?.email || "Caregiver",
        );
      }
    } catch {
      setFeedback({
        type: "error",
        text: "Failed to record alert acknowledgement.",
      });
    }
  };

  const saveThresholds = async (next: ThresholdConfig) => {
    setFeedback(null);
    const washroom = Math.max(
      1,
      Math.round(parsePositiveNumber(next.washroom, 60)),
    );
    const living_room = Math.max(
      1,
      Math.round(parsePositiveNumber(next.living_room, 60)),
    );
    const kitchen = Math.max(
      1,
      Math.round(parsePositiveNumber(next.kitchen, 60)),
    );

    try {
      await update(ref(db, "Dementia2k26/thresholds"), {
        washroom,
        living_room,
        kitchen,
      });
      setThresholds({ washroom, living_room, kitchen });
      setFeedback({
        type: "success",
        text: "Dwell time thresholds saved to Firebase.",
      });
    } catch {
      setFeedback({
        type: "error",
        text: "Failed to save thresholds. Verify permissions.",
      });
    }
  };

  const saveSettings = async (next: SystemSettings) => {
    setFeedback(null);
    const normalized: SystemSettings = {
      ...next,
      bedroom_reset_seconds: Math.max(
        5,
        parsePositiveNumber(next.bedroom_reset_seconds, 15),
      ),
    };

    try {
      await set(ref(db, "Dementia2k26/settings"), normalized);
      setSettings(normalized);
      setFeedback({
        type: "success",
        text: "System settings updated successfully.",
      });
    } catch {
      setFeedback({
        type: "error",
        text: "Unable to update system settings.",
      });
    }
  };

  const clearAlertHistory = async () => {
    try {
      await remove(ref(db, "Dementia2k26/alerts"));
      setFeedback({
        type: "success",
        text: "Alert history cleared.",
      });
    } catch {
      setFeedback({
        type: "error",
        text: "Failed to clear alert history.",
      });
    }
  };

  const getStatusBadgeStyle = (status?: RuleStatus): string => {
    switch (status) {
      case "NORMAL":
        return "bg-[#46a77e] text-[#10251b] border border-[#378d6b]";
      case "MEDIUM ABNORMAL":
        return "bg-[#e8b44c] text-[#291d05] border border-[#c9932c]";
      case "ABNORMAL":
        return "bg-[#d64545] text-white border border-[#b03030]";
      case "IN PROGRESS":
        return isDark
          ? "bg-[#202820] text-[#f2efe8] border border-[#55b78c]"
          : "bg-[#eae7de] text-[#171916] border border-[#378d6b]";
      default:
        return isDark
          ? "bg-[#1a201b] text-[#a8b0a7] border border-[#2c352d]"
          : "bg-[#eae7de] text-[#555a52] border border-[#d8d5ca]";
    }
  };

  return (
    <DashboardContext.Provider
      value={{
        sensorData,
        assessment,
        thresholds,
        setThresholds,
        settings,
        setSettings,
        alertLogs,
        history,
        inboxAlerts,
        unreadInboxCount,
        inboxLoading,
        inboxError,
        inboxHasMore,
        loadMoreInboxAlerts,
        acknowledgeInboxAlert,
        isDwellAlert,
        audioState,
        stopAbnormalAlert,
        enableAlertSound,
        disableAlertSound,
        setAlertVolume,
        commitAlertVolume,
        setFeedback,
        saveThresholds,
        saveSettings,
        clearAlertHistory,
        getStatusBadgeStyle,
      }}
    >
      <div
        className={`flex min-h-screen flex-col transition-colors duration-200 ${
          isDark ? "bg-[#121613] text-[#f2efe8]" : "bg-[#f2efe8] text-[#171916]"
        }`}
      >
        <div className="print:hidden">
          <Header />
        </div>

        <div className="mx-auto flex w-full max-w-7xl flex-1">
          {mobileSidebarOpen && (
            <button
              type="button"
              aria-label="Close navigation menu"
              onClick={() => setMobileSidebarOpen(false)}
              className="fixed inset-0 z-30 bg-black/50 lg:hidden print:hidden"
            />
          )}

          <aside
            className={`fixed inset-y-0 left-0 z-40 flex w-64 shrink-0 flex-col justify-between border-r p-5 transition-transform duration-200 lg:static lg:translate-x-0 print:hidden ${
              mobileSidebarOpen ? "translate-x-0" : "-translate-x-full"
            } ${
              isDark
                ? "border-[#2c352d] bg-[#161b17]"
                : "border-[#d8d5ca] bg-[#f8f6f0]"
            }`}
          >
            <div>
              <div className="flex items-center justify-between lg:hidden">
                <span
                  className={`text-xs font-bold uppercase tracking-[0.2em] ${
                    isDark ? "text-[#6eb795]" : "text-[#378d6b]"
                  }`}
                >
                  Caregiver Menu
                </span>
                <button
                  type="button"
                  onClick={() => setMobileSidebarOpen(false)}
                  className="rounded-lg px-2 py-1 text-xs font-bold opacity-75 hover:opacity-100"
                >
                  ✕
                </button>
              </div>

              <p
                className={`hidden text-xs font-bold uppercase tracking-[0.2em] lg:block ${
                  isDark ? "text-[#6eb795]" : "text-[#378d6b]"
                }`}
              >
                Caregiver Menu
              </p>

              <nav className="mt-4 space-y-2">
                {NAV_ITEMS.map((item) => {
                  const isActive = pathname === item.href;
                  const isInboxNav = item.href === "/dashboard/inbox";
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileSidebarOpen(false)}
                      className={`block rounded-xl border px-4 py-3 transition-colors ${
                        isActive
                          ? "border-[#378d6b] bg-[#46a77e] text-[#10251b] shadow-sm"
                          : isDark
                            ? "border-transparent text-[#d5dcd4] hover:border-[#2c352d] hover:bg-[#1e251f]"
                            : "border-transparent text-[#252923] hover:border-[#d8d5ca] hover:bg-[#efece3]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold">{item.label}</span>

                        {isInboxNav && unreadInboxCount > 0 && (
                          <span
                            aria-label={`${unreadInboxCount} unacknowledged alerts`}
                            className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                              isActive
                                ? "bg-[#10251b] text-[#9be0be]"
                                : "bg-[#d64545] text-white"
                            }`}
                          >
                            ({unreadInboxCount})
                          </span>
                        )}

                        {item.href === "/dashboard/history" &&
                          alertLogs.length > 0 && (
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                isActive
                                  ? "bg-[#10251b] text-[#9be0be]"
                                  : "bg-[#46a77e]/20 text-[#46a77e]"
                              }`}
                            >
                              {alertLogs.length}
                            </span>
                          )}
                      </div>
                      <p
                        className={`mt-0.5 text-xs ${
                          isActive
                            ? "text-[#10251b]/80"
                            : isDark
                              ? "text-[#8b948a]"
                              : "text-[#62665e]"
                        }`}
                      >
                        {item.description}
                      </p>
                    </Link>
                  );
                })}
              </nav>
            </div>

            <div
              className={`mt-6 rounded-xl border p-3.5 text-xs ${
                isDark
                  ? "border-[#2c352d] bg-[#121613] text-[#8b948a]"
                  : "border-[#e3e0d6] bg-[#f2efe8] text-[#62665e]"
              }`}
            >
              <p className="font-semibold text-current">
                {profile?.name || "Operator"}
              </p>
              <p className="mt-0.5 uppercase">{profile?.role || "Caregiver"}</p>
              <p className="mt-2 font-medium">
                {sensorData ? "ESP32 Connected" : "Waiting for ESP32"}
              </p>
            </div>
          </aside>

          <main className="min-w-0 flex-1 space-y-7 px-5 py-8 sm:px-8 sm:py-10">
            <div
              className={`flex flex-col justify-between gap-4 border-b pb-6 lg:flex-row lg:items-center print:hidden ${
                isDark ? "border-[#2c352d]" : "border-[#d9d6cc]"
              }`}
            >
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setMobileSidebarOpen(true)}
                  className={`rounded-xl border px-3 py-2 text-xs font-bold uppercase tracking-wider lg:hidden ${
                    isDark
                      ? "border-[#2c352d] bg-[#1a201b] text-[#f2efe8]"
                      : "border-[#d8d5ca] bg-[#f8f6f0] text-[#171916]"
                  }`}
                >
                  ☰ Menu
                  {unreadInboxCount > 0 ? ` (${unreadInboxCount})` : ""}
                </button>
                <p
                  className={`text-sm ${
                    isDark ? "text-[#a8b0a7]" : "text-[#555a52]"
                  }`}
                >
                  Live Active Room:{" "}
                  <strong>{sensorData?.c_pos ?? "WAITING"}</strong> (
                  {sensorData?.t_spend ?? 0}s dwell)
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <Link
                  href="/dashboard/inbox"
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors ${
                    unreadInboxCount > 0
                      ? "border-[#d64545] bg-[#d64545]/15 text-[#d64545] hover:bg-[#d64545] hover:text-white"
                      : isDark
                        ? "border-[#2c352d] bg-[#1a201b] text-[#c5d1c7] hover:border-[#46a77e]"
                        : "border-[#d8d5ca] bg-[#f8f6f0] text-[#252923] hover:border-[#378d6b]"
                  }`}
                >
                  Inbox
                  {unreadInboxCount > 0 && <span>({unreadInboxCount})</span>}
                </Link>

                <button
                  type="button"
                  onClick={handleToggleLstm}
                  className={`rounded-full border px-4 py-1.5 text-xs font-bold uppercase tracking-wider transition-colors ${
                    settings.lstm_enabled
                      ? "border-[#378d6b] bg-[#46a77e]/20 text-[#46a77e]"
                      : isDark
                        ? "border-[#2c352d] bg-[#1a201b] text-[#8b948a]"
                        : "border-[#d8d5ca] bg-[#f8f6f0] text-[#62665e]"
                  }`}
                >
                  LSTM: {settings.lstm_enabled ? "Active" : "Paused"}
                </button>

                <span
                  className={`rounded-full border px-3.5 py-1.5 font-mono text-xs font-bold uppercase tracking-wider ${
                    audioState.isPlaying
                      ? "border-rose-500 bg-rose-500/20 text-rose-500"
                      : audioState.enabled &&
                          audioState.status !== "SOUND BLOCKED"
                        ? "border-[#378d6b] bg-[#46a77e]/15 text-[#46a77e]"
                        : isDark
                          ? "border-[#2c352d] bg-[#1a201b] text-[#8b948a]"
                          : "border-[#d8d5ca] bg-[#f8f6f0] text-[#62665e]"
                  }`}
                >
                  {audioState.status}
                </span>

                <span
                  className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-bold tracking-wide shadow-sm ${getStatusBadgeStyle(
                    assessment?.final_prediction,
                  )}`}
                >
                  <span className="h-2 w-2 rounded-full bg-current opacity-80" />
                  {assessment?.final_prediction ?? "CONNECTING..."}
                </span>
              </div>
            </div>

            {feedback && (
              <div
                role="status"
                className={`flex items-center justify-between gap-4 rounded-2xl border px-5 py-3.5 text-sm font-medium print:hidden ${
                  feedback.type === "success"
                    ? isDark
                      ? "border-[#378d6b] bg-[#182e24] text-[#9be0be]"
                      : "border-[#9fd1ba] bg-[#e4f2eb] text-[#1d5c43]"
                    : isDark
                      ? "border-[#8f3232] bg-[#2a1515] text-[#f5bcbc]"
                      : "border-[#e0a8a8] bg-[#fdf2f2] text-[#8c1d1d]"
                }`}
              >
                <span>{feedback.text}</span>
                <button
                  type="button"
                  onClick={() => setFeedback(null)}
                  className="text-xs font-bold uppercase opacity-75 hover:opacity-100"
                >
                  Dismiss
                </button>
              </div>
            )}

            {isUnacknowledged && (
              <AbnormalAlertPanel
                isDark={isDark}
                assessment={assessment}
                sensorData={sensorData}
                eventRecord={activeEventRecord}
                isDwellAlert={isDwellAlert}
                isPlayingSound={audioState.isPlaying}
                onStopSound={stopAbnormalAlert}
                onAcknowledge={() => void handleAcknowledgeAlert()}
              />
            )}

            {children}
          </main>
        </div>

        <footer
          className={`border-t px-5 py-6 text-center text-sm print:hidden ${
            isDark
              ? "border-[#2c352d] text-[#8b948a]"
              : "border-[#d9d6cc] text-[#73776e]"
          }`}
        >
          Dementia Monitoring <span className="px-2">·</span> Nighttime movement
          awareness
        </footer>
      </div>
    </DashboardContext.Provider>
  );
}

export default DashboardShell;

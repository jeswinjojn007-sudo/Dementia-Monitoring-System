import { ref, remove, runTransaction, update } from "firebase/database";
import { db } from "@/lib/firebase";

export type InboxAlertType = "ABNORMAL" | "MEDIUM ABNORMAL";
export type InboxAlertPriority = "HIGH" | "MEDIUM";
export type CanonicalRoomKey =
  | "bedroom"
  | "washroom"
  | "living_room"
  | "kitchen";
export type RoomIconKind = CanonicalRoomKey | "unknown" | "unavailable";

export interface ResolvedRoomDisplay {
  label: string;
  canonical: CanonicalRoomKey | null;
  status: "valid" | "unknown" | "unavailable";
  iconKind: RoomIconKind;
}

export interface ParsedRouteStep {
  stepNumber: number;
  raw: string;
  label: string;
  canonical: CanonicalRoomKey | null;
  isUnknown: boolean;
  iconKind: RoomIconKind;
  isValidTransition: boolean;
}

export type InboxFilterOption =
  | "ALL"
  | "ABNORMAL"
  | "MEDIUM ABNORMAL"
  | "UNACKNOWLEDGED"
  | "ACKNOWLEDGED";

export type InboxSortOrder = "NEWEST" | "OLDEST";

export interface InboxAlertRecord {
  alert_id: string;
  event_id: string;
  type: InboxAlertType;
  priority: InboxAlertPriority;
  current_room: string | null;
  route: string | null;
  route_steps?: string[] | null;
  reason: string | null;
  timestamp: number | null;
  acknowledged: boolean;
  acknowledged_at: number | null;
  acknowledged_by: string | null;
  acknowledged_by_name?: string | null;
  lstm_advisory?: string | null;
  lstm_normal_score?: number | null;
  lstm_abnormal_score?: number | null;
  final_prediction?: string | null;
}

export interface MirrorableAssessmentInput {
  route?: string | string[] | null;
  room_visits?: number;
  lstm_advisory?: string | null;
  lstm_normal_score?: number | null;
  lstm_abnormal_score?: number | null;
  rule_status?: string | null;
  reason?: string | null;
  final_prediction?: string | null;
  updated_at?: number | null;
}

const CANONICAL_ROOM_MAP: Record<string, CanonicalRoomKey> = {
  bedroom: "bedroom",
  washroom: "washroom",
  bathroom: "washroom",
  livingroom: "living_room",
  living: "living_room",
  kitchen: "kitchen",
};

const DISPLAY_ROOM_MAP: Record<CanonicalRoomKey, string> = {
  bedroom: "Bedroom",
  washroom: "Washroom",
  living_room: "Living Room",
  kitchen: "Kitchen",
};

/**
 * Route-based sensor activation topology:
 * Washroom <-> Bedroom <-> Living Room <-> Kitchen
 */
export const ALLOWED_ROOM_TRANSITIONS: Record<
  CanonicalRoomKey,
  readonly CanonicalRoomKey[]
> = {
  bedroom: ["washroom", "living_room"],
  washroom: ["bedroom"],
  living_room: ["bedroom", "kitchen"],
  kitchen: ["living_room"],
};

export function getAllowedNextRooms(
  currentRoom: CanonicalRoomKey | null,
): readonly CanonicalRoomKey[] {
  if (!currentRoom) {
    // Rule 1: Before monitoring starts, only Bedroom is enabled
    return ["bedroom"];
  }
  return ALLOWED_ROOM_TRANSITIONS[currentRoom];
}

export function isValidRoomTransition(
  fromRoom: CanonicalRoomKey | null,
  toRoom: CanonicalRoomKey | null,
): boolean {
  if (!toRoom) return false;
  if (!fromRoom) return toRoom === "bedroom";
  if (fromRoom === toRoom) return false;
  return ALLOWED_ROOM_TRANSITIONS[fromRoom].includes(toRoom);
}

export const ROOM_UNAVAILABLE_TEXT = "Current room information unavailable.";
export const UNKNOWN_ROOM_TEXT = "Unknown room.";
export const ROUTE_UNAVAILABLE_TEXT = "Movement route unavailable.";
export const REASON_UNAVAILABLE_TEXT = "Classification reason not available.";

export function normalizeCanonicalRoom(
  raw?: string | null,
): CanonicalRoomKey | null {
  if (!raw || typeof raw !== "string") return null;
  const key = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z]/g, "");
  if (
    !key ||
    key === "nil" ||
    key === "waiting" ||
    key === "none" ||
    key === "null"
  ) {
    return null;
  }
  return CANONICAL_ROOM_MAP[key] ?? null;
}

/**
 * Resolve any raw ESP32 / Python room token into a safe display label and icon kind.
 * Never invents additional rooms.
 */
export function resolveInboxRoomDisplay(
  raw?: string | null,
): ResolvedRoomDisplay {
  if (!raw || typeof raw !== "string") {
    return {
      label: ROOM_UNAVAILABLE_TEXT,
      canonical: null,
      status: "unavailable",
      iconKind: "unavailable",
    };
  }

  const trimmed = raw.trim();
  const key = trimmed.toLowerCase().replace(/[^a-z]/g, "");

  if (
    !key ||
    key === "nil" ||
    key === "waiting" ||
    key === "none" ||
    key === "null" ||
    key === "unavailable"
  ) {
    return {
      label: ROOM_UNAVAILABLE_TEXT,
      canonical: null,
      status: "unavailable",
      iconKind: "unavailable",
    };
  }

  const canonical = CANONICAL_ROOM_MAP[key] ?? null;
  if (!canonical) {
    return {
      label: UNKNOWN_ROOM_TEXT,
      canonical: null,
      status: "unknown",
      iconKind: "unknown",
    };
  }

  return {
    label: DISPLAY_ROOM_MAP[canonical],
    canonical,
    status: "valid",
    iconKind: canonical,
  };
}

export function formatInboxRoomName(raw?: string | null): string {
  return resolveInboxRoomDisplay(raw).label;
}

/**
 * Parse the route (string like "bedroom -> living room -> kitchen" or string[])
 * into chronological steps while checking each step against the allowed house topology.
 */
export function parseMovementRouteSteps(
  rawRoute?: string | string[] | null,
): ParsedRouteStep[] {
  let rawTokens: string[] = [];

  if (Array.isArray(rawRoute)) {
    rawTokens = rawRoute
      .filter((item): item is string => typeof item === "string")
      .map((item) => item.trim())
      .filter(Boolean);
  } else if (typeof rawRoute === "string") {
    const trimmed = rawRoute.trim();
    if (!trimmed) return [];

    if (/(?:->|→|=>|>|\|)/.test(trimmed)) {
      rawTokens = trimmed
        .split(/\s*(?:->|→|=>|>|\|)\s*/)
        .map((part) => part.trim())
        .filter(Boolean);
    } else if (trimmed.includes(",")) {
      rawTokens = trimmed
        .split(/\s*,\s*/)
        .map((part) => part.trim())
        .filter(Boolean);
    } else {
      rawTokens = [trimmed];
    }
  }

  const steps: ParsedRouteStep[] = [];
  let previousCanonical: CanonicalRoomKey | null = null;

  for (const token of rawTokens) {
    const resolved = resolveInboxRoomDisplay(token);
    if (resolved.status === "unavailable") {
      continue;
    }

    const validStep = isValidRoomTransition(
      previousCanonical,
      resolved.canonical,
    );
    if (resolved.canonical) {
      previousCanonical = resolved.canonical;
    }

    steps.push({
      stepNumber: steps.length + 1,
      raw: token,
      label: resolved.label,
      canonical: resolved.canonical,
      isUnknown: resolved.status === "unknown",
      iconKind: resolved.iconKind,
      isValidTransition: validStep,
    });
  }

  return steps;
}

export function validateMovementRoute(rawRoute?: string | string[] | null): {
  isValidRoute: boolean;
  steps: ParsedRouteStep[];
  invalidTransitions: string[];
} {
  const steps = parseMovementRouteSteps(rawRoute);
  const invalidTransitions: string[] = [];

  for (let i = 0; i < steps.length; i += 1) {
    const step = steps[i];
    if (!step.isValidTransition) {
      const prevLabel = i === 0 ? "Start (NIL)" : steps[i - 1].label;
      invalidTransitions.push(`${prevLabel} -> ${step.label}`);
    }
  }

  return {
    isValidRoute: invalidTransitions.length === 0,
    steps,
    invalidTransitions,
  };
}

export function normalizeRouteStorageString(
  rawRoute?: string | string[] | null,
): string | null {
  if (Array.isArray(rawRoute)) {
    const parts = rawRoute
      .filter((item): item is string => typeof item === "string")
      .map((item) => item.trim())
      .filter(Boolean);
    return parts.length > 0 ? parts.join(" -> ") : null;
  }
  if (typeof rawRoute === "string" && rawRoute.trim()) {
    return rawRoute.trim();
  }
  return null;
}

/**
 * Ensure current_room belongs to the same event as the route.
 * If live c_pos already changed to a different room after the assessment was generated,
 * use the final room of the event's route so an old route is never paired with a newer room.
 */
export function resolveSynchronizedEventRoom(
  rawSensorRoom?: string | null,
  rawRoute?: string | string[] | null,
): string | null {
  const sensorResolved = resolveInboxRoomDisplay(rawSensorRoom);
  const steps = parseMovementRouteSteps(rawRoute);
  const lastStepWithCanonical = [...steps]
    .reverse()
    .find((step) => step.canonical !== null);

  if (sensorResolved.canonical) {
    if (
      lastStepWithCanonical?.canonical &&
      lastStepWithCanonical.canonical !== sensorResolved.canonical
    ) {
      return lastStepWithCanonical.canonical;
    }
    return sensorResolved.canonical;
  }

  if (lastStepWithCanonical?.canonical) {
    return lastStepWithCanonical.canonical;
  }

  if (
    sensorResolved.status === "unknown" &&
    typeof rawSensorRoom === "string"
  ) {
    return rawSensorRoom.trim();
  }

  return null;
}

export function normalizeUnixSeconds(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return null;
  return num > 1_000_000_000_000 ? Math.floor(num / 1000) : Math.floor(num);
}

export function formatInboxTimestamp(raw?: number | null): string {
  const seconds = normalizeUnixSeconds(raw);
  if (seconds === null) return "Not available";

  const date = new Date(seconds * 1000);
  if (Number.isNaN(date.getTime())) return "Not available";

  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function formatLstmScore(score?: number | null): string {
  if (typeof score === "number" && Number.isFinite(score)) {
    return `${score}%`;
  }
  return "Not available";
}

function fnv1aHashHex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, "0");
  const part2 = (h2 >>> 0).toString(16).padStart(8, "0");
  return `${part1}${part2}`;
}

export function buildDeterministicInboxIdentity(
  assessment: MirrorableAssessmentInput,
): { alertId: string; eventId: string; timestamp: number } | null {
  const classification = (assessment.final_prediction ?? "")
    .trim()
    .toUpperCase();
  if (classification !== "ABNORMAL" && classification !== "MEDIUM ABNORMAL") {
    return null;
  }

  const timestamp = normalizeUnixSeconds(assessment.updated_at);
  if (timestamp === null) {
    return null;
  }

  const route = normalizeRouteStorageString(assessment.route) ?? "";
  const reason = (assessment.reason ?? "").trim();
  const visits = Number.isFinite(Number(assessment.room_visits))
    ? Number(assessment.room_visits)
    : 0;

  const fingerprint = `${classification}|${timestamp}|${visits}|${route}|${reason}`;
  const hash = fnv1aHashHex(fingerprint);
  const eventId = `evt_${timestamp}_${hash}`;
  const alertId = `alert_${timestamp}_${hash}`;

  return { alertId, eventId, timestamp };
}

/**
 * Atomically mirror a qualifying assessment (`ABNORMAL` or `MEDIUM ABNORMAL`)
 * into `Dementia2k26/inbox/{alertId}` with event-synchronized room and route.
 */
export async function mirrorAssessmentToInbox(
  assessment: MirrorableAssessmentInput,
  rawCurrentRoom?: string | null,
): Promise<string | null> {
  const identity = buildDeterministicInboxIdentity(assessment);
  if (!identity) {
    return null;
  }

  const type = assessment
    .final_prediction!.trim()
    .toUpperCase() as InboxAlertType;
  const priority: InboxAlertPriority = type === "ABNORMAL" ? "HIGH" : "MEDIUM";
  const route = normalizeRouteStorageString(assessment.route);
  const parsedSteps = parseMovementRouteSteps(assessment.route);
  const routeSteps =
    parsedSteps.length > 0
      ? parsedSteps.map((step) => step.canonical ?? step.raw)
      : null;

  const synchronizedRoom = resolveSynchronizedEventRoom(
    rawCurrentRoom,
    assessment.route,
  );

  const reason =
    typeof assessment.reason === "string" && assessment.reason.trim()
      ? assessment.reason.trim()
      : null;

  const normalScore =
    typeof assessment.lstm_normal_score === "number" &&
    Number.isFinite(assessment.lstm_normal_score)
      ? assessment.lstm_normal_score
      : null;

  const abnormalScore =
    typeof assessment.lstm_abnormal_score === "number" &&
    Number.isFinite(assessment.lstm_abnormal_score)
      ? assessment.lstm_abnormal_score
      : null;

  const inboxItemRef = ref(db, `Dementia2k26/inbox/${identity.alertId}`);

  await runTransaction(inboxItemRef, (existing) => {
    if (existing !== null && existing !== undefined) {
      return;
    }

    return {
      alert_id: identity.alertId,
      event_id: identity.eventId,
      type,
      priority,
      current_room: synchronizedRoom,
      route,
      route_steps: routeSteps,
      reason,
      timestamp: identity.timestamp,
      acknowledged: false,
      acknowledged_at: null,
      acknowledged_by: null,
      acknowledged_by_name: null,
      lstm_advisory:
        typeof assessment.lstm_advisory === "string" &&
        assessment.lstm_advisory.trim()
          ? assessment.lstm_advisory.trim()
          : null,
      lstm_normal_score: normalScore,
      lstm_abnormal_score: abnormalScore,
      final_prediction: type,
    };
  });

  return identity.eventId;
}

export function parseInboxRecord(
  key: string,
  raw: unknown,
): InboxAlertRecord | null {
  if (!raw || typeof raw !== "object") return null;
  const data = raw as Record<string, unknown>;

  const rawType =
    typeof data.type === "string" ? data.type.trim().toUpperCase() : "";
  if (rawType !== "ABNORMAL" && rawType !== "MEDIUM ABNORMAL") {
    return null;
  }

  const type: InboxAlertType = rawType;
  const rawPriority =
    typeof data.priority === "string" ? data.priority.trim().toUpperCase() : "";
  const priority: InboxAlertPriority =
    rawPriority === "HIGH" || rawPriority === "MEDIUM"
      ? rawPriority
      : type === "ABNORMAL"
        ? "HIGH"
        : "MEDIUM";

  const timestamp = normalizeUnixSeconds(data.timestamp);
  const acknowledged = data.acknowledged === true;
  const acknowledgedAt = acknowledged
    ? normalizeUnixSeconds(data.acknowledged_at)
    : null;

  const normalScore =
    typeof data.lstm_normal_score === "number" &&
    Number.isFinite(data.lstm_normal_score)
      ? data.lstm_normal_score
      : null;

  const abnormalScore =
    typeof data.lstm_abnormal_score === "number" &&
    Number.isFinite(data.lstm_abnormal_score)
      ? data.lstm_abnormal_score
      : null;

  const rawRouteValue = Array.isArray(data.route)
    ? (data.route.filter(
        (item): item is string => typeof item === "string",
      ) as string[])
    : typeof data.route === "string"
      ? data.route
      : null;

  const normalizedRoute = normalizeRouteStorageString(rawRouteValue);

  const rawSteps = Array.isArray(data.route_steps)
    ? data.route_steps.filter(
        (item): item is string => typeof item === "string",
      )
    : Array.isArray(data.route)
      ? data.route.filter((item): item is string => typeof item === "string")
      : null;

  return {
    alert_id:
      typeof data.alert_id === "string" && data.alert_id.trim()
        ? data.alert_id.trim()
        : key,
    event_id:
      typeof data.event_id === "string" && data.event_id.trim()
        ? data.event_id.trim()
        : key,
    type,
    priority,
    current_room:
      typeof data.current_room === "string" && data.current_room.trim()
        ? data.current_room.trim()
        : null,
    route: normalizedRoute,
    route_steps: rawSteps && rawSteps.length > 0 ? rawSteps : null,
    reason:
      typeof data.reason === "string" && data.reason.trim()
        ? data.reason.trim()
        : null,
    timestamp,
    acknowledged,
    acknowledged_at: acknowledgedAt,
    acknowledged_by:
      acknowledged &&
      typeof data.acknowledged_by === "string" &&
      data.acknowledged_by.trim()
        ? data.acknowledged_by.trim()
        : null,
    acknowledged_by_name:
      acknowledged &&
      typeof data.acknowledged_by_name === "string" &&
      data.acknowledged_by_name.trim()
        ? data.acknowledged_by_name.trim()
        : null,
    lstm_advisory:
      typeof data.lstm_advisory === "string" && data.lstm_advisory.trim()
        ? data.lstm_advisory.trim()
        : null,
    lstm_normal_score: normalScore,
    lstm_abnormal_score: abnormalScore,
    final_prediction:
      typeof data.final_prediction === "string" && data.final_prediction.trim()
        ? data.final_prediction.trim()
        : type,
  };
}

export async function acknowledgeInboxAlertInFirebase(
  alertId: string,
  caregiverUid: string,
  caregiverName?: string | null,
): Promise<void> {
  if (!alertId || !caregiverUid) {
    throw new Error("Authenticated caregiver credentials are required.");
  }

  const alertRef = ref(db, `Dementia2k26/inbox/${alertId}`);
  const ackTimestamp = Math.floor(Date.now() / 1000);

  await runTransaction(alertRef, (current) => {
    if (!current || typeof current !== "object") {
      return current;
    }
    const existing = current as Record<string, unknown>;
    if (existing.acknowledged === true) {
      return;
    }
    return {
      ...existing,
      acknowledged: true,
      acknowledged_at: ackTimestamp,
      acknowledged_by: caregiverUid,
      acknowledged_by_name: caregiverName?.trim() || null,
    };
  });
}

export async function deleteInboxAlertInFirebase(
  alertId: string,
): Promise<void> {
  const trimmed = alertId.trim();
  if (!trimmed) {
    throw new Error("Alert ID is required to delete an alert.");
  }
  await remove(ref(db, `Dementia2k26/inbox/${trimmed}`));
}

export async function clearAcknowledgedInboxAlertsInFirebase(
  alertIds: string[],
): Promise<void> {
  const uniqueIds = Array.from(
    new Set(alertIds.map((id) => id.trim()).filter(Boolean)),
  );
  if (uniqueIds.length === 0) return;

  const updates: Record<string, null> = {};
  for (const id of uniqueIds) {
    updates[id] = null;
  }
  await update(ref(db, "Dementia2k26/inbox"), updates);
}

export async function clearAllInboxAlertsInFirebase(): Promise<void> {
  await remove(ref(db, "Dementia2k26/inbox"));
}

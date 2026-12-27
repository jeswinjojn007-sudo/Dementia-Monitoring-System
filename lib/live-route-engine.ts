import {
  ALLOWED_ROOM_TRANSITIONS,
  normalizeCanonicalRoom,
  resolveInboxRoomDisplay,
  type CanonicalRoomKey,
} from "@/lib/alert-inbox";

export interface LiveSensorInput {
  b?: number;
  w?: number;
  l?: number;
  k?: number;
  c_pos?: string;
  t_spend?: number;
  alert?: number;
  w_thresh?: number;
  l_thresh?: number;
  k_thresh?: number;
  last_transition?: string;
  transition_count?: number;
}

export interface LiveThresholdInput {
  washroom: number;
  living_room: number;
  kitchen: number;
}

export interface LiveSettingsInput {
  lstm_enabled: boolean;
  night_window_start: string;
  night_window_end: string;
  bedroom_reset_seconds: number;
}

export interface ComputedAssessment {
  route: string;
  room_visits: number;
  lstm_advisory: string;
  lstm_normal_score: number;
  lstm_abnormal_score: number;
  lstm_threshold: number;
  rule_status: "NORMAL" | "MEDIUM ABNORMAL" | "ABNORMAL" | "IN PROGRESS";
  reason: string;
  final_prediction: "NORMAL" | "MEDIUM ABNORMAL" | "ABNORMAL" | "IN PROGRESS";
  terminal_output: string;
  updated_at: number;
}

export interface EpisodeTrackerState {
  steps: CanonicalRoomKey[];
  lastRoom: CanonicalRoomKey | null;
  lastTransitionCount: number;
  settledInBedroom: boolean;
}

export function createInitialEpisodeState(): EpisodeTrackerState {
  return {
    steps: [],
    lastRoom: null,
    lastTransitionCount: 0,
    settledInBedroom: false,
  };
}

function formatStepSequence(steps: CanonicalRoomKey[]): string {
  return steps.map((step) => resolveInboxRoomDisplay(step).label).join(" -> ");
}

function getRoomLimitSeconds(
  room: CanonicalRoomKey | null,
  sensor: LiveSensorInput,
  thresholds: LiveThresholdInput,
): number | null {
  if (room === "washroom") {
    return Number(sensor.w_thresh) > 0
      ? Number(sensor.w_thresh)
      : thresholds.washroom;
  }
  if (room === "living_room") {
    return Number(sensor.l_thresh) > 0
      ? Number(sensor.l_thresh)
      : thresholds.living_room;
  }
  if (room === "kitchen") {
    return Number(sensor.k_thresh) > 0
      ? Number(sensor.k_thresh)
      : thresholds.kitchen;
  }
  return null;
}

/**
 * Advances the patient's route state using the 5 Route-Based Sensor Activation Rules:
 * 1. NIL -> must start at Bedroom
 * 2. Bedroom -> Washroom or Living Room
 * 3. Washroom -> Bedroom
 * 4. Living Room -> Bedroom or Kitchen
 * 5. Kitchen -> Living Room
 */
export function advanceEpisodeState(
  prev: EpisodeTrackerState,
  sensor: LiveSensorInput,
  settings: LiveSettingsInput,
): {
  nextState: EpisodeTrackerState;
  didTransition: boolean;
  transitionLabel: string | null;
} {
  const rawPos = (sensor.c_pos ?? "").trim().toUpperCase();
  const currentRoom = normalizeCanonicalRoom(rawPos);
  const dwell = Math.max(0, Number(sensor.t_spend ?? 0));
  const txCount = Math.max(0, Number(sensor.transition_count ?? 0));

  // ESP32 reset / monitoring not yet started
  if (!currentRoom || rawPos === "NIL") {
    return {
      nextState: createInitialEpisodeState(),
      didTransition: false,
      transitionLabel: null,
    };
  }

  // First valid Bedroom activation starts the monitoring session
  if (prev.steps.length === 0 || prev.lastRoom === null) {
    if (currentRoom !== "bedroom") {
      // Enforce Rule 1: ignore non-bedroom before session starts
      return {
        nextState: prev,
        didTransition: false,
        transitionLabel: null,
      };
    }

    return {
      nextState: {
        steps: ["bedroom"],
        lastRoom: "bedroom",
        lastTransitionCount: txCount,
        settledInBedroom: false,
      },
      didTransition: true,
      transitionLabel: "Bedroom (Monitoring Started)",
    };
  }

  // Detect a room change along the allowed house topology
  if (currentRoom !== prev.lastRoom) {
    const allowedNext = ALLOWED_ROOM_TRANSITIONS[prev.lastRoom];
    if (!allowedNext.includes(currentRoom)) {
      // Ignore any out-of-topology jump
      return {
        nextState: prev,
        didTransition: false,
        transitionLabel: null,
      };
    }

    const baseSteps: CanonicalRoomKey[] = prev.settledInBedroom
      ? ["bedroom"]
      : [...prev.steps];
    const updatedSteps = [...baseSteps, currentRoom];

    return {
      nextState: {
        steps: updatedSteps,
        lastRoom: currentRoom,
        lastTransitionCount: txCount,
        settledInBedroom: false,
      },
      didTransition: true,
      transitionLabel: `${resolveInboxRoomDisplay(prev.lastRoom).label} -> ${resolveInboxRoomDisplay(currentRoom).label}`,
    };
  }

  // Patient returned to Bedroom after an outing and stayed >= bedroom_reset_seconds
  if (
    currentRoom === "bedroom" &&
    prev.steps.length > 1 &&
    !prev.settledInBedroom &&
    dwell >= settings.bedroom_reset_seconds
  ) {
    return {
      nextState: {
        steps: ["bedroom"],
        lastRoom: "bedroom",
        lastTransitionCount: txCount,
        settledInBedroom: true,
      },
      didTransition: false,
      transitionLabel: null,
    };
  }

  return {
    nextState: {
      ...prev,
      lastTransitionCount: txCount,
    },
    didTransition: false,
    transitionLabel: null,
  };
}

/**
 * Evaluates both continuous dwell thresholds and sequence wandering patterns
 * to produce a live assessment for Dementia2k26/assessment.
 */
export function evaluateLiveAssessment(
  state: EpisodeTrackerState,
  sensor: LiveSensorInput,
  thresholds: LiveThresholdInput,
  settings: LiveSettingsInput,
  nowUnixSeconds: number,
): ComputedAssessment {
  const currentRoom = normalizeCanonicalRoom(sensor.c_pos);
  const dwell = Math.max(0, Number(sensor.t_spend ?? 0));
  const hardwareAlert = Number(sensor.alert ?? 0) === 1;
  const routeText =
    state.steps.length > 0
      ? formatStepSequence(state.steps)
      : "Awaiting Bedroom";
  const visits = state.steps.length;
  const limit = getRoomLimitSeconds(currentRoom, sensor, thresholds);
  const roomDisplay = resolveInboxRoomDisplay(currentRoom).label;

  // Count back-and-forth pacing oscillations (e.g., Living Room <-> Kitchen)
  let oscillationCount = 0;
  for (let i = 2; i < state.steps.length; i += 1) {
    if (
      state.steps[i] === state.steps[i - 2] &&
      state.steps[i] !== state.steps[i - 1]
    ) {
      oscillationCount += 1;
    }
  }

  let classification: ComputedAssessment["final_prediction"] = "NORMAL";
  let reason = "Patient resting in Bedroom within normal baseline.";
  let advisory = "Routine nighttime posture; no wandering detected.";
  let abnormalScore = 8;

  if (!currentRoom || state.steps.length === 0) {
    classification = "IN PROGRESS";
    reason = "Waiting for initial Bedroom PIR trigger to start route tracking.";
    advisory =
      "Bedroom sensor armed; Washroom, Living Room, and Kitchen locked.";
    abnormalScore = 5;
  } else if (
    currentRoom !== "bedroom" &&
    limit !== null &&
    (hardwareAlert || dwell >= limit)
  ) {
    classification = "ABNORMAL";
    reason = `Extended dwell time in ${roomDisplay} (${dwell}s exceeded ${limit}s threshold).`;
    advisory = `Immediate caregiver check recommended in ${roomDisplay}.`;
    abnormalScore = Math.min(
      99,
      86 + Math.min(13, Math.floor((dwell - limit) / 5)),
    );
  } else if (visits >= 6 || oscillationCount >= 2) {
    classification = "ABNORMAL";
    reason = `Repeated nighttime wandering sequence detected (${visits} room transitions: ${routeText}).`;
    advisory = "High sequence anomaly score indicates repetitive room pacing.";
    abnormalScore = Math.min(97, 80 + visits * 2);
  } else if (
    currentRoom !== "bedroom" &&
    limit !== null &&
    dwell >= Math.ceil(limit * 0.75)
  ) {
    classification = "MEDIUM ABNORMAL";
    reason = `Approaching dwell threshold in ${roomDisplay} (${dwell}s of ${limit}s limit).`;
    advisory = `Monitor ${roomDisplay} dwell timer closely.`;
    abnormalScore = 62;
  } else if (visits >= 4 || oscillationCount === 1) {
    classification = "MEDIUM ABNORMAL";
    reason = `Elevated nighttime movement activity (${visits} transitions along ${routeText}).`;
    advisory =
      "Moderate sequence irregularity; watching for return to Bedroom.";
    abnormalScore = 58;
  } else if (currentRoom === "bedroom") {
    classification = "NORMAL";
    reason = state.settledInBedroom
      ? `Patient returned to Bedroom and settled (${dwell}s). Episode reset.`
      : `Patient in Bedroom (${dwell}s dwell). Washroom and Living Room sensors armed.`;
    advisory = "Normal rest state.";
    abnormalScore = 10;
  } else {
    classification = "IN PROGRESS";
    reason = `Active nighttime movement in ${roomDisplay} (${dwell}s / ${limit ?? 60}s limit).`;
    advisory = `Tracking sequence (${routeText}); awaiting return to Bedroom.`;
    abnormalScore = Math.min(45, 18 + visits * 6 + Math.floor(dwell / 4));
  }

  const normalScore = Math.max(1, 100 - abnormalScore);
  const allowedNext = currentRoom
    ? ALLOWED_ROOM_TRANSITIONS[currentRoom]
        .map((r) => resolveInboxRoomDisplay(r).label)
        .join(", ")
    : "Bedroom";

  const terminalOutput = [
    `[ENGINE] Live Route & Dwell Evaluator (${settings.lstm_enabled ? "ACTIVE" : "PAUSED"})`,
    `[ROOM]   Current: ${roomDisplay} | Dwell: ${dwell}s${limit ? ` / ${limit}s` : ""}`,
    `[ARMED]  Enabled Next Sensors: ${allowedNext}`,
    `[ROUTE]  ${routeText} (${visits} visits)`,
    `[SCORE]  Normal: ${normalScore}% | Abnormal: ${abnormalScore}%`,
    `[RESULT] ${classification} — ${reason}`,
  ].join("\n");

  return {
    route: routeText,
    room_visits: visits,
    lstm_advisory: advisory,
    lstm_normal_score: normalScore,
    lstm_abnormal_score: abnormalScore,
    lstm_threshold: 75,
    rule_status: classification,
    reason,
    final_prediction: classification,
    terminal_output: terminalOutput,
    updated_at: nowUnixSeconds,
  };
}

export type DwellRoomKey = "washroom" | "living_room" | "kitchen";
export type DwellUnit = "seconds" | "minutes";

export interface DwellThresholds {
  washroom: number;
  living_room: number;
  kitchen: number;
}

export interface RoomMetadata {
  key: DwellRoomKey;
  title: string;
  uppercaseTitle: string;
  gpio: string;
  defaultSeconds: number;
}

export const MIN_DWELL_SECONDS = 1;
/**
 * 24 hours (86,400s): safely within ESP32 32-bit signed `int` (2,147,483,647)
 * and `(millis() - room_millis) / 1000` `unsigned long` (4,294,967s).
 */
export const MAX_DWELL_SECONDS = 86400;

export const DWELL_ROOMS: RoomMetadata[] = [
  {
    key: "washroom",
    title: "Washroom",
    uppercaseTitle: "WASHROOM DWELL TIME",
    gpio: "GPIO 23",
    defaultSeconds: 60,
  },
  {
    key: "living_room",
    title: "Living Room",
    uppercaseTitle: "LIVING ROOM DWELL TIME",
    gpio: "GPIO 22",
    defaultSeconds: 60,
  },
  {
    key: "kitchen",
    title: "Kitchen",
    uppercaseTitle: "KITCHEN DWELL TIME",
    gpio: "GPIO 21",
    defaultSeconds: 60,
  },
];

export type ConversionValidationResult =
  | {
      valid: true;
      seconds: number;
      numericInput: number;
      unit: DwellUnit;
    }
  | {
      valid: false;
      error: string;
    };

/**
 * Converts a user duration input in Seconds or Minutes into an integer
 * number of seconds and validates against ESP32 constraints.
 */
export function convertAndValidateDwellInput(
  rawInput: string,
  unit: DwellUnit,
): ConversionValidationResult {
  const trimmed = rawInput.trim();

  if (!trimmed) {
    return { valid: false, error: "Please enter a dwell-time value." };
  }

  // Reject non-numeric strings, scientific notation artifacts, or malformed decimals
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(trimmed)) {
    return { valid: false, error: "Enter a valid number." };
  }

  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    return { valid: false, error: "Enter a valid number." };
  }

  if (parsed <= 0) {
    return { valid: false, error: "Dwell time must be greater than zero." };
  }

  const rawSeconds = unit === "minutes" ? parsed * 60 : parsed;
  const roundedSeconds = Math.round(rawSeconds);

  if (roundedSeconds < MIN_DWELL_SECONDS) {
    return {
      valid: false,
      error: "The selected duration must convert to at least 1 whole second.",
    };
  }

  if (roundedSeconds > MAX_DWELL_SECONDS) {
    return {
      valid: false,
      error:
        "The selected duration is outside the supported range (1 second to 24 hours).",
    };
  }

  return {
    valid: true,
    seconds: roundedSeconds,
    numericInput: parsed,
    unit,
  };
}

/**
 * Chooses the cleanest initial display unit (Minutes if exact whole/half minute >= 60s,
 * otherwise Seconds) for a stored integer second threshold.
 */
export function formatSecondsForDisplay(seconds: number): {
  inputValue: string;
  unit: DwellUnit;
  humanLabel: string;
} {
  const safeSeconds =
    Number.isFinite(seconds) && seconds >= MIN_DWELL_SECONDS
      ? Math.round(seconds)
      : 60;

  if (safeSeconds >= 60 && safeSeconds % 60 === 0) {
    const mins = safeSeconds / 60;
    return {
      inputValue: String(mins),
      unit: "minutes",
      humanLabel: `${mins} ${mins === 1 ? "Minute" : "Minutes"}`,
    };
  }

  if (safeSeconds >= 60 && (safeSeconds * 10) % 60 === 0) {
    const mins = safeSeconds / 60;
    return {
      inputValue: String(mins),
      unit: "minutes",
      humanLabel: `${mins} Minutes`,
    };
  }

  return {
    inputValue: String(safeSeconds),
    unit: "seconds",
    humanLabel: `${safeSeconds} ${safeSeconds === 1 ? "Second" : "Seconds"}`,
  };
}

export function formatSecondsInChosenUnit(
  seconds: number,
  unit: DwellUnit,
): string {
  const safeSeconds =
    Number.isFinite(seconds) && seconds >= MIN_DWELL_SECONDS
      ? Math.round(seconds)
      : 60;

  if (unit === "minutes") {
    const mins = Number((safeSeconds / 60).toFixed(2));
    return `${mins} ${mins === 1 ? "Minute" : "Minutes"}`;
  }

  return `${safeSeconds} ${safeSeconds === 1 ? "Second" : "Seconds"}`;
}

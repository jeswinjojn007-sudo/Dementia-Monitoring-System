"use client";

import type {
  SensorData,
  ThresholdConfig,
} from "@/components/admin/admin-types";

interface ToggleSwitchProps {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  isDark: boolean;
}

export function ToggleSwitch({
  id,
  checked,
  onChange,
  label,
  description,
  isDark,
}: ToggleSwitchProps) {
  return (
    <div
      className={`flex items-center justify-between gap-4 rounded-xl border p-4 ${
        isDark
          ? "border-[#26332a] bg-[#111713]"
          : "border-[#d8dcd2] bg-[#f4f6f1]"
      }`}
    >
      <div>
        <label
          htmlFor={id}
          className="cursor-pointer text-sm font-semibold tracking-tight"
        >
          {label}
        </label>
        {description && (
          <p
            className={`mt-0.5 text-xs ${
              isDark ? "text-[#8fa093]" : "text-[#58635a]"
            }`}
          >
            {description}
          </p>
        )}
      </div>

      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none ${
          checked ? "bg-[#378d6b]" : isDark ? "bg-[#2c3a30]" : "bg-[#c5ccc0]"
        }`}
      >
        <span
          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition duration-200 ${
            checked ? "translate-x-5" : "translate-x-0"
          }`}
        />
      </button>
    </div>
  );
}

interface RadialGaugeProps {
  label: string;
  percentage: number;
  accentColor: string;
  trackColor: string;
  isDark: boolean;
}

export function LstmRadialGauge({
  label,
  percentage,
  accentColor,
  trackColor,
  isDark,
}: RadialGaugeProps) {
  const clamped = Math.min(100, Math.max(0, percentage));
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (clamped / 100) * circumference;

  return (
    <div
      className={`flex flex-col items-center rounded-xl border p-4 ${
        isDark
          ? "border-[#26332a] bg-[#111713]"
          : "border-[#d8dcd2] bg-[#f4f6f1]"
      }`}
    >
      <div className="relative h-24 w-24">
        <svg className="h-24 w-24 -rotate-90" viewBox="0 0 96 96">
          <circle
            cx="48"
            cy="48"
            r={radius}
            fill="transparent"
            stroke={trackColor}
            strokeWidth="8"
          />
          <circle
            cx="48"
            cy="48"
            r={radius}
            fill="transparent"
            stroke={accentColor}
            strokeWidth="8"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="round"
            className="transition-all duration-500"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-mono text-base font-bold">
            {clamped.toFixed(1)}%
          </span>
        </div>
      </div>
      <span
        className={`mt-2 text-xs font-semibold uppercase tracking-wider ${
          isDark ? "text-[#92a396]" : "text-[#4c594f]"
        }`}
      >
        {label}
      </span>
    </div>
  );
}

interface RouteFlowStepperProps {
  route?: string;
  isDark: boolean;
}

export function RouteFlowStepper({ route, isDark }: RouteFlowStepperProps) {
  const nodes = route
    ? route
        .split(/->|→|>|,/)
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  if (nodes.length === 0) {
    return (
      <div
        className={`rounded-xl border border-dashed px-4 py-5 text-center text-xs ${
          isDark
            ? "border-[#2b392f] text-[#8fa093]"
            : "border-[#cbd2c4] text-[#5c685e]"
        }`}
      >
        Awaiting initial bedroom departure sequence...
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {nodes.map((node, index) => {
        const isLast = index === nodes.length - 1;
        return (
          <div key={`${node}-${index}`} className="flex items-center gap-2">
            <div
              className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 font-mono text-xs font-semibold ${
                isLast
                  ? isDark
                    ? "border-[#46a77e] bg-[#1a3326] text-[#8ce0b8]"
                    : "border-[#378d6b] bg-[#e2f2ea] text-[#18523a]"
                  : isDark
                    ? "border-[#26332a] bg-[#111713] text-[#c5d1c7]"
                    : "border-[#d8dcd2] bg-[#f4f6f1] text-[#2c362e]"
              }`}
            >
              <span
                className={`inline-flex h-4 w-4 items-center justify-center rounded text-[10px] font-bold ${
                  isLast
                    ? "bg-[#378d6b] text-white"
                    : isDark
                      ? "bg-[#233027] text-[#92a396]"
                      : "bg-[#dfe4da] text-[#4c594f]"
                }`}
              >
                {index + 1}
              </span>
              <span>{node}</span>
            </div>
            {!isLast && (
              <span
                className={`font-mono text-xs ${
                  isDark ? "text-[#4f6354]" : "text-[#8e998f]"
                }`}
              >
                →
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

interface FloorplanMatrixProps {
  sensorData: SensorData | null;
  thresholds: ThresholdConfig;
  isDark: boolean;
}

const ZONES: Array<{
  key: keyof Pick<SensorData, "b" | "w" | "l" | "k">;
  code: string;
  name: string;
  gpio: string;
  thresholdKey?: keyof ThresholdConfig;
}> = [
  { key: "b", code: "Z-01", name: "Bedroom", gpio: "GPIO 13" },
  {
    key: "w",
    code: "Z-02",
    name: "Washroom",
    gpio: "GPIO 23",
    thresholdKey: "washroom",
  },
  {
    key: "l",
    code: "Z-03",
    name: "Living Room",
    gpio: "GPIO 22",
    thresholdKey: "living_room",
  },
  {
    key: "k",
    code: "Z-04",
    name: "Kitchen",
    gpio: "GPIO 21",
    thresholdKey: "kitchen",
  },
];

export function FloorplanMatrix({
  sensorData,
  thresholds,
  isDark,
}: FloorplanMatrixProps) {
  const dwell = sensorData?.t_spend ?? 0;

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {ZONES.map((zone) => {
        const isTriggered = Number(sensorData?.[zone.key]) === 1;
        const limit = zone.thresholdKey ? thresholds[zone.thresholdKey] : null;
        const fillPct =
          isTriggered && limit ? Math.min(100, (dwell / limit) * 100) : 0;
        const isOverLimit = isTriggered && limit !== null && dwell >= limit;

        return (
          <div
            key={zone.key}
            className={`relative overflow-hidden rounded-xl border p-4 transition-all ${
              isTriggered
                ? isOverLimit
                  ? "border-rose-500 bg-rose-500/10"
                  : isDark
                    ? "border-[#46a77e] bg-[#193024]"
                    : "border-[#378d6b] bg-[#e4f3eb]"
                : isDark
                  ? "border-[#26332a] bg-[#111713]"
                  : "border-[#d8dcd2] bg-[#f4f6f1]"
            }`}
          >
            <div className="flex items-center justify-between font-mono text-[11px]">
              <span className={isDark ? "text-[#8fa093]" : "text-[#58635a]"}>
                {zone.code} · {zone.gpio}
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded px-2 py-0.5 font-bold ${
                  isTriggered
                    ? isOverLimit
                      ? "bg-rose-500/20 text-rose-500"
                      : isDark
                        ? "bg-[#46a77e]/20 text-[#7ee0b4]"
                        : "bg-[#378d6b]/15 text-[#1e6347]"
                    : isDark
                      ? "bg-[#1f2922] text-[#8fa093]"
                      : "bg-[#e3e7de] text-[#58635a]"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isTriggered
                      ? isOverLimit
                        ? "animate-ping bg-rose-500"
                        : "animate-pulse bg-[#46a77e]"
                      : "bg-[#7c8a7e]"
                  }`}
                />
                {isTriggered ? "HIGH (1)" : "LOW (0)"}
              </span>
            </div>

            <div className="mt-3 flex items-baseline justify-between">
              <h3 className="text-base font-semibold tracking-tight">
                {zone.name}
              </h3>
              <span className="font-mono text-xs font-semibold">
                {isTriggered ? `${dwell}s` : "0s"}
                {limit !== null ? ` / ${limit}s` : " (Origin)"}
              </span>
            </div>

            {limit !== null && (
              <div
                className={`mt-3 h-1.5 w-full overflow-hidden rounded-full ${
                  isDark ? "bg-[#233027]" : "bg-[#dce1d6]"
                }`}
              >
                <div
                  className={`h-full transition-all duration-300 ${
                    isOverLimit ? "bg-rose-500" : "bg-[#378d6b]"
                  }`}
                  style={{ width: `${fillPct}%` }}
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

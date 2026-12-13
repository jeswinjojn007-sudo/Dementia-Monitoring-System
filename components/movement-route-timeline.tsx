"use client";

import { useMemo, useState } from "react";
import {
  parseMovementRouteSteps,
  resolveInboxRoomDisplay,
  ROUTE_UNAVAILABLE_TEXT,
  type RoomIconKind,
} from "@/lib/alert-inbox";

export function RoomGlyph({
  kind,
  className = "h-4 w-4",
}: {
  kind: RoomIconKind;
  className?: string;
}) {
  switch (kind) {
    case "bedroom":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <path d="M2 4v16" />
          <path d="M2 8h18a2 2 0 0 1 2 2v10" />
          <path d="M2 17h20" />
          <path d="M6 8v9" />
        </svg>
      );
    case "washroom":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <path d="M9 6 6.5 3.5a1.5 1.5 0 0 0-1-.5C4.683 3 4 3.683 4 4.5V17a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5" />
          <line x1="10" x2="8" y1="5" y2="7" />
          <line x1="2" x2="22" y1="12" y2="12" />
          <line x1="7" x2="7" y1="19" y2="21" />
          <line x1="17" x2="17" y1="19" y2="21" />
        </svg>
      );
    case "living_room":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <path d="M20 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v3" />
          <path d="M2 11v5a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5a2 2 0 0 0-4 0v2H6v-2a2 2 0 0 0-4 0Z" />
          <path d="M4 18v2" />
          <path d="M20 18v2" />
        </svg>
      );
    case "kitchen":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2" />
          <path d="M7 2v20" />
          <path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7" />
        </svg>
      );
    default:
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
          <circle cx="12" cy="10" r="3" />
        </svg>
      );
  }
}

interface MovementRouteTimelineProps {
  route?: string | string[] | null;
  currentRoom?: string | null;
  isDark?: boolean;
  tone?: "high" | "medium";
  collapseThreshold?: number;
}

export function MovementRouteTimeline({
  route,
  currentRoom,
  isDark = false,
  tone = "high",
  collapseThreshold = 6,
}: MovementRouteTimelineProps) {
  const [expanded, setExpanded] = useState(false);

  const steps = useMemo(() => parseMovementRouteSteps(route), [route]);
  const eventRoomCanonical = useMemo(
    () => resolveInboxRoomDisplay(currentRoom).canonical,
    [currentRoom],
  );

  if (steps.length === 0) {
    return (
      <p
        className={`text-xs font-medium italic ${
          isDark ? "text-[#a8b0a7]" : "text-[#62665e]"
        }`}
      >
        {ROUTE_UNAVAILABLE_TEXT}
      </p>
    );
  }

  const isLongRoute = steps.length > collapseThreshold;
  const visibleSteps =
    isLongRoute && !expanded ? steps.slice(0, collapseThreshold) : steps;

  const isHigh = tone === "high";

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span
          className={`text-[11px] font-semibold ${
            isDark ? "text-[#9ca69b]" : "text-[#555a52]"
          }`}
        >
          {steps.length} room {steps.length === 1 ? "visit" : "transitions"} in
          chronological order
        </span>

        {isLongRoute && (
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider transition-colors ${
              isDark
                ? "border-[#38463a] bg-[#141915] text-[#9be0be] hover:border-[#6eb795]"
                : "border-[#c7c3b6] bg-white text-[#1d5c43] hover:border-[#378d6b]"
            }`}
          >
            {expanded
              ? "Collapse Route"
              : `Show Full Route (${steps.length} steps)`}
          </button>
        )}
      </div>

      <ol
        aria-label="Complete patient movement route"
        className={`space-y-0 ${
          expanded && steps.length > 10 ? "max-h-80 overflow-y-auto pr-1" : ""
        }`}
      >
        {visibleSteps.map((step, idx) => {
          const isFinalStep = step.stepNumber === steps.length;
          const matchesEventCurrentRoom =
            isFinalStep &&
            (eventRoomCanonical === null ||
              step.canonical === eventRoomCanonical);
          const showConnector = idx < visibleSteps.length - 1;

          return (
            <li
              key={`${step.stepNumber}-${step.raw}`}
              className="flex flex-col"
            >
              <div
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs transition-colors ${
                  matchesEventCurrentRoom
                    ? isHigh
                      ? isDark
                        ? "border-[#d64545] bg-[#361919] text-[#ffe5e5]"
                        : "border-[#d64545] bg-[#fbe4e4] text-[#7a1414]"
                      : isDark
                        ? "border-[#c9932c] bg-[#332914] text-[#fff0c2]"
                        : "border-[#c9932c] bg-[#faecc8] text-[#5e4106]"
                    : isDark
                      ? "border-[#2c352d] bg-[#141915] text-[#e7ebe6]"
                      : "border-[#dedbd0] bg-white text-[#171916]"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className={`inline-flex h-6 min-w-[28px] items-center justify-center rounded-md px-1.5 font-mono text-[11px] font-bold ${
                      matchesEventCurrentRoom
                        ? isHigh
                          ? "bg-[#d64545] text-white"
                          : "bg-[#c9932c] text-[#1f1603]"
                        : isDark
                          ? "bg-[#232b24] text-[#9be0be]"
                          : "bg-[#ece9df] text-[#2a332b]"
                    }`}
                  >
                    {String(step.stepNumber).padStart(2, "0")}
                  </span>

                  <span
                    className={`inline-flex h-6 w-6 items-center justify-center rounded-lg ${
                      matchesEventCurrentRoom
                        ? isHigh
                          ? "bg-[#d64545]/20 text-[#d64545]"
                          : "bg-[#c9932c]/20 text-[#b57f19]"
                        : isDark
                          ? "bg-[#1f2620] text-[#6eb795]"
                          : "bg-[#e7f2ec] text-[#378d6b]"
                    }`}
                  >
                    <RoomGlyph kind={step.iconKind} className="h-3.5 w-3.5" />
                  </span>

                  <span className="font-bold tracking-tight">{step.label}</span>
                </div>

                {matchesEventCurrentRoom && (
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                      isHigh
                        ? "bg-[#d64545] text-white"
                        : "bg-[#c9932c] text-[#1f1603]"
                    }`}
                  >
                    Current Room
                  </span>
                )}
              </div>

              {showConnector && (
                <div
                  aria-hidden="true"
                  className={`flex items-center pl-6 py-0.5 text-xs font-bold ${
                    isHigh
                      ? "text-[#d64545]"
                      : isDark
                        ? "text-[#e8b44c]"
                        : "text-[#b57f19]"
                  }`}
                >
                  ↓
                </div>
              )}
            </li>
          );
        })}
      </ol>

      {isLongRoute && !expanded && (
        <p
          className={`pt-0.5 text-[11px] font-medium ${
            isDark ? "text-[#9ca69b]" : "text-[#62665e]"
          }`}
        >
          Showing first {collapseThreshold} of {steps.length} transitions. Click{" "}
          <strong>Show Full Route</strong> to view all steps including the final
          room.
        </p>
      )}
    </div>
  );
}

"use client";

import { useMemo, useState } from "react";
import { useTheme } from "@/components/theme-provider";
import { useAuth } from "@/components/auth-provider";
import { useDashboard } from "@/components/dashboard-shell";
import {
  MovementRouteTimeline,
  RoomGlyph,
} from "@/components/movement-route-timeline";
import {
  clearAcknowledgedInboxAlertsInFirebase,
  clearAllInboxAlertsInFirebase,
  deleteInboxAlertInFirebase,
  formatInboxTimestamp,
  formatLstmScore,
  REASON_UNAVAILABLE_TEXT,
  resolveInboxRoomDisplay,
  type InboxAlertRecord,
  type InboxFilterOption,
  type InboxSortOrder,
} from "@/lib/alert-inbox";

const FILTER_OPTIONS: { id: InboxFilterOption; label: string }[] = [
  { id: "ALL", label: "All Alerts" },
  { id: "ABNORMAL", label: "Abnormal" },
  { id: "MEDIUM ABNORMAL", label: "Medium Abnormal" },
  { id: "UNACKNOWLEDGED", label: "Unacknowledged" },
  { id: "ACKNOWLEDGED", label: "Acknowledged" },
];

type ClearActionTarget =
  | { mode: "ALL" }
  | { mode: "ACKNOWLEDGED" }
  | { mode: "SINGLE"; alertId: string };

export default function AlertInboxPage() {
  const { isDark } = useTheme();
  const { user, profile, loading: authLoading } = useAuth();
  const {
    sensorData,
    inboxAlerts,
    unreadInboxCount,
    inboxLoading,
    inboxError,
    inboxHasMore,
    loadMoreInboxAlerts,
    acknowledgeInboxAlert,
    setFeedback,
  } = useDashboard();

  const [activeFilter, setActiveFilter] = useState<InboxFilterOption>("ALL");
  const [sortOrder, setSortOrder] = useState<InboxSortOrder>("NEWEST");
  const [selectedAlertId, setSelectedAlertId] = useState<string | null>(null);
  const [acknowledgingId, setAcknowledgingId] = useState<string | null>(null);
  const [ackError, setAckError] = useState<{
    alertId: string;
    message: string;
  } | null>(null);

  const [clearTarget, setClearTarget] = useState<ClearActionTarget | null>(
    null,
  );
  const [isClearing, setIsClearing] = useState<boolean>(false);
  const [clearError, setClearError] = useState<string | null>(null);

  const isAuthorized =
    Boolean(user && profile) &&
    (profile?.role === "caregiver" || profile?.role === "admin");

  const summary = useMemo(() => {
    let unread = 0;
    let highPriority = 0;
    let mediumPriority = 0;
    let acknowledged = 0;

    for (const item of inboxAlerts) {
      if (item.acknowledged) {
        acknowledged += 1;
      } else {
        unread += 1;
      }
      if (item.priority === "HIGH" || item.type === "ABNORMAL") {
        highPriority += 1;
      } else if (
        item.priority === "MEDIUM" ||
        item.type === "MEDIUM ABNORMAL"
      ) {
        mediumPriority += 1;
      }
    }

    return {
      total: inboxAlerts.length,
      unread,
      highPriority,
      mediumPriority,
      acknowledged,
    };
  }, [inboxAlerts]);

  const filteredAndSortedAlerts = useMemo(() => {
    const filtered = inboxAlerts.filter((item) => {
      switch (activeFilter) {
        case "ABNORMAL":
          return item.type === "ABNORMAL";
        case "MEDIUM ABNORMAL":
          return item.type === "MEDIUM ABNORMAL";
        case "UNACKNOWLEDGED":
          return !item.acknowledged;
        case "ACKNOWLEDGED":
          return item.acknowledged;
        default:
          return true;
      }
    });

    return [...filtered].sort((a, b) => {
      const timeA = a.timestamp ?? 0;
      const timeB = b.timestamp ?? 0;
      return sortOrder === "NEWEST" ? timeB - timeA : timeA - timeB;
    });
  }, [inboxAlerts, activeFilter, sortOrder]);

  const selectedAlert: InboxAlertRecord | null = useMemo(() => {
    if (!selectedAlertId) return null;
    return (
      inboxAlerts.find((item) => item.alert_id === selectedAlertId) ?? null
    );
  }, [inboxAlerts, selectedAlertId]);

  const handleAcknowledge = async (alertId: string) => {
    setAckError(null);
    setAcknowledgingId(alertId);
    try {
      await acknowledgeInboxAlert(alertId);
    } catch (err) {
      setAckError({
        alertId,
        message:
          err instanceof Error
            ? err.message
            : "Failed to acknowledge alert. Please retry.",
      });
    } finally {
      setAcknowledgingId(null);
    }
  };

  const openClearModal = (target: ClearActionTarget) => {
    setClearError(null);
    setClearTarget(target);
  };

  const closeClearModal = () => {
    if (isClearing) return;
    setClearError(null);
    setClearTarget(null);
  };

  const handleConfirmClear = async () => {
    if (!clearTarget) return;
    setClearError(null);
    setIsClearing(true);

    try {
      if (clearTarget.mode === "ALL") {
        const count = summary.total;
        await clearAllInboxAlertsInFirebase();
        setSelectedAlertId(null);
        setFeedback({
          type: "success",
          text:
            count > 0
              ? `Cleared all ${count}${inboxHasMore ? "+" : ""} alert(s) from the Alert Inbox.`
              : "Alert Inbox cleared.",
        });
      } else if (clearTarget.mode === "ACKNOWLEDGED") {
        const ackIds = inboxAlerts
          .filter((item) => item.acknowledged)
          .map((item) => item.alert_id);

        if (ackIds.length > 0) {
          await clearAcknowledgedInboxAlertsInFirebase(ackIds);
        }
        if (selectedAlert?.acknowledged) {
          setSelectedAlertId(null);
        }
        setFeedback({
          type: "success",
          text: `Cleared ${ackIds.length} acknowledged alert(s) from the Alert Inbox.`,
        });
      } else {
        await deleteInboxAlertInFirebase(clearTarget.alertId);
        if (selectedAlertId === clearTarget.alertId) {
          setSelectedAlertId(null);
        }
        setFeedback({
          type: "success",
          text: "Alert deleted from the Alert Inbox.",
        });
      }
      setClearTarget(null);
    } catch (err) {
      setClearError(
        err instanceof Error
          ? err.message
          : "Failed to clear alerts. Check your Firebase permissions and retry.",
      );
    } finally {
      setIsClearing(false);
    }
  };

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
          Sign in with an authorized account to inspect or acknowledge patient
          movement alerts.
        </p>
      </div>
    );
  }

  const liveSensorRoomLabel = resolveInboxRoomDisplay(
    sensorData?.c_pos ?? null,
  ).label;

  return (
    <div className="space-y-8">
      {/* Page Heading & Clear Actions */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p
            className={`text-xs font-bold uppercase tracking-[0.2em] ${
              isDark ? "text-[#6eb795]" : "text-[#378d6b]"
            }`}
          >
            Real-Time Patient Notifications
          </p>
          <h1 className="mt-1.5 text-3xl font-semibold tracking-[-0.03em]">
            Alert Inbox
          </h1>
          <p
            className={`mt-1.5 text-sm ${
              isDark ? "text-[#a8b0a7]" : "text-[#555a52]"
            }`}
          >
            Historical alert snapshots retain the patient&apos;s exact
            event-time room and complete movement route, independent of the
            current live sensor location ({liveSensorRoomLabel}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span
            className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-bold ${
              unreadInboxCount > 0
                ? "border-[#d64545] bg-[#d64545]/15 text-[#d64545]"
                : isDark
                  ? "border-[#2c352d] bg-[#1a201b] text-[#6eb795]"
                  : "border-[#d8d5ca] bg-[#f8f6f0] text-[#378d6b]"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                unreadInboxCount > 0
                  ? "animate-pulse bg-[#d64545]"
                  : "bg-[#46a77e]"
              }`}
            />
            {unreadInboxCount} Unread
          </span>

          {!inboxLoading && summary.acknowledged > 0 && (
            <button
              type="button"
              disabled={isClearing}
              onClick={() => openClearModal({ mode: "ACKNOWLEDGED" })}
              className={`rounded-xl border px-3.5 py-2 text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-60 ${
                isDark
                  ? "border-[#38463a] bg-[#1a201b] text-[#f2efe8] hover:border-[#6eb795]"
                  : "border-[#d8d5ca] bg-[#f8f6f0] text-[#171916] hover:border-[#378d6b]"
              }`}
            >
              Clear Acknowledged ({summary.acknowledged})
            </button>
          )}

          {!inboxLoading && summary.total > 0 && (
            <button
              type="button"
              disabled={isClearing}
              onClick={() => openClearModal({ mode: "ALL" })}
              className={`rounded-xl border px-3.5 py-2 text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-60 ${
                isDark
                  ? "border-[#8f3232] bg-[#2a1515] text-[#f5bcbc] hover:bg-[#d64545] hover:text-white"
                  : "border-[#e0a8a8] bg-[#fdf2f2] text-[#8c1d1d] hover:bg-[#d64545] hover:text-white"
              }`}
            >
              Clear All
            </button>
          )}
        </div>
      </div>

      {/* Firebase Connection Error Banner */}
      {inboxError && (
        <div
          role="alert"
          className={`rounded-2xl border px-5 py-4 text-sm font-medium ${
            isDark
              ? "border-[#8f3232] bg-[#2a1515] text-[#f5bcbc]"
              : "border-[#e0a8a8] bg-[#fdf2f2] text-[#8c1d1d]"
          }`}
        >
          <p className="font-bold">Firebase Inbox Connection Issue</p>
          <p className="mt-1 text-xs opacity-90">{inboxError}</p>
        </div>
      )}

      {/* Acknowledgement Error Banner */}
      {ackError && (
        <div
          role="alert"
          className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-5 py-3.5 text-xs font-medium ${
            isDark
              ? "border-[#8f3232] bg-[#2a1515] text-[#f5bcbc]"
              : "border-[#e0a8a8] bg-[#fdf2f2] text-[#8c1d1d]"
          }`}
        >
          <span>{ackError.message}</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleAcknowledge(ackError.alertId)}
              className="rounded-lg bg-[#d64545] px-3 py-1.5 font-bold uppercase text-white hover:bg-[#b03030]"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={() => setAckError(null)}
              className="font-bold uppercase opacity-75 hover:opacity-100"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* 5-Metric Summary Section */}
      <section className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-5">
        <article className={`rounded-2xl border p-4 sm:p-5 ${cardSurface}`}>
          <p
            className={`text-[11px] font-bold uppercase tracking-wider ${
              isDark ? "text-[#8b948a]" : "text-[#62665e]"
            }`}
          >
            Total Alerts
          </p>
          <p className="mt-2 text-2xl font-bold sm:text-3xl">{summary.total}</p>
        </article>

        <article className={`rounded-2xl border p-4 sm:p-5 ${cardSurface}`}>
          <p
            className={`text-[11px] font-bold uppercase tracking-wider ${
              isDark ? "text-[#8b948a]" : "text-[#62665e]"
            }`}
          >
            Unread Alerts
          </p>
          <p className="mt-2 text-2xl font-bold text-[#d64545] sm:text-3xl">
            {summary.unread}
          </p>
        </article>

        <article className={`rounded-2xl border p-4 sm:p-5 ${cardSurface}`}>
          <p
            className={`text-[11px] font-bold uppercase tracking-wider ${
              isDark ? "text-[#8b948a]" : "text-[#62665e]"
            }`}
          >
            High Priority Alerts
          </p>
          <p className="mt-2 text-2xl font-bold text-[#d64545] sm:text-3xl">
            {summary.highPriority}
          </p>
        </article>

        <article className={`rounded-2xl border p-4 sm:p-5 ${cardSurface}`}>
          <p
            className={`text-[11px] font-bold uppercase tracking-wider ${
              isDark ? "text-[#8b948a]" : "text-[#62665e]"
            }`}
          >
            Medium Priority Alerts
          </p>
          <p className="mt-2 text-2xl font-bold text-[#e8b44c] sm:text-3xl">
            {summary.mediumPriority}
          </p>
        </article>

        <article
          className={`col-span-2 rounded-2xl border p-4 sm:col-span-1 sm:p-5 ${cardSurface}`}
        >
          <p
            className={`text-[11px] font-bold uppercase tracking-wider ${
              isDark ? "text-[#8b948a]" : "text-[#62665e]"
            }`}
          >
            Acknowledged Alerts
          </p>
          <p
            className={`mt-2 text-2xl font-bold sm:text-3xl ${
              isDark ? "text-[#6eb795]" : "text-[#378d6b]"
            }`}
          >
            {summary.acknowledged}
          </p>
        </article>
      </section>

      {/* Filter Bar & Sort Control */}
      <section
        className={`flex flex-col justify-between gap-4 rounded-2xl border p-4 sm:p-5 lg:flex-row lg:items-center ${cardSurface}`}
      >
        <div className="flex flex-wrap gap-2">
          {FILTER_OPTIONS.map((filter) => {
            const active = activeFilter === filter.id;
            return (
              <button
                key={filter.id}
                type="button"
                onClick={() => setActiveFilter(filter.id)}
                className={`rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors ${
                  active
                    ? "border-[#378d6b] bg-[#46a77e] text-[#10251b]"
                    : isDark
                      ? "border-[#2c352d] bg-[#141915] text-[#c5d1c7] hover:border-[#378d6b]"
                      : "border-[#d8d5ca] bg-[#f2efe8] text-[#3c473e] hover:border-[#378d6b]"
                }`}
              >
                {filter.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2.5 self-start lg:self-auto">
          <label
            htmlFor="inbox-sort-select"
            className={`text-xs font-bold uppercase tracking-wider ${
              isDark ? "text-[#8b948a]" : "text-[#62665e]"
            }`}
          >
            Sort:
          </label>
          <select
            id="inbox-sort-select"
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value as InboxSortOrder)}
            className={`rounded-xl border px-3.5 py-2 text-xs font-semibold outline-none ${
              isDark
                ? "border-[#2c352d] bg-[#141915] text-[#f2efe8] focus:border-[#46a77e]"
                : "border-[#d8d5ca] bg-[#f2efe8] text-[#171916] focus:border-[#378d6b]"
            }`}
          >
            <option value="NEWEST">Newest First</option>
            <option value="OLDEST">Oldest First</option>
          </select>
        </div>
      </section>

      {/* Alert Cards List */}
      <section className="space-y-4">
        {inboxLoading ? (
          <div
            className={`rounded-2xl border p-8 text-center text-sm ${cardSurface}`}
          >
            Connecting to real-time alert inbox...
          </div>
        ) : filteredAndSortedAlerts.length === 0 ? (
          <div className={`rounded-2xl border p-8 text-center ${cardSurface}`}>
            <p className="text-base font-semibold">
              {inboxAlerts.length === 0
                ? "No movement alerts have been received yet."
                : "No alerts match the selected filter."}
            </p>
            <p
              className={`mt-1.5 text-xs ${
                isDark ? "text-[#8b948a]" : "text-[#62665e]"
              }`}
            >
              {inboxAlerts.length === 0
                ? "New ABNORMAL and MEDIUM ABNORMAL events from the LSTM assessment will appear here automatically."
                : "Switch to All Alerts to view the full inbox history."}
            </p>
          </div>
        ) : (
          <div className="grid gap-5 lg:grid-cols-2">
            {filteredAndSortedAlerts.map((alert) => {
              const isHigh =
                alert.type === "ABNORMAL" || alert.priority === "HIGH";
              const isAckBusy = acknowledgingId === alert.alert_id;
              const roomDisplay = resolveInboxRoomDisplay(alert.current_room);
              const readableTime = formatInboxTimestamp(alert.timestamp);

              return (
                <article
                  key={alert.alert_id}
                  className={`flex flex-col justify-between rounded-2xl border-2 p-5 transition-all sm:p-6 ${
                    isHigh
                      ? !alert.acknowledged
                        ? isDark
                          ? "border-[#d64545] bg-[#221616]"
                          : "border-[#d64545] bg-[#fdf5f5]"
                        : isDark
                          ? "border-[#5e2b2b] bg-[#1a201b]"
                          : "border-[#e0a8a8] bg-[#f8f6f0]"
                      : !alert.acknowledged
                        ? isDark
                          ? "border-[#c9932c] bg-[#221e14]"
                          : "border-[#c9932c] bg-[#fefbf2]"
                        : isDark
                          ? "border-[#634b1e] bg-[#1a201b]"
                          : "border-[#e2cb96] bg-[#f8f6f0]"
                  }`}
                >
                  <div>
                    {/* Card Header: Title & Priority Badge */}
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <span
                          className={`text-[11px] font-bold uppercase tracking-[0.16em] ${
                            isHigh ? "text-[#d64545]" : "text-[#c9932c]"
                          }`}
                        >
                          {alert.type}
                        </span>
                        <h2 className="mt-0.5 text-lg font-extrabold tracking-tight">
                          {isHigh
                            ? "ABNORMAL MOVEMENT DETECTED"
                            : "MEDIUM ABNORMAL MOVEMENT"}
                        </h2>
                      </div>

                      <span
                        className={`rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wider ${
                          isHigh
                            ? "bg-[#d64545] text-white"
                            : "bg-[#e8b44c] text-[#291d05]"
                        }`}
                      >
                        {isHigh ? "HIGH PRIORITY" : "MEDIUM PRIORITY"}
                      </span>
                    </div>

                    {/* Prominent Event-Time Current Room */}
                    <div
                      className={`mt-4 rounded-xl border p-3.5 ${subSurface}`}
                    >
                      <p
                        className={`text-[10px] font-bold uppercase tracking-wider ${
                          isDark ? "text-[#8b948a]" : "text-[#62665e]"
                        }`}
                      >
                        Current Room (At Event Time)
                      </p>
                      <div className="mt-1.5 flex items-center gap-2.5">
                        <span
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                            isHigh
                              ? "bg-[#d64545]/15 text-[#d64545]"
                              : "bg-[#c9932c]/15 text-[#c9932c]"
                          }`}
                        >
                          <RoomGlyph
                            kind={roomDisplay.iconKind}
                            className="h-4 w-4"
                          />
                        </span>
                        <span className="text-sm font-extrabold">
                          {roomDisplay.label}
                        </span>
                      </div>
                    </div>

                    {/* Movement Route Timeline */}
                    <div
                      className={`mt-3 rounded-xl border p-3.5 ${subSurface}`}
                    >
                      <p
                        className={`mb-2 text-[10px] font-bold uppercase tracking-wider ${
                          isDark ? "text-[#8b948a]" : "text-[#62665e]"
                        }`}
                      >
                        Movement Route
                      </p>
                      <MovementRouteTimeline
                        route={alert.route_steps ?? alert.route}
                        currentRoom={alert.current_room}
                        isDark={isDark}
                        tone={isHigh ? "high" : "medium"}
                        collapseThreshold={4}
                      />
                    </div>

                    {/* Reason & Timestamp */}
                    <div className="mt-3.5 space-y-2.5 text-xs">
                      <div>
                        <p
                          className={`text-[10px] font-bold uppercase tracking-wider ${
                            isDark ? "text-[#8b948a]" : "text-[#62665e]"
                          }`}
                        >
                          Reason
                        </p>
                        <p className="mt-0.5 leading-relaxed">
                          {alert.reason || REASON_UNAVAILABLE_TEXT}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div>
                          <span
                            className={`font-semibold ${
                              isDark ? "text-[#8b948a]" : "text-[#62665e]"
                            }`}
                          >
                            Alert Time:{" "}
                          </span>
                          <span className="font-mono">{readableTime}</span>
                        </div>

                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                            alert.acknowledged
                              ? isDark
                                ? "bg-[#46a77e]/20 text-[#9be0be]"
                                : "bg-[#e4f2eb] text-[#1d5c43]"
                              : "bg-[#d64545]/15 text-[#d64545]"
                          }`}
                        >
                          {alert.acknowledged
                            ? "ACKNOWLEDGED"
                            : "UNACKNOWLEDGED"}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Card Footer Actions */}
                  <div
                    className={`mt-5 flex flex-wrap items-center gap-2.5 border-t pt-4 ${
                      isDark ? "border-[#2c352d]" : "border-[#e3e0d6]"
                    }`}
                  >
                    {!alert.acknowledged && (
                      <button
                        type="button"
                        disabled={isAckBusy}
                        onClick={() => void handleAcknowledge(alert.alert_id)}
                        className={`rounded-xl px-4 py-2 text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-60 ${
                          isHigh
                            ? "bg-[#d64545] text-white hover:bg-[#b03030]"
                            : "bg-[#e8b44c] text-[#291d05] hover:bg-[#d4a038]"
                        }`}
                      >
                        {isAckBusy ? "Acknowledging..." : "Acknowledge"}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setSelectedAlertId(alert.alert_id)}
                      className={`rounded-xl border px-4 py-2 text-xs font-bold uppercase tracking-wider transition-colors ${
                        isDark
                          ? "border-[#38463a] bg-[#141915] text-[#f2efe8] hover:border-[#6eb795]"
                          : "border-[#252923]/30 bg-white text-[#171916] hover:border-[#378d6b]"
                      }`}
                    >
                      View Details
                    </button>

                    <button
                      type="button"
                      disabled={isClearing}
                      onClick={() =>
                        openClearModal({
                          mode: "SINGLE",
                          alertId: alert.alert_id,
                        })
                      }
                      className={`ml-auto rounded-xl border px-3.5 py-2 text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-60 ${
                        isDark
                          ? "border-[#5e2b2b] bg-[#141915] text-[#f5bcbc] hover:border-[#d64545] hover:bg-[#d64545] hover:text-white"
                          : "border-[#e0a8a8] bg-white text-[#8c1d1d] hover:border-[#d64545] hover:bg-[#d64545] hover:text-white"
                      }`}
                    >
                      Delete
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {inboxHasMore && (
          <div className="pt-2 text-center">
            <button
              type="button"
              onClick={loadMoreInboxAlerts}
              className={`rounded-xl border px-5 py-2.5 text-xs font-bold uppercase tracking-wider transition-colors ${
                isDark
                  ? "border-[#2c352d] bg-[#1a201b] text-[#f2efe8] hover:border-[#46a77e]"
                  : "border-[#d8d5ca] bg-[#f8f6f0] text-[#171916] hover:border-[#378d6b]"
              }`}
            >
              Load Older Alerts
            </button>
          </div>
        )}
      </section>

      {/* Alert Details Modal */}
      {selectedAlert && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="alert-details-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        >
          <div
            className={`max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border p-6 shadow-xl sm:p-8 ${
              isDark
                ? "border-[#2c352d] bg-[#1a201b] text-[#f2efe8]"
                : "border-[#d8d5ca] bg-[#f8f6f0] text-[#171916]"
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p
                  className={`text-xs font-bold uppercase tracking-[0.2em] ${
                    selectedAlert.priority === "HIGH"
                      ? "text-[#d64545]"
                      : "text-[#c9932c]"
                  }`}
                >
                  {selectedAlert.priority} PRIORITY · {selectedAlert.type}
                </p>
                <h2
                  id="alert-details-title"
                  className="mt-1 text-2xl font-bold tracking-tight"
                >
                  {selectedAlert.type === "ABNORMAL"
                    ? "ABNORMAL MOVEMENT DETECTED"
                    : "Alert Details"}
                </h2>
              </div>

              <button
                type="button"
                onClick={() => setSelectedAlertId(null)}
                className={`rounded-xl border px-3.5 py-2 text-xs font-bold uppercase tracking-wider ${
                  isDark
                    ? "border-[#2c352d] bg-[#141915] hover:border-[#6eb795]"
                    : "border-[#d8d5ca] bg-[#f2efe8] hover:border-[#378d6b]"
                }`}
              >
                Back to Inbox
              </button>
            </div>

            <dl className="mt-6 grid gap-3 text-xs sm:grid-cols-2">
              <div className={`rounded-xl border p-3.5 ${subSurface}`}>
                <dt className="font-bold uppercase opacity-65">Alert ID</dt>
                <dd className="mt-1 break-all font-mono font-semibold">
                  {selectedAlert.alert_id || "Not available"}
                </dd>
              </div>

              <div className={`rounded-xl border p-3.5 ${subSurface}`}>
                <dt className="font-bold uppercase opacity-65">
                  Final Classification
                </dt>
                <dd className="mt-1 font-bold">
                  {selectedAlert.final_prediction ||
                    selectedAlert.type ||
                    "Not available"}
                </dd>
              </div>

              <div className={`rounded-xl border p-3.5 ${subSurface}`}>
                <dt className="font-bold uppercase opacity-65">Priority</dt>
                <dd className="mt-1 font-bold">
                  {selectedAlert.priority || "Not available"}
                </dd>
              </div>

              <div className={`rounded-xl border p-3.5 ${subSurface}`}>
                <dt className="font-bold uppercase opacity-65">
                  Current Room (Event Time)
                </dt>
                <dd className="mt-1.5 flex items-center gap-2 font-bold">
                  <RoomGlyph
                    kind={
                      resolveInboxRoomDisplay(selectedAlert.current_room)
                        .iconKind
                    }
                    className="h-4 w-4 text-[#d64545]"
                  />
                  <span>
                    {resolveInboxRoomDisplay(selectedAlert.current_room).label}
                  </span>
                </dd>
              </div>

              <div
                className={`rounded-xl border p-3.5 sm:col-span-2 ${subSurface}`}
              >
                <dt className="mb-2 font-bold uppercase opacity-65">
                  Complete Movement Route
                </dt>
                <dd>
                  <MovementRouteTimeline
                    route={selectedAlert.route_steps ?? selectedAlert.route}
                    currentRoom={selectedAlert.current_room}
                    isDark={isDark}
                    tone={selectedAlert.priority === "HIGH" ? "high" : "medium"}
                    collapseThreshold={12}
                  />
                </dd>
              </div>

              <div
                className={`rounded-xl border p-3.5 sm:col-span-2 ${subSurface}`}
              >
                <dt className="font-bold uppercase opacity-65">Reason</dt>
                <dd className="mt-1 leading-relaxed">
                  {selectedAlert.reason || REASON_UNAVAILABLE_TEXT}
                </dd>
              </div>

              <div className={`rounded-xl border p-3.5 ${subSurface}`}>
                <dt className="font-bold uppercase opacity-65">
                  LSTM Advisory
                </dt>
                <dd className="mt-1 font-semibold">
                  {selectedAlert.lstm_advisory ?? "Not available"}
                </dd>
              </div>

              <div className={`rounded-xl border p-3.5 ${subSurface}`}>
                <dt className="font-bold uppercase opacity-65">
                  LSTM Scores (Normal / Abnormal)
                </dt>
                <dd className="mt-1 font-mono font-semibold">
                  {formatLstmScore(selectedAlert.lstm_normal_score)} /{" "}
                  {formatLstmScore(selectedAlert.lstm_abnormal_score)}
                </dd>
              </div>

              <div className={`rounded-xl border p-3.5 ${subSurface}`}>
                <dt className="font-bold uppercase opacity-65">
                  Event Date & Time
                </dt>
                <dd className="mt-1 font-mono font-semibold">
                  {formatInboxTimestamp(selectedAlert.timestamp)}
                </dd>
              </div>

              <div className={`rounded-xl border p-3.5 ${subSurface}`}>
                <dt className="font-bold uppercase opacity-65">
                  Acknowledgement Status
                </dt>
                <dd className="mt-1 font-bold">
                  {selectedAlert.acknowledged
                    ? "ACKNOWLEDGED"
                    : "UNACKNOWLEDGED"}
                </dd>
              </div>

              <div className={`rounded-xl border p-3.5 ${subSurface}`}>
                <dt className="font-bold uppercase opacity-65">
                  Acknowledged Date & Time
                </dt>
                <dd className="mt-1 font-mono font-semibold">
                  {selectedAlert.acknowledged
                    ? formatInboxTimestamp(selectedAlert.acknowledged_at)
                    : "Not yet acknowledged"}
                </dd>
              </div>

              <div className={`rounded-xl border p-3.5 ${subSurface}`}>
                <dt className="font-bold uppercase opacity-65">
                  Acknowledged By
                </dt>
                <dd className="mt-1 break-all font-mono font-semibold">
                  {selectedAlert.acknowledged
                    ? selectedAlert.acknowledged_by_name
                      ? `${selectedAlert.acknowledged_by_name} (${selectedAlert.acknowledged_by ?? "UID unavailable"})`
                      : (selectedAlert.acknowledged_by ?? "Not available")
                    : "Not yet acknowledged"}
                </dd>
              </div>
            </dl>

            <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
              <button
                type="button"
                disabled={isClearing}
                onClick={() =>
                  openClearModal({
                    mode: "SINGLE",
                    alertId: selectedAlert.alert_id,
                  })
                }
                className={`mr-auto rounded-xl border px-4 py-2.5 text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-60 ${
                  isDark
                    ? "border-[#8f3232] bg-[#2a1515] text-[#f5bcbc] hover:bg-[#d64545] hover:text-white"
                    : "border-[#e0a8a8] bg-[#fdf2f2] text-[#8c1d1d] hover:bg-[#d64545] hover:text-white"
                }`}
              >
                Delete Alert
              </button>

              {!selectedAlert.acknowledged && (
                <button
                  type="button"
                  disabled={acknowledgingId === selectedAlert.alert_id}
                  onClick={() => void handleAcknowledge(selectedAlert.alert_id)}
                  className="rounded-xl bg-[#d64545] px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#b03030] disabled:opacity-60"
                >
                  {acknowledgingId === selectedAlert.alert_id
                    ? "Acknowledging..."
                    : "Acknowledge Alert"}
                </button>
              )}

              <button
                type="button"
                onClick={() => setSelectedAlertId(null)}
                className="rounded-xl bg-[#46a77e] px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-[#10251b] hover:bg-[#378f6b] hover:text-white"
              >
                Close Details
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clear / Delete Confirmation Modal */}
      {clearTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="clear-alerts-title"
          onClick={closeClearModal}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/65 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-md rounded-3xl border p-6 shadow-xl sm:p-7 ${
              isDark
                ? "border-[#5e2b2b] bg-[#1a201b] text-[#f2efe8]"
                : "border-[#e0a8a8] bg-[#f8f6f0] text-[#171916]"
            }`}
          >
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#d64545]">
              Confirm Deletion
            </p>
            <h2
              id="clear-alerts-title"
              className="mt-1.5 text-xl font-bold tracking-tight"
            >
              {clearTarget.mode === "ALL"
                ? "Clear All Inbox Alerts?"
                : clearTarget.mode === "ACKNOWLEDGED"
                  ? "Clear Acknowledged Alerts?"
                  : "Delete This Alert?"}
            </h2>

            <p
              className={`mt-2.5 text-sm leading-relaxed ${
                isDark ? "text-[#a8b0a7]" : "text-[#555a52]"
              }`}
            >
              {clearTarget.mode === "ALL"
                ? `This permanently deletes all ${summary.total}${inboxHasMore ? "+" : ""} alerts from Firebase (${summary.unread} unread, ${summary.acknowledged} acknowledged). This cannot be undone.`
                : clearTarget.mode === "ACKNOWLEDGED"
                  ? `This permanently removes the ${summary.acknowledged} loaded acknowledged alert(s). Unread alerts will stay in your inbox.`
                  : "This permanently removes this alert snapshot from the Alert Inbox in Firebase."}
            </p>

            {clearError && (
              <div
                role="alert"
                className={`mt-4 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                  isDark
                    ? "border-[#8f3232] bg-[#2a1515] text-[#f5bcbc]"
                    : "border-[#e0a8a8] bg-[#fdf2f2] text-[#8c1d1d]"
                }`}
              >
                {clearError}
              </div>
            )}

            <div className="mt-6 flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={isClearing}
                onClick={closeClearModal}
                className={`rounded-xl border px-4 py-2.5 text-xs font-bold uppercase tracking-wider disabled:opacity-60 ${
                  isDark
                    ? "border-[#2c352d] bg-[#141915] hover:border-[#6eb795]"
                    : "border-[#d8d5ca] bg-[#f2efe8] hover:border-[#378d6b]"
                }`}
              >
                Cancel
              </button>

              <button
                type="button"
                disabled={isClearing}
                onClick={() => void handleConfirmClear()}
                className="rounded-xl bg-[#d64545] px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white transition-colors hover:bg-[#b03030] disabled:opacity-60"
              >
                {isClearing
                  ? "Clearing..."
                  : clearTarget.mode === "ALL"
                    ? "Clear All Alerts"
                    : clearTarget.mode === "ACKNOWLEDGED"
                      ? "Clear Acknowledged"
                      : "Delete Alert"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

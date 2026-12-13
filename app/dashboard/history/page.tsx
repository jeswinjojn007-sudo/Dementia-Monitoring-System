"use client";

import { useTheme } from "@/components/theme-provider";
import { useDashboard } from "@/components/dashboard-shell";

export default function HistoryPage() {
  const { isDark } = useTheme();
  const { history, alertLogs, clearAlertHistory, getStatusBadgeStyle } =
    useDashboard();

  const cardSurface = isDark
    ? "border-[#2c352d] bg-[#1a201b]"
    : "border-[#d8d5ca] bg-[#f8f6f0]";

  const subCardSurface = isDark
    ? "border-[#2c352d] bg-[#141915]"
    : "border-[#e3e0d6] bg-[#f2efe8]";

  return (
    <div className="space-y-8">
      <div>
        <p
          className={`text-xs font-bold uppercase tracking-[0.2em] ${
            isDark ? "text-[#6eb795]" : "text-[#378d6b]"
          }`}
        >
          Activity & Incident Logs
        </p>
        <h1 className="mt-1.5 text-3xl font-semibold tracking-[-0.03em]">
          Movement & Alert History
        </h1>
      </div>

      <section className="grid gap-6 lg:grid-cols-2">
        {/* Movement History */}
        <article className={`rounded-2xl border p-6 ${cardSurface}`}>
          <p
            className={`text-xs font-bold uppercase tracking-[0.2em] ${
              isDark ? "text-[#6eb795]" : "text-[#378d6b]"
            }`}
          >
            Session Log
          </p>
          <h2 className="mt-1 text-xl font-semibold">Movement History</h2>

          {history.length === 0 ? (
            <p
              className={`mt-4 text-sm ${
                isDark ? "text-[#8b948a]" : "text-[#62665e]"
              }`}
            >
              Movement transitions will appear here as room activity occurs.
            </p>
          ) : (
            <div className="mt-4 space-y-2.5">
              {history.map((entry) => (
                <div
                  key={entry.id}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs sm:text-sm ${subCardSurface}`}
                >
                  <div>
                    <span className="font-semibold">{entry.route}</span>
                    {entry.time && (
                      <span className="ml-2 opacity-65">({entry.time})</span>
                    )}
                  </div>
                  <span
                    className={`rounded-full px-3 py-0.5 text-xs font-bold ${getStatusBadgeStyle(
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

        {/* Alert History */}
        <article className={`rounded-2xl border p-6 ${cardSurface}`}>
          <div className="flex items-center justify-between">
            <div>
              <p
                className={`text-xs font-bold uppercase tracking-[0.18em] ${
                  isDark ? "text-[#6eb795]" : "text-[#378d6b]"
                }`}
              >
                Incident Records
              </p>
              <h2 className="mt-1 text-xl font-semibold">Alert History</h2>
            </div>
            {alertLogs.length > 0 && (
              <button
                type="button"
                onClick={clearAlertHistory}
                className="rounded-full border border-[#d64545]/50 px-4 py-1.5 text-xs font-semibold text-[#d64545] transition-colors hover:bg-[#d64545] hover:text-white"
              >
                Clear History
              </button>
            )}
          </div>

          {alertLogs.length === 0 ? (
            <p
              className={`mt-4 text-sm ${
                isDark ? "text-[#8b948a]" : "text-[#62665e]"
              }`}
            >
              No historical alerts recorded yet.
            </p>
          ) : (
            <div className="mt-4 space-y-2.5">
              {alertLogs.map((item) => (
                <div
                  key={item.id}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 text-xs sm:text-sm ${subCardSurface}`}
                >
                  <div>
                    <span className="font-bold">{item.severity}</span> ·{" "}
                    <span>{item.type}</span> in <strong>{item.room}</strong>
                    <span className="ml-2 opacity-70">({item.timestamp})</span>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                      item.acknowledged
                        ? "bg-[#46a77e]/20 text-[#46a77e]"
                        : "bg-[#d64545] text-white"
                    }`}
                  >
                    {item.acknowledged
                      ? `Acknowledged${item.acknowledgedBy ? ` by ${item.acknowledgedBy}` : ""}`
                      : "Unacknowledged"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </article>
      </section>
    </div>
  );
}

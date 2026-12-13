"use client";

import { useState, type FormEvent } from "react";
import { useTheme } from "@/components/theme-provider";
import { useAuth } from "@/components/auth-provider";
import { useDashboard } from "@/components/dashboard-shell";
import { DwellTimeSettingsView } from "@/components/dwell-time-settings";

export default function DashboardSettingsPage() {
  const { isDark } = useTheme();
  const { profile } = useAuth();
  const { settings, setSettings, saveSettings } = useDashboard();
  const [savingRules, setSavingRules] = useState(false);

  const isAdmin = profile?.role === "admin" && profile?.active;

  const panelClass = isDark
    ? "border-[#2c352d] bg-[#1a201b]"
    : "border-[#d8d5ca] bg-[#f8f6f0]";

  const inputClass = isDark
    ? "border-[#2c352d] bg-[#141915] text-[#f2efe8] focus:border-[#46a77e]"
    : "border-[#d8d5ca] bg-white text-[#171916] focus:border-[#378d6b]";

  const handleRulesSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setSavingRules(true);
    try {
      await saveSettings(settings);
    } finally {
      setSavingRules(false);
    }
  };

  return (
    <div className="space-y-8">
      <DwellTimeSettingsView />

      {isAdmin && (
        <form
          onSubmit={handleRulesSubmit}
          className={`rounded-2xl border p-6 sm:p-7 ${panelClass}`}
        >
          <p
            className={`text-xs font-bold uppercase tracking-[0.2em] ${
              isDark ? "text-[#6eb795]" : "text-[#378d6b]"
            }`}
          >
            Admin System Rules
          </p>
          <h2 className="mt-1.5 text-xl font-semibold tracking-tight">
            Global Monitoring Parameters
          </h2>

          <div className="mt-5 grid gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="settings-night-start"
                className="block text-xs font-bold uppercase tracking-wider"
              >
                Night Window Start
              </label>
              <input
                id="settings-night-start"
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
                htmlFor="settings-night-end"
                className="block text-xs font-bold uppercase tracking-wider"
              >
                Night Window End
              </label>
              <input
                id="settings-night-end"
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
                htmlFor="settings-reset-grace"
                className="block text-xs font-bold uppercase tracking-wider"
              >
                Bedroom Reset Grace (s)
              </label>
              <input
                id="settings-reset-grace"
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

          <button
            type="submit"
            disabled={savingRules}
            className="mt-6 rounded-xl bg-[#378d6b] px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white transition-colors hover:bg-[#2c7558] disabled:opacity-60"
          >
            {savingRules ? "Saving Parameters..." : "Save System Parameters"}
          </button>
        </form>
      )}
    </div>
  );
}

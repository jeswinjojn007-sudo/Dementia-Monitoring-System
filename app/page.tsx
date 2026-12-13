"use client";

import Link from "next/link";
import { Header } from "@/components/header";
import { useTheme } from "@/components/theme-provider";
import { useAuth } from "@/components/auth-provider";
import { getDashboardPathForRole } from "@/lib/user-profile";

const monitoringSteps = [
  {
    number: "01",
    title: "Connect the sensors",
    description:
      "Power on the ESP32 and make sure the four room PIR sensors are connected and reporting movement data.",
  },
  {
    number: "02",
    title: "Start live assessment",
    description:
      "Run the Python monitoring program. It reads the sensor activity and sends route assessments to Firebase.",
  },
  {
    number: "03",
    title: "Sign in to your dashboard",
    description:
      "Authenticate with your authorized Admin or Caregiver credentials to view live room activity and alerts.",
  },
];

export default function HomePage() {
  const { isDark } = useTheme();
  const { user, profile } = useAuth();

  const ctaHref =
    user && profile ? getDashboardPathForRole(profile.role) : "/login";
  const ctaLabel = user && profile ? "Open Dashboard" : "Get Started";

  return (
    <main
      className={`min-h-screen overflow-hidden transition-colors duration-200 ${
        isDark ? "bg-[#121613] text-[#f2efe8]" : "bg-[#f2efe8] text-[#171916]"
      }`}
    >
      <Header />

      {/* Hero */}
      <section className="mx-auto flex min-h-[570px] w-full max-w-[1180px] flex-col items-center justify-center px-5 py-24 text-center sm:min-h-[620px] sm:px-8">
        <h1 className="max-w-[980px] text-[clamp(2.65rem,6.1vw,5.6rem)] font-semibold leading-[1.04] tracking-[-0.055em]">
          Safer Nights Through Smarter Dementia Monitoring
        </h1>
        <p
          className={`mt-7 max-w-[800px] text-base leading-8 sm:text-lg ${
            isDark ? "text-[#a8b0a7]" : "text-[#555a52]"
          }`}
        >
          Understand nighttime movement with room-based PIR sensors, live route
          monitoring, and intelligent movement assessment. View sensor activity
          and clear monitoring results in one simple dashboard.
        </p>
        <Link
          href={ctaHref}
          className="mt-9 inline-flex min-w-[190px] items-center justify-center gap-3 rounded-full bg-[#46a77e] px-8 py-4 text-base font-semibold text-[#10251b] shadow-sm transition-all hover:-translate-y-0.5 hover:bg-[#378f6b] hover:text-white focus:outline-none focus:ring-4 focus:ring-[#46a77e]/30"
        >
          {ctaLabel}
          <span
            aria-hidden="true"
            className="flex h-7 w-7 items-center justify-center rounded-full bg-white/35 text-lg"
          >
            ↗
          </span>
        </Link>
        <p
          className={`mt-5 text-xs font-medium tracking-wide sm:text-sm ${
            isDark ? "text-[#8b948a]" : "text-[#777b72]"
          }`}
        >
          FOUR-ROOM PIR MONITORING <span className="px-2">·</span> LIVE ROUTE
          ASSESSMENT <span className="px-2">·</span> LSTM ADVISORY
        </p>
      </section>

      {/* About */}
      <section
        id="about"
        className={`border-t px-5 py-20 transition-colors sm:px-8 sm:py-24 ${
          isDark
            ? "border-[#2c352d] bg-[#161b17]"
            : "border-[#d9d6cc] bg-[#eae7de]"
        }`}
      >
        <div className="mx-auto grid max-w-6xl gap-8 md:grid-cols-[0.85fr_1.15fr] md:gap-16">
          <div>
            <p
              className={`text-xs font-bold uppercase tracking-[0.2em] ${
                isDark ? "text-[#6eb795]" : "text-[#378d6b]"
              }`}
            >
              About Us
            </p>
            <h2 className="mt-4 max-w-md text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
              More awareness of movement. More confidence in care.
            </h2>
          </div>
          <div
            className={`space-y-4 text-base leading-8 ${
              isDark ? "text-[#a8b0a7]" : "text-[#555a52]"
            }`}
          >
            <p>
              Dementia Monitoring is a project designed to observe nighttime
              movement across key rooms using PIR sensors and an ESP32. The
              system sends sensor information to Firebase and presents live
              movement routes and assessments on a web dashboard.
            </p>
            <p>
              LSTM results provide additional movement insight, while the
              configured route rules determine the final monitoring status. The
              system is intended to support caregiver awareness and does not
              replace direct care or professional assessment.
            </p>
          </div>
        </div>
      </section>

      {/* Instructions */}
      <section
        id="instructions"
        className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-24"
      >
        <div className="max-w-2xl">
          <p
            className={`text-xs font-bold uppercase tracking-[0.2em] ${
              isDark ? "text-[#6eb795]" : "text-[#378d6b]"
            }`}
          >
            Instructions
          </p>
          <h2 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
            Get your monitoring dashboard ready
          </h2>
          <p
            className={`mt-4 leading-7 ${
              isDark ? "text-[#a8b0a7]" : "text-[#62665e]"
            }`}
          >
            Follow these steps to view the live information collected by your
            dementia monitoring system.
          </p>
        </div>

        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {monitoringSteps.map((step) => (
            <article
              key={step.number}
              className={`rounded-2xl border p-6 transition-colors sm:p-7 ${
                isDark
                  ? "border-[#2c352d] bg-[#1a201b]"
                  : "border-[#d8d5ca] bg-[#f8f6f0]"
              }`}
            >
              <span
                className={`text-sm font-bold tracking-widest ${
                  isDark ? "text-[#6eb795]" : "text-[#378d6b]"
                }`}
              >
                {step.number}
              </span>
              <h3 className="mt-5 text-xl font-semibold tracking-tight">
                {step.title}
              </h3>
              <p
                className={`mt-3 text-sm leading-7 ${
                  isDark ? "text-[#a8b0a7]" : "text-[#62665e]"
                }`}
              >
                {step.description}
              </p>
            </article>
          ))}
        </div>

        <div
          className={`mt-10 flex flex-col items-start justify-between gap-5 rounded-2xl p-7 text-white sm:flex-row sm:items-center sm:p-9 ${
            isDark ? "border border-[#2c352d] bg-[#1a201b]" : "bg-[#202820]"
          }`}
        >
          <div>
            <h3 className="text-2xl font-semibold tracking-tight">
              Ready to view live monitoring?
            </h3>
            <p className="mt-2 text-sm leading-6 text-[#c6d0c7]">
              Sign in with your authorized credentials to open your dashboard.
            </p>
          </div>
          <Link
            href={ctaHref}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-[#55b78c] px-6 py-3 font-semibold text-[#14271d] transition-colors hover:bg-[#76caa5]"
          >
            {ctaLabel} <span aria-hidden="true">↗</span>
          </Link>
        </div>
      </section>

      <footer
        className={`border-t px-5 py-7 text-center text-sm ${
          isDark
            ? "border-[#2c352d] text-[#8b948a]"
            : "border-[#d9d6cc] text-[#73776e]"
        }`}
      >
        Dementia Monitoring <span className="px-2">·</span> Nighttime movement
        awareness[cite: 5]
      </footer>
    </main>
  );
}

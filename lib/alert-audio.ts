export type AlertAudioStatus =
  | "SOUND ENABLED"
  | "SOUND PLAYING"
  | "SOUND STOPPED"
  | "SOUND MUTED"
  | "SOUND BLOCKED"
  | "SOUND ERROR";

export interface AlertAudioSnapshot {
  status: AlertAudioStatus;
  enabled: boolean;
  volume: number; // 0 to 100
  isPlaying: boolean;
  errorMessage: string | null;
}

type AudioListener = (snapshot: AlertAudioSnapshot) => void;

export function clampAlertVolume(value: unknown, fallback = 70): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(100, Math.max(0, Math.round(num)));
}

/**
 * Single shared Web Audio API controller for the Caregiver Dashboard.
 * Synthesizes a hard, high-urgency dual-oscillator (sawtooth + square)
 * two-tone alarm burst and manages loop timers, autoplay state, and live gain.
 */
export class AbnormalAlertAudioController {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;

  private activeNodes: Array<OscillatorNode | GainNode | BiquadFilterNode> = [];
  private burstIntervalId: ReturnType<typeof setInterval> | null = null;

  private enabled = true;
  private volume = 70;
  private isPlaying = false;
  private isStoppedForCurrentEvent = false;
  private isBlocked = false;
  private errorMessage: string | null = null;

  private listeners = new Set<AudioListener>();

  public subscribe(listener: AudioListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getSnapshot(): AlertAudioSnapshot {
    return {
      status: this.computeStatus(),
      enabled: this.enabled,
      volume: this.volume,
      isPlaying: this.isPlaying,
      errorMessage: this.errorMessage,
    };
  }

  private computeStatus(): AlertAudioStatus {
    if (this.errorMessage) return "SOUND ERROR";
    if (!this.enabled) return "SOUND MUTED";
    if (this.isBlocked) return "SOUND BLOCKED";
    if (this.isPlaying) return "SOUND PLAYING";
    if (this.isStoppedForCurrentEvent) return "SOUND STOPPED";
    return "SOUND ENABLED";
  }

  private emit(): void {
    const snap = this.getSnapshot();
    this.listeners.forEach((listener) => listener(snap));
  }

  private ensureAudioGraph(): AudioContext | null {
    if (typeof window === "undefined") return null;

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;

      if (!AudioCtx) {
        this.errorMessage = "Web Audio API is not supported in this browser.";
        this.emit();
        return null;
      }

      if (!this.ctx || this.ctx.state === "closed") {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.compressor = this.ctx.createDynamicsCompressor();

        // Dynamics compressor maximizes alarm punch without digital clipping
        this.compressor.threshold.setValueAtTime(-14, this.ctx.currentTime);
        this.compressor.knee.setValueAtTime(12, this.ctx.currentTime);
        this.compressor.ratio.setValueAtTime(8, this.ctx.currentTime);
        this.compressor.attack.setValueAtTime(0.003, this.ctx.currentTime);
        this.compressor.release.setValueAtTime(0.15, this.ctx.currentTime);

        this.masterGain.gain.setValueAtTime(
          this.volumeToGain(this.volume),
          this.ctx.currentTime,
        );

        this.masterGain.connect(this.compressor);
        this.compressor.connect(this.ctx.destination);
      }

      return this.ctx;
    } catch (err) {
      this.errorMessage =
        err instanceof Error
          ? `Audio initialization failed: ${err.message}`
          : "Audio initialization failed.";
      this.emit();
      return null;
    }
  }

  private volumeToGain(volumePct: number): number {
    // Hard, authoritative peak gain (up to 0.85 at 100%, ~0.60 at 70%)
    return (clampAlertVolume(volumePct) / 100) * 0.85;
  }

  private stopActiveOscillators(): void {
    for (const node of this.activeNodes) {
      try {
        if ("stop" in node && typeof node.stop === "function") {
          node.stop();
        }
        node.disconnect();
      } catch {
        // Ignore nodes that have already completed
      }
    }
    this.activeNodes = [];
  }

  private clearLoopTimer(): void {
    if (this.burstIntervalId !== null) {
      clearInterval(this.burstIntervalId);
      this.burstIntervalId = null;
    }
  }

  /**
   * Plays one hard, 4-pulse hi-lo emergency siren burst (~0.72s total).
   * Uses layered sawtooth + square oscillators through a 1400 Hz presence filter.
   */
  private triggerHardAlarmBurst(): void {
    const ctx = this.ensureAudioGraph();
    if (!ctx || !this.masterGain) return;

    if (ctx.state === "suspended") {
      this.isBlocked = true;
      this.isPlaying = false;
      this.clearLoopTimer();
      this.emit();
      return;
    }

    this.stopActiveOscillators();

    const now = ctx.currentTime;
    // Rapid hi-lo emergency pattern: 980 Hz -> 1360 Hz -> 980 Hz -> 1360 Hz
    const steps = [
      { freq: 980, offset: 0.0, duration: 0.14 },
      { freq: 1360, offset: 0.17, duration: 0.14 },
      { freq: 980, offset: 0.34, duration: 0.14 },
      { freq: 1360, offset: 0.51, duration: 0.18 },
    ];

    for (const step of steps) {
      const start = now + step.offset;
      const end = start + step.duration;

      const sawOsc = ctx.createOscillator();
      const sqOsc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const pulseGain = ctx.createGain();

      // Sawtooth + slightly detuned square creates a piercing, unmistakable alarm edge
      sawOsc.type = "sawtooth";
      sawOsc.frequency.setValueAtTime(step.freq, start);

      sqOsc.type = "square";
      sqOsc.frequency.setValueAtTime(step.freq * 1.006, start);

      // Boost presence around 1400 Hz for immediate human alertness
      filter.type = "peaking";
      filter.frequency.setValueAtTime(1400, start);
      filter.Q.setValueAtTime(1.4, start);
      filter.gain.setValueAtTime(6, start);

      // Sharp attack and crisp cutoff
      pulseGain.gain.setValueAtTime(0.001, start);
      pulseGain.gain.linearRampToValueAtTime(0.95, start + 0.012);
      pulseGain.gain.setValueAtTime(0.9, end - 0.015);
      pulseGain.gain.linearRampToValueAtTime(0.001, end);

      sawOsc.connect(filter);
      sqOsc.connect(filter);
      filter.connect(pulseGain);
      pulseGain.connect(this.masterGain);

      sawOsc.start(start);
      sqOsc.start(start);
      sawOsc.stop(end + 0.01);
      sqOsc.stop(end + 0.01);

      this.activeNodes.push(sawOsc, sqOsc, filter, pulseGain);
    }
  }

  /**
   * Starts repeating hard abnormal alert playback unless muted or stopped.
   */
  public async playAbnormalAlert(): Promise<boolean> {
    if (!this.enabled) {
      this.isPlaying = false;
      this.emit();
      return false;
    }

    const ctx = this.ensureAudioGraph();
    if (!ctx) return false;

    if (ctx.state === "suspended") {
      try {
        await ctx.resume();
      } catch {
        // Browser blocked autoplay prior to user gesture
      }
    }

    if (ctx.state !== "running") {
      this.isBlocked = true;
      this.isPlaying = false;
      this.clearLoopTimer();
      this.emit();
      return false;
    }

    this.isBlocked = false;
    this.errorMessage = null;
    this.isStoppedForCurrentEvent = false;

    // Prevent overlapping loops if already playing
    if (!this.isPlaying) {
      this.isPlaying = true;
      this.triggerHardAlarmBurst();
      this.clearLoopTimer();
      this.burstIntervalId = setInterval(() => {
        if (!this.enabled || !this.isPlaying) {
          this.clearLoopTimer();
          return;
        }
        this.triggerHardAlarmBurst();
      }, 1350);
    }

    this.emit();
    return true;
  }

  /**
   * Immediately stops active playback and timers for the current event,
   * while keeping future abnormal sound alerts enabled.
   */
  public stopAbnormalAlert(markEventStopped = true): void {
    this.clearLoopTimer();
    this.stopActiveOscillators();
    this.isPlaying = false;
    if (markEventStopped && this.enabled) {
      this.isStoppedForCurrentEvent = true;
    }
    this.emit();
  }

  /**
   * Unlocks browser audio via user gesture and enables future abnormal alerts.
   * Never replays an old alert automatically.
   */
  public async enableAlertSound(): Promise<boolean> {
    this.enabled = true;
    this.isStoppedForCurrentEvent = false;
    this.errorMessage = null;

    const ctx = this.ensureAudioGraph();
    if (!ctx) {
      return false;
    }

    try {
      if (ctx.state === "suspended") {
        await ctx.resume();
      }
    } catch (err) {
      this.isBlocked = true;
      this.errorMessage =
        err instanceof Error
          ? `Browser blocked audio activation: ${err.message}`
          : "Browser blocked audio activation.";
      this.emit();
      return false;
    }

    if (ctx.state !== "running") {
      this.isBlocked = true;
      this.emit();
      return false;
    }

    this.isBlocked = false;
    this.emit();
    return true;
  }

  /**
   * Stops any active sound and disables future automatic sound playback.
   */
  public disableAlertSound(): void {
    this.enabled = false;
    this.isStoppedForCurrentEvent = false;
    this.clearLoopTimer();
    this.stopActiveOscillators();
    this.isPlaying = false;
    this.emit();
  }

  /**
   * Updates audio volume (0..100) smoothly in real time without restarting playback.
   */
  public setAlertVolume(nextVolume: number): number {
    const clamped = clampAlertVolume(nextVolume, this.volume);
    this.volume = clamped;

    if (this.ctx && this.masterGain && this.ctx.state !== "closed") {
      try {
        this.masterGain.gain.setTargetAtTime(
          this.volumeToGain(clamped),
          this.ctx.currentTime,
          0.02,
        );
      } catch {
        // Ignore gain update errors if context is closing
      }
    }

    this.emit();
    return clamped;
  }

  /**
   * Applies saved user preferences loaded from Firebase without replaying old sounds.
   */
  public syncSavedPreferences(prefs: {
    enabled: boolean;
    volume: number;
  }): void {
    const clampedVol = clampAlertVolume(prefs.volume, 70);
    this.volume = clampedVol;

    if (this.ctx && this.masterGain && this.ctx.state !== "closed") {
      try {
        this.masterGain.gain.setValueAtTime(
          this.volumeToGain(clampedVol),
          this.ctx.currentTime,
        );
      } catch {
        // Ignore if context not yet running
      }
    }

    if (!prefs.enabled) {
      this.enabled = false;
      this.isStoppedForCurrentEvent = false;
      this.clearLoopTimer();
      this.stopActiveOscillators();
      this.isPlaying = false;
    } else {
      this.enabled = true;
      if (this.ctx && this.ctx.state === "suspended") {
        this.isBlocked = true;
      } else if (typeof window !== "undefined") {
        const probed = this.ensureAudioGraph();
        if (probed && probed.state === "suspended") {
          this.isBlocked = true;
        }
      }
    }

    this.emit();
  }

  public setExternalError(message: string | null): void {
    this.errorMessage = message;
    this.emit();
  }

  public clearStoppedFlag(): void {
    if (this.isStoppedForCurrentEvent) {
      this.isStoppedForCurrentEvent = false;
      this.emit();
    }
  }

  /**
   * Resets playback state and closes AudioContext on sign-out or unmount.
   */
  public dispose(): void {
    this.clearLoopTimer();
    this.stopActiveOscillators();
    this.isPlaying = false;
    this.isStoppedForCurrentEvent = false;
    this.isBlocked = false;
    this.errorMessage = null;

    if (this.ctx && this.ctx.state !== "closed") {
      this.ctx.close().catch(() => {});
    }
    this.ctx = null;
    this.masterGain = null;
    this.compressor = null;
    this.emit();
  }
}

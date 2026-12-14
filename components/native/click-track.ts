// A tiny Web-Audio click engine shared by the tap tempo pad's play control
// and the metronome tool. Synthesised entirely in the page: no samples, no
// network, nothing recorded or uploaded. The scheduler is the classic
// look-ahead pattern (Chris Wilson, "A Tale of Two Clocks"): a 25 ms
// setInterval schedules notes 120 ms ahead on the AudioContext's own clock,
// so the click never drifts with the main thread.
//
// Meter model: the beat is a quarter note (or, in 6/8, a dotted quarter —
// two to a bar, subdivided by three into eighths). BPM always refers to that
// beat, which is how the tap pad measures it and how practice metronomes
// count compound meters.

export type ClickShape = {
  /** Tempo of the beat in BPM, 20–300. */
  bpm: number;
  /** Beats per bar: 4/4→4, 3/4→3, 2/4→2, 6/8→2 (dotted quarters). */
  beatsPerBar: number;
  /** Subdivision divisor of the beat: 1/1→1, 1/2→2, 1/3→3 … 1/8→8. */
  divisor: number;
  /** Visual pulse, fired close to the moment each sub-click sounds. */
  onTick?: (accent: boolean, index: number) => void;
};

const LOOKAHEAD_S = 0.12;
const TIMER_MS = 25;

export class ClickTrack {
  private ctx: AudioContext | null = null;
  private timer: number | null = null;
  private nextTime = 0;
  private index = 0;
  private shape: ClickShape | null = null;

  get playing(): boolean {
    return this.timer !== null;
  }

  async start(shape: ClickShape): Promise<void> {
    await this.stop();
    const Ctor: typeof AudioContext | undefined =
      typeof window === "undefined"
        ? undefined
        : window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    this.ctx ??= new Ctor();
    if (this.ctx.state === "suspended") {
      try { await this.ctx.resume(); } catch { /* stays suspended until a gesture lands */ }
    }
    const ctx = this.ctx;
    this.shape = shape;
    const stepMs = 60000 / shape.bpm / shape.divisor;
    const stepsPerBar = shape.beatsPerBar * shape.divisor;
    this.nextTime = ctx.currentTime + 0.06;
    this.index = 0;
    const schedule = () => {
      if (!this.ctx || !this.shape || this.timer === null) return;
      while (this.nextTime < this.ctx.currentTime + LOOKAHEAD_S) {
        const accent = this.index % stepsPerBar === 0;
        this.voice(this.nextTime, accent);
        const delayMs = Math.max(0, Math.round((this.nextTime - this.ctx.currentTime) * 1000));
        window.setTimeout(() => {
          if (this.timer !== null) this.shape?.onTick?.(accent, this.index);
        }, delayMs);
        this.nextTime += stepMs / 1000;
        this.index += 1;
      }
    };
    this.timer = window.setInterval(schedule, TIMER_MS);
    schedule();
  }

  async stop(): Promise<void> {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
    if (this.ctx && this.ctx.state === "running") {
      try { await this.ctx.suspend(); } catch { /* already closed */ }
    }
  }

  /** One synthesised click: a short sine burst, brighter and louder on the accent. */
  private voice(time: number, accent: boolean): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(accent ? 1400 : 950, time);
    const peak = accent ? 0.5 : 0.32;
    const decay = accent ? 0.055 : 0.035;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(peak, time + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + decay);
    osc.connect(gain).connect(ctx.destination);
    osc.start(time);
    osc.stop(time + decay + 0.02);
  }
}

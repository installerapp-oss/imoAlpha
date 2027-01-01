// Synthesized classic pleasant imo-style ringtone & tones via Web Audio API
class CallTonePlayer {
  private ctx: AudioContext | null = null;
  private timer: number | null = null;
  private activeKind: 'incoming' | 'outgoing' | null = null;

  private ensureContext(): AudioContext | null {
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => undefined);
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private playNote(freq: number, startOffset: number, duration: number, gainLevel = 0.08, type: OscillatorType = 'sine') {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime + startOffset);
    gain.gain.exponentialRampToValueAtTime(gainLevel, ctx.currentTime + startOffset + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + startOffset + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime + startOffset);
    osc.stop(ctx.currentTime + startOffset + duration + 0.03);
  }

  startIncoming(enabled = true) {
    this.stop();
    if (!enabled) return;
    this.activeKind = 'incoming';
    const ring = () => {
      if (this.activeKind !== 'incoming') return;
      // Bright melodic imo-inspired arpeggio
      this.playNote(659.25, 0.0, 0.18, 0.09, 'triangle'); // E5
      this.playNote(783.99, 0.14, 0.18, 0.09, 'triangle'); // G5
      this.playNote(987.77, 0.28, 0.22, 0.09, 'triangle'); // B5
      this.playNote(1318.51, 0.44, 0.34, 0.07, 'sine'); // E6
      this.playNote(987.77, 0.72, 0.18, 0.06, 'triangle');
      this.playNote(1318.51, 0.88, 0.36, 0.06, 'sine');
    };
    ring();
    this.timer = window.setInterval(ring, 2400);
  }

  startOutgoing(enabled = true) {
    this.stop();
    if (!enabled) return;
    this.activeKind = 'outgoing';
    const ringback = () => {
      if (this.activeKind !== 'outgoing') return;
      this.playNote(440, 0.0, 0.9, 0.045, 'sine');
      this.playNote(480, 0.0, 0.9, 0.035, 'sine');
    };
    ringback();
    this.timer = window.setInterval(ringback, 3200);
  }

  playConnected(enabled = true) {
    this.stop();
    if (!enabled) return;
    this.playNote(523.25, 0, 0.12, 0.07, 'sine');
    this.playNote(659.25, 0.1, 0.18, 0.07, 'sine');
  }

  playEnded(enabled = true) {
    this.stop();
    if (!enabled) return;
    this.playNote(480, 0, 0.14, 0.06, 'sine');
    this.playNote(360, 0.12, 0.22, 0.055, 'sine');
  }

  playMessage(enabled = true) {
    if (!enabled) return;
    this.playNote(880, 0, 0.09, 0.035, 'sine');
    this.playNote(1174.66, 0.06, 0.12, 0.03, 'sine');
  }

  stop() {
    this.activeKind = null;
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  }
}

export const callTones = new CallTonePlayer();

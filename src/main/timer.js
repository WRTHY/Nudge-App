// A single short focus timer ("Start 10 min"), or a pomodoro break between rounds. Lives in the main process so it keeps running
// when the window is hidden, and so any window (main or the strip) can show it.

class FocusTimer {
  constructor({ now = () => Date.now(), onChange = () => {}, onFinish = () => {} } = {}) {
    this.now = now;
    this.onChange = onChange;
    this.onFinish = onFinish;
    // { itemId, title, startedAt, endsAt, minutes, kind: 'focus' | 'break', round, pausedAt, pausedMs }
    // While paused the clock stands still: pausedAt is set and resuming shifts startedAt and endsAt
    // on by the pause, so progress picks up exactly where it stopped. pausedMs adds up every pause.
    this.state = null;
    this.handle = null;
  }

  get() {
    if (!this.state) return null;
    const at = this.state.pausedAt ?? this.now();
    return { ...this.state, paused: this.state.pausedAt != null, remainingMs: Math.max(0, this.state.endsAt - at) };
  }

  start(itemId, title, minutes = 10, { kind = 'focus', round = 1 } = {}) {
    const t = this.now();
    this.state = { itemId, title: String(title || ''), startedAt: t, endsAt: t + minutes * 60000, minutes, kind, round, pausedAt: null, pausedMs: 0 };
    this.schedule();
    this.onChange(this.get());
    return this.get();
  }

  extend(minutes = 10) {
    if (!this.state) return null;
    const paused = this.state.pausedAt != null;
    const base = paused ? this.state.endsAt : Math.max(this.state.endsAt, this.now());
    this.state = { ...this.state, endsAt: base + minutes * 60000, minutes: this.state.minutes + minutes, finished: false };
    if (!paused) this.schedule();
    this.onChange(this.get());
    return this.get();
  }

  /** Hold the clock. Nothing to pause once the time is up. */
  pause() {
    if (!this.state || this.state.finished || this.state.pausedAt != null) return this.get();
    clearTimeout(this.handle);
    this.handle = null;
    this.state = { ...this.state, pausedAt: this.now() };
    this.onChange(this.get());
    return this.get();
  }

  /** Carry on from where it was held. */
  resume() {
    if (!this.state || this.state.pausedAt == null) return this.get();
    const held = Math.max(0, this.now() - this.state.pausedAt);
    const s = this.state;
    this.state = { ...s, startedAt: s.startedAt + held, endsAt: s.endsAt + held, pausedAt: null, pausedMs: (s.pausedMs || 0) + held };
    this.schedule();
    this.onChange(this.get());
    return this.get();
  }

  /** Time spent paused so far, counting a pause still running. */
  pausedMs() {
    if (!this.state) return 0;
    return (this.state.pausedMs || 0) + (this.state.pausedAt != null ? Math.max(0, this.now() - this.state.pausedAt) : 0);
  }

  stop() {
    clearTimeout(this.handle);
    this.handle = null;
    const was = this.get();
    this.state = null;
    this.onChange(null);
    return was;
  }

  schedule() {
    clearTimeout(this.handle);
    const ms = this.state.endsAt - this.now();
    this.handle = setTimeout(() => this.finish(), Math.max(0, ms));
  }

  finish() {
    if (!this.state) return;
    this.state = { ...this.state, finished: true };
    this.onFinish(this.get());
    this.onChange(this.get());
  }
}

module.exports = { FocusTimer };

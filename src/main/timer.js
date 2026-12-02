// A single short focus timer ("Start 10 min"), or a pomodoro break between rounds. Lives in the main process so it keeps running
// when the window is hidden, and so any window (main or the strip) can show it.

class FocusTimer {
  constructor({ now = () => Date.now(), onChange = () => {}, onFinish = () => {} } = {}) {
    this.now = now;
    this.onChange = onChange;
    this.onFinish = onFinish;
    this.state = null; // { itemId, title, startedAt, endsAt, minutes, kind: 'focus' | 'break', round }
    this.handle = null;
  }

  get() {
    if (!this.state) return null;
    return { ...this.state, remainingMs: Math.max(0, this.state.endsAt - this.now()) };
  }

  start(itemId, title, minutes = 10, { kind = 'focus', round = 1 } = {}) {
    const t = this.now();
    this.state = { itemId, title: String(title || ''), startedAt: t, endsAt: t + minutes * 60000, minutes, kind, round };
    this.schedule();
    this.onChange(this.get());
    return this.get();
  }

  extend(minutes = 10) {
    if (!this.state) return null;
    const base = Math.max(this.state.endsAt, this.now());
    this.state = { ...this.state, endsAt: base + minutes * 60000, minutes: this.state.minutes + minutes, finished: false };
    this.schedule();
    this.onChange(this.get());
    return this.get();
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

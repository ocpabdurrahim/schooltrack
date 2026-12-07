import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { shouldSound } from './sound';

describe('shouldSound', () => {
  it('says nothing when there is no refusal', () => {
    expect(shouldSound('', '')).toBe(false);
  });

  it('sounds a refusal that has just appeared', () => {
    expect(shouldSound('', 'That mark is more than the paper is out of.')).toBe(true);
  });

  it('does not sound the same refusal twice', () => {
    const same = 'No roll 14 in Class 9 A.';
    expect(shouldSound(same, same)).toBe(false);
  });

  it('sounds a DIFFERENT refusal straight after one, because it is news', () => {
    expect(shouldSound('No roll 14 in Class 9 A.', 'That exam is published.')).toBe(true);
  });

  it('says nothing when a refusal is cleared', () => {
    expect(shouldSound('No roll 14 in Class 9 A.', '')).toBe(false);
  });

  it('sounds the same refusal again once it has been cleared in between', () => {
    const same = 'No roll 14 in Class 9 A.';
    expect(shouldSound('', same)).toBe(true);
  });

  it('treats a message of nothing but spaces as no refusal at all', () => {
    expect(shouldSound('', '   ')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// the tone itself, against a stand-in for Web Audio

class FakeParam {
  value = 0;
  readonly events: string[] = [];
  setValueAtTime(v: number, t: number) { this.events.push(`set:${v}@${t.toFixed(3)}`); }
  linearRampToValueAtTime(v: number, t: number) { this.events.push(`ramp:${v}@${t.toFixed(3)}`); }
}

class FakeOsc {
  type = '';
  frequency = { value: 0 };
  started: number | null = null;
  stopped: number | null = null;
  connect<T>(next: T): T { return next; }
  start(t: number) { this.started = t; }
  stop(t: number) { this.stopped = t; }
}

class FakeGain {
  gain = new FakeParam();
  connect<T>(next: T): T { return next; }
}

let made: FakeCtx | null = null;

class FakeCtx {
  state = 'running';
  currentTime = 2;          // deliberately not 0, to catch a hard-coded start
  destination = {};
  resumed = 0;
  readonly oscs: FakeOsc[] = [];
  readonly gains: FakeGain[] = [];
  constructor() { made = this; }
  resume() { this.resumed += 1; this.state = 'running'; return Promise.resolve(); }
  createOscillator() { const o = new FakeOsc(); this.oscs.push(o); return o; }
  createGain() { const g = new FakeGain(); this.gains.push(g); return g; }
}

/** A fresh copy of the module, since it keeps one AudioContext for the page. */
async function freshSound(win: unknown) {
  vi.resetModules();
  made = null;
  if (win === undefined) delete (globalThis as { window?: unknown }).window;
  else (globalThis as { window?: unknown }).window = win;
  return import('./sound');
}

describe('playErrorSound', () => {
  beforeEach(() => { made = null; });
  afterEach(() => { delete (globalThis as { window?: unknown }).window; });

  it('stays silent, and does not throw, where there is no browser at all', async () => {
    const { playErrorSound } = await freshSound(undefined);
    expect(playErrorSound()).toBe(false);
  });

  it('stays silent on a browser with no Web Audio', async () => {
    const { playErrorSound } = await freshSound({});
    expect(playErrorSound()).toBe(false);
  });

  it('plays two descending tones', async () => {
    const { playErrorSound } = await freshSound({ AudioContext: FakeCtx });
    expect(playErrorSound()).toBe(true);
    const tones = made!.oscs;
    expect(tones).toHaveLength(2);
    expect(tones[0].frequency.value).toBeGreaterThan(tones[1].frequency.value);
  });

  it('schedules every tone from the context clock, never from zero', async () => {
    const { playErrorSound } = await freshSound({ AudioContext: FakeCtx });
    playErrorSound();
    for (const o of made!.oscs) {
      expect(o.started).not.toBeNull();
      expect(o.started!).toBeGreaterThanOrEqual(2);   // currentTime
      expect(o.stopped!).toBeGreaterThan(o.started!);
    }
  });

  it('ramps the volume at both ends, so the beep has no click on it', async () => {
    const { playErrorSound } = await freshSound({ AudioContext: FakeCtx });
    playErrorSound();
    for (const g of made!.gains) {
      expect(g.gain.events.filter((e) => e.startsWith('ramp:'))).toHaveLength(2);
      expect(g.gain.events[0]).toMatch(/^set:0@/);              // starts silent
      expect(g.gain.events.at(-1)).toMatch(/^ramp:0@/);          // ends silent
    }
  });

  it('wakes a context the browser had parked', async () => {
    const { playErrorSound } = await freshSound({ AudioContext: FakeCtx });
    playErrorSound();                 // builds it
    made!.state = 'suspended';        // as a backgrounded tab leaves it
    playErrorSound();
    expect(made!.resumed).toBe(1);
  });

  it('builds the audio context once and keeps it', async () => {
    const { playErrorSound } = await freshSound({ AudioContext: FakeCtx });
    playErrorSound();
    const first = made;
    playErrorSound();
    expect(made).toBe(first);
    expect(first!.oscs).toHaveLength(4);   // two tones, twice
  });

  it('stays silent when the browser refuses to build a context', async () => {
    const Refuses = function () { throw new Error('not allowed'); } as unknown as typeof AudioContext;
    const { playErrorSound } = await freshSound({ AudioContext: Refuses });
    expect(playErrorSound()).toBe(false);
  });

  it('falls back to the older webkit name', async () => {
    const { playErrorSound } = await freshSound({ webkitAudioContext: FakeCtx });
    expect(playErrorSound()).toBe(true);
    expect(made!.oscs).toHaveLength(2);
  });
});

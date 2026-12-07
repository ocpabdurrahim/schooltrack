import { ERROR_BUZZ, type Note, SUCCESS_CHIME } from './sounds';

/**
 * Playing the gate sounds in a browser.
 *
 * ONE AudioContext for the page, not one per scan. A browser allows only a
 * handful of them at a time, so a gate that opened a fresh context for every
 * child would fall silent part-way through the morning — and silence on a
 * scanner reads as "it didn't work", which sends the child round again.
 */

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  try {
    if (!ctx) {
      const Ctor = window.AudioContext
        ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      ctx = new Ctor();
    }
    // A context created before the operator touched the page starts suspended;
    // the first scan is a gesture, so this is where it wakes up.
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function play(notes: Note[]) {
  if (!soundOn()) return;               // silenced on this device
  const c = audio();
  if (!c) return;                       // no audio on this device: the colour still shows
  const now = c.currentTime;

  for (const n of notes) {
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.connect(gain);
    gain.connect(c.destination);

    // sine for the bell, square for the buzz: the harmonics are what make a
    // buzz sound wrong rather than merely low
    osc.type = n.freq > 500 ? 'sine' : 'square';
    osc.frequency.value = n.freq;

    const start = now + n.at / 1000;
    const end = start + n.ms / 1000;
    // The same shape as envelope() in sounds.ts, drawn by the browser rather
    // than sampled: ramp up fast, then decay, so the note never clicks off.
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(n.gain, start + Math.min(0.012, n.ms / 1000 / 6));
    gain.gain.exponentialRampToValueAtTime(0.0001, end);

    osc.start(start);
    osc.stop(end + 0.02);
  }
}

export function playSuccess() { play(SUCCESS_CHIME); }
export function playError() { play(ERROR_BUZZ); }

// ---------------------------------------------------------------------------
// whether to make a noise at all
//
// The decision lives INSIDE play() above, not at the call sites. It used to be
// at the call sites, and that was fine while the gate was the only thing in
// the app that made a noise: one screen, one `if (sound)`. The moment mark
// entry started buzzing at a refused mark it stopped being fine -- the new
// sound simply never asked, so somebody who had silenced the device got
// buzzed at anyway. One gate in the player covers every sound the app makes,
// including the next one somebody adds without reading this file.
//
// The stored key still says `gate`. It is left alone deliberately: renaming it
// would silently reset the choice of every device that has already made one.

const KEY = 'schooltrack.gate.sound';

/**
 * The stored word, decided: on unless this device has been told otherwise.
 *
 * A scanner nobody can hear is worse than useless, so silence has to be
 * chosen deliberately -- and so an unreadable setting, or none, means on.
 * Pure, so the rule can be tested where there is no browser to store it in.
 */
export function wanted(stored: string | null): boolean {
  return stored !== 'off';
}

export function soundOn(): boolean {
  try {
    return wanted(localStorage.getItem(KEY));
  } catch {
    return true;                        // private window, blocked storage
  }
}

// Two places show this switch -- the bar across the top of every screen, and
// the gate screen's own row -- so changing it in one has to reach the other.
// Without this the gate's tick box goes stale the moment the bar is used, and
// a switch that shows the wrong state is worse than no switch.
const watchers = new Set<() => void>();

export function setSoundOn(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch { /* the setting simply will not be remembered */ }
  watchers.forEach((tell) => tell());
}

/** Say when it changes. Returns the undo, which is what React asks for. */
export function watchSound(tell: () => void): () => void {
  watchers.add(tell);
  return () => { watchers.delete(tell); };
}

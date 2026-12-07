/**
 * A short sound when a mark is refused.
 *
 * Mark entry is the one screen in this app where somebody works with their
 * eyes somewhere else. A teacher reads a number off a paper script, types it,
 * and looks back at the script -- not at the screen. A refusal printed in red
 * can sit there unread for several more entries, and by the time it is noticed
 * the teacher has to work out which roll it belonged to. A sound arrives
 * whether or not anybody is looking at the screen, which is the whole point.
 *
 * WHY A GENERATED TONE AND NOT A SOUND FILE
 *
 * A file is bytes over the wire, and this app is opened on a phone on a
 * village line -- see the carousel note in publicfigures.ts for the same
 * reasoning. It would also be one more thing that can 404 after a deploy.
 * Two oscillators cost nothing, work offline, and cannot go missing.
 *
 * Nothing here is allowed to throw. A browser with no Web Audio, a tab the
 * browser has frozen, an AudioContext the autoplay policy will not start: all
 * of them mean no sound, and none of them mean a teacher cannot save a mark.
 */

import { useEffect, useRef } from 'react';

/** Two descending tones -- "that did not work" rather than "alarm". */
const TONES: { hz: number; start: number; hold: number }[] = [
  { hz: 440, start: 0, hold: 0.09 },
  { hz: 330, start: 0.1, hold: 0.14 },
];

/** Loud enough for a phone speaker in a staff room, quiet enough at a desk. */
const PEAK = 0.17;

let shared: AudioContext | null = null;

/**
 * The one AudioContext, made on first use.
 *
 * Browsers refuse to start one before the person has touched the page, so it
 * is built on the first refusal rather than at import: by then the teacher has
 * certainly typed something, and the context starts allowed.
 */
function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor: typeof AudioContext | undefined =
    window.AudioContext
    ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!shared) {
    try {
      shared = new Ctor();
    } catch {
      return null;   // no sound is a fine outcome; a crash here is not
    }
  }
  return shared;
}

/**
 * Say, out loud, that something was refused.
 *
 * Returns whether a sound was actually started, which is only of interest to
 * the tests -- no caller should care, and none should wait for it.
 */
export function playErrorSound(): boolean {
  const ctx = audio();
  if (!ctx) return false;

  try {
    // A context made before the first gesture, or one the browser parked when
    // the tab went to the background, starts suspended. Asking it to resume is
    // harmless when it is already running.
    if (ctx.state === 'suspended') void ctx.resume();

    const now = ctx.currentTime;
    for (const tone of TONES) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';          // softer than a square, still carries
      osc.frequency.value = tone.hz;

      const from = now + tone.start;
      const to = from + tone.hold;
      // Ramped at both ends: stepping the gain would put a click on the front
      // of every beep, which on a small speaker is most of what you hear.
      gain.gain.setValueAtTime(0, from);
      gain.gain.linearRampToValueAtTime(PEAK, from + 0.012);
      gain.gain.setValueAtTime(PEAK, to - 0.03);
      gain.gain.linearRampToValueAtTime(0, to);

      osc.connect(gain).connect(ctx.destination);
      osc.start(from);
      osc.stop(to);
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Is this a refusal worth making a noise about?
 *
 * Only when the message is new. React re-renders for all sorts of reasons and
 * a screen may set the same problem again while a teacher is still reading it;
 * beeping on every render of an unchanged message would be unbearable. Two
 * DIFFERENT refusals in a row each get a sound, because the second one is news.
 */
export function shouldSound(before: string, now: string): boolean {
  return now.trim() !== '' && now !== before;
}

/**
 * Sound a screen's refusal whenever a new one appears.
 *
 * Every mark entry screen already keeps its refusal in one `problem` string
 * and prints it in a red box. Hanging the sound off that string rather than
 * off each place that sets one means every refusal these screens can produce
 * is covered -- including the ones added after this was written -- and there
 * is no second list of rules to keep in step with the first.
 */
export function useErrorSound(problem: string): void {
  const before = useRef('');
  useEffect(() => {
    if (shouldSound(before.current, problem)) playErrorSound();
    before.current = problem;
  }, [problem]);
}

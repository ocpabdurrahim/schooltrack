/**
 * Saying out loud that a mark was refused.
 *
 * Mark entry is the one screen in this app where somebody works with their
 * eyes somewhere else. A teacher reads a number off a paper script, types it,
 * and looks straight back at the script -- not at the screen. A refusal
 * printed in red can sit unread for several more entries, and by then the
 * teacher has to work out which roll it belonged to. A sound arrives whether
 * or not anybody is looking, which is the whole point.
 *
 * THE SOUND ITSELF IS NOT HERE, DELIBERATELY.
 *
 * It is the app's existing error buzz: the notes in data/sounds.ts, the
 * playing in data/play.ts, both already shared with the gate scanner and both
 * already twinned in Kotlin. A second error sound would mean a teacher
 * learning one noise at the gate and a different one at the desk, which is
 * exactly what the note at the top of data/sounds.ts sets out to avoid.
 *
 * So this file adds only the WHEN. The what is settled elsewhere.
 */

import { useEffect, useRef } from 'react';
import { playError } from './data/play';

/**
 * Is this a refusal worth making a noise about?
 *
 * Only when the message is new. React re-renders for all sorts of reasons and
 * a screen may set the same problem again while a teacher is still reading it;
 * sounding on every render of an unchanged message would be unbearable. Two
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
    if (shouldSound(before.current, problem)) playError();
    before.current = problem;
  }, [problem]);
}

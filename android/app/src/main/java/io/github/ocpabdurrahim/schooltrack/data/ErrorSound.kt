package io.github.ocpabdurrahim.schooltrack.data

/**
 * Whether a refused mark is worth making a noise about.
 *
 * The twin of web/src/errorsound.ts. Mark entry is the one screen where
 * somebody works with their eyes somewhere else: a teacher reads a number off
 * a paper script, types it, and looks straight back at the script. A refusal
 * printed in red can sit unread for several more entries, and by then the
 * teacher has to work out which roll it belonged to.
 *
 * The sound itself is the app's existing error buzz -- Sounds.kt for the
 * notes, Chime.kt for the playing, both already shared with the gate scanner.
 * There is deliberately no second error sound: a teacher who learns the buzz
 * at the gate should not have to learn another one at the desk.
 */

/**
 * Sound only a refusal that is NEW.
 *
 * Compose recomposes for all sorts of reasons and a screen may set the same
 * problem again while a teacher is still reading it; sounding every time would
 * be unbearable. Two DIFFERENT refusals in a row each get a sound, because the
 * second one is news.
 */
fun shouldSound(before: String, now: String): Boolean =
    now.trim().isNotEmpty() && now != before

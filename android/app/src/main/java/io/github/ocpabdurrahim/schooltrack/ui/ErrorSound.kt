package io.github.ocpabdurrahim.schooltrack.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext
import io.github.ocpabdurrahim.schooltrack.data.playError
import io.github.ocpabdurrahim.schooltrack.data.shouldSound

/**
 * Sound a screen's refusal whenever a new one appears.
 *
 * The twin of useErrorSound() in web/src/errorsound.ts, and hung off the same
 * thing: each mark entry screen already keeps its refusal in one `problem`
 * string and shows it in a Problem(). Watching that string rather than each
 * place that sets one means every refusal those screens can produce is
 * covered, including ones added later.
 *
 * NOT put inside Problem() itself, tempting as that was. Problem() is used on
 * twenty-odd screens, and within mark entry it also shows standing notices --
 * "this exam is published", "no subject is set up for this class yet" -- which
 * describe a state rather than a mistake somebody just made. Those must stay
 * silent, or the phone would chirp every time a screen opened.
 *
 * Whether a noise is actually made is playError()'s own decision, not this
 * file's -- a phone that has been silenced stays silent. The switch is in the
 * bar at the top of every screen that uses AdminScaffold, which is every
 * screen that enters marks.
 */
@Composable
fun ErrorSound(problem: String) {
    val context = LocalContext.current
    // Read only inside the effect, never during composition, so writing it
    // back cannot cause a recomposition -- it is this file's useRef.
    val before = remember { mutableStateOf("") }
    LaunchedEffect(problem) {
        if (shouldSound(before.value, problem)) playError(context)
        before.value = problem
    }
}

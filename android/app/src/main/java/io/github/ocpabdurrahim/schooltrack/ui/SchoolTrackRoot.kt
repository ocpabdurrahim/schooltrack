package io.github.ocpabdurrahim.schooltrack.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import io.github.ocpabdurrahim.schooltrack.data.SchoolEntry
import io.github.ocpabdurrahim.schooltrack.data.Schools

/**
 * Sign in, and the school follows.
 *
 * THE PHONE NO LONGER ASKS WHICH SCHOOL. It used to: a list, a tap, and only
 * then a password. That list was the app admitting it could not work out
 * something the person signing in should never have had to answer -- and it
 * grows with every school, so everyone pays for a question that concerns one
 * of them. The address and password now decide it; Schools.signInAnywhere
 * tries the schools and the one that accepts is the one you are in.
 *
 * The registry did not go away, only the screen that showed it. The app still
 * needs the list in order to have something to try, and still refreshes it
 * from the repository so a new school works without a release.
 *
 * key(school) IS LOAD-BEARING. A repository captures its database when it is
 * constructed, so without it, signing in as a second school would leave every
 * screen holding the first one's connection: the new school's name at the top
 * and the old school's children underneath. The key throws all of that away
 * and builds it again.
 */
@Composable
fun SchoolTrackRoot() {
    var school by remember { mutableStateOf<SchoolEntry?>(Schools.chosen) }

    // Before anybody has signed in there is no school, and that is a real
    // state rather than a missing one -- the app shows a sign-in screen and
    // asks nothing else.
    key(school?.id ?: "signed-out") {
        SchoolTrackApp(onSignedInTo = { school = it })
    }
}

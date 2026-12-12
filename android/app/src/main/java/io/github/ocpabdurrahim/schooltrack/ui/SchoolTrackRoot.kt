package io.github.ocpabdurrahim.schooltrack.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import io.github.ocpabdurrahim.schooltrack.data.SchoolEntry
import io.github.ocpabdurrahim.schooltrack.data.Schools

/**
 * The school comes first, then the app.
 *
 * Everything below this knows exactly one school and never has to wonder, so
 * no screen, repository or query carries "which school" around with it. That
 * is the same shape the app has always had -- the school was simply compiled
 * in before, and is chosen here now.
 *
 * key(school.id) IS LOAD-BEARING. A repository captures its database when it
 * is constructed, so without it, switching school would leave every screen
 * holding the previous school's connection: the new school's name at the top
 * and the old school's children underneath. The key throws all of that away
 * and builds it again.
 */
@Composable
fun SchoolTrackRoot() {
    val context = LocalContext.current
    var school by remember { mutableStateOf<SchoolEntry?>(Schools.chosen) }

    when (val chosen = school) {
        null -> SchoolPickerScreen(onChosen = { school = it })
        else -> key(chosen.id) {
            SchoolTrackApp(
                onSwitchSchool = {
                    // The choice goes, the sign-in stays. Firebase keeps a
                    // session per school, so coming back lands signed in where
                    // they left off rather than asking again for a password
                    // they only wanted to use somewhere else.
                    Schools.forget(context)
                    school = null
                },
            )
        }
    }
}

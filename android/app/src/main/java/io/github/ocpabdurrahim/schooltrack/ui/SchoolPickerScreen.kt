package io.github.ocpabdurrahim.schooltrack.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Card
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import io.github.ocpabdurrahim.schooltrack.data.SchoolEntry
import io.github.ocpabdurrahim.schooltrack.data.Schools
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Which school is this?
 *
 * Asked ONCE, before the sign-in screen, because a password cannot be checked
 * until it is known which school's sign-ins to check it against. Asking after
 * would mean rejecting a correct password and saying something untrue about
 * it, which is what the app did before this screen existed.
 *
 * The list shows instantly from what the phone already knows -- the school
 * this build was made around is always in it -- and then quietly replaces
 * itself when the registry answers. A school that signs up today appears here
 * without anybody installing anything.
 */
@Composable
fun SchoolPickerScreen(onChosen: (SchoolEntry) -> Unit) {
    val context = LocalContext.current
    var schools by remember { mutableStateOf(Schools.known(context)) }
    var checking by remember { mutableStateOf(true) }
    var unreachable by remember { mutableStateOf(false) }
    var attempt by remember { mutableStateOf(0) }

    LaunchedEffect(attempt) {
        checking = true
        unreachable = false
        // Off the main thread: this is a network call, and a phone on a bad
        // connection would otherwise freeze on the first screen it ever shows.
        val fresh = withContext(Dispatchers.IO) { Schools.fetch(context) }
        if (fresh != null) schools = fresh else unreachable = true
        checking = false
    }

    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text("SchoolTrack", style = MaterialTheme.typography.headlineSmall)
        Text(
            "Which school are you with?",
            style = MaterialTheme.typography.bodyLarge,
        )
        Text(
            "You are asked this once. Your records, and everyone's sign-in, " +
                "belong to the school you pick.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )

        // A SHORT LIST AND A FAILED FETCH LOOK THE SAME without this. The
        // phone always knows its built-in school, so an unreachable registry
        // still draws a tidy one-school list -- and the person looking for
        // their own school is quietly told it does not exist. Say which it is.
        if (checking) {
            Text(
                "Checking for other schools\u2026",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        if (unreachable) {
            Text(
                "Could not reach the school list, so this shows only what this " +
                    "phone already knows. Check the connection and try again.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.error,
            )
            TextButton(onClick = { attempt++ }) { Text("Try again") }
        }

        for (school in schools) {
            Card(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable {
                        Schools.use(context, school)
                        onChosen(school)
                    },
            ) {
                Column(modifier = Modifier.padding(16.dp)) {
                    Text(school.name, style = MaterialTheme.typography.titleMedium)
                    Text(
                        school.id,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }

        // Says where the way back actually is. It pointed at a Settings entry
        // that does not exist until the emulator showed this screen next to
        // the sign-in one, which is where the way back really lives.
        Text(
            "Picked the wrong one? The next screen can change it.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

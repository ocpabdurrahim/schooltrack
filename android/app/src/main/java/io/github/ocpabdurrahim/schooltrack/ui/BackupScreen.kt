package io.github.ocpabdurrahim.schooltrack.ui

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import io.github.ocpabdurrahim.schooltrack.data.ALL_COLLECTIONS
import io.github.ocpabdurrahim.schooltrack.data.AdminRepository
import io.github.ocpabdurrahim.schooltrack.data.Backup
import io.github.ocpabdurrahim.schooltrack.data.Schools
import io.github.ocpabdurrahim.schooltrack.data.XLSX_MIME
import io.github.ocpabdurrahim.schooltrack.data.backupFileName
import io.github.ocpabdurrahim.schooltrack.data.backupOf
import io.github.ocpabdurrahim.schooltrack.data.sheetsFor
import io.github.ocpabdurrahim.schooltrack.data.workbookOf
import java.time.Instant
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * The whole school as one spreadsheet, a sheet per collection.
 *
 * "Start a new school" already takes a backup, in JSON, because that screen
 * needs a file its own restore can read. This is the same reading for the
 * other reason anybody wants it: to OPEN it. A head teacher who wants last
 * term's fees in a column, or a copy of the roll to hand to somebody without
 * an account, cannot do anything with a JSON file and should not have to ask.
 *
 * Deliberately not tied to resetting anything. A backup you can only take on
 * the way to deleting everything is one nobody takes until the day they
 * needed to have taken it.
 *
 * THE TWIN IS web/src/pages/Backup.tsx.
 */
@Composable
fun BackupScreen(
    onBack: () -> Unit,
    repo: AdminRepository = remember { AdminRepository() },
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var progress by remember { mutableStateOf("") }
    var done by remember { mutableStateOf("") }
    var problem by remember { mutableStateOf("") }

    // The phone's own file picker, so the backup lands wherever the person
    // keeps things -- Drive, Downloads, an SD card -- rather than inside the
    // app, where uninstalling would take it with them. The same choice the
    // reset screen makes, for the same reason.
    val save = rememberLauncherForActivityResult(
        ActivityResultContracts.CreateDocument(XLSX_MIME),
    ) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        busy = true
        problem = ""
        done = ""
        scope.launch {
            try {
                var read = 0
                // THE CHOSEN SCHOOL'S project, not the default app's. Since
                // one APK serves several schools, the default app is whichever
                // school the APK was built around -- so a uSkill backup would
                // have carried Matkhola's project id on its first sheet, and a
                // backup that names the wrong school is worse than none.
                val projectId = Schools.chosen?.projectId ?: Schools.BUILT_IN.projectId
                val raw = repo.backupEverything(ALL_COLLECTIONS, projectId) { name, n ->
                    read += n
                    progress = "Read $name ($n)"
                }
                val backup = backupOf(raw)
                val bytes = workbookOf(sheetsFor(backup, ALL_COLLECTIONS))
                withContext(Dispatchers.IO) {
                    context.contentResolver.openOutputStream(uri)?.use { it.write(bytes) }
                        ?: throw IllegalStateException("could not write there")
                }
                done = "$read document(s) across ${ALL_COLLECTIONS.size} sheets."
            } catch (_: Exception) {
                problem = "The backup could not be taken. Only an administrator may do this."
            }
            progress = ""
            busy = false
        }
    }

    AdminScaffold("Backup", "The whole school as one Excel file", onBack) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(
                "Every table goes on its own sheet. The first sheet says which " +
                    "school it is, which database it came from and when it was " +
                    "taken, then there is one sheet per table with a row per " +
                    "record and the record's id in the first column.",
                style = MaterialTheme.typography.bodyMedium,
            )
            Text(
                "Empty tables get a sheet too, so you can see that they were " +
                    "empty rather than wonder whether they were skipped. Dates " +
                    "are written in full so they cannot be read the wrong way " +
                    "round.",
                style = MaterialTheme.typography.bodySmall,
            )

            Button(
                enabled = !busy,
                // The name is offered BEFORE the read, because the file picker
                // has to open on the tap -- so it carries today's date and the
                // school, which is all it needs and all we know yet.
                onClick = {
                    save.launch(
                        backupFileName(
                            Backup(school = Schools.id, takenAt = Instant.now().toString()),
                        ),
                    )
                },
                modifier = Modifier.padding(top = 4.dp),
            ) {
                Text(if (busy) "Taking the backup\u2026" else "Download the backup")
            }

            if (progress.isNotBlank()) {
                Text(progress, style = MaterialTheme.typography.bodySmall)
            }
            if (done.isNotBlank()) {
                Text("Saved. $done", style = MaterialTheme.typography.bodyMedium)
            }
            if (problem.isNotBlank()) Problem(problem)

            Text(
                "This only reads. To empty the school and start another one, " +
                    "that is \"Start a new school\".",
                style = MaterialTheme.typography.bodySmall,
            )
        }
    }
}

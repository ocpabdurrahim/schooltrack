package io.github.ocpabdurrahim.schooltrack.ui

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.Checkbox
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.MenuAnchorType
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import io.github.ocpabdurrahim.schooltrack.data.AppI18n
import io.github.ocpabdurrahim.schooltrack.data.classTeacherName
import io.github.ocpabdurrahim.schooltrack.data.MemberRow
import io.github.ocpabdurrahim.schooltrack.data.AdminRepository
import io.github.ocpabdurrahim.schooltrack.data.AttendanceRepository
import io.github.ocpabdurrahim.schooltrack.data.ClassRow
import io.github.ocpabdurrahim.schooltrack.data.IntegrationsRepository
import io.github.ocpabdurrahim.schooltrack.data.Removal
import io.github.ocpabdurrahim.schooltrack.data.PhotosRepository
import io.github.ocpabdurrahim.schooltrack.data.STAFF_STATUS
import io.github.ocpabdurrahim.schooltrack.data.STAFF_TYPES
import io.github.ocpabdurrahim.schooltrack.data.SchoolSettings
import io.github.ocpabdurrahim.schooltrack.data.StaffRow
import io.github.ocpabdurrahim.schooltrack.data.basicAfter
import io.github.ocpabdurrahim.schooltrack.data.canRemoveClass
import io.github.ocpabdurrahim.schooltrack.data.classIdFor
import io.github.ocpabdurrahim.schooltrack.data.decodePhoto
import io.github.ocpabdurrahim.schooltrack.data.listModels
import io.github.ocpabdurrahim.schooltrack.data.maskKey
import io.github.ocpabdurrahim.schooltrack.data.effectiveScale
import io.github.ocpabdurrahim.schooltrack.data.payLine
import io.github.ocpabdurrahim.schooltrack.data.rankVisionModels
import io.github.ocpabdurrahim.schooltrack.data.taka
import io.github.ocpabdurrahim.schooltrack.data.uriToCardPhoto
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import androidx.compose.runtime.collectAsState
import androidx.compose.ui.platform.LocalContext
import io.github.ocpabdurrahim.schooltrack.SchoolTrackApp
import io.github.ocpabdurrahim.schooltrack.update.UpdateState

/** The message every refused write gets. */
const val REFUSED = "That save was refused. Your account may not change this."

@Composable
fun AdminScaffold(
    title: String,
    subtitle: String?,
    onBack: () -> Unit,
    content: @Composable ColumnScope.() -> Unit,
) {
    val lang by AppI18n.lang.collectAsState()
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(AppI18n.tr(title, lang), style = MaterialTheme.typography.headlineSmall)
            Spacer(Modifier.weight(1f))
            // Here, and so on every screen, because the sounds are not all on
            // one screen: the bell is the gate's and the buzz is mark entry's.
            SoundSwitch()
            TextButton(onClick = onBack) { Text(AppI18n.tr("Back", lang)) }
        }
        if (subtitle != null) {
            Text(
                subtitle,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(bottom = 8.dp),
            )
        }
        content()
        Spacer(Modifier.padding(bottom = 24.dp))
    }
}

@Composable
// The lambda comes LAST on purpose: a trailing lambda binds to the final
// parameter, so putting `modifier` after it made every call site bind the
// lambda to the modifier instead.
fun Field(
    label: String,
    value: String,
    numeric: Boolean = false,
    modifier: Modifier = Modifier,
    onChange: (String) -> Unit,
) {
    OutlinedTextField(
        value = value,
        onValueChange = onChange,
        label = { Text(label) },
        singleLine = true,
        keyboardOptions = KeyboardOptions(
            keyboardType = if (numeric) KeyboardType.Number else KeyboardType.Text,
            imeAction = ImeAction.Next,
        ),
        modifier = modifier.fillMaxWidth().padding(top = 8.dp),
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun Picker(
    label: String,
    options: List<Pair<String, String>>,   // value to shown text
    selected: String,
    modifier: Modifier = Modifier,
    onPick: (String) -> Unit,
) {
    var open by remember { mutableStateOf(false) }
    ExposedDropdownMenuBox(
        expanded = open,
        onExpandedChange = { open = !open },
        modifier = modifier.fillMaxWidth().padding(top = 8.dp),
    ) {
        OutlinedTextField(
            value = options.firstOrNull { it.first == selected }?.second ?: "",
            onValueChange = {},
            readOnly = true,
            label = { Text(label) },
            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = open) },
            modifier = Modifier.menuAnchor(MenuAnchorType.PrimaryNotEditable).fillMaxWidth(),
        )
        ExposedDropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            options.forEach { (value, text) ->
                DropdownMenuItem(text = { Text(text) }, onClick = { onPick(value); open = false })
            }
        }
    }
}

@Composable
fun Problem(text: String) {
    if (text.isNotEmpty()) {
        Text(
            text,
            color = MaterialTheme.colorScheme.error,
            style = MaterialTheme.typography.bodyMedium,
            modifier = Modifier.padding(top = 10.dp),
        )
    }
}

// ===========================================================================
// school setup + ownership

@OptIn(ExperimentalLayoutApi::class, androidx.compose.material3.ExperimentalMaterial3Api::class)
@Composable
fun SchoolSetupScreen(
    onBack: () -> Unit,
    onReset: () -> Unit = {},
    onNewSession: () -> Unit = {},
    repo: AdminRepository = remember { AdminRepository() },
    attendanceRepo: AttendanceRepository = remember { AttendanceRepository() },
) {
    val scope = rememberCoroutineScope()
    var s by remember { mutableStateOf(SchoolSettings()) }
    var busy by remember { mutableStateOf(true) }
    var note by remember { mutableStateOf("") }
    var problem by remember { mutableStateOf("") }

    var allClasses by remember { mutableStateOf<List<ClassRow>>(emptyList()) }
    var resetClassId by remember { mutableStateOf("") }
    var resetExpanded by remember { mutableStateOf(false) }
    var resetFrom by remember { mutableStateOf("") }
    var resetTo by remember { mutableStateOf("") }
    var confirmResetAtt by remember { mutableStateOf(false) }
    var resetAttBusy by remember { mutableStateOf(false) }
    var resetAttNote by remember { mutableStateOf("") }
    var resetAttProblem by remember { mutableStateOf("") }

    // The Gemini key, for reading photographed mark sheets. Kept apart from
    // the settings above because it is kept apart in the database too:
    // settings are readable by parents, and an API key must not be.
    val integrations = remember { IntegrationsRepository() }
    var keyOnFile by remember { mutableStateOf("") }
    var newKey by remember { mutableStateOf("") }
    var model by remember { mutableStateOf("") }
    var keyNote by remember { mutableStateOf("") }
    var keyProblem by remember { mutableStateOf("") }
    var keyBusy by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) {
        repo.getSettings()?.let { s = it }
        integrations.get().let { keyOnFile = it.geminiApiKey; model = it.geminiModel }
        allClasses = runCatching { repo.listAllClasses() }.getOrDefault(emptyList())
        busy = false
    }

    val days = listOf("SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT")

    AdminScaffold("School setup", "The name and session shown on every screen", onBack) {
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Field("School name", s.instituteName) { s = s.copy(instituteName = it) }
                Field("School name (Bangla / বাংলা)", s.instituteNameBn.orEmpty()) {
                    s = s.copy(instituteNameBn = it)
                }
                Field("Session", s.sessionLabel.orEmpty()) { s = s.copy(sessionLabel = it) }
                Field("Address", s.address.orEmpty()) { s = s.copy(address = it) }
                Field("Address (Bangla / বাংলা)", s.addressBn.orEmpty()) {
                    s = s.copy(addressBn = it)
                }
                Field("EIIN", s.eiin.orEmpty()) { s = s.copy(eiin = it) }
                Field("Head teacher", s.headTeacher.orEmpty()) { s = s.copy(headTeacher = it) }

                Text("Weekend days", style = MaterialTheme.typography.labelMedium,
                     modifier = Modifier.padding(top = 14.dp))
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    days.forEach { d ->
                        FilterChip(
                            selected = d in s.weekendDays,
                            onClick = {
                                s = s.copy(
                                    weekendDays = if (d in s.weekendDays) s.weekendDays - d
                                    else s.weekendDays + d,
                                )
                            },
                            label = { Text(d) },
                        )
                    }
                }

                Row(
                    Modifier
                        .fillMaxWidth()
                        .clickable { s = s.copy(attendanceAutoResetJan1 = !s.attendanceAutoResetJan1) }
                        .padding(top = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Checkbox(
                        checked = s.attendanceAutoResetJan1,
                        onCheckedChange = { s = s.copy(attendanceAutoResetJan1 = it) },
                    )
                    Text(
                        "Auto-reset attendance summaries every 1 January",
                        style = MaterialTheme.typography.bodyMedium,
                    )
                }

                Field(
                    "Attendance start date (optional, YYYY-MM-DD)",
                    s.attendanceStartDate.orEmpty(),
                ) { s = s.copy(attendanceStartDate = it) }
                if (!s.attendanceStartDate.isNullOrBlank()) {
                    TextButton(onClick = { s = s.copy(attendanceStartDate = null) }) {
                        Text("Clear start date")
                    }
                }

                HorizontalDivider(Modifier.padding(vertical = 12.dp))
                Text(
                    "Government female tuition scholarship",
                    style = MaterialTheme.typography.titleSmall,
                )
                Text(
                    "Waives monthly tuition fee (Scholarship) for every female student across " +
                        "Collect Fee, Dues, and Fee Statements while keeping Exam, Session, Lab, " +
                        "and Fine fees intact.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 4.dp),
                )
                Row(
                    Modifier
                        .fillMaxWidth()
                        .clickable {
                            val on = !s.femaleScholarshipEnabled
                            val defYear = s.sessionLabel.orEmpty().trim()
                                .takeIf { Regex("^\\d{4}$").matches(it) }
                            s = s.copy(
                                femaleScholarshipEnabled = on,
                                femaleScholarshipFrom = if (on && s.femaleScholarshipFrom.isNullOrBlank()) {
                                    defYear
                                } else {
                                    s.femaleScholarshipFrom
                                },
                            )
                        }
                        .padding(top = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Checkbox(
                        checked = s.femaleScholarshipEnabled,
                        onCheckedChange = { on ->
                            val defYear = s.sessionLabel.orEmpty().trim()
                                .takeIf { Regex("^\\d{4}$").matches(it) }
                            s = s.copy(
                                femaleScholarshipEnabled = on,
                                femaleScholarshipFrom = if (on && s.femaleScholarshipFrom.isNullOrBlank()) {
                                    defYear
                                } else {
                                    s.femaleScholarshipFrom
                                },
                            )
                        },
                    )
                    Text(
                        "Waive monthly tuition fee for all female students",
                        style = MaterialTheme.typography.bodyMedium,
                    )
                }
                if (s.femaleScholarshipEnabled) {
                    Field(
                        "Apply from session (e.g. 2027 — leave blank for all sessions)",
                        s.femaleScholarshipFrom.orEmpty(),
                        numeric = true,
                    ) { s = s.copy(femaleScholarshipFrom = it) }
                }

                Button(
                    enabled = !busy,
                    onClick = {
                        busy = true; note = ""; problem = ""
                        scope.launch {
                            try { repo.saveSettings(s); note = "Saved." }
                            catch (_: Exception) { problem = REFUSED }
                            busy = false
                        }
                    },
                    modifier = Modifier.padding(top = 14.dp),
                ) { Text(if (busy) "Saving…" else "Save settings") }

                if (note.isNotEmpty()) {
                    Text(note, color = MaterialTheme.colorScheme.primary,
                         modifier = Modifier.padding(top = 8.dp))
                }
                Problem(problem)
            }
        }

        Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
            Column(Modifier.padding(16.dp)) {
                Text("Reset recorded attendance", style = MaterialTheme.typography.titleMedium)
                Text(
                    "Clears demo or earlier attendance marks so students start fresh. " +
                        "Leave dates empty (YYYY-MM-DD) to delete all recorded marks for the chosen scope.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 6.dp, bottom = 10.dp),
                )

                ExposedDropdownMenuBox(
                    expanded = resetExpanded,
                    onExpandedChange = { resetExpanded = !resetExpanded },
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    val chosenName = allClasses.firstOrNull { it.classId == resetClassId }?.displayName
                        ?: "All sections"
                    OutlinedTextField(
                        value = chosenName,
                        onValueChange = {},
                        readOnly = true,
                        label = { Text("Section") },
                        trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = resetExpanded) },
                        modifier = Modifier.menuAnchor(MenuAnchorType.PrimaryNotEditable).fillMaxWidth(),
                    )
                    ExposedDropdownMenu(
                        expanded = resetExpanded,
                        onDismissRequest = { resetExpanded = false },
                    ) {
                        DropdownMenuItem(
                            text = { Text("All sections") },
                            onClick = {
                                resetClassId = ""
                                resetExpanded = false
                                confirmResetAtt = false
                            },
                        )
                        allClasses.forEach { c ->
                            DropdownMenuItem(
                                text = { Text(c.displayName) },
                                onClick = {
                                    resetClassId = c.classId
                                    resetExpanded = false
                                    confirmResetAtt = false
                                },
                            )
                        }
                    }
                }

                Field("From date (optional, YYYY-MM-DD)", resetFrom) {
                    resetFrom = it; confirmResetAtt = false
                }
                Field("To date (optional, YYYY-MM-DD)", resetTo) {
                    resetTo = it; confirmResetAtt = false
                }

                Row(
                    Modifier.padding(top = 12.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    OutlinedButton(
                        enabled = !resetAttBusy,
                        onClick = {
                            if (!confirmResetAtt) {
                                confirmResetAtt = true
                                resetAttNote = ""
                                resetAttProblem = ""
                                return@OutlinedButton
                            }
                            resetAttBusy = true
                            resetAttNote = ""
                            resetAttProblem = ""
                            scope.launch {
                                try {
                                    val res = attendanceRepo.resetAttendance(
                                        classId = resetClassId.ifBlank { null },
                                        fromDate = resetFrom.ifBlank { null },
                                        toDate = resetTo.ifBlank { null },
                                    )
                                    confirmResetAtt = false
                                    resetAttNote = if (res.deletedMarks > 0 || res.deletedSessions > 0) {
                                        "Cleared ${res.deletedMarks} mark(s) and ${res.deletedSessions} day register(s)."
                                    } else {
                                        "No matching attendance marks were found."
                                    }
                                } catch (_: Exception) {
                                    resetAttProblem = REFUSED
                                }
                                resetAttBusy = false
                            }
                        },
                    ) {
                        Text(
                            when {
                                resetAttBusy -> "Resetting…"
                                confirmResetAtt -> "Tap again to confirm reset"
                                else -> "Reset attendance"
                            },
                        )
                    }
                    if (confirmResetAtt && !resetAttBusy) {
                        TextButton(onClick = { confirmResetAtt = false }) { Text("Cancel") }
                    }
                }

                if (resetAttNote.isNotEmpty()) {
                    Text(
                        resetAttNote,
                        color = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.padding(top = 8.dp),
                    )
                }
                Problem(resetAttProblem)
            }
        }

        Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
            Column(Modifier.padding(16.dp)) {
                Text("Reading mark sheets", style = MaterialTheme.typography.titleMedium)
                Text(
                    "A Gemini key lets the app read a photographed mark sheet. Without " +
                        "one, marks are typed in as before and nothing else changes. Make " +
                        "a key at aistudio.google.com/apikey.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 6.dp),
                )
                Text(
                    "The key is stored in this school's own database, where only an " +
                        "administrator or a teacher can reach it — never in the app's " +
                        "code, which is public. A photographed sheet is sent to Google " +
                        "to be read.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 6.dp, bottom = 10.dp),
                )

                Text(
                    if (keyOnFile.isEmpty()) {
                        "No key yet. Mark sheets cannot be scanned."
                    } else {
                        "Key on file: " + maskKey(keyOnFile) +
                            if (model.isNotEmpty()) "  ·  read by " + model else ""
                    },
                    style = MaterialTheme.typography.bodyMedium,
                )

                Field(
                    label = if (keyOnFile.isEmpty()) "Paste the key" else "Replace the key",
                    value = newKey,
                ) { newKey = it }

                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Button(
                        enabled = !keyBusy && newKey.isNotBlank(),
                        onClick = {
                            // Saved and immediately spent on one cheap call, so
                            // whoever pasted it finds out NOW whether it works --
                            // rather than a teacher finding out over a pile of
                            // scripts.
                            keyBusy = true; keyNote = ""; keyProblem = ""
                            scope.launch {
                                try {
                                    val key = newKey.trim()
                                    val ranked = rankVisionModels(listModels(key))
                                    if (ranked.isEmpty()) {
                                        throw IllegalStateException(
                                            "That key works, but has no model on it that " +
                                                "can read a picture.",
                                        )
                                    }
                                    val picked = ranked.first()
                                    integrations.save(
                                        apiKey = key, model = picked, models = ranked,
                                    )
                                    keyOnFile = key; model = picked; newKey = ""
                                    // The runners-up matter to say out loud: the
                                    // best model is also the busiest.
                                    keyNote = "Saved, and checked against Google. " +
                                        "Sheets will be read by " + picked +
                                        if (ranked.size > 1) {
                                            ", falling back to " +
                                                ranked.drop(1).joinToString(", ") + " if it is busy."
                                        } else {
                                            ". It is the only model on this key that can read a picture."
                                        }
                                } catch (e: Exception) {
                                    keyProblem = e.message ?: "That key could not be checked."
                                }
                                keyBusy = false
                            }
                        },
                    ) { Text(if (keyBusy) "Checking…" else "Save and check the key") }

                    if (keyOnFile.isNotEmpty()) {
                        OutlinedButton(
                            enabled = !keyBusy,
                            onClick = {
                                keyBusy = true; keyNote = ""; keyProblem = ""
                                scope.launch {
                                    try {
                                        integrations.save(apiKey = "", model = "")
                                        keyOnFile = ""; model = ""; newKey = ""
                                        keyNote = "Removed. Mark sheets can no longer be scanned."
                                    } catch (_: Exception) {
                                        keyProblem = REFUSED
                                    }
                                    keyBusy = false
                                }
                            },
                        ) { Text("Remove") }
                    }
                }

                if (keyNote.isNotEmpty()) {
                    Text(keyNote, color = MaterialTheme.colorScheme.primary,
                         modifier = Modifier.padding(top = 8.dp))
                }
                Problem(keyProblem)
            }
        }

        Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
            Column(Modifier.padding(16.dp)) {
                Text("Start a new session", style = MaterialTheme.typography.titleMedium)
                Text(
                    "Keeps past fee receipts, dues, attendance, exam marks, and tabulation " +
                        "sheets intact while copying rates, creating exams, and moving " +
                        "active classes up top-down.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 6.dp),
                )
                OutlinedButton(
                    onClick = onNewSession,
                    modifier = Modifier.padding(top = 10.dp),
                ) { Text("Start a new session…") }
            }
        }

        // Last on the screen, and it only OPENS the reset: that screen counts
        // what would go, insists on a backup and makes the school's name be
        // typed. Nothing here deletes anything.
        Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
            Column(Modifier.padding(16.dp)) {
                Text("Start a new school", style = MaterialTheme.typography.titleMedium)
                Text(
                    "Clears the students, marks, attendance and money — everything, or just " +
                        "the records, keeping the classes and subjects. Your sign-in, the " +
                        "school's name and the Gemini key are kept either way, so you are " +
                        "not locked out. The next screen counts what would go and saves a " +
                        "backup first; nothing is deleted until you type the school's name.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 6.dp),
                )
                OutlinedButton(
                    onClick = onReset,
                    modifier = Modifier.padding(top = 10.dp),
                ) { Text("Start a new school…") }
            }
        }

        UpdateCard()
    }
}

/**
 * This version, and the newer one if there is one.
 *
 * The web says the same thing on its own Setup page, for the same reason: "I
 * cannot see the change you made" has no answer without somewhere that says
 * which version is on the screen.
 */
@Composable
fun AppUpdateScreen(onBack: () -> Unit) {
    AdminScaffold(
        title = "App update",
        subtitle = "Keep SchoolTrack up to date automatically on this phone",
        onBack = onBack,
    ) {
        UpdateCard()
    }
}

@Composable
fun UpdateCard() {
    val context = LocalContext.current
    val app = context.applicationContext as SchoolTrackApp
    val updater = app.updater
    val state by updater.state.collectAsState()
    val scope = rememberCoroutineScope()
    var auto by remember { mutableStateOf(updater.autoUpdate) }

    Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
        Column(Modifier.padding(16.dp)) {
            Text("This version", style = MaterialTheme.typography.titleMedium)
            Text(
                "SchoolTrack " + updater.currentVersion,
                style = MaterialTheme.typography.bodyMedium,
                modifier = Modifier.padding(top = 4.dp),
            )

            Text(
                when (val st = state) {
                    is UpdateState.Checking -> "Looking for a newer version…"
                    is UpdateState.Downloading ->
                        "Downloading " + st.release.version + " — " +
                            (st.progress * 100).toInt() + "%"
                    is UpdateState.Ready ->
                        "Version " + st.release.version + " is ready to install."
                    is UpdateState.Installing -> "Installing " + st.release.version + "…"
                    is UpdateState.UpToDate -> "Up to date."
                    is UpdateState.Failed -> st.message
                    UpdateState.Idle -> "Checks for a new version when the app opens."
                },
                style = MaterialTheme.typography.bodySmall,
                color = if (state is UpdateState.Failed) {
                    MaterialTheme.colorScheme.error
                } else {
                    MaterialTheme.colorScheme.onSurfaceVariant
                },
                modifier = Modifier.padding(top = 6.dp),
            )

            if (state is UpdateState.Ready) {
                // The app installs this by itself once it is put down. The
                // button is for somebody who would rather not wait.
                Button(
                    onClick = { updater.installNow() },
                    modifier = Modifier.padding(top = 10.dp),
                ) { Text("Install now") }
            } else {
                OutlinedButton(
                    onClick = { scope.launch { updater.checkAndDownload(userAsked = true) } },
                    enabled = state !is UpdateState.Checking && state !is UpdateState.Downloading,
                    modifier = Modifier.padding(top = 10.dp),
                ) { Text("Check for an update") }
            }

            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.padding(top = 4.dp),
            ) {
                Checkbox(
                    checked = auto,
                    onCheckedChange = { auto = it; updater.autoUpdate = it },
                )
                Text(
                    "Update by itself",
                    style = MaterialTheme.typography.bodySmall,
                )
            }

            if (!updater.canInstall()) {
                // Android refuses an install from an app the user has not
                // allowed to install things, and says nothing about why.
                Text(
                    "Android needs permission once so SchoolTrack can install updates automatically.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.error,
                    modifier = Modifier.padding(top = 6.dp),
                )
                OutlinedButton(
                    onClick = { updater.openInstallPermissionSettings() },
                    modifier = Modifier.padding(top = 8.dp),
                ) { Text("Allow updates in Settings") }
            }
        }
    }
}

// ===========================================================================
// classes

@Composable
fun ClassesScreen(
    onBack: () -> Unit,
    repo: AdminRepository = remember { AdminRepository() },
) {
    val scope = rememberCoroutineScope()
    var rows by remember { mutableStateOf<List<ClassRow>>(emptyList()) }
    var editingId by remember { mutableStateOf<String?>(null) }
    var className by remember { mutableStateOf("") }
    var section by remember { mutableStateOf("") }
    var order by remember { mutableStateOf("0") }
    var active by remember { mutableStateOf(true) }
    var classTeacher by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(true) }
    var problem by remember { mutableStateOf("") }
    /**
     * The staff list, only to offer names and show them. An ADMIN may be a
     * class teacher too -- in a school this size the head often takes a first
     * period -- so this is not narrowed to TEACHER.
     */
    var staff by remember { mutableStateOf<List<MemberRow>>(emptyList()) }
    /** The section being removed, once it has been checked and found removable. */
    var removing by remember { mutableStateOf<Pair<ClassRow, String>?>(null) }
    /** Why a section will not go — its own state, so it shows beside the list. */
    var blocked by remember { mutableStateOf("") }
    var checking by remember { mutableStateOf("") }

    suspend fun load() {
        rows = try { repo.listAllClasses() } catch (_: Exception) { emptyList() }
        busy = false
    }

    LaunchedEffect(Unit) { load() }

    // Separate from load(): a refused roster read must not stop the class
    // list appearing, and only the picker needs it.
    LaunchedEffect(Unit) {
        staff = try { repo.listMembers() } catch (_: Exception) { emptyList() }
    }

    fun clear() {
        editingId = null; className = ""; section = ""
        order = ((rows.lastOrNull()?.sortOrder ?: 0L) + 1).toString(); active = true
        classTeacher = ""
    }

    AdminScaffold(
        "Classes and sections",
        if (busy) "Working…" else "${rows.size} section(s)",
        onBack,
    ) {
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                rows.forEach { c ->
                    Row(
                        Modifier.fillMaxWidth()
                            .clickable {
                                editingId = c.classId
                                className = c.className; section = c.section
                                order = c.sortOrder.toString(); active = c.active
                                classTeacher = c.classTeacher
                                problem = ""
                            }
                            .padding(vertical = 10.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Column {
                            Text(c.displayName, style = MaterialTheme.typography.bodyLarge)
                            Text(
                                c.classId + (if (!c.active) "  ·  retired" else ""),
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            // Named or not is worth seeing at a glance: an
                            // unnamed section is one whose register only an
                            // administrator can take.
                            val ctName = classTeacherName(c.classTeacher, staff)
                            Text(
                                if (ctName.isNotEmpty()) {
                                    "Class teacher: " + ctName
                                } else {
                                    "No class teacher"
                                },
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text("edit", color = MaterialTheme.colorScheme.primary)
                            TextButton(
                                enabled = !busy && checking.isEmpty(),
                                onClick = {
                                    // Nothing is deleted here: this only reads
                                    // what points at the section, and refuses
                                    // if anything does.
                                    problem = ""; blocked = ""; removing = null
                                    checking = c.classId
                                    scope.launch {
                                        try {
                                            val use = repo.classUse(c.classId)
                                            val last = rows.none {
                                                it.classId != c.classId &&
                                                    it.className.trim() == c.className.trim()
                                            }
                                            when (val v = canRemoveClass(use, last)) {
                                                is Removal.Allowed -> removing = c to v.warning
                                                is Removal.Refused -> blocked = v.reason
                                            }
                                        } catch (_: Exception) {
                                            blocked = "Could not check that section. Only an " +
                                                "administrator may change the class list."
                                        }
                                        checking = ""
                                    }
                                },
                            ) {
                                Text(if (checking == c.classId) "checking…" else "remove")
                            }
                        }
                    }
                    HorizontalDivider()
                }
                if (!busy && rows.isEmpty()) {
                    Text(
                        "No sections yet. Students cannot be added until a section " +
                            "exists to put them in.",
                        style = MaterialTheme.typography.bodyMedium,
                    )
                }

                // Removal is two steps on purpose. The first reads what points
                // at the section; this is the second, and it names the section
                // in full rather than asking "are you sure", because "are you
                // sure" is read as "press yes".
                removing?.let { (row, warning) ->
                    Text(
                        "Remove ${row.displayName}? Nothing points at it — no students, " +
                            "no marks, no attendance — so it can go. This cannot be undone, " +
                            "and the section would have to be added again by hand.",
                        style = MaterialTheme.typography.bodyMedium,
                        modifier = Modifier.padding(top = 12.dp),
                    )
                    if (warning.isNotBlank()) {
                        Text(
                            warning,
                            style = MaterialTheme.typography.bodySmall,
                            color = Muted,
                            modifier = Modifier.padding(top = 6.dp),
                        )
                    }
                    Row(
                        Modifier.padding(top = 8.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Button(
                            enabled = !busy,
                            onClick = {
                                busy = true; blocked = ""
                                scope.launch {
                                    try {
                                        repo.removeClass(row.classId)
                                        removing = null
                                        if (editingId == row.classId) clear()
                                        load()
                                    } catch (_: Exception) {
                                        blocked = "That removal was refused. Only an " +
                                            "administrator may change the class list."
                                        busy = false
                                    }
                                }
                            },
                        ) { Text(if (busy) "Removing…" else "Yes, remove ${row.displayName}") }
                        TextButton(onClick = { removing = null }) { Text("keep it") }
                    }
                }

                if (blocked.isNotBlank()) {
                    Text(
                        blocked,
                        style = MaterialTheme.typography.bodyMedium,
                        color = Bad,
                        modifier = Modifier.padding(top = 12.dp),
                    )
                }
            }
        }

        Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
            Column(Modifier.padding(16.dp)) {
                Text(
                    if (editingId != null) "Edit section" else "New section",
                    style = MaterialTheme.typography.titleMedium,
                )
                Text(
                    editingId ?: classIdFor(className, section).ifBlank {
                        "the id is made from the name"
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )

                Field("Class name", className) { className = it }
                Field("Section", section) { section = it }
                Field("Order", order, numeric = true) { order = it }

                // Whoever takes this section's first period, and so its
                // attendance. They become the only TEACHER who can mark this
                // register; an admin can always mark it, for the days the
                // class teacher is away.
                Picker(
                    label = "Class teacher",
                    options = listOf("" to "Nobody yet") +
                        staff.filter { it.active }.map {
                            it.email to it.name.ifBlank { it.email } +
                                (if (it.role == "ADMIN") " (admin)" else "")
                        },
                    selected = classTeacher,
                ) { classTeacher = it }
                Text(
                    "Takes the first period, and so the register. They will be the only " +
                        "teacher who can mark it — an administrator always can.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 6.dp),
                )

                Row(
                    Modifier.fillMaxWidth().padding(top = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Checkbox(checked = active, onCheckedChange = { active = it })
                    Text("In use")
                }

                Button(
                    enabled = !busy,
                    onClick = {
                        if (className.isBlank() || section.isBlank()) {
                            problem = "A class needs both a name and a section."
                            return@Button
                        }
                        val id = editingId ?: classIdFor(className, section)
                        if (editingId == null && rows.any { it.classId == id }) {
                            problem = "There is already a section with the id $id."
                            return@Button
                        }
                        busy = true; problem = ""
                        scope.launch {
                            try {
                                repo.saveClass(
                                    ClassRow(
                                        classId = id,
                                        className = className,
                                        section = section,
                                        displayName = "",
                                        sortOrder = order.toLongOrNull() ?: 0L,
                                        active = active,
                                        classTeacher = classTeacher,
                                    ),
                                )
                                clear()
                                load()
                            } catch (_: Exception) {
                                problem = REFUSED
                                busy = false
                            }
                        }
                    },
                    modifier = Modifier.padding(top = 12.dp),
                ) { Text(if (busy) "Saving…" else "Save section") }

                if (editingId != null) {
                    TextButton(onClick = { clear(); problem = "" }) { Text("cancel") }
                }
                Problem(problem)
            }
        }
    }
}

// ===========================================================================
// staff register

/** A heading inside the staff form, so twenty fields read as five short groups. */
@Composable
private fun GroupHeading(text: String) {
    Text(
        text.uppercase(),
        style = MaterialTheme.typography.labelSmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = Modifier.padding(top = 18.dp, bottom = 2.dp),
    )
}

/** A quiet note under a group of fields. */
@Composable
private fun Note(text: String) {
    Text(
        text,
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = Modifier.padding(top = 6.dp),
    )
}

@Composable
fun StaffScreen(
    onBack: () -> Unit,
    repo: AdminRepository = remember { AdminRepository() },
    photos: PhotosRepository = remember { PhotosRepository() },
    email: String = "",
) {
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    var rows by remember { mutableStateOf<List<StaffRow>>(emptyList()) }
    var form by remember { mutableStateOf(StaffRow(staffId = "", fullName = "")) }
    var busy by remember { mutableStateOf(true) }
    var problem by remember { mutableStateOf("") }

    // The photograph is held here until the record is saved, so backing out of
    // a half-finished form leaves nothing behind -- and so a NEW member of
    // staff gets their picture filed under the number the save hands back.
    var photo by remember { mutableStateOf<String?>(null) }
    var photoChanged by remember { mutableStateOf(false) }
    var photoBusy by remember { mutableStateOf(false) }

    val pick = rememberLauncherForActivityResult(
        ActivityResultContracts.PickVisualMedia(),
    ) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        photoBusy = true
        problem = ""
        scope.launch {
            try {
                // off the main thread: decoding a 12-megapixel photo there
                // drops frames on a cheap handset
                photo = withContext(Dispatchers.Default) { uriToCardPhoto(context, uri) }
                photoChanged = true
            } catch (e: Exception) {
                problem = e.message ?: "That photo could not be read."
            }
            photoBusy = false
        }
    }

    suspend fun load() {
        rows = try {
            repo.listStaff()
        } catch (_: Exception) {
            problem = "Could not read the staff list \u2014 it is visible to the head, " +
                "the accounts user and the office only."
            emptyList()
        }
        busy = false
    }

    LaunchedEffect(Unit) { load() }

    fun fresh() {
        form = StaffRow(staffId = "", fullName = "")
        problem = ""
        photo = null
        photoChanged = false
    }

    AdminScaffold("Staff", if (busy) "Working\u2026" else "${rows.size} record(s)", onBack) {
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                rows.forEach { p ->
                    val pay = payLine(p.payGrade, p.payScale, p.joinScale, p.increments)
                    Row(
                        Modifier.fillMaxWidth()
                            .clickable {
                                form = p
                                problem = ""
                                photo = null
                                photoChanged = false
                                photoBusy = true
                                scope.launch {
                                    photo = runCatching { photos.getStaff(p.staffId) }.getOrNull()
                                    photoBusy = false
                                }
                            }
                            .padding(vertical = 10.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(p.fullName, style = MaterialTheme.typography.bodyLarge)
                            Text(
                                listOfNotNull(
                                    p.designation,
                                    if (p.staffStatus != "ACTIVE") p.staffStatus else null,
                                ).joinToString("  \u00b7  "),
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            val second = listOfNotNull(
                                p.indexNo?.ifBlank { null },
                                p.subjectName?.ifBlank { null },
                                pay.ifBlank { null },
                            ).joinToString("  \u00b7  ")
                            if (second.isNotEmpty()) {
                                Text(
                                    second,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        }
                        Text("edit", color = MaterialTheme.colorScheme.primary)
                    }
                    HorizontalDivider()
                }
                if (!busy && rows.isEmpty()) Text("No staff records yet.")
            }
        }

        Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
            Column(Modifier.padding(16.dp)) {
                Text(
                    if (form.staffId.isNotEmpty()) "Edit staff member" else "New staff member",
                    style = MaterialTheme.typography.titleMedium,
                )
                Text(
                    "This is the staff register. Letting someone sign in is a separate " +
                        "step, on the Users screen.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )

                Row(
                    Modifier.padding(top = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Box(
                        Modifier
                            .size(width = 72.dp, height = 90.dp)
                            .clip(RoundedCornerShape(8.dp))
                            .border(
                                1.dp,
                                MaterialTheme.colorScheme.outlineVariant,
                                RoundedCornerShape(8.dp),
                            ),
                        contentAlignment = Alignment.Center,
                    ) {
                        val shown = remember(photo) { photo?.let { decodePhoto(it) } }
                        when {
                            shown != null -> Image(
                                bitmap = shown.asImageBitmap(),
                                contentDescription = "Staff photo",
                                contentScale = ContentScale.Crop,
                                modifier = Modifier.fillMaxSize(),
                            )
                            photoBusy -> Text("\u2026", style = MaterialTheme.typography.bodySmall)
                            else -> Text(
                                "no photo",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }

                    Column(Modifier.padding(start = 12.dp)) {
                        TextButton(
                            enabled = !photoBusy,
                            onClick = {
                                pick.launch(
                                    PickVisualMediaRequest(
                                        ActivityResultContracts.PickVisualMedia.ImageOnly,
                                    ),
                                )
                            },
                        ) { Text(if (photo == null) "Choose photo" else "Change photo") }

                        if (photo != null) {
                            TextButton(onClick = { photo = null; photoChanged = true }) {
                                Text("Remove")
                            }
                        }
                    }
                }

                Field("Full name", form.fullName) { form = form.copy(fullName = it) }
                Field("Designation", form.designation.orEmpty()) {
                    form = form.copy(designation = it)
                }

                GroupHeading("On paper")
                Field("Index number", form.indexNo.orEmpty()) { form = form.copy(indexNo = it) }
                Field("PDS id", form.pdsId.orEmpty()) { form = form.copy(pdsId = it) }
                Field("Name in Bangla", form.fullNameBn.orEmpty()) {
                    form = form.copy(fullNameBn = it)
                }

                GroupHeading("The job")
                Picker(
                    "Kind of post",
                    listOf("" to "\u2014") + STAFF_TYPES.map {
                        it to it.lowercase().replace('_', '-').replaceFirstChar(Char::uppercase)
                    },
                    form.staffType.orEmpty(),
                ) { form = form.copy(staffType = it.ifBlank { null }) }
                Field("Subject taught", form.subjectName.orEmpty()) {
                    form = form.copy(subjectName = it)
                }
                Field("Joined (YYYY-MM-DD)", form.joinDate.orEmpty()) {
                    form = form.copy(joinDate = it)
                }
                Picker(
                    "Status",
                    STAFF_STATUS.map { it to it.lowercase().replace('_', ' ') },
                    form.staffStatus,
                ) { form = form.copy(staffStatus = it) }
                Note(
                    "The subject here is for the register and the routine. Which papers a " +
                        "teacher may enter MARKS for is set separately, on the Users screen.",
                )

                GroupHeading("Pay scale")
                Field("Pay grade", form.payGrade.orEmpty(), numeric = true) {
                    form = form.copy(payGrade = it)
                }
                Field("Scale on joining", form.joinScale.orEmpty()) {
                    form = form.copy(joinScale = it)
                }
                Field("Scale now", form.payScale.orEmpty()) { form = form.copy(payScale = it) }
                Field(
                    "Increments",
                    if (form.increments > 0) form.increments.toString() else "",
                    numeric = true,
                ) { form = form.copy(increments = it.filter(Char::isDigit).toIntOrNull() ?: 0) }

                // Worked out as it is typed rather than after a save: a scale
                // and an increment count that produce the wrong basic are worth
                // seeing while the salary sheet is still in your hand.
                val typed = form.payScale.orEmpty() + form.joinScale.orEmpty()
                val scale = effectiveScale(form.payScale, form.joinScale)
                if (typed.isNotBlank() && scale == null) {
                    Note("That scale could not be read. Write it as 16000-38640, or just the start.")
                } else if (scale != null) {
                    val basic = basicAfter(scale.start, form.increments, scale.ceiling)
                    Note(
                        if (form.increments > 0) {
                            val top = if (scale.ceiling in 1..basic) " \u2014 the top of the scale" else ""
                            "After ${form.increments} increment(s) on the ${taka(scale.start)} " +
                                "scale, the basic is ${taka(basic)}$top."
                        } else {
                            "The scale starts at ${taka(scale.start)}. Each year of service " +
                                "adds 5%, rounded up to the next ten."
                        },
                    )
                }
                Note(
                    "This records the scale; it does not change what anybody is paid. The " +
                        "figures on a payslip come from the salary structure, under Payroll.",
                )

                GroupHeading("How to reach them")
                Field("Mobile", form.mobileNo.orEmpty(), numeric = true) {
                    form = form.copy(mobileNo = it)
                }
                Field("Email (optional)", form.email.orEmpty()) { form = form.copy(email = it) }
                Field("Home district", form.homeDistrict.orEmpty()) {
                    form = form.copy(homeDistrict = it)
                }
                Field("Address", form.address.orEmpty()) { form = form.copy(address = it) }
                Note(
                    "The email is optional and gives nobody a login. Access is granted on " +
                        "the Users screen, and a staff record without an email simply " +
                        "cannot sign in.",
                )

                GroupHeading("Personal")
                Field("Date of birth (YYYY-MM-DD)", form.dob.orEmpty()) {
                    form = form.copy(dob = it)
                }
                Picker(
                    "Gender",
                    listOf("" to "\u2014", "M" to "Male", "F" to "Female"),
                    form.gender.orEmpty(),
                ) { form = form.copy(gender = it.ifBlank { null }) }
                Field("Blood group", form.bloodGroup.orEmpty()) {
                    form = form.copy(bloodGroup = it)
                }
                Field("NID number", form.nid.orEmpty(), numeric = true) {
                    form = form.copy(nid = it)
                }
                Field("Bank account", form.bankAccount.orEmpty(), numeric = true) {
                    form = form.copy(bankAccount = it)
                }

                Button(
                    enabled = !busy,
                    onClick = {
                        if (form.fullName.isBlank()) {
                            problem = "A staff record needs a name."
                            return@Button
                        }
                        busy = true; problem = ""
                        scope.launch {
                            try {
                                val id = repo.saveStaff(form)

                                // After the record, never before: a new member
                                // of staff has no number to file a photograph
                                // under until the save has handed one back.
                                if (photoChanged) {
                                    val jpeg = photo
                                    if (jpeg != null) photos.saveStaff(id, jpeg, email)
                                    else photos.removeStaff(id)
                                }

                                fresh()
                                load()
                            } catch (_: Exception) {
                                problem = REFUSED
                                busy = false
                            }
                        }
                    },
                    modifier = Modifier.padding(top = 18.dp),
                ) { Text(if (busy) "Saving\u2026" else "Save staff member") }

                if (form.staffId.isNotEmpty()) {
                    TextButton(onClick = { fresh() }) { Text("cancel") }
                }
                Problem(problem)
            }
        }
    }
}

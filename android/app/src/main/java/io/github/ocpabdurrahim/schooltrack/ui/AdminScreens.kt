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
import io.github.ocpabdurrahim.schooltrack.data.AppLang
import io.github.ocpabdurrahim.schooltrack.data.ClassUse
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
                AppI18n.tr(subtitle, lang),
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
    val lang by AppI18n.lang.collectAsState()
    OutlinedTextField(
        value = value,
        onValueChange = onChange,
        label = { Text(AppI18n.tr(label, lang)) },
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
    val lang by AppI18n.lang.collectAsState()
    var open by remember { mutableStateOf(false) }
    ExposedDropdownMenuBox(
        expanded = open,
        onExpandedChange = { open = !open },
        modifier = modifier.fillMaxWidth().padding(top = 8.dp),
    ) {
        val selectedText = options.firstOrNull { it.first == selected }?.second ?: ""
        OutlinedTextField(
            value = AppI18n.tr(selectedText, lang),
            onValueChange = {},
            readOnly = true,
            label = { Text(AppI18n.tr(label, lang)) },
            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = open) },
            modifier = Modifier.menuAnchor(MenuAnchorType.PrimaryNotEditable).fillMaxWidth(),
        )
        ExposedDropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            options.forEach { (value, text) ->
                DropdownMenuItem(text = { Text(AppI18n.tr(text, lang)) }, onClick = { onPick(value); open = false })
            }
        }
    }
}

@Composable
fun Problem(text: String) {
    val lang by AppI18n.lang.collectAsState()
    if (text.isNotEmpty()) {
        Text(
            AppI18n.tr(text, lang),
            color = MaterialTheme.colorScheme.error,
            style = MaterialTheme.typography.bodyMedium,
            modifier = Modifier.padding(top = 10.dp),
        )
    }
}

// ===========================================================================
// shared UI localization helpers

internal fun trClassDisplay(
    className: String,
    section: String,
    displayName: String,
    lang: AppLang,
): String {
    if (lang == AppLang.EN) return displayName
    if (className.isNotBlank()) {
        val clsBn = AppI18n.trClassName(className, lang)
        return if (section.isNotBlank()) "$clsBn - ${AppI18n.tr(section, lang)}" else clsBn
    }
    return AppI18n.trClassName(displayName, lang)
}

internal fun trPayLine(
    payGrade: String?,
    payScale: String?,
    joinScale: String?,
    increments: Int,
    lang: AppLang,
): String {
    val line = payLine(payGrade, payScale, joinScale, increments)
    if (lang == AppLang.EN || line.isBlank()) return line
    val bn = line
        .replace(Regex("\\bGrade\\s+"), "গ্রেড ")
        .replace(Regex("\\s+scale\\b"), " স্কেল")
        .replace(Regex("\\s+increments?\\b"), " ইনক্রিমেন্ট")
        .replace(Regex("\\bbasic\\s+"), "মূল বেতন ")
    return AppI18n.toBanglaDigits(bn)
}

private fun trClassRefusedBn(use: ClassUse): String {
    val parts = buildList {
        if (use.students > 0) add("${AppI18n.fmtNum(use.students, AppLang.BN)} জন শিক্ষার্থী")
        if (use.results > 0) add("${AppI18n.fmtNum(use.results, AppLang.BN)}টি ফলাফল")
        if (use.attendance > 0) add("${AppI18n.fmtNum(use.attendance, AppLang.BN)}টি উপস্থিতি")
        if (use.routine > 0) add("${AppI18n.fmtNum(use.routine, AppLang.BN)}টি পরীক্ষার রুটিন")
    }
    return "এই শাখায় এখনও ${parts.joinToString(" ও ")} রয়েছে। মুছে ফেললে সেগুলো অস্তিত্বহীন শাখার সাথে যুক্ত হয়ে পড়বে। এর বদলে \"সক্রিয় আছে\" টিকটি তুলে দিন: এটি তালিকা থেকে সরে যাবে, কিন্তু সব রেকর্ড ঠিক থাকবে।"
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
    val lang by AppI18n.lang.collectAsState()
    val refusedText = AppI18n.bi(
        REFUSED,
        "সংরক্ষণ প্রত্যাখ্যাত হয়েছে। আপনার অ্যাকাউন্ট থেকে এটি পরিবর্তন করার অনুমতি নেই।",
        lang,
    )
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

    AdminScaffold(
        AppI18n.tr("School setup", lang),
        AppI18n.bi("The name and session shown on every screen", "প্রতিটি পর্দায় প্রদর্শিত বিদ্যালয়ের নাম ও শিক্ষাবর্ষ", lang),
        onBack,
    ) {
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Field(AppI18n.bi("School name", "বিদ্যালয়ের নাম (ইংরেজি)", lang), s.instituteName) {
                    s = s.copy(instituteName = it)
                }
                Field(AppI18n.bi("School name (Bangla / বাংলা)", "বিদ্যালয়ের নাম (বাংলা)", lang), s.instituteNameBn.orEmpty()) {
                    s = s.copy(instituteNameBn = it)
                }
                Field(AppI18n.tr("Session", lang), s.sessionLabel.orEmpty()) { s = s.copy(sessionLabel = it) }
                Field(AppI18n.bi("Address", "ঠিকানা (ইংরেজি)", lang), s.address.orEmpty()) {
                    s = s.copy(address = it)
                }
                Field(AppI18n.bi("Address (Bangla / বাংলা)", "ঠিকানা (বাংলা)", lang), s.addressBn.orEmpty()) {
                    s = s.copy(addressBn = it)
                }
                Field(AppI18n.bi("EIIN", "ইআইআইএন (EIIN)", lang), s.eiin.orEmpty()) { s = s.copy(eiin = it) }
                Field(AppI18n.bi("Head teacher", "প্রধান শিক্ষক", lang), s.headTeacher.orEmpty()) {
                    s = s.copy(headTeacher = it)
                }

                Text(
                    AppI18n.bi("Weekend days", "সাপ্তাহিক ছুটির দিন", lang),
                    style = MaterialTheme.typography.labelMedium,
                    modifier = Modifier.padding(top = 14.dp),
                )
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
                            label = { Text(AppI18n.trDay(d, lang)) },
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
                        AppI18n.bi(
                            "Auto-reset attendance summaries every 1 January",
                            "প্রতি ১ জানুয়ারি উপস্থিতির সারসংক্ষেপ স্বয়ংক্রিয়ভাবে রিসেট করুন",
                            lang,
                        ),
                        style = MaterialTheme.typography.bodyMedium,
                    )
                }

                Field(
                    AppI18n.bi(
                        "Attendance start date (optional, YYYY-MM-DD)",
                        "উপস্থিতি শুরুর তারিখ (ঐচ্ছিক, YYYY-MM-DD)",
                        lang,
                    ),
                    s.attendanceStartDate.orEmpty(),
                ) { s = s.copy(attendanceStartDate = it) }
                if (!s.attendanceStartDate.isNullOrBlank()) {
                    TextButton(onClick = { s = s.copy(attendanceStartDate = null) }) {
                        Text(AppI18n.bi("Clear start date", "শুরুর তারিখ মুছুন", lang))
                    }
                }

                HorizontalDivider(Modifier.padding(vertical = 12.dp))
                Text(
                    AppI18n.bi(
                        "Government female tuition scholarship",
                        "সরকারি ছাত্রী উপবৃত্তি (বেতন মওকুফ)",
                        lang,
                    ),
                    style = MaterialTheme.typography.titleSmall,
                )
                Text(
                    AppI18n.bi(
                        "Waives monthly tuition fee (Scholarship) for every female student across " +
                            "Collect Fee, Dues, and Fee Statements while keeping Exam, Session, Lab, " +
                            "and Fine fees intact.",
                        "সকল ছাত্রীর মাসিক বেতন (উপবৃত্তি) ফি আদায়, বকেয়া ও ফি বিবরণীতে মওকুফ থাকবে; " +
                            "তবে পরীক্ষা, সেশন, ল্যাব ও জরিমানা ফি বহাল থাকবে।",
                        lang,
                    ),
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
                        AppI18n.bi(
                            "Waive monthly tuition fee for all female students",
                            "সকল ছাত্রীর মাসিক বেতন মওকুফ করুন",
                            lang,
                        ),
                        style = MaterialTheme.typography.bodyMedium,
                    )
                }
                if (s.femaleScholarshipEnabled) {
                    Field(
                        AppI18n.bi(
                            "Apply from session (e.g. 2027 — leave blank for all sessions)",
                            "কোন শিক্ষাবর্ষ থেকে প্রযোজ্য (যেমন ২০২৭ — সব বর্ষের জন্য খালি রাখুন)",
                            lang,
                        ),
                        s.femaleScholarshipFrom.orEmpty(),
                        numeric = true,
                    ) { s = s.copy(femaleScholarshipFrom = it) }
                }

                Button(
                    enabled = !busy,
                    onClick = {
                        busy = true; note = ""; problem = ""
                        scope.launch {
                            try {
                                repo.saveSettings(s)
                                note = AppI18n.bi("Saved.", "সংরক্ষিত হয়েছে।", lang)
                            }
                            catch (_: Exception) { problem = refusedText }
                            busy = false
                        }
                    },
                    modifier = Modifier.padding(top = 14.dp),
                ) {
                    Text(
                        if (busy) AppI18n.tr("Saving…", lang)
                        else AppI18n.bi("Save settings", "সেটিংস সংরক্ষণ করুন", lang),
                    )
                }

                if (note.isNotEmpty()) {
                    Text(note, color = MaterialTheme.colorScheme.primary,
                         modifier = Modifier.padding(top = 8.dp))
                }
                Problem(problem)
            }
        }

        Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
            Column(Modifier.padding(16.dp)) {
                Text(
                    AppI18n.bi("Reset recorded attendance", "সংরক্ষিত উপস্থিতি রিসেট করুন", lang),
                    style = MaterialTheme.typography.titleMedium,
                )
                Text(
                    AppI18n.bi(
                        "Clears demo or earlier attendance marks so students start fresh. " +
                            "Leave dates empty (YYYY-MM-DD) to delete all recorded marks for the chosen scope.",
                        "ডেমো বা পূর্ববর্তী উপস্থিতির তথ্য মুছে নতুন করে শুরু করুন। " +
                            "নির্ধারিত পরিসরের সব তথ্য মুছতে তারিখ খালি রাখুন (YYYY-MM-DD)।",
                        lang,
                    ),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 6.dp, bottom = 10.dp),
                )

                ExposedDropdownMenuBox(
                    expanded = resetExpanded,
                    onExpandedChange = { resetExpanded = !resetExpanded },
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    val chosenName = allClasses.firstOrNull { it.classId == resetClassId }?.let {
                        trClassDisplay(it.className, it.section, it.displayName, lang)
                    } ?: AppI18n.bi("All sections", "সকল শাখা", lang)
                    OutlinedTextField(
                        value = chosenName,
                        onValueChange = {},
                        readOnly = true,
                        label = { Text(AppI18n.tr("Section", lang)) },
                        trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = resetExpanded) },
                        modifier = Modifier.menuAnchor(MenuAnchorType.PrimaryNotEditable).fillMaxWidth(),
                    )
                    ExposedDropdownMenu(
                        expanded = resetExpanded,
                        onDismissRequest = { resetExpanded = false },
                    ) {
                        DropdownMenuItem(
                            text = { Text(AppI18n.bi("All sections", "সকল শাখা", lang)) },
                            onClick = {
                                resetClassId = ""
                                resetExpanded = false
                                confirmResetAtt = false
                            },
                        )
                        allClasses.forEach { c ->
                            DropdownMenuItem(
                                text = { Text(trClassDisplay(c.className, c.section, c.displayName, lang)) },
                                onClick = {
                                    resetClassId = c.classId
                                    resetExpanded = false
                                    confirmResetAtt = false
                                },
                            )
                        }
                    }
                }

                Field(
                    AppI18n.bi("From date (optional, YYYY-MM-DD)", "শুরুর তারিখ (ঐচ্ছিক, YYYY-MM-DD)", lang),
                    resetFrom,
                ) {
                    resetFrom = it; confirmResetAtt = false
                }
                Field(
                    AppI18n.bi("To date (optional, YYYY-MM-DD)", "শেষ তারিখ (ঐচ্ছিক, YYYY-MM-DD)", lang),
                    resetTo,
                ) {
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
                                        AppI18n.bi(
                                            "Cleared ${res.deletedMarks} mark(s) and ${res.deletedSessions} day register(s).",
                                            "${AppI18n.fmtNum(res.deletedMarks, lang)}টি উপস্থিতি ও ${AppI18n.fmtNum(res.deletedSessions, lang)}টি দৈনিক হাজিরা মুছে ফেলা হয়েছে।",
                                            lang,
                                        )
                                    } else {
                                        AppI18n.bi(
                                            "No matching attendance marks were found.",
                                            "মিলে যায় এমন কোনো উপস্থিতি পাওয়া যায়নি।",
                                            lang,
                                        )
                                    }
                                } catch (_: Exception) {
                                    resetAttProblem = refusedText
                                }
                                resetAttBusy = false
                            }
                        },
                    ) {
                        Text(
                            when {
                                resetAttBusy -> AppI18n.bi("Resetting…", "রিসেট হচ্ছে…", lang)
                                confirmResetAtt -> AppI18n.bi("Tap again to confirm reset", "রিসেট নিশ্চিত করতে আবার ট্যাপ করুন", lang)
                                else -> AppI18n.bi("Reset attendance", "উপস্থিতি রিসেট করুন", lang)
                            },
                        )
                    }
                    if (confirmResetAtt && !resetAttBusy) {
                        TextButton(onClick = { confirmResetAtt = false }) { Text(AppI18n.tr("Cancel", lang)) }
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
                Text(
                    AppI18n.bi("Reading mark sheets", "নম্বরপত্র স্ক্যান (AI)", lang),
                    style = MaterialTheme.typography.titleMedium,
                )
                Text(
                    AppI18n.bi(
                        "A Gemini key lets the app read a photographed mark sheet. Without " +
                            "one, marks are typed in as before and nothing else changes. Make " +
                            "a key at aistudio.google.com/apikey.",
                        "একটি Gemini কী থাকলে অ্যাপটি ছবি তোলা নম্বরপত্র পড়তে পারে। কী না থাকলে " +
                            "আগের মতোই হাতে নম্বর লিখতে হবে। aistudio.google.com/apikey থেকে কী তৈরি করুন।",
                        lang,
                    ),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 6.dp),
                )
                Text(
                    AppI18n.bi(
                        "The key is stored in this school's own database, where only an " +
                            "administrator or a teacher can reach it — never in the app's " +
                            "code, which is public. A photographed sheet is sent to Google " +
                            "to be read.",
                        "কী-টি শুধু এই বিদ্যালয়ের ডাটাবেজে সংরক্ষিত থাকে যেখানে কেবল অ্যাডমিন বা শিক্ষক " +
                            "পৌঁছাতে পারেন — অ্যাপের কোডে নয়। ছবি তোলা শিটটি পড়ার জন্য গুগলে পাঠানো হয়।",
                        lang,
                    ),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 6.dp, bottom = 10.dp),
                )

                Text(
                    if (keyOnFile.isEmpty()) {
                        AppI18n.bi(
                            "No key yet. Mark sheets cannot be scanned.",
                            "এখনও কোনো কী নেই। নম্বরপত্র স্ক্যান করা যাবে না।",
                            lang,
                        )
                    } else {
                        AppI18n.bi("Key on file: ", "সংরক্ষিত কী: ", lang) + maskKey(keyOnFile) +
                            if (model.isNotEmpty()) {
                                AppI18n.bi("  ·  read by ", "  ·  মডেল: ", lang) + model
                            } else ""
                    },
                    style = MaterialTheme.typography.bodyMedium,
                )

                Field(
                    label = if (keyOnFile.isEmpty()) {
                        AppI18n.bi("Paste the key", "কী পেস্ট করুন", lang)
                    } else {
                        AppI18n.bi("Replace the key", "কী পরিবর্তন করুন", lang)
                    },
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
                                            AppI18n.bi(
                                                "That key works, but has no model on it that " +
                                                    "can read a picture.",
                                                "কী-টি সঠিক, তবে ছবি পড়তে পারে এমন কোনো মডেল এতে নেই।",
                                                lang,
                                            ),
                                        )
                                    }
                                    val picked = ranked.first()
                                    integrations.save(
                                        apiKey = key, model = picked, models = ranked,
                                    )
                                    keyOnFile = key; model = picked; newKey = ""
                                    // The runners-up matter to say out loud: the
                                    // best model is also the busiest.
                                    keyNote = AppI18n.bi(
                                        "Saved, and checked against Google. " +
                                            "Sheets will be read by " + picked +
                                            if (ranked.size > 1) {
                                                ", falling back to " +
                                                    ranked.drop(1).joinToString(", ") + " if it is busy."
                                            } else {
                                                ". It is the only model on this key that can read a picture."
                                            },
                                        "সংরক্ষণ ও গুগলের মাধ্যমে যাচাই সম্পন্ন হয়েছে। শিট পড়বে $picked" +
                                            if (ranked.size > 1) {
                                                ", এবং ব্যস্ত থাকলে বিকল্প হিসেবে ${ranked.drop(1).joinToString(", ")} ব্যবহার হবে।"
                                            } else {
                                                "। এই কী-তে ছবি পড়ার জন্য এটিই একমাত্র মডেল।"
                                            },
                                        lang,
                                    )
                                } catch (e: Exception) {
                                    keyProblem = e.message ?: AppI18n.bi(
                                        "That key could not be checked.",
                                        "কী-টি যাচাই করা যায়নি।",
                                        lang,
                                    )
                                }
                                keyBusy = false
                            }
                        },
                    ) {
                        Text(
                            if (keyBusy) AppI18n.bi("Checking…", "যাচাই হচ্ছে…", lang)
                            else AppI18n.bi("Save and check the key", "কী সংরক্ষণ ও যাচাই করুন", lang),
                        )
                    }

                    if (keyOnFile.isNotEmpty()) {
                        OutlinedButton(
                            enabled = !keyBusy,
                            onClick = {
                                keyBusy = true; keyNote = ""; keyProblem = ""
                                scope.launch {
                                    try {
                                        integrations.save(apiKey = "", model = "")
                                        keyOnFile = ""; model = ""; newKey = ""
                                        keyNote = AppI18n.bi(
                                            "Removed. Mark sheets can no longer be scanned.",
                                            "মুছে ফেলা হয়েছে। নম্বরপত্র আর স্ক্যান করা যাবে না।",
                                            lang,
                                        )
                                    } catch (_: Exception) {
                                        keyProblem = refusedText
                                    }
                                    keyBusy = false
                                }
                            },
                        ) { Text(AppI18n.tr("Remove", lang)) }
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
                Text(
                    AppI18n.bi("Start a new session", "নতুন শিক্ষাবর্ষ শুরু করুন", lang),
                    style = MaterialTheme.typography.titleMedium,
                )
                Text(
                    AppI18n.bi(
                        "Keeps past fee receipts, dues, attendance, exam marks, and tabulation " +
                            "sheets intact while copying rates, creating exams, and moving " +
                            "active classes up top-down.",
                        "আগের ফি রসিদ, বকেয়া, উপস্থিতি, নম্বর ও ট্যাবুলেশন শিট অক্ষুণ্ণ রেখে " +
                            "ফি হার কপি, পরীক্ষা তৈরি ও সক্রিয় শ্রেণিসমূহকে ওপরের শ্রেণিতে উত্তীর্ণ করে।",
                        lang,
                    ),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 6.dp),
                )
                OutlinedButton(
                    onClick = onNewSession,
                    modifier = Modifier.padding(top = 10.dp),
                ) { Text(AppI18n.bi("Start a new session…", "নতুন শিক্ষাবর্ষ শুরু করুন…", lang)) }
            }
        }

        // Last on the screen, and it only OPENS the reset: that screen counts
        // what would go, insists on a backup and makes the school's name be
        // typed. Nothing here deletes anything.
        Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
            Column(Modifier.padding(16.dp)) {
                Text(
                    AppI18n.bi("Start a new school", "নতুন বিদ্যালয় শুরু করুন", lang),
                    style = MaterialTheme.typography.titleMedium,
                )
                Text(
                    AppI18n.bi(
                        "Clears the students, marks, attendance and money — everything, or just " +
                            "the records, keeping the classes and subjects. Your sign-in, the " +
                            "school's name and the Gemini key are kept either way, so you are " +
                            "not locked out. The next screen counts what would go and saves a " +
                            "backup first; nothing is deleted until you type the school's name.",
                        "শিক্ষার্থী, নম্বর, উপস্থিতি ও আর্থিক হিসাব মুছে দেয় — সবকিছু, অথবা শ্রেণি ও বিষয় রেখে " +
                            "শুধু রেকর্ড। আপনার সাইন-ইন, বিদ্যালয়ের নাম ও Gemini কী উভয় ক্ষেত্রেই অক্ষুণ্ণ থাকবে। " +
                            "পরবর্তী পর্দায় মুছে ফেলার আগে ব্যাকআপ সংরক্ষণ ও বিদ্যালয়ের নাম টাইপ করে নিশ্চিত করতে হবে।",
                        lang,
                    ),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 6.dp),
                )
                OutlinedButton(
                    onClick = onReset,
                    modifier = Modifier.padding(top = 10.dp),
                ) { Text(AppI18n.bi("Start a new school…", "নতুন বিদ্যালয় শুরু করুন…", lang)) }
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
    val lang by AppI18n.lang.collectAsState()
    AdminScaffold(
        title = AppI18n.tr("App update", lang),
        subtitle = AppI18n.bi(
            "Keep SchoolTrack up to date automatically on this phone",
            "এই ফোনে স্কুলট্র্যাক স্বয়ংক্রিয়ভাবে হালনাগাদ রাখুন",
            lang,
        ),
        onBack = onBack,
    ) {
        UpdateCard()
    }
}

@Composable
fun UpdateCard() {
    val lang by AppI18n.lang.collectAsState()
    val context = LocalContext.current
    val app = context.applicationContext as SchoolTrackApp
    val updater = app.updater
    val state by updater.state.collectAsState()
    val scope = rememberCoroutineScope()
    var auto by remember { mutableStateOf(updater.autoUpdate) }

    Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
        Column(Modifier.padding(16.dp)) {
            Text(AppI18n.bi("This version", "বর্তমান সংস্করণ", lang), style = MaterialTheme.typography.titleMedium)
            Text(
                AppI18n.bi(
                    "SchoolTrack " + updater.currentVersion,
                    "স্কুলট্র্যাক ${AppI18n.fmtNum(updater.currentVersion, lang)}",
                    lang,
                ),
                style = MaterialTheme.typography.bodyMedium,
                modifier = Modifier.padding(top = 4.dp),
            )

            Text(
                when (val st = state) {
                    is UpdateState.Checking -> AppI18n.bi("Looking for a newer version…", "নতুন সংস্করণ খোঁজা হচ্ছে…", lang)
                    is UpdateState.Downloading ->
                        AppI18n.bi(
                            "Downloading " + st.release.version + " — " + (st.progress * 100).toInt() + "%",
                            "${AppI18n.fmtNum(st.release.version, lang)} ডাউনলোড হচ্ছে — ${AppI18n.fmtNum((st.progress * 100).toInt(), lang)}%",
                            lang,
                        )
                    is UpdateState.Ready ->
                        AppI18n.bi(
                            "Version " + st.release.version + " is ready to install.",
                            "সংস্করণ ${AppI18n.fmtNum(st.release.version, lang)} ইনস্টল করার জন্য প্রস্তুত।",
                            lang,
                        )
                    is UpdateState.Installing -> AppI18n.bi(
                        "Installing " + st.release.version + "…",
                        "${AppI18n.fmtNum(st.release.version, lang)} ইনস্টল হচ্ছে…",
                        lang,
                    )
                    is UpdateState.UpToDate -> AppI18n.bi("Up to date.", "সর্বশেষ সংস্করণ চলছে।", lang)
                    is UpdateState.Failed -> st.message
                    UpdateState.Idle -> AppI18n.bi(
                        "Checks for a new version when the app opens.",
                        "অ্যাপ খোলার সময় নতুন সংস্করণ পরীক্ষা করে।",
                        lang,
                    )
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
                ) { Text(AppI18n.bi("Install now", "এখনই ইনস্টল করুন", lang)) }
            } else {
                OutlinedButton(
                    onClick = { scope.launch { updater.checkAndDownload(userAsked = true) } },
                    enabled = state !is UpdateState.Checking && state !is UpdateState.Downloading,
                    modifier = Modifier.padding(top = 10.dp),
                ) { Text(AppI18n.bi("Check for an update", "আপডেট পরীক্ষা করুন", lang)) }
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
                    AppI18n.bi("Update by itself", "স্বয়ংক্রিয়ভাবে আপডেট করুন", lang),
                    style = MaterialTheme.typography.bodySmall,
                )
            }

            if (!updater.canInstall()) {
                // Android refuses an install from an app the user has not
                // allowed to install things, and says nothing about why.
                Text(
                    AppI18n.bi(
                        "Android needs permission once so SchoolTrack can install updates automatically.",
                        "স্বয়ংক্রিয়ভাবে আপডেট ইনস্টল করতে একবার অ্যান্ড্রয়েড অনুমতি প্রয়োজন।",
                        lang,
                    ),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.error,
                    modifier = Modifier.padding(top = 6.dp),
                )
                OutlinedButton(
                    onClick = { updater.openInstallPermissionSettings() },
                    modifier = Modifier.padding(top = 8.dp),
                ) { Text(AppI18n.bi("Allow updates in Settings", "সেটিংসে আপডেটের অনুমতি দিন", lang)) }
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
    val lang by AppI18n.lang.collectAsState()
    val refusedText = AppI18n.bi(
        REFUSED,
        "সংরক্ষণ প্রত্যাখ্যাত হয়েছে। আপনার অ্যাকাউন্ট থেকে এটি পরিবর্তন করার অনুমতি নেই।",
        lang,
    )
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
        AppI18n.tr("Classes and sections", lang),
        if (busy) AppI18n.tr("Working…", lang) else AppI18n.bi("${rows.size} section(s)", "${AppI18n.fmtNum(rows.size, lang)}টি শাখা", lang),
        onBack,
    ) {
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                rows.forEach { c ->
                    val displayLabel = trClassDisplay(c.className, c.section, c.displayName, lang)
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
                            Text(displayLabel, style = MaterialTheme.typography.bodyLarge)
                            Text(
                                c.classId + (if (!c.active) "  ·  " + AppI18n.bi("retired", "নিষ্ক্রিয়", lang) else ""),
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            // Named or not is worth seeing at a glance: an
                            // unnamed section is one whose register only an
                            // administrator can take.
                            val ctName = classTeacherName(c.classTeacher, staff)
                            Text(
                                if (ctName.isNotEmpty()) {
                                    AppI18n.bi("Class teacher: $ctName", "শ্রেণি শিক্ষক: $ctName", lang)
                                } else {
                                    AppI18n.bi("No class teacher", "শ্রেণি শিক্ষক নেই", lang)
                                },
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(AppI18n.bi("edit", "সম্পাদনা", lang), color = MaterialTheme.colorScheme.primary)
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
                                                is Removal.Allowed -> {
                                                    val warnText = if (lang == AppLang.BN && last) {
                                                        "এটি এই শ্রেণির একমাত্র শাখা। এতে পড়ানো বিষয়সমূহ এবং নির্ধারিত ফি-হার শাখার বদলে শ্রেণির নামে সংরক্ষিত থাকে, তাই নতুন শাখা যোগ না করা পর্যন্ত সেগুলো শাখাবিহীন শ্রেণির নামে থেকে যাবে।"
                                                    } else {
                                                        v.warning
                                                    }
                                                    removing = c to warnText
                                                }
                                                is Removal.Refused -> {
                                                    blocked = if (lang == AppLang.BN) trClassRefusedBn(use) else v.reason
                                                }
                                            }
                                        } catch (_: Exception) {
                                            blocked = AppI18n.bi(
                                                "Could not check that section. Only an administrator may change the class list.",
                                                "শাখাটি যাচাই করা যায়নি। শুধু অ্যাডমিন শ্রেণি তালিকা পরিবর্তন করতে পারেন।",
                                                lang,
                                            )
                                        }
                                        checking = ""
                                    }
                                },
                            ) {
                                Text(
                                    if (checking == c.classId) AppI18n.bi("checking…", "যাচাই হচ্ছে…", lang)
                                    else AppI18n.bi("remove", "মুছুন", lang),
                                )
                            }
                        }
                    }
                    HorizontalDivider()
                }
                if (!busy && rows.isEmpty()) {
                    Text(
                        AppI18n.bi(
                            "No sections yet. Students cannot be added until a section exists to put them in.",
                            "এখনও কোনো শাখা নেই। অন্তত একটি শাখা তৈরি না করা পর্যন্ত শিক্ষার্থী যোগ করা যাবে না।",
                            lang,
                        ),
                        style = MaterialTheme.typography.bodyMedium,
                    )
                }

                // Removal is two steps on purpose. The first reads what points
                // at the section; this is the second, and it names the section
                // in full rather than asking "are you sure", because "are you
                // sure" is read as "press yes".
                removing?.let { (row, warning) ->
                    val rowDisplay = trClassDisplay(row.className, row.section, row.displayName, lang)
                    Text(
                        AppI18n.bi(
                            "Remove ${row.displayName}? Nothing points at it — no students, " +
                                "no marks, no attendance — so it can go. This cannot be undone, " +
                                "and the section would have to be added again by hand.",
                            "$rowDisplay মুছে ফেলবেন? এর সাথে কোনো শিক্ষার্থী, নম্বর বা উপস্থিতি যুক্ত নেই — " +
                                "তাই এটি মুছে ফেলা যাবে। এটি পূর্বাবস্থায় ফেরানো যাবে না, পরে আবার হাতে যোগ করতে হবে।",
                            lang,
                        ),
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
                                        blocked = AppI18n.bi(
                                            "That removal was refused. Only an administrator may change the class list.",
                                            "মুছে ফেলা প্রত্যাখ্যাত হয়েছে। শুধু অ্যাডমিন শ্রেণি তালিকা পরিবর্তন করতে পারেন।",
                                            lang,
                                        )
                                        busy = false
                                    }
                                }
                            },
                        ) {
                            Text(
                                if (busy) AppI18n.bi("Removing…", "মুছে ফেলা হচ্ছে…", lang)
                                else AppI18n.bi("Yes, remove ${row.displayName}", "হ্যাঁ, $rowDisplay মুছুন", lang),
                            )
                        }
                        TextButton(onClick = { removing = null }) {
                            Text(AppI18n.bi("keep it", "রেখে দিন", lang))
                        }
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
                    if (editingId != null) AppI18n.bi("Edit section", "শাখা সম্পাদনা", lang)
                    else AppI18n.bi("New section", "নতুন শাখা", lang),
                    style = MaterialTheme.typography.titleMedium,
                )
                Text(
                    editingId ?: classIdFor(className, section).ifBlank {
                        AppI18n.bi("the id is made from the name", "নাম থেকে আইডি স্বয়ংক্রিয়ভাবে তৈরি হবে", lang)
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )

                Field(AppI18n.bi("Class name", "শ্রেণির নাম", lang), className) { className = it }
                Field(AppI18n.bi("Section (optional)", "শাখা (ঐচ্ছিক)", lang), section) { section = it }
                Field(AppI18n.bi("Order", "ক্রম", lang), order, numeric = true) { order = it }

                // Whoever takes this section's first period, and so its
                // attendance. They become the only TEACHER who can mark this
                // register; an admin can always mark it, for the days the
                // class teacher is away.
                Picker(
                    label = AppI18n.tr("Class teacher", lang),
                    options = listOf("" to AppI18n.bi("Nobody yet", "এখনও কেউ নেই", lang)) +
                        staff.filter { it.active }.map {
                            it.email to it.name.ifBlank { it.email } +
                                (if (it.role == "ADMIN") AppI18n.bi(" (admin)", " (অ্যাডমিন)", lang) else "")
                        },
                    selected = classTeacher,
                ) { classTeacher = it }
                Text(
                    AppI18n.bi(
                        "Takes the first period, and so the register. They will be the only " +
                            "teacher who can mark it — an administrator always can.",
                        "প্রথম ক্লাস ও দৈনিক হাজিরা নেবেন। তিনিই একমাত্র শিক্ষক যিনি এই শাখার উপস্থিতি নিতে পারবেন — অ্যাডমিন সবসময় নিতে পারেন।",
                        lang,
                    ),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 6.dp),
                )

                Row(
                    Modifier.fillMaxWidth().padding(top = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Checkbox(checked = active, onCheckedChange = { active = it })
                    Text(AppI18n.bi("In use", "সক্রিয় আছে", lang))
                }

                Button(
                    enabled = !busy,
                    onClick = {
                        if (className.isBlank()) {
                            problem = AppI18n.bi("A class needs a name.", "শ্রেণির নাম দেওয়া আবশ্যক।", lang)
                            return@Button
                        }
                        val id = editingId ?: classIdFor(className, section)
                        if (editingId == null && rows.any { it.classId == id }) {
                            problem = AppI18n.bi(
                                "There is already a class/section with the id $id.",
                                "$id আইডি-সহ একটি শ্রেণি/শাখা আগে থেকেই রয়েছে।",
                                lang,
                            )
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
                                problem = refusedText
                                busy = false
                            }
                        }
                    },
                    modifier = Modifier.padding(top = 12.dp),
                ) {
                    Text(
                        if (busy) AppI18n.tr("Saving…", lang)
                        else AppI18n.bi("Save section", "শাখা সংরক্ষণ করুন", lang),
                    )
                }

                if (editingId != null) {
                    TextButton(onClick = { clear(); problem = "" }) { Text(AppI18n.tr("Cancel", lang)) }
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
    val lang by AppI18n.lang.collectAsState()
    val refusedText = AppI18n.bi(
        REFUSED,
        "সংরক্ষণ প্রত্যাখ্যাত হয়েছে। আপনার অ্যাকাউন্ট থেকে এটি পরিবর্তন করার অনুমতি নেই।",
        lang,
    )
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
                problem = e.message ?: AppI18n.bi("That photo could not be read.", "ছবিটি পড়া যায়নি।", lang)
            }
            photoBusy = false
        }
    }

    suspend fun load() {
        rows = try {
            repo.listStaff()
        } catch (_: Exception) {
            problem = AppI18n.bi(
                "Could not read the staff list \u2014 it is visible to the head, the accounts user and the office only.",
                "শিক্ষক-কর্মচারীর তালিকা পড়া যায়নি — এটি কেবল প্রধান শিক্ষক, হিসাবরক্ষক ও অফিসের জন্য দৃশ্যমান।",
                lang,
            )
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

    AdminScaffold(
        AppI18n.tr("Staff", lang),
        if (busy) AppI18n.tr("Working…", lang)
        else AppI18n.bi("${rows.size} record(s)", "${AppI18n.fmtNum(rows.size, lang)} জন শিক্ষক-কর্মচারী", lang),
        onBack,
    ) {
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                rows.forEach { p ->
                    val pay = trPayLine(p.payGrade, p.payScale, p.joinScale, p.increments, lang)
                    val statusLabel = when (p.staffStatus) {
                        "ACTIVE" -> null
                        "ON_LEAVE" -> AppI18n.bi("on leave", "ছুটিতে", lang)
                        "LEFT" -> AppI18n.bi("left", "চলে গেছেন", lang)
                        else -> p.staffStatus
                    }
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
                            Text(
                                AppI18n.studentDisplayName(p.fullName, p.fullNameBn, lang),
                                style = MaterialTheme.typography.bodyLarge,
                            )
                            Text(
                                listOfNotNull(
                                    p.designation,
                                    statusLabel,
                                ).joinToString("  \u00b7  "),
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            val second = listOfNotNull(
                                p.indexNo?.ifBlank { null }?.let { AppI18n.fmtNum(it, lang) },
                                p.subjectName?.ifBlank { null }?.let { AppI18n.subjectDisplayName(it, null, lang) },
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
                        Text(AppI18n.bi("edit", "সম্পাদনা", lang), color = MaterialTheme.colorScheme.primary)
                    }
                    HorizontalDivider()
                }
                if (!busy && rows.isEmpty()) {
                    Text(AppI18n.bi("No staff records yet.", "এখনও কোনো শিক্ষক-কর্মচারীর তথ্য নেই।", lang))
                }
            }
        }

        Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
            Column(Modifier.padding(16.dp)) {
                Text(
                    if (form.staffId.isNotEmpty()) AppI18n.bi("Edit staff member", "তথ্য সম্পাদনা", lang)
                    else AppI18n.bi("New staff member", "নতুন শিক্ষক-কর্মচারী", lang),
                    style = MaterialTheme.typography.titleMedium,
                )
                Text(
                    AppI18n.bi(
                        "This is the staff register. Letting someone sign in is a separate " +
                            "step, on the Users screen.",
                        "এটি শিক্ষক-কর্মচারীর রেজিস্টার। কাউকে সাইন-ইন অনুমতি দেওয়া একটি আলাদা ধাপ, যা ব্যবহারকারী পর্দায় করতে হয়।",
                        lang,
                    ),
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
                                contentDescription = AppI18n.bi("Staff photo", "শিক্ষক/কর্মচারীর ছবি", lang),
                                contentScale = ContentScale.Crop,
                                modifier = Modifier.fillMaxSize(),
                            )
                            photoBusy -> Text("\u2026", style = MaterialTheme.typography.bodySmall)
                            else -> Text(
                                AppI18n.bi("no photo", "ছবি নেই", lang),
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
                        ) {
                            Text(
                                if (photo == null) AppI18n.bi("Choose photo", "ছবি নির্বাচন করুন", lang)
                                else AppI18n.bi("Change photo", "ছবি পরিবর্তন করুন", lang),
                            )
                        }

                        if (photo != null) {
                            TextButton(onClick = { photo = null; photoChanged = true }) {
                                Text(AppI18n.tr("Remove", lang))
                            }
                        }
                    }
                }

                Field(AppI18n.bi("Full name", "পূর্ণ নাম (ইংরেজি)", lang), form.fullName) { form = form.copy(fullName = it) }
                Field(AppI18n.bi("Designation", "পদবি", lang), form.designation.orEmpty()) {
                    form = form.copy(designation = it)
                }

                GroupHeading(AppI18n.bi("On paper", "কাগজপত্রের তথ্য", lang))
                Field(AppI18n.bi("Index number", "ইনডেক্স নম্বর", lang), form.indexNo.orEmpty()) {
                    form = form.copy(indexNo = it)
                }
                Field(AppI18n.bi("PDS id", "পিডিএস আইডি", lang), form.pdsId.orEmpty()) { form = form.copy(pdsId = it) }
                Field(AppI18n.bi("Name in Bangla", "বাংলায় নাম", lang), form.fullNameBn.orEmpty()) {
                    form = form.copy(fullNameBn = it)
                }

                GroupHeading(AppI18n.bi("The job", "চাকরির তথ্য", lang))
                Picker(
                    AppI18n.bi("Kind of post", "পদের ধরন", lang),
                    listOf("" to "\u2014") + STAFF_TYPES.map {
                        it to when (it) {
                            "TEACHING" -> AppI18n.bi("Teaching", "শিক্ষক", lang)
                            "NON_TEACHING" -> AppI18n.bi("Non-teaching", "কর্মচারী", lang)
                            else -> it.lowercase().replace('_', '-').replaceFirstChar(Char::uppercase)
                        }
                    },
                    form.staffType.orEmpty(),
                ) { form = form.copy(staffType = it.ifBlank { null }) }
                Field(AppI18n.bi("Subject taught", "পাঠদানের বিষয়", lang), form.subjectName.orEmpty()) {
                    form = form.copy(subjectName = it)
                }
                Field(AppI18n.bi("Joined (YYYY-MM-DD)", "যোগদানের তারিখ (YYYY-MM-DD)", lang), form.joinDate.orEmpty()) {
                    form = form.copy(joinDate = it)
                }
                Picker(
                    AppI18n.tr("Status", lang),
                    STAFF_STATUS.map {
                        it to when (it) {
                            "ACTIVE" -> AppI18n.bi("active", "কর্মরত", lang)
                            "ON_LEAVE" -> AppI18n.bi("on leave", "ছুটিতে", lang)
                            "LEFT" -> AppI18n.bi("left", "চলে গেছেন", lang)
                            else -> it.lowercase().replace('_', ' ')
                        }
                    },
                    form.staffStatus,
                ) { form = form.copy(staffStatus = it) }
                Note(
                    AppI18n.bi(
                        "The subject here is for the register and the routine. Which papers a " +
                            "teacher may enter MARKS for is set separately, on the Users screen.",
                        "এখানকার বিষয়টি শুধু রেজিস্টার ও রুটিনের জন্য। কোনো শিক্ষক কোন বিষয়ের নম্বর এন্ট্রি করতে পারবেন তা ব্যবহারকারী পর্দা থেকে নির্ধারণ করা হয়।",
                        lang,
                    ),
                )

                GroupHeading(AppI18n.bi("Pay scale", "বেতন স্কেল", lang))
                Field(AppI18n.bi("Pay grade", "বেতন গ্রেড", lang), form.payGrade.orEmpty(), numeric = true) {
                    form = form.copy(payGrade = it)
                }
                Field(AppI18n.bi("Scale on joining", "যোগদানকালীন স্কেল", lang), form.joinScale.orEmpty()) {
                    form = form.copy(joinScale = it)
                }
                Field(AppI18n.bi("Scale now", "বর্তমান স্কেল", lang), form.payScale.orEmpty()) {
                    form = form.copy(payScale = it)
                }
                Field(
                    AppI18n.bi("Increments", "ইনক্রিমেন্ট সংখ্যা", lang),
                    if (form.increments > 0) form.increments.toString() else "",
                    numeric = true,
                ) { form = form.copy(increments = it.filter(Char::isDigit).toIntOrNull() ?: 0) }

                // Worked out as it is typed rather than after a save: a scale
                // and an increment count that produce the wrong basic are worth
                // seeing while the salary sheet is still in your hand.
                val typed = form.payScale.orEmpty() + form.joinScale.orEmpty()
                val scale = effectiveScale(form.payScale, form.joinScale)
                if (typed.isNotBlank() && scale == null) {
                    Note(
                        AppI18n.bi(
                            "That scale could not be read. Write it as 16000-38640, or just the start.",
                            "স্কেলটি বোঝা যায়নি। ১৬০০০-৩৮৬৪০ অথবা শুধু শুরুর অঙ্ক লিখুন।",
                            lang,
                        ),
                    )
                } else if (scale != null) {
                    val basic = basicAfter(scale.start, form.increments, scale.ceiling)
                    Note(
                        if (form.increments > 0) {
                            val top = if (scale.ceiling in 1..basic) {
                                AppI18n.bi(" \u2014 the top of the scale", " — স্কেলের সর্বোচ্চ ধাপ", lang)
                            } else ""
                            AppI18n.bi(
                                "After ${form.increments} increment(s) on the ${taka(scale.start)} " +
                                    "scale, the basic is ${taka(basic)}$top.",
                                "${AppI18n.fmtNum(taka(scale.start), lang)} স্কেলে ${AppI18n.fmtNum(form.increments, lang)}টি ইনক্রিমেন্টের পর মূল বেতন ${AppI18n.fmtNum(taka(basic), lang)} টাকা$top।",
                                lang,
                            )
                        } else {
                            AppI18n.bi(
                                "The scale starts at ${taka(scale.start)}. Each year of service " +
                                    "adds 5%, rounded up to the next ten.",
                                "স্কেলের শুরু ${AppI18n.fmtNum(taka(scale.start), lang)} টাকা। প্রতি বছর চাকরিতে ৫% হারে বৃদ্ধি পেয়ে পরবর্তী দশকে পূর্ণ হয়।",
                                lang,
                            )
                        },
                    )
                }
                Note(
                    AppI18n.bi(
                        "This records the scale; it does not change what anybody is paid. The " +
                            "figures on a payslip come from the salary structure, under Payroll.",
                        "এটি শুধু স্কেল সংরক্ষণ করে; বেতন প্রদান পরিবর্তন করে না। বেতন স্লিপের হিসাব বেতন কাঠামো থেকে আসে।",
                        lang,
                    ),
                )

                GroupHeading(AppI18n.bi("How to reach them", "যোগাযোগের তথ্য", lang))
                Field(AppI18n.bi("Mobile", "মোবাইল নম্বর", lang), form.mobileNo.orEmpty(), numeric = true) {
                    form = form.copy(mobileNo = it)
                }
                Field(AppI18n.bi("Email (optional)", "ইমেইল (ঐচ্ছিক)", lang), form.email.orEmpty()) {
                    form = form.copy(email = it)
                }
                Field(AppI18n.bi("Home district", "নিজ জেলা", lang), form.homeDistrict.orEmpty()) {
                    form = form.copy(homeDistrict = it)
                }
                Field(AppI18n.tr("Address", lang).let { if (lang == AppLang.BN) "ঠিকানা" else "Address" }, form.address.orEmpty()) {
                    form = form.copy(address = it)
                }
                Note(
                    AppI18n.bi(
                        "The email is optional and gives nobody a login. Access is granted on " +
                            "the Users screen, and a staff record without an email simply " +
                            "cannot sign in.",
                        "ইমেইল ঐচ্ছিক এবং এটি লগইন অনুমতি দেয় না। ব্যবহারকারী পর্দা থেকে অ্যাক্সেস দিতে হয়।",
                        lang,
                    ),
                )

                GroupHeading(AppI18n.bi("Personal", "ব্যক্তিগত তথ্য", lang))
                Field(AppI18n.bi("Date of birth (YYYY-MM-DD)", "জন্ম তারিখ (YYYY-MM-DD)", lang), form.dob.orEmpty()) {
                    form = form.copy(dob = it)
                }
                Picker(
                    AppI18n.tr("Gender", lang),
                    listOf(
                        "" to "\u2014",
                        "M" to AppI18n.bi("Male", "পুরুষ", lang),
                        "F" to AppI18n.bi("Female", "নারী", lang),
                    ),
                    form.gender.orEmpty(),
                ) { form = form.copy(gender = it.ifBlank { null }) }
                Field(AppI18n.bi("Blood group", "রক্তের গ্রুপ", lang), form.bloodGroup.orEmpty()) {
                    form = form.copy(bloodGroup = it)
                }
                Field(AppI18n.bi("NID number", "এনআইডি নম্বর", lang), form.nid.orEmpty(), numeric = true) {
                    form = form.copy(nid = it)
                }
                Field(AppI18n.bi("Bank account", "ব্যাংক হিসাব নম্বর", lang), form.bankAccount.orEmpty(), numeric = true) {
                    form = form.copy(bankAccount = it)
                }

                Button(
                    enabled = !busy,
                    onClick = {
                        if (form.fullName.isBlank()) {
                            problem = AppI18n.bi("A staff record needs a name.", "শিক্ষক-কর্মচারীর নাম দেওয়া আবশ্যক।", lang)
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
                                problem = refusedText
                                busy = false
                            }
                        }
                    },
                    modifier = Modifier.padding(top = 18.dp),
                ) {
                    Text(
                        if (busy) AppI18n.tr("Saving…", lang)
                        else AppI18n.bi("Save staff member", "তথ্য সংরক্ষণ করুন", lang),
                    )
                }

                if (form.staffId.isNotEmpty()) {
                    TextButton(onClick = { fresh() }) { Text(AppI18n.tr("Cancel", lang)) }
                }
                Problem(problem)
            }
        }
    }
}

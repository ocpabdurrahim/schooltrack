package io.github.ocpabdurrahim.schooltrack.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.Checkbox
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import io.github.ocpabdurrahim.schooltrack.data.AdminRepository
import io.github.ocpabdurrahim.schooltrack.data.AppI18n
import io.github.ocpabdurrahim.schooltrack.data.AppLang
import io.github.ocpabdurrahim.schooltrack.data.AttendanceRepository
import io.github.ocpabdurrahim.schooltrack.data.Access
import io.github.ocpabdurrahim.schooltrack.data.ExamEntryLock
import io.github.ocpabdurrahim.schooltrack.data.canEnterMarks
import io.github.ocpabdurrahim.schooltrack.data.classesFor
import io.github.ocpabdurrahim.schooltrack.data.examEntryLockReason
import io.github.ocpabdurrahim.schooltrack.data.examLockMessage
import io.github.ocpabdurrahim.schooltrack.data.hasPapers
import io.github.ocpabdurrahim.schooltrack.data.normalizeSessionYear
import io.github.ocpabdurrahim.schooltrack.data.subjectsFor
import io.github.ocpabdurrahim.schooltrack.data.Exam
import io.github.ocpabdurrahim.schooltrack.data.Excluded
import io.github.ocpabdurrahim.schooltrack.data.ExamsRepository
import io.github.ocpabdurrahim.schooltrack.data.Lookup
import io.github.ocpabdurrahim.schooltrack.data.PeopleRepository
import io.github.ocpabdurrahim.schooltrack.data.RosterRow
import io.github.ocpabdurrahim.schooltrack.data.RosterStudent
import io.github.ocpabdurrahim.schooltrack.data.SchoolClass
import io.github.ocpabdurrahim.schooltrack.data.Sitter
import io.github.ocpabdurrahim.schooltrack.data.Subject
import io.github.ocpabdurrahim.schooltrack.data.Typed
import io.github.ocpabdurrahim.schooltrack.data.boxNames
import io.github.ocpabdurrahim.schooltrack.data.buildRoster
import io.github.ocpabdurrahim.schooltrack.data.cleanMark
import io.github.ocpabdurrahim.schooltrack.data.enteredLog
import io.github.ocpabdurrahim.schooltrack.data.excludedBy
import io.github.ocpabdurrahim.schooltrack.data.fieldBad
import io.github.ocpabdurrahim.schooltrack.data.gradeForSubject
import io.github.ocpabdurrahim.schooltrack.data.hasEntry
import io.github.ocpabdurrahim.schooltrack.data.lookupRoll
import io.github.ocpabdurrahim.schooltrack.data.markFor
import io.github.ocpabdurrahim.schooltrack.data.nextBox
import io.github.ocpabdurrahim.schooltrack.data.progress
import io.github.ocpabdurrahim.schooltrack.data.tallyLine
import io.github.ocpabdurrahim.schooltrack.data.tallyRoster
import io.github.ocpabdurrahim.schooltrack.data.resultRowFor
import io.github.ocpabdurrahim.schooltrack.data.subjectsForClass
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Quick entry, one subject at a time — the twin of web/src/pages/QuickBySubject.tsx,
 * and the APEX "Quick Mark Entry" page as this app does it.
 *
 * The exam, the section and the subject are chosen once. After that it is all
 * keyboard: type a roll, the student's name appears, type the marks, and the
 * last key saves the row and puts the cursor back in the roll box for the next
 * script.
 *
 * The whole section is read once and held in memory, so the roll lookup is
 * instant — the difference between keying in forty scripts and waiting forty
 * times.
 */

/** The single box a paper marked as one mark has, as a name the walk can use. */
private const val WHOLE = "total"

@Composable
fun QuickBySubjectBody(
    access: Access,
    repo: ExamsRepository = remember { ExamsRepository() },
    people: PeopleRepository = remember { PeopleRepository() },
    attendance: AttendanceRepository = remember { AttendanceRepository() },
    admin: AdminRepository = remember { AdminRepository() },
) {
    val scope = rememberCoroutineScope()
    var exams by remember { mutableStateOf<List<Exam>>(emptyList()) }
    var activeSession by remember { mutableStateOf(java.time.Year.now().value.toString()) }
    var subjects by remember { mutableStateOf<List<Subject>>(emptyList()) }
    var classes by remember { mutableStateOf<List<SchoolClass>>(emptyList()) }

    var examId by remember { mutableStateOf("") }
    var className by remember { mutableStateOf("") }
    var classId by remember { mutableStateOf("") }
    var subjectId by remember { mutableStateOf("") }

    var roster by remember { mutableStateOf<Map<String, RosterRow>>(emptyMap()) }
    var roll by remember { mutableStateOf("") }
    var open by remember { mutableStateOf<RosterRow?>(null) }
    var typed by remember { mutableStateOf(Typed()) }

    var busy by remember { mutableStateOf(false) }
    var note by remember { mutableStateOf("") }
    var problem by remember { mutableStateOf("") }
    // Say it out loud too: a teacher entering marks is looking at the script,
    // not at the screen, so a red box alone can go unread for several entries.
    ErrorSound(problem)
    var savedTick by remember { mutableIntStateOf(0) }

    val rollFocus = remember { FocusRequester() }
    val boxFocus = remember { List(6) { FocusRequester() } }
    val focusLock = remember { MarkFocusLock() }

    LaunchedEffect(Unit) {
        try {
            val loadedSettings = runCatching { admin.getSettings() }.getOrNull()
            val sess = normalizeSessionYear(
                loadedSettings?.sessionLabel,
                java.time.Year.now().value.toString(),
            )
            activeSession = sess
            // Published exams do not appear in mark entry at all.
            exams = repo.listExams().filter { !it.published }
            subjects = repo.listSubjects()
            classes = attendance.listClasses()
            examId = exams.firstOrNull { examEntryLockReason(it, sess) == null }?.examId
                ?: exams.firstOrNull()?.examId.orEmpty()
            // Their OWN first section, not the school's.
            val first = access.classesFor(classes) { it.classId }.firstOrNull()
            className = first?.className.orEmpty()
            classId = first?.classId.orEmpty()
        } catch (_: Exception) {
            problem = "Could not read the exams."
        }
    }

    // The RULE is the control (teachesPaper in firestore.rules); this only
    // spares a teacher from being offered a paper that would be refused.
    val myClasses = access.classesFor(classes) { it.classId }
    val classNames = myClasses.map { it.className }.distinct()
    val sections = myClasses.filter { it.className == className }
    val mySubjects =
        access.subjectsFor(classId, subjectsForClass(subjects, className)) { it.subjectId }
    val exam = exams.firstOrNull { it.examId == examId }
    val lockReason = examEntryLockReason(exam, activeSession)
    val lockMessage = examLockMessage(exam, activeSession)
    val section = classes.firstOrNull { it.classId == classId }
    val subject = mySubjects.firstOrNull { it.subjectId == subjectId }

    // Keep the section and the subject inside the chosen class.
    LaunchedEffect(className, classes, subjects) {
        if (sections.isNotEmpty() && sections.none { it.classId == classId }) {
            classId = sections.first().classId
        }
        subjectId = if (mySubjects.isEmpty()) {
            ""
        } else if (mySubjects.none { it.subjectId == subjectId }) {
            mySubjects.first().subjectId
        } else {
            subjectId
        }
    }

    /**
     * The roster and the marks already entered, read once per subject. Every
     * roll typed afterwards is answered from here.
     */
    LaunchedEffect(examId, classId, subjectId, subjects) {
        val want = subjects.firstOrNull { it.subjectId == subjectId }
        if (examId.isBlank() || classId.isBlank() || want == null) {
            roster = emptyMap()
            return@LaunchedEffect
        }
        busy = true
        open = null
        roll = ""
        note = ""
        try {
            val students = people.findStudents(classId, "").map {
                RosterStudent(
                    it.studentId, it.rollNo, it.fullName, it.className,
                    it.groupName, it.religion,
                )
            }
            roster = buildRoster(students, want, repo.marksForExam(examId, classId))
            problem = ""
        } catch (_: Exception) {
            problem = "Could not read the roll for that section."
        }
        busy = false
    }

    val boxes = subject?.let { if (boxNames(it).isEmpty()) listOf(WHOLE) else boxNames(it) }
        ?: listOf(WHOLE)

    LaunchedEffect(open?.studentId) {
        if (open != null) runCatching { boxFocus[0].requestFocus() }
    }
    LaunchedEffect(savedTick) {
        if (savedTick > 0) runCatching { rollFocus.requestFocus() }
    }

    fun rawOf(name: String) = if (name == WHOLE) typed.marks else typed.parts[name].orEmpty()

    fun bad(name: String): Boolean {
        if (typed.absent) return false
        val s = subject ?: return false
        val c = s.components.firstOrNull { it.name == name }
        return fieldBad(c?.max ?: s.fullMarks, rawOf(name))
    }

    val anyBad = boxes.any { bad(it) }
    val live = subject?.let { markFor(it, typed) }
    val grade = live?.let { gradeForSubject(it) }
    val done = progress(roster)
    // How the class did, not only how far through the typing is. The twin of
    // the row of figures on the website's quick entry screen.
    val tally = subject?.let { tallyRoster(roster, it) }

    suspend fun save() {
        val who = open ?: return
        val s = subject ?: return
        if (!access.canEnterMarks(classId, s.subjectId)) {
            problem = "That paper is not yours to enter. Ask an administrator to " +
                "add it to your papers."
            return
        }
        if (lockMessage != null) {
            problem = lockMessage
            return
        }
        if (anyBad) {
            problem = "A mark is invalid or above what that part is out of."
            return
        }
        busy = true
        problem = ""
        try {
            val row = resultRowFor(examId, classId, s, who, typed)
            repo.saveMarks(listOf(row))
            // The roster is this screen's memory of the section: keeping it in
            // step means the entered list and the count are right without
            // reading the whole section back after every single row.
            roster = roster + (
                who.rollNo.toString() to roster.getValue(who.rollNo.toString())
                    .copy(typed = typed, stored = hasEntry(row), savedAt = System.currentTimeMillis())
                )
            note = "Saved roll " + who.rollNo + " — " + who.fullName + "."
            open = null
            typed = Typed()
            roll = ""
            savedTick += 1
        } catch (_: Exception) {
            problem = "That save was refused. Only a teacher or the head may enter marks."
        }
        busy = false
    }

    fun commitRoll() {
        when (val got = lookupRoll(roster, roll)) {
            is Lookup.Blank -> open = null
            is Lookup.NotFound -> {
                open = null
                problem = "No roll " + got.roll + " in " +
                    (section?.displayName ?: "this section") + "."
            }
            is Lookup.NotTaken -> {
                open = null
                val by = subject?.let {
                    excludedBy(it, Sitter(got.row.className, got.row.groupName, got.row.religion))
                }
                val why = when (by) {
                    Excluded.RELIGION -> got.row.religion
                    Excluded.GROUP -> got.row.groupName
                    else -> got.row.className
                }
                problem = got.row.fullName + " is " + why + ", which does not sit " +
                    (subject?.subjectName ?: "this subject") + "."
            }
            is Lookup.Found -> {
                problem = ""
                note = ""
                open = got.row
                typed = got.row.typed
            }
        }
    }

    Column(Modifier.fillMaxWidth()) {
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Picker(
                    "Exam",
                    exams.map { e ->
                        val lock = examEntryLockReason(e, activeSession)
                        val suffix = when (lock) {
                            ExamEntryLock.PUBLISHED -> " (published)"
                            ExamEntryLock.PAST_SESSION -> " (past session)"
                            null -> ""
                        }
                        e.examId to (e.examName + " " + e.examYear + suffix)
                    },
                    examId,
                ) {
                    focusLock.clear()
                    open = null
                    roll = ""
                    examId = it
                }
                Picker("Class", classNames.map { it to it }, className) { className = it }
                Picker(
                    "Section",
                    sections.map { it.classId to (it.section.ifBlank { it.displayName }) },
                    classId,
                ) { classId = it }
                Picker(
                    "Subject",
                    mySubjects.map {
                        it.subjectId to (it.subjectName + if (it.isOptional) " (4th)" else "")
                    },
                    subjectId,
                ) { subjectId = it }

                if (!access.hasPapers) {
                    Problem(
                        "No papers have been given to you yet. An administrator " +
                            "decides which are yours on “Who can sign in”.",
                    )
                }
                if (access.hasPapers && classes.isNotEmpty() && mySubjects.isEmpty()) {
                    Problem("No subject is set up for " + className + " yet.")
                }
                if (lockMessage != null) {
                    Problem(lockMessage)
                }
                if (subject != null) {
                    Text(
                        (
                            if (subject.components.isEmpty()) {
                                "One mark out of " + subject.fullMarks.toInt()
                            } else {
                                subject.components.joinToString(" · ") {
                                    it.name + " " + it.max.toInt() + " (pass " + it.pass.toInt() + ")"
                                }
                            }
                            ) + (
                            (subject.groupNames + subject.religions).let { only ->
                                if (only.isEmpty()) {
                                    ""
                                } else {
                                    " · " + only.joinToString(" and ") + " only"
                                }
                            }
                            ) + " · " + done.first + " of " + done.second + " entered",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 10.dp),
                    )

                    // Hidden until there is something to say: a row of zeroes
                    // above an untouched paper is noise, not information.
                    if (tally != null && (tally.appeared > 0 || tally.absent > 0)) {
                        Text(
                            tallyLine(tally),
                            style = MaterialTheme.typography.bodyMedium,
                            modifier = Modifier.padding(top = 8.dp),
                        )
                    }
                }
            }
        }

        if (subject != null && lockReason == null) {
            val lang by AppI18n.lang.collectAsState()
            Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
                Column(Modifier.padding(16.dp)) {
                    OutlinedTextField(
                        value = roll,
                        onValueChange = { roll = cleanMark(it) },
                        label = { Text(AppI18n.tr("Roll", lang)) },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(
                            keyboardType = if (lang == AppLang.BN) KeyboardType.Text else KeyboardType.Number,
                            imeAction = ImeAction.Done,
                        ),
                        keyboardActions = KeyboardActions(onDone = { commitRoll() }),
                        modifier = Modifier.fillMaxWidth()
                            .focusRequester(rollFocus)
                            .onFocusChanged { state ->
                                if (state.isFocused) {
                                    focusLock.checkFocusSteal("roll") { problem = it }
                                }
                            },
                    )

                    val who = open
                    val peek = lookupRoll(roster, roll)
                    Text(
                        when {
                            who != null -> "${AppI18n.fmtNum(who.rollNo, lang)} · ${who.fullName}"
                            peek is Lookup.Found ->
                                "${AppI18n.fmtNum(peek.row.rollNo, lang)} · ${peek.row.fullName}" +
                                    AppI18n.bi(" — press the keyboard's done key", " — কীবোর্ডের Done চাপুন", lang)
                            peek is Lookup.NotTaken ->
                                "${AppI18n.fmtNum(peek.row.rollNo, lang)} · ${peek.row.fullName}"
                            roll.isNotBlank() -> AppI18n.bi("press the keyboard's done key to look it up", "খুঁজতে Done চাপুন", lang)
                            else -> AppI18n.bi("type a roll", "রোল লিখুন", lang)
                        },
                        style = MaterialTheme.typography.titleMedium,
                        color = if (who != null) MaterialTheme.colorScheme.primary
                        else MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 10.dp),
                    )

                    if (who != null) {
                        boxes.forEachIndexed { i, name ->
                            val c = subject.components.firstOrNull { it.name == name }
                            MarkNumberField(
                                fieldKey = "${who.studentId}:$name",
                                label = if (c != null) {
                                    "${AppI18n.trPart(c.name, lang)} /${AppI18n.fmtNum(c.max.toInt(), lang)}" +
                                        " · ${AppI18n.bi("pass", "পাস", lang)} ${AppI18n.fmtNum(c.pass.toInt(), lang)}"
                                } else {
                                    "${AppI18n.bi("Out of", "পূর্ণমান", lang)} ${AppI18n.fmtNum(subject.fullMarks.toInt(), lang)}"
                                },
                                value = rawOf(name),
                                max = c?.max ?: subject.fullMarks,
                                enabled = !typed.absent && !busy,
                                lock = focusLock,
                                requester = boxFocus[i],
                                nextRequester = boxFocus.getOrNull(i + 1),
                                isLast = nextBox(boxes, name) == null,
                                onBlockedMove = { problem = it },
                                onDone = { scope.launch { save() } },
                            ) { v ->
                                problem = ""
                                typed = if (name == WHOLE) {
                                    typed.copy(marks = v)
                                } else {
                                    typed.copy(parts = typed.parts + (name to v))
                                }
                            }
                        }

                        Row(
                            Modifier.fillMaxWidth().padding(top = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                "Total " + (
                                    live?.marks?.let {
                                        it.toInt().toString() + "/" + subject.fullMarks.toInt()
                                    } ?: "—"
                                    ),
                                style = MaterialTheme.typography.titleMedium,
                                modifier = Modifier.weight(1f),
                            )
                            Text(
                                if (grade != null && grade.letter != "-") {
                                    grade.letter + " " + String.format(Locale.US, "%.1f", grade.point)
                                } else {
                                    "—"
                                },
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.Bold,
                                color = if (grade?.letter == "F") MaterialTheme.colorScheme.error
                                else MaterialTheme.colorScheme.primary,
                            )
                        }

                        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                            Checkbox(
                                checked = typed.absent,
                                onCheckedChange = {
                                    if (it) focusLock.clear()
                                    typed = typed.copy(absent = it)
                                },
                            )
                            Text("Absent", style = MaterialTheme.typography.bodyMedium)
                        }

                        if (grade != null && grade.failedParts.isNotEmpty()) {
                            Text(
                                grade.failedParts.joinToString(" and ") +
                                    " below the pass mark — this subject is F however high " +
                                    "the total.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.error,
                            )
                        }

                        Row(
                            Modifier.fillMaxWidth().padding(top = 10.dp),
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Button(
                                enabled = !busy && !anyBad && lockReason == null,
                                onClick = { scope.launch { save() } },
                            ) { Text(if (busy) "Saving…" else "Save and next roll") }
                            OutlinedButton(
                                enabled = !busy,
                                onClick = { focusLock.clear(); open = null; typed = Typed(); roll = "" },
                            ) { Text("Cancel") }
                        }
                    }

                    Problem(problem)
                    if (note.isNotEmpty()) {
                        Text(
                            note,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.padding(top = 8.dp),
                        )
                    }
                    Text(
                        "A blank box is “not entered yet”, not a zero.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 8.dp),
                    )
                }
            }
        }

        if (subject != null) {
            val log = enteredLog(roster, subject)
            if (log.isNotEmpty()) {
                Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
                    Column(Modifier.padding(16.dp)) {
                        Text(
                            "Entered marks · " + subject.subjectName,
                            style = MaterialTheme.typography.titleMedium,
                        )
                        Text(
                            "Newest first, so the row just keyed in is at the top.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(bottom = 4.dp),
                        )
                        val clock = remember { SimpleDateFormat("HH:mm", Locale.getDefault()) }
                        log.forEach { r ->
                            Row(
                                Modifier.fillMaxWidth().padding(top = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(Modifier.weight(1f)) {
                                    Text(
                                        r.rollNo.toString() + " · " + r.fullName,
                                        style = MaterialTheme.typography.bodyMedium,
                                    )
                                    Text(
                                        subject.components.joinToString(" · ") { c ->
                                            c.name + " " + (
                                                r.parts[c.name]?.toInt()?.toString() ?: "—"
                                                )
                                        }.ifBlank {
                                            r.savedAt?.let { clock.format(Date(it)) }.orEmpty()
                                        },
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                                Text(
                                    if (r.absent) "absent" else r.total?.toInt()?.toString() ?: "—",
                                    style = MaterialTheme.typography.bodyMedium,
                                    fontWeight = FontWeight.Bold,
                                )
                                Text(
                                    "  " + r.grade.letter,
                                    style = MaterialTheme.typography.bodyMedium,
                                    fontWeight = FontWeight.Bold,
                                    color = if (r.grade.letter == "F") {
                                        MaterialTheme.colorScheme.error
                                    } else {
                                        MaterialTheme.colorScheme.onSurfaceVariant
                                    },
                                )
                                Text(
                                    "  " + (r.savedAt?.let { clock.format(Date(it)) } ?: ""),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                            HorizontalDivider(Modifier.padding(top = 6.dp))
                        }
                    }
                }
            }
        }
    }
}

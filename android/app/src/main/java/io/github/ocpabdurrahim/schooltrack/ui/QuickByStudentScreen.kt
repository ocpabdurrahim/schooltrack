package io.github.ocpabdurrahim.schooltrack.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.Checkbox
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.focus.FocusRequester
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
import io.github.ocpabdurrahim.schooltrack.data.ExamsRepository
import io.github.ocpabdurrahim.schooltrack.data.PeopleRepository
import io.github.ocpabdurrahim.schooltrack.data.ResultRow
import io.github.ocpabdurrahim.schooltrack.data.SchoolClass
import io.github.ocpabdurrahim.schooltrack.data.StudentDetail
import io.github.ocpabdurrahim.schooltrack.data.Subject
import io.github.ocpabdurrahim.schooltrack.data.Typed
import io.github.ocpabdurrahim.schooltrack.data.gpaText
import io.github.ocpabdurrahim.schooltrack.data.gradeForSubject
import io.github.ocpabdurrahim.schooltrack.data.overMax
import io.github.ocpabdurrahim.schooltrack.data.partsAndTotal
import io.github.ocpabdurrahim.schooltrack.data.subjectMarkFor
import io.github.ocpabdurrahim.schooltrack.data.asSitter
import io.github.ocpabdurrahim.schooltrack.data.subjectsForStudent
import io.github.ocpabdurrahim.schooltrack.data.tabulate
import io.github.ocpabdurrahim.schooltrack.data.typedFrom
import kotlinx.coroutines.launch

/**
 * Quick entry, one student at a time — the twin of web/src/pages/QuickByStudent.tsx.
 *
 * The other two screens go down a column: one subject, forty students. This
 * one goes across — one student, every subject — which is what the office
 * wants when a child sat an exam late, when a mark is being corrected, or when
 * a single marksheet has to be keyed in from paper.
 *
 * The GPA under the boxes is the real tabulation — combined papers, component
 * pass marks and all — so a mistake shows up before it is saved rather than on
 * the printed sheet.
 */
@Composable
fun QuickByStudentBody(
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
    var classId by remember { mutableStateOf("") }
    var roll by remember { mutableStateOf("") }
    var students by remember { mutableStateOf<List<StudentDetail>>(emptyList()) }
    var student by remember { mutableStateOf<StudentDetail?>(null) }
    var typed by remember { mutableStateOf<Map<String, Typed>>(emptyMap()) }
    var busy by remember { mutableStateOf(true) }
    var note by remember { mutableStateOf("") }
    var problem by remember { mutableStateOf("") }
    // Say it out loud too: a teacher entering marks is looking at the script,
    // not at the screen, so a red box alone can go unread for several entries.
    ErrorSound(problem)

    LaunchedEffect(Unit) {
        try {
            val loadedSettings = runCatching { admin.getSettings() }.getOrNull()
            val sess = normalizeSessionYear(
                loadedSettings?.sessionLabel,
                java.time.Year.now().value.toString(),
            )
            activeSession = sess
            exams = repo.listExams()
            subjects = repo.listSubjects()
            classes = attendance.listClasses()
            examId = exams.firstOrNull { examEntryLockReason(it, sess) == null }?.examId
                ?: exams.firstOrNull()?.examId.orEmpty()
            // Their OWN first section, not the school's.
            classId = access.classesFor(classes) { it.classId }
                .firstOrNull()?.classId.orEmpty()
        } catch (_: Exception) {
            problem = "Could not read the exams."
        }
        busy = false
    }

    LaunchedEffect(classId) {
        if (classId.isBlank()) return@LaunchedEffect
        try {
            students = people.findStudents(classId, "")
        } catch (_: Exception) {
            problem = "Could not read the roll."
        }
    }

    val exam = exams.firstOrNull { it.examId == examId }
    val lockReason = examEntryLockReason(exam, activeSession)
    val lockMessage = examLockMessage(exam, activeSession)
    val section = classes.firstOrNull { it.classId == classId }
    val myClasses = access.classesFor(classes) { it.classId }
    /**
     * This form enters EVERY subject for one child at once, so for a teacher
     * it must show only their own papers: the rest would be refused, and
     * saveMarks writes the lot or nothing. An ADMIN still sees them all.
     */
    val mySubjects = access.subjectsFor(
        classId,
        student?.let { subjectsForStudent(subjects, it.asSitter()) }.orEmpty(),
    ) { it.subjectId }

    suspend fun open(wanted: String) {
        val found = students.firstOrNull { it.rollNo.toString() == wanted.trim() }
        if (found == null) {
            student = null
            problem = "No roll " + wanted.trim() + " in " +
                (section?.displayName ?: "this section") + "."
            return
        }
        busy = true; problem = ""; note = ""
        try {
            val mine = repo.marksForExam(examId, classId).filter { it.studentId == found.studentId }
            student = found
            typed = subjectsForStudent(subjects, found.asSitter()).associate { s ->
                val got = mine.firstOrNull { it.subjectId == s.subjectId }
                s.subjectId to typedFrom(got?.marks, got?.parts, got?.absent ?: false)
            }
        } catch (_: Exception) {
            problem = "Could not read that student's marks."
        }
        busy = false
    }

    val liveMarks = mySubjects.map { s ->
        val t = typed[s.subjectId] ?: Typed()
        val (parts, total) = partsAndTotal(s, t)
        subjectMarkFor(s, null).copy(marks = total, parts = parts.orEmpty(), absent = t.absent)
    }
    val live = tabulate(liveMarks)
    val over = lockReason == null && mySubjects.any { overMax(it, typed[it.subjectId] ?: Typed()) }
    val focusLock = remember { MarkFocusLock() }
    // Worked out live as the teacher types, so it never reaches `problem`.
    // Keyed on "is anything over" and not a count, so that correcting one bad
    // mark of several does not sound like another one arriving.
    ErrorSound(if (over) "a mark is above what that part is out of" else "")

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
                    examId = it; student = null; roll = ""
                }
                Picker("Section", myClasses.map { it.classId to it.displayName }, classId) {
                    focusLock.clear()
                    classId = it; student = null
                }
                if (!access.hasPapers) {
                    Problem(
                        "No papers have been given to you yet. An administrator " +
                            "decides which are yours on “Who can sign in”.",
                    )
                }
                val lang by AppI18n.lang.collectAsState()
                if (lockReason == null) {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Bottom) {
                        Field(
                            AppI18n.tr("Roll", lang),
                            roll,
                            numeric = lang != AppLang.BN,
                            modifier = Modifier.weight(1f),
                        ) { roll = it }
                        Button(
                            enabled = !busy && roll.isNotBlank(),
                            onClick = { focusLock.clear(); scope.launch { open(roll) } },
                            modifier = Modifier.padding(start = 10.dp, top = 8.dp),
                        ) { Text(AppI18n.bi("Open", "খুলুন", lang)) }
                    }
                }
                if (lockMessage != null) {
                    Problem(lockMessage)
                }
                Problem(problem)
            }
        }

        val who = student
        if (who != null && lockReason == null) {
            val sLang by AppI18n.lang.collectAsState()
            Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
                Column(Modifier.padding(16.dp)) {
                    Text(
                        "${AppI18n.fmtNum(who.rollNo, sLang)} · ${who.fullName}",
                        style = MaterialTheme.typography.titleMedium,
                    )
                    Text(
                        AppI18n.trClassName(who.className, sLang) +
                            (who.groupName?.let { " · ${AppI18n.tr(it, sLang)}" } ?: ""),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )

                    if (mySubjects.isEmpty()) {
                        Problem("No subject is assigned to " + who.className + " yet.")
                    }

                    val totalBoxes = mySubjects.sumOf { it.components.size.coerceAtLeast(1) }
                    val boxRequesters = remember(who.studentId, totalBoxes) {
                        List(totalBoxes) { FocusRequester() }
                    }
                    var runningIdx = 0

                    mySubjects.forEach { s ->
                        val t = typed[s.subjectId] ?: Typed()
                        val (parts, total) = partsAndTotal(s, t)
                        val grade = gradeForSubject(
                            subjectMarkFor(s, null)
                                .copy(marks = total, parts = parts.orEmpty(), absent = t.absent),
                        )
                        Row(
                            Modifier.fillMaxWidth().padding(top = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                AppI18n.subjectDisplayName(s.subjectName, s.subjectNameBn, sLang) +
                                    if (s.isOptional) " (${AppI18n.bi("4th", "৪র্থ", sLang)})" else "",
                                Modifier.weight(1f),
                                style = MaterialTheme.typography.bodyMedium,
                            )
                            Text(
                                total?.let {
                                    "${AppI18n.fmtNum(it.toInt(), sLang)}/${AppI18n.fmtNum(s.fullMarks.toInt(), sLang)}"
                                } ?: "—",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            Text(
                                "  " + grade.letter,
                                fontWeight = FontWeight.Bold,
                                color = if (grade.letter == "F") MaterialTheme.colorScheme.error
                                else MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                            if (s.components.isEmpty()) {
                                val idx = runningIdx++
                                MarkNumberField(
                                    fieldKey = s.subjectId + ":total",
                                    label = "out of " + s.fullMarks.toInt(),
                                    value = t.marks,
                                    max = s.fullMarks,
                                    enabled = !t.absent && !busy,
                                    lock = focusLock,
                                    requester = boxRequesters[idx],
                                    nextRequester = boxRequesters.getOrNull(idx + 1),
                                    isLast = idx == boxRequesters.lastIndex,
                                    modifier = Modifier.weight(1f),
                                    onBlockedMove = { problem = it },
                                ) {
                                    problem = ""
                                    typed = typed + (s.subjectId to t.copy(marks = it))
                                }
                            } else {
                                s.components.forEach { c ->
                                    val idx = runningIdx++
                                    MarkNumberField(
                                        fieldKey = s.subjectId + ":" + c.name,
                                        label = c.name + " /" + c.max.toInt(),
                                        value = t.parts[c.name].orEmpty(),
                                        max = c.max,
                                        enabled = !t.absent && !busy,
                                        lock = focusLock,
                                        requester = boxRequesters[idx],
                                        nextRequester = boxRequesters.getOrNull(idx + 1),
                                        isLast = idx == boxRequesters.lastIndex,
                                        modifier = Modifier.weight(1f).padding(end = 6.dp),
                                        onBlockedMove = { problem = it },
                                    ) {
                                        problem = ""
                                        typed = typed + (
                                            s.subjectId to t.copy(parts = t.parts + (c.name to it))
                                            )
                                    }
                                }
                            }
                            Checkbox(
                                checked = t.absent,
                                onCheckedChange = {
                                    if (it) {
                                        focusLock.clear(s.subjectId + ":total")
                                        s.components.forEach { c ->
                                            focusLock.clear(s.subjectId + ":" + c.name)
                                        }
                                    }
                                    typed = typed + (s.subjectId to t.copy(absent = it))
                                },
                            )
                            Text("absent", style = MaterialTheme.typography.bodySmall)
                        }
                        if (grade.failedParts.isNotEmpty()) {
                            Text(
                                grade.failedParts.joinToString(" and ") +
                                    " below the pass mark — this subject is F.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.error,
                            )
                        }
                        HorizontalDivider(Modifier.padding(top = 6.dp))
                    }

                    Text(
                        "GPA " + gpaText(live.gpa) + (if (live.gpa != null) "  " + live.letter else ""),
                        style = MaterialTheme.typography.titleMedium,
                        modifier = Modifier.padding(top = 12.dp),
                    )
                    if (live.incomplete) {
                        Text(
                            "Not every subject has a mark yet, so there is no GPA.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    if (live.failed.isNotEmpty()) {
                        Text(
                            "Failed " + live.failed.joinToString(", "),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.error,
                        )
                    }
                    if (over) Problem("A mark is above what that part is out of.")

                    Row(
                        Modifier.fillMaxWidth().padding(top = 12.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        val save: suspend (Boolean) -> Unit = saver@{ thenNext ->
                            if (lockMessage != null) {
                                problem = lockMessage
                                return@saver
                            }
                            if (mySubjects.any { overMax(it, typed[it.subjectId] ?: Typed()) }) {
                                problem = "Fix invalid mark fields before saving."
                                return@saver
                            }
                            // Checked before the write, so a teacher is told what
                            // is wrong rather than reading the generic refusal.
                            if (mySubjects.any { !access.canEnterMarks(classId, it.subjectId) }) {
                                problem = "Those papers are not yours to enter. Ask an " +
                                    "administrator to add them to your papers."
                                return@saver
                            }
                            busy = true; problem = ""; note = ""
                            try {
                                repo.saveMarks(
                                    mySubjects.map { s ->
                                        val t = typed[s.subjectId] ?: Typed()
                                        val (parts, total) = partsAndTotal(s, t)
                                        ResultRow(
                                            examId = examId,
                                            studentId = who.studentId,
                                            subjectId = s.subjectId,
                                            subjectName = s.subjectName,
                                            marks = total,
                                            absent = t.absent,
                                            classId = classId,
                                            rollNo = who.rollNo,
                                            fullMarks = s.fullMarks,
                                            isOptional = s.isOptional,
                                            parts = parts,
                                        )
                                    },
                                )
                                note = "Roll " + who.rollNo + " saved — " +
                                    mySubjects.size + " subjects."
                                if (thenNext) {
                                    val next = students.firstOrNull { it.rollNo > who.rollNo }
                                    student = null
                                    typed = emptyMap()
                                    roll = next?.rollNo?.toString().orEmpty()
                                    if (next != null) open(roll)
                                }
                            } catch (_: Exception) {
                                problem = "That save was refused. Only a teacher or the head " +
                                    "may enter marks."
                            }
                            busy = false
                        }
                        Button(
                            enabled = !busy && lockReason == null && !over &&
                                mySubjects.isNotEmpty(),
                            onClick = { scope.launch { save(false) } },
                        ) { Text(if (busy) "Saving…" else "Save") }
                        OutlinedButton(
                            enabled = !busy && lockReason == null && !over &&
                                mySubjects.isNotEmpty(),
                            onClick = { scope.launch { save(true) } },
                        ) { Text("Save and next roll") }
                    }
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
    }
}

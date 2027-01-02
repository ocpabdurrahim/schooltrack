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
    val lang by AppI18n.lang.collectAsState()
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
            // Published exams do not appear in mark entry at all.
            exams = repo.listExams().filter { !it.published }
            subjects = repo.listSubjects()
            classes = attendance.listClasses()
            examId = exams.firstOrNull { examEntryLockReason(it, sess) == null }?.examId
                ?: exams.firstOrNull()?.examId.orEmpty()
            // Their OWN first section, not the school's.
            classId = access.classesFor(classes) { it.classId }
                .firstOrNull()?.classId.orEmpty()
        } catch (_: Exception) {
            problem = AppI18n.bi("Could not read the exams.", "পরীক্ষাগুলো লোড করা যায়নি।", lang)
        }
        busy = false
    }

    LaunchedEffect(classId) {
        if (classId.isBlank()) return@LaunchedEffect
        try {
            students = people.findStudents(classId, "")
        } catch (_: Exception) {
            problem = AppI18n.bi("Could not read the roll.", "শিক্ষার্থীদের রোল তালিকা লোড করা যায়নি।", lang)
        }
    }

    val exam = exams.firstOrNull { it.examId == examId }
    val lockReason = examEntryLockReason(exam, activeSession)
    val lockMessage = when (lockReason) {
        ExamEntryLock.PUBLISHED -> AppI18n.bi(
            "This exam is published. Mark entry fields are hidden until an administrator unpublishes it.",
            "এই পরীক্ষাটি প্রকাশিত হয়েছে। অ্যাডমিন প্রকাশনা বাতিল না করা পর্যন্ত নম্বর এন্ট্রির ঘরগুলো বন্ধ থাকবে।",
            lang,
        )
        ExamEntryLock.PAST_SESSION -> {
            val active = normalizeSessionYear(activeSession, "")
            AppI18n.bi(
                "${exam?.examName.orEmpty()} ${exam?.examYear.orEmpty()} belongs to a past session (active session is $active). Mark entry fields are hidden for past sessions.",
                "${AppI18n.trExamName("${exam?.examName.orEmpty()} ${exam?.examYear.orEmpty()}", lang)} পূর্ববর্তী শিক্ষাবর্ষের পরীক্ষা (বর্তমান শিক্ষাবর্ষ ${AppI18n.fmtNum(active, lang)})। পূর্ববর্তী শিক্ষাবর্ষের নম্বর এন্ট্রি বন্ধ রাখা হয়েছে।",
                lang,
            )
        }
        null -> null
    }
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
        val wantedNorm = AppI18n.normalizeBanglaDigits(wanted.trim())
        val found = students.firstOrNull { it.rollNo.toString() == wantedNorm }
        if (found == null) {
            student = null
            problem = AppI18n.bi(
                "No roll ${wanted.trim()} in ${section?.displayName ?: "this section"}.",
                "${section?.let { AppI18n.trClassName(it.displayName, lang) } ?: "এই শাখায়"} রোল ${AppI18n.fmtNum(wantedNorm, lang)} পাওয়া যায়নি।",
                lang,
            )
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
            problem = AppI18n.bi("Could not read that student's marks.", "এই শিক্ষার্থীর নম্বর লোড করা যায়নি।", lang)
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
                    AppI18n.bi("Exam", "পরীক্ষা", lang),
                    exams.map { e ->
                        val lock = examEntryLockReason(e, activeSession)
                        val suffix = when (lock) {
                            ExamEntryLock.PUBLISHED -> " (${AppI18n.bi("published", "প্রকাশিত", lang)})"
                            ExamEntryLock.PAST_SESSION -> " (${AppI18n.bi("past session", "পূর্ববর্তী শিক্ষাবর্ষ", lang)})"
                            null -> ""
                        }
                        e.examId to (AppI18n.trExamName("${e.examName} ${e.examYear}", lang) + suffix)
                    },
                    examId,
                ) {
                    focusLock.clear()
                    examId = it; student = null; roll = ""
                }
                Picker(
                    AppI18n.bi("Section", "শাখা", lang),
                    myClasses.map { it.classId to AppI18n.trClassName(it.displayName, lang) },
                    classId,
                ) {
                    focusLock.clear()
                    classId = it; student = null
                }
                if (!access.hasPapers) {
                    Problem(
                        AppI18n.bi(
                            "No papers have been given to you yet. An administrator " +
                                "decides which are yours on “Who can sign in”.",
                            "আপনাকে এখনো কোনো বিষয় বরাদ্দ দেওয়া হয়নি। অ্যাডমিন 'ব্যবহারকারী ও অ্যাক্সেস' থেকে আপনার বিষয় নির্ধারণ করে দেবেন।",
                            lang,
                        ),
                    )
                }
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
            Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
                Column(Modifier.padding(16.dp)) {
                    Text(
                        "${AppI18n.fmtNum(who.rollNo, lang)} · ${AppI18n.studentDisplayName(who.fullName, who.fullNameBn, lang)}",
                        style = MaterialTheme.typography.titleMedium,
                    )
                    Text(
                        AppI18n.trClassName(who.className, lang) +
                            (who.groupName?.let { " · ${AppI18n.tr(it, lang)}" } ?: ""),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )

                    if (mySubjects.isEmpty()) {
                        Problem(
                            AppI18n.bi(
                                "No subject is assigned to ${who.className} yet.",
                                "${AppI18n.trClassName(who.className, lang)}-এর জন্য এখনো কোনো বিষয় নির্ধারিত হয়নি।",
                                lang,
                            ),
                        )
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
                                AppI18n.subjectDisplayName(s.subjectName, s.subjectNameBn, lang) +
                                    if (s.isOptional) " (${AppI18n.bi("4th", "৪র্থ", lang)})" else "",
                                Modifier.weight(1f),
                                style = MaterialTheme.typography.bodyMedium,
                            )
                            Text(
                                total?.let {
                                    "${AppI18n.fmtNum(it.toInt(), lang)}/${AppI18n.fmtNum(s.fullMarks.toInt(), lang)}"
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
                                    label = AppI18n.bi(
                                        "out of ${s.fullMarks.toInt()}",
                                        "পূর্ণমান ${AppI18n.fmtNum(s.fullMarks.toInt(), lang)}",
                                        lang,
                                    ),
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
                                        label = "${AppI18n.trPart(c.name, lang)} /${AppI18n.fmtNum(c.max.toInt(), lang)}",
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
                            Text(AppI18n.tr("Absent", lang), style = MaterialTheme.typography.bodySmall)
                        }
                        if (grade.failedParts.isNotEmpty()) {
                            Text(
                                grade.failedParts.joinToString(AppI18n.bi(" and ", " ও ", lang)) { AppI18n.trPart(it, lang) } +
                                    AppI18n.bi(
                                        " below the pass mark — this subject is F.",
                                        " অংশে পাস নম্বরের নিচে — বিষয়টি F।",
                                        lang,
                                    ),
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
                            AppI18n.bi(
                                "Not every subject has a mark yet, so there is no GPA.",
                                "সব বিষয়ের নম্বর এখনো দেওয়া হয়নি, তাই জিপিএ তৈরি হয়নি।",
                                lang,
                            ),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    if (live.failed.isNotEmpty()) {
                        Text(
                            AppI18n.bi(
                                "Failed ${live.failed.joinToString(", ")}",
                                "অকৃতকার্য: ${live.failed.joinToString(", ") { AppI18n.subjectDisplayName(it, null, lang) }}",
                                lang,
                            ),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.error,
                        )
                    }
                    if (over) {
                        Problem(
                            AppI18n.bi(
                                "A mark is above what that part is out of.",
                                "কোনো একটি নম্বর নির্ধারিত পূর্ণমানের চেয়ে বেশি।",
                                lang,
                            ),
                        )
                    }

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
                                problem = AppI18n.bi(
                                    "Fix invalid mark fields before saving.",
                                    "সংরক্ষণের আগে ভুল নম্বরের ঘরগুলো ঠিক করুন।",
                                    lang,
                                )
                                return@saver
                            }
                            // Checked before the write, so a teacher is told what
                            // is wrong rather than reading the generic refusal.
                            if (mySubjects.any { !access.canEnterMarks(classId, it.subjectId) }) {
                                problem = AppI18n.bi(
                                    "Those papers are not yours to enter. Ask an administrator to add them to your papers.",
                                    "এই বিষয়গুলোর নম্বর এন্ট্রি করার অনুমতি আপনার নেই। অ্যাডমিনকে আপনার বিষয় তালিকায় যোগ করতে বলুন।",
                                    lang,
                                )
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
                                note = AppI18n.bi(
                                    "Roll ${who.rollNo} saved — ${mySubjects.size} subjects.",
                                    "রোল ${AppI18n.fmtNum(who.rollNo, lang)} সংরক্ষিত হয়েছে — ${AppI18n.fmtNum(mySubjects.size, lang)}-টি বিষয়।",
                                    lang,
                                )
                                if (thenNext) {
                                    val next = students.firstOrNull { it.rollNo > who.rollNo }
                                    student = null
                                    typed = emptyMap()
                                    roll = next?.rollNo?.toString().orEmpty()
                                    if (next != null) open(roll)
                                }
                            } catch (_: Exception) {
                                problem = AppI18n.bi(
                                    "That save was refused. Only a teacher or the head may enter marks.",
                                    "সংরক্ষণ করা যায়নি। শুধুমাত্র শিক্ষক বা প্রধান শিক্ষক নম্বর এন্ট্রি করতে পারেন।",
                                    lang,
                                )
                            }
                            busy = false
                        }
                        Button(
                            enabled = !busy && lockReason == null && !over &&
                                mySubjects.isNotEmpty(),
                            onClick = { scope.launch { save(false) } },
                        ) {
                            Text(
                                if (busy) AppI18n.tr("Saving…", lang)
                                else AppI18n.tr("Save", lang),
                            )
                        }
                        OutlinedButton(
                            enabled = !busy && lockReason == null && !over &&
                                mySubjects.isNotEmpty(),
                            onClick = { scope.launch { save(true) } },
                        ) { Text(AppI18n.bi("Save and next roll", "সংরক্ষণ ও পরবর্তী রোল", lang)) }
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
                        AppI18n.bi(
                            "A blank box is “not entered yet”, not a zero.",
                            "খালি ঘর মানে “এখনো নম্বর দেওয়া হয়নি”, শূন্য নয়।",
                            lang,
                        ),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 8.dp),
                    )
                }
            }
        }
    }
}

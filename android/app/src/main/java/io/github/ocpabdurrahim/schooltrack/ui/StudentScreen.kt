package io.github.ocpabdurrahim.schooltrack.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
import io.github.ocpabdurrahim.schooltrack.data.Access
import io.github.ocpabdurrahim.schooltrack.data.AdminRepository
import io.github.ocpabdurrahim.schooltrack.data.AppI18n
import io.github.ocpabdurrahim.schooltrack.data.AttendanceRepository
import io.github.ocpabdurrahim.schooltrack.data.AttendanceSummary
import io.github.ocpabdurrahim.schooltrack.data.effectiveAttendanceMonthStart
import io.github.ocpabdurrahim.schooltrack.data.effectiveAttendanceStartDate
import io.github.ocpabdurrahim.schooltrack.data.ClassAbove
import io.github.ocpabdurrahim.schooltrack.data.ClassRow
import io.github.ocpabdurrahim.schooltrack.data.Exam
import io.github.ocpabdurrahim.schooltrack.data.DocumentsRepository
import io.github.ocpabdurrahim.schooltrack.data.ExamsRepository
import io.github.ocpabdurrahim.schooltrack.data.IssuedDocument
import io.github.ocpabdurrahim.schooltrack.data.Tabulation
import io.github.ocpabdurrahim.schooltrack.data.canEditStudentInClass
import io.github.ocpabdurrahim.schooltrack.data.canEditStudents
import io.github.ocpabdurrahim.schooltrack.data.explainPrivilege
import io.github.ocpabdurrahim.schooltrack.data.formatClassLabel
import io.github.ocpabdurrahim.schooltrack.data.gpaText
import io.github.ocpabdurrahim.schooltrack.data.nextClassBelow
import io.github.ocpabdurrahim.schooltrack.data.nextFreeRoll
import io.github.ocpabdurrahim.schooltrack.data.normalPrivilege
import io.github.ocpabdurrahim.schooltrack.data.sheetFor
import io.github.ocpabdurrahim.schooltrack.data.PeopleRepository
import io.github.ocpabdurrahim.schooltrack.data.Status
import io.github.ocpabdurrahim.schooltrack.data.StudentDetail
import io.github.ocpabdurrahim.schooltrack.data.label
import kotlinx.coroutines.launch

@Composable
fun StudentScreen(
    studentId: String,
    onEdit: (() -> Unit)?,
    onOpenReport: (String) -> Unit,
    onOpenCard: () -> Unit,
    onOpenAttendance: () -> Unit,
    onOpenResults: () -> Unit,
    onOpenFees: () -> Unit,
    isGuardian: Boolean,
    onBack: () -> Unit,
    onAddAnother: (() -> Unit)? = null,
    access: Access? = null,
    people: PeopleRepository = remember { PeopleRepository() },
    attendanceRepo: AttendanceRepository = remember { AttendanceRepository() },
    examsRepo: ExamsRepository = remember { ExamsRepository() },
    docsRepo: DocumentsRepository = remember { DocumentsRepository() },
    adminRepo: AdminRepository = remember { AdminRepository() },
) {
    val scope = rememberCoroutineScope()
    var student by remember { mutableStateOf<StudentDetail?>(null) }
    var summary by remember { mutableStateOf<AttendanceSummary?>(null) }
    var thisMonth by remember { mutableStateOf(true) }
    var results by remember { mutableStateOf<List<Pair<Exam, Tabulation>>>(emptyList()) }
    var docs by remember { mutableStateOf<List<IssuedDocument>>(emptyList()) }
    var busy by remember { mutableStateOf(true) }
    var problem by remember { mutableStateOf("") }
    var studentClassTeacher by remember { mutableStateOf("") }

    var demoteOpen by remember { mutableStateOf(false) }
    var demoteClasses by remember { mutableStateOf<List<ClassRow>>(emptyList()) }
    var targetClassId by remember { mutableStateOf("") }
    var targetRoster by remember { mutableStateOf<List<StudentDetail>>(emptyList()) }
    var targetRoll by remember { mutableStateOf("") }
    var demoteBusy by remember { mutableStateOf(false) }
    var demoteErr by remember { mutableStateOf("") }
    var demoteNote by remember { mutableStateOf("") }

    LaunchedEffect(studentId) {
        busy = true
        problem = ""
        try {
            val loaded = people.getStudent(studentId)
            if (loaded == null) {
                student = null
                problem = "No student with that number."
            } else if (access != null && !access.canEditStudents) {
                val cls = runCatching { adminRepo.listAllClasses().firstOrNull { it.classId == loaded.classId } }.getOrNull()
                studentClassTeacher = cls?.classTeacher.orEmpty()
                if ((access as? Access.Staff)?.role == "CLASS_TEACHER" && !access.canEditStudentInClass(loaded.classId, studentClassTeacher)) {
                    student = null
                    problem = "As a Class Teacher, you only have access to students in your assigned class."
                } else {
                    student = loaded
                }
            } else {
                student = loaded
            }
        } catch (_: Exception) {
            problem = "That student record could not be read."
        }
        busy = false

        // Results are fetched after the page is usable and never allowed to
        // fail it. A PARENT SEES PUBLISHED RESULTS ONLY — a half-entered
        // result is a number that is still going to move.
        val s = student
        if (s != null) {
            results = try {
                val exams = examsRepo.listExams()
                val subjects = examsRepo.listSubjects()
                val marks = examsRepo.marksForStudent(studentId)
                val allClasses = try { adminRepo.listAllClasses() } catch (_: Exception) { emptyList() }
                exams.mapNotNull { exam ->
                    val mine = marks.filter { it.examId == exam.examId }
                    if (mine.isEmpty()) return@mapNotNull null
                    if (isGuardian && !exam.published) return@mapNotNull null
                    val sitter = io.github.ocpabdurrahim.schooltrack.data.studentAsSat(s, mine, allClasses)
                    val own = sheetFor(listOf(sitter), subjects, marks, exam.examId).first()
                    exam to own.tabulation
                }
            } catch (_: Exception) {
                emptyList()
            }

            // The register is the office's, so a teacher's refusal just leaves
            // the card off rather than failing the screen.
            docs = try { docsRepo.forStudent(studentId) } catch (_: Exception) { emptyList() }
        }
    }

    LaunchedEffect(studentId, thisMonth) {
        summary = null
        try {
            val settings = runCatching { adminRepo.getSettings() }.getOrNull()
            val today = attendanceRepo.todayInDhaka()
            val from = if (thisMonth) {
                effectiveAttendanceMonthStart(today, settings)
            } else {
                effectiveAttendanceStartDate(today, settings)
            }
            summary = people.attendanceFor(studentId, from)
        } catch (_: Exception) {
            // The bio is still worth showing without the attendance — the same
            // rule as the dashboard: one refusal must not empty the screen.
        }
    }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp)) {
        val canDemote = access?.canEditStudents ?: (onEdit != null)
        val canEditThis = onEdit != null && (
            access == null || access.canEditStudentInClass(student?.classId, studentClassTeacher)
            )
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text("Student", style = MaterialTheme.typography.headlineSmall)
            Spacer(Modifier.weight(1f))
            if (canDemote && student?.status == "A") {
                TextButton(
                    onClick = {
                        val s = student ?: return@TextButton
                        if (demoteOpen) {
                            demoteOpen = false
                            return@TextButton
                        }
                        demoteOpen = true
                        demoteErr = ""
                        demoteNote = ""
                        demoteBusy = true
                        scope.launch {
                            try {
                                val all = adminRepo.listAllClasses()
                                    .filter { it.active && it.classId != s.classId }
                                demoteClasses = all
                                val below = nextClassBelow(
                                    ClassAbove(s.classId, s.className, s.section),
                                    all.map { ClassAbove(it.classId, it.className, it.section) },
                                )
                                val picked = (all.firstOrNull { it.classId == below?.classId } ?: all.firstOrNull())?.classId.orEmpty()
                                targetClassId = picked
                                if (picked.isNotBlank()) {
                                    val roster = people.findStudents(picked, "")
                                    targetRoster = roster
                                    targetRoll = nextFreeRoll(roster).toString()
                                } else {
                                    targetRoster = emptyList()
                                    targetRoll = ""
                                }
                            } catch (_: Exception) {
                                demoteErr = "Could not load classes."
                            }
                            demoteBusy = false
                        }
                    },
                ) { Text(if (demoteOpen) "Close" else "Demote") }
            }
            if (canEditThis) TextButton(onClick = onEdit!!) { Text("Edit") }
            if (canEditThis && onAddAnother != null) TextButton(onClick = onAddAnother) { Text("Add new") }
            TextButton(onClick = onOpenCard) { Text("Card") }
            TextButton(onClick = onBack) { Text("Back") }
        }

        if (demoteNote.isNotBlank()) {
            Text(
                demoteNote,
                color = MaterialTheme.colorScheme.primary,
                modifier = Modifier.padding(top = 8.dp),
            )
        }

        if (demoteOpen && onEdit != null && student?.status == "A") {
            val s = student!!
            val parsedRoll = targetRoll.trim().toIntOrNull() ?: 0
            val conflict = if (parsedRoll >= 1) targetRoster.firstOrNull { it.rollNo.toInt() == parsedRoll } else null

            Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
                Column(Modifier.padding(16.dp)) {
                    Text("Demote or change class", style = MaterialTheme.typography.titleMedium)
                    Text(
                        "Move ${s.fullName} back to a lower class (or another section) anytime in the year " +
                            "while keeping past exam marks and receipts intact.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 4.dp),
                    )
                    Picker(
                        "Move to class",
                        demoteClasses.map { it.classId to it.displayName },
                        targetClassId,
                    ) { nextId ->
                        targetClassId = nextId
                        demoteErr = ""
                        scope.launch {
                            demoteBusy = true
                            try {
                                val roster = people.findStudents(nextId, "")
                                targetRoster = roster
                                targetRoll = nextFreeRoll(roster).toString()
                            } catch (_: Exception) {
                                demoteErr = "Could not read destination class."
                            }
                            demoteBusy = false
                        }
                    }
                    OutlinedTextField(
                        value = targetRoll,
                        onValueChange = { targetRoll = it },
                        label = { Text("New roll (next free: ${nextFreeRoll(targetRoster)})") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
                    )
                    if (conflict != null) {
                        Text(
                            "Roll $parsedRoll is already taken by ${conflict.fullName}.",
                            color = MaterialTheme.colorScheme.error,
                            style = MaterialTheme.typography.bodySmall,
                            modifier = Modifier.padding(top = 6.dp),
                        )
                    }
                    if (demoteErr.isNotBlank()) {
                        Text(
                            demoteErr,
                            color = MaterialTheme.colorScheme.error,
                            style = MaterialTheme.typography.bodySmall,
                            modifier = Modifier.padding(top = 6.dp),
                        )
                    }
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        modifier = Modifier.padding(top = 12.dp),
                    ) {
                        Button(
                            enabled = !demoteBusy && targetClassId.isNotBlank() && parsedRoll >= 1 && conflict == null,
                            onClick = {
                                val into = demoteClasses.firstOrNull { it.classId == targetClassId } ?: return@Button
                                demoteBusy = true
                                demoteErr = ""
                                scope.launch {
                                    try {
                                        adminRepo.moveStudentClass(s.studentId, into, parsedRoll)
                                        student = people.getStudent(s.studentId)
                                        demoteOpen = false
                                        demoteNote = "Moved ${s.fullName} to ${into.displayName}, Roll $parsedRoll."
                                    } catch (_: Exception) {
                                        demoteErr = "That move was refused."
                                    }
                                    demoteBusy = false
                                }
                            },
                        ) { Text(if (demoteBusy) "Moving…" else "Confirm demote / move") }
                        OutlinedButton(onClick = { demoteOpen = false }) { Text("Cancel") }
                    }
                }
            }
        }

        if (busy) Text("Loading…", modifier = Modifier.padding(top = 16.dp))
        if (problem.isNotEmpty()) {
            Text(
                problem,
                color = MaterialTheme.colorScheme.error,
                modifier = Modifier.padding(top = 16.dp),
            )
        }

        student?.let { s ->
            val lang by AppI18n.lang.collectAsState()
            Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
                Column(Modifier.padding(16.dp)) {
                    Text(
                        AppI18n.studentDisplayName(s.fullName, s.fullNameBn, lang),
                        style = MaterialTheme.typography.titleLarge,
                    )
                    Text(
                        formatClassLabel(s.className, s.section) + "  ·  Roll " + s.rollNo +
                            (s.groupName?.let { "  ·  " + it } ?: ""),
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    val enrollStatus = io.github.ocpabdurrahim.schooltrack.data.normalStudentStatus(s.status, s.studentStatus)
                    if (enrollStatus != "Running") {
                        Text(
                            when (enrollStatus) {
                                "Pending" -> "Status: Pending (archived off active registers and fees; history kept)."
                                "Irregular" -> "Status: Irregular (on roll, counted out of fees)."
                                else -> "This student is no longer active ($enrollStatus)."
                            },
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.error,
                            modifier = Modifier.padding(top = 8.dp),
                        )
                    }

                    HorizontalDivider(Modifier.padding(vertical = 12.dp))

                    Field(
                        AppI18n.bi("Bangla name", "বাংলা নাম", lang),
                        s.fullNameBn?.takeIf { it.isNotBlank() }
                            ?: AppI18n.transliterateNameToBn(s.fullName),
                    )
                    Field("Student no.", s.studentId)
                    Field("Session", s.session)
                    Field("Registration", s.regNo)
                    Field("Father", s.fatherName)
                    Field("Mother", s.motherName)
                    Field("Date of birth", s.dob)
                    Field("Gender", s.gender)
                    Field("Religion", s.religion)
                    // Always shown, never blank: an office that cannot see the
                    // fee arrangement cannot be expected to keep it right.
                    Field(
                        "Privilege",
                        normalPrivilege(s.privilege).let {
                            if (it == "Regular") it else it + " — " + explainPrivilege(it)
                        },
                    )
                    Field("Blood group", s.bloodGroup)
                    Field("Mobile", s.mobileNo)

                    HorizontalDivider(Modifier.padding(vertical = 12.dp))

                    // The same payload the ID card's QR carries, so a card that
                    // will not scan can be checked against what it should hold.
                    Text("Card code", style = MaterialTheme.typography.labelMedium)
                    Text(
                        "SMS-STU-" + s.studentId,
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                    )
                }
            }

            Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
                Column(Modifier.padding(16.dp)) {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Text("Attendance", style = MaterialTheme.typography.titleMedium)
                        Spacer(Modifier.weight(1f))
                        TextButton(onClick = onOpenAttendance) { Text("Month by month") }
                    }

                    SingleChoiceSegmentedButtonRow(
                        Modifier.fillMaxWidth().padding(top = 8.dp),
                    ) {
                        SegmentedButton(
                            selected = thisMonth,
                            onClick = { thisMonth = true },
                            shape = SegmentedButtonDefaults.itemShape(0, 2),
                        ) { Text("This month") }
                        SegmentedButton(
                            selected = !thisMonth,
                            onClick = { thisMonth = false },
                            shape = SegmentedButtonDefaults.itemShape(1, 2),
                        ) { Text("This year") }
                    }

                    val sum = summary
                    if (sum == null) {
                        Text("Loading…", modifier = Modifier.padding(top = 12.dp))
                    } else if (sum.marked == 0) {
                        Text(
                            "No attendance has been recorded in this period.",
                            style = MaterialTheme.typography.bodyMedium,
                            modifier = Modifier.padding(top = 12.dp),
                        )
                    } else {
                        Row(
                            Modifier.fillMaxWidth().padding(top = 12.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Stat((sum.percent?.toString() ?: "–") + "%", "present")
                            Stat(sum.present.toString(), "days present")
                            Stat(sum.marked.toString(), "days marked")
                        }
                        Text(
                            "Out of the days attendance was actually taken.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(top = 8.dp),
                        )

                        HorizontalDivider(Modifier.padding(vertical = 12.dp))
                        Text("Recent days", style = MaterialTheme.typography.labelMedium)
                        sum.recent.forEach { d ->
                            Row(
                                Modifier.fillMaxWidth().padding(top = 8.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(d.date, style = MaterialTheme.typography.bodyMedium)
                                Text(
                                    d.status.label + (if (d.markedVia == "SCAN") " (scanned)" else ""),
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = if (d.status == Status.A) MaterialTheme.colorScheme.error
                                    else MaterialTheme.colorScheme.onSurface,
                                )
                            }
                        }
                    }
                }
            }

            if (results.isNotEmpty()) {
                Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
                    Column(Modifier.padding(16.dp)) {
                        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Text("Results", style = MaterialTheme.typography.titleMedium)
                        Spacer(Modifier.weight(1f))
                        TextButton(onClick = onOpenResults) { Text("Every exam") }
                        TextButton(onClick = onOpenFees) { Text("Fees") }
                    }
                        results.forEach { (exam, t) ->
                            Row(
                                Modifier.fillMaxWidth()
                                    .clickable { onOpenReport(exam.examId) }
                                    .padding(vertical = 10.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(Modifier.weight(1f)) {
                                    Text(
                                        exam.examName + " " + exam.examYear,
                                        style = MaterialTheme.typography.bodyLarge,
                                    )
                                    Text(
                                        if (t.incomplete) "marks not all in"
                                        else t.letter +
                                            (if (!exam.published) "  ·  not published" else ""),
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                                Text(
                                    gpaText(t.gpa),
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.Bold,
                                    color = if (t.letter == "F") MaterialTheme.colorScheme.error
                                    else MaterialTheme.colorScheme.onSurface,
                                )
                            }
                            HorizontalDivider()
                        }
                    }
                }
            }

            if (docs.isNotEmpty()) {
                Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
                    Column(Modifier.padding(16.dp)) {
                        Text("Documents", style = MaterialTheme.typography.titleMedium)
                        docs.forEach { d ->
                            Row(
                                Modifier.fillMaxWidth().padding(vertical = 8.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Column(Modifier.weight(1f)) {
                                    Text(d.serialNo, style = MaterialTheme.typography.bodyLarge)
                                    Text(
                                        d.type.label + "  ·  " + d.issueDate,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                            }
                            HorizontalDivider()
                        }
                    }
                }
            }

            Spacer(Modifier.padding(bottom = 24.dp))
        }
    }
}

@Composable
private fun Field(label: String, value: String?) {
    if (value.isNullOrBlank()) return
    Row(
        Modifier.fillMaxWidth().padding(top = 6.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(
            label,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Text(value, style = MaterialTheme.typography.bodyMedium)
    }
}

@Composable
private fun Stat(value: String, label: String) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Text(value, style = MaterialTheme.typography.headlineSmall)
        Text(
            label,
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

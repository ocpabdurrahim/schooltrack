package io.github.ocpabdurrahim.schooltrack.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.Card
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import io.github.ocpabdurrahim.schooltrack.data.Access
import io.github.ocpabdurrahim.schooltrack.data.AdminRepository
import io.github.ocpabdurrahim.schooltrack.data.AttendanceReportsRepository
import io.github.ocpabdurrahim.schooltrack.data.AttendanceStats
import io.github.ocpabdurrahim.schooltrack.data.ClassRow
import io.github.ocpabdurrahim.schooltrack.data.Exam
import io.github.ocpabdurrahim.schooltrack.data.ExamsRepository
import io.github.ocpabdurrahim.schooltrack.data.FeesRepository
import io.github.ocpabdurrahim.schooltrack.data.Payment
import io.github.ocpabdurrahim.schooltrack.data.PeopleRepository
import io.github.ocpabdurrahim.schooltrack.data.ResultRow
import io.github.ocpabdurrahim.schooltrack.data.STUDENT_STATUSES
import io.github.ocpabdurrahim.schooltrack.data.SchoolSettings
import io.github.ocpabdurrahim.schooltrack.data.Status
import io.github.ocpabdurrahim.schooltrack.data.StructureRow
import io.github.ocpabdurrahim.schooltrack.data.StudentDetail
import io.github.ocpabdurrahim.schooltrack.data.Subject
import io.github.ocpabdurrahim.schooltrack.data.archiveFeeSummary
import io.github.ocpabdurrahim.schooltrack.data.archiveStudentsForSession
import io.github.ocpabdurrahim.schooltrack.data.attendanceBreakdown
import io.github.ocpabdurrahim.schooltrack.data.availableSessionYears
import io.github.ocpabdurrahim.schooltrack.data.canCollectFees
import io.github.ocpabdurrahim.schooltrack.data.canEditStudentInClass
import io.github.ocpabdurrahim.schooltrack.data.defaultArchiveSession
import io.github.ocpabdurrahim.schooltrack.data.gpaText
import io.github.ocpabdurrahim.schooltrack.data.isAbsentFromExam
import io.github.ocpabdurrahim.schooltrack.data.isClassTeacherRole
import io.github.ocpabdurrahim.schooltrack.data.managedClassesFor
import io.github.ocpabdurrahim.schooltrack.data.meritOrder
import io.github.ocpabdurrahim.schooltrack.data.money
import io.github.ocpabdurrahim.schooltrack.data.normalGroup
import io.github.ocpabdurrahim.schooltrack.data.normalPrivilege
import io.github.ocpabdurrahim.schooltrack.data.normalStudentStatus
import io.github.ocpabdurrahim.schooltrack.data.normalizeSessionYear
import io.github.ocpabdurrahim.schooltrack.data.sessionReceiptsForYear
import io.github.ocpabdurrahim.schooltrack.data.sheetFor
import io.github.ocpabdurrahim.schooltrack.data.totalMarks

enum class ArchiveTab { STUDENTS, RESULTS, ATTENDANCE, FEES }

/**
 * Session-scoped Archive screen: Students, Results, Attendance, and Fees
 * strictly for the selected academic session year.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ArchiveScreen(
    initialTab: ArchiveTab,
    access: Access,
    onOpenStudent: (String) -> Unit,
    onOpenReport: (examId: String, studentId: String) -> Unit,
    onOpenReceipt: (String) -> Unit,
    onBack: () -> Unit,
    admin: AdminRepository = remember { AdminRepository() },
    examsRepo: ExamsRepository = remember { ExamsRepository() },
    feesRepo: FeesRepository = remember { FeesRepository() },
    peopleRepo: PeopleRepository = remember { PeopleRepository() },
    attReportsRepo: AttendanceReportsRepository = remember { AttendanceReportsRepository() },
) {
    val maySeeMoney = access.canCollectFees
    val isClassTeacherOnly = access.isClassTeacherRole

    var tab by remember(initialTab, maySeeMoney) {
        mutableStateOf(
            if (initialTab == ArchiveTab.FEES && !maySeeMoney) ArchiveTab.STUDENTS else initialTab,
        )
    }

    var settings by remember { mutableStateOf<SchoolSettings?>(null) }
    var classes by remember { mutableStateOf<List<ClassRow>>(emptyList()) }
    var exams by remember { mutableStateOf<List<Exam>>(emptyList()) }
    var subjects by remember { mutableStateOf<List<Subject>>(emptyList()) }
    var allStudents by remember { mutableStateOf<List<StudentDetail>>(emptyList()) }
    var structure by remember { mutableStateOf<List<StructureRow>>(emptyList()) }
    var payments by remember { mutableStateOf<List<Payment>>(emptyList()) }

    var sessionYear by remember { mutableStateOf("") }
    var classId by remember { mutableStateOf("") }
    var statusFilter by remember { mutableStateOf("") }
    var search by remember { mutableStateOf("") }

    var sessionMarks by remember { mutableStateOf<List<ResultRow>>(emptyList()) }
    var attMarksByClass by remember {
        mutableStateOf<Map<String, List<Triple<String, String, Status>>>>(emptyMap())
    }
    var selectedExamId by remember { mutableStateOf("") }
    var meritOnly by remember { mutableStateOf(false) }
    var hideAbsent by remember { mutableStateOf(false) }

    var busy by remember { mutableStateOf(true) }
    var loadingSession by remember { mutableStateOf(false) }
    var problem by remember { mutableStateOf("") }

    LaunchedEffect(maySeeMoney) {
        busy = true
        try {
            val s = admin.getSettings()
            val c = admin.listAllClasses()
            val e = examsRepo.listExams()
            val sub = examsRepo.listSubjects()
            val stus = peopleRepo.findStudents(null, "", includeLeft = true)
            val str = if (maySeeMoney) {
                try { feesRepo.listStructure() } catch (_: Exception) { emptyList() }
            } else emptyList()
            val pays = if (maySeeMoney) {
                try { feesRepo.listAllPayments() } catch (_: Exception) { emptyList() }
            } else emptyList()

            settings = s
            classes = c
            exams = e
            subjects = sub
            allStudents = stus
            structure = str
            payments = pays

            val curYear = normalizeSessionYear(s?.sessionLabel, feesRepo.currentYear())
            val years = availableSessionYears(
                sessionLabel = s?.sessionLabel,
                exams = e,
                structure = str,
                payments = pays,
                students = stus,
                currentYear = feesRepo.currentYear(),
            )
            if (sessionYear.isBlank()) {
                sessionYear = defaultArchiveSession(years, curYear)
            }
            problem = ""
        } catch (_: Exception) {
            problem = "Could not load archive data."
        }
        busy = false
    }

    val currentSessionYear = remember(settings) {
        normalizeSessionYear(settings?.sessionLabel, feesRepo.currentYear())
    }
    val years = remember(settings, exams, structure, payments, allStudents) {
        availableSessionYears(
            sessionLabel = settings?.sessionLabel,
            exams = exams,
            structure = structure,
            payments = payments,
            students = allStudents,
            currentYear = feesRepo.currentYear(),
        )
    }
    val sessionExams = remember(exams, sessionYear) {
        exams.filter { it.examYear.trim() == sessionYear }
    }

    LaunchedEffect(sessionExams) {
        if (sessionExams.none { it.examId == selectedExamId }) {
            selectedExamId = sessionExams.firstOrNull()?.examId.orEmpty()
        }
    }

    LaunchedEffect(sessionYear, sessionExams, classes, busy) {
        if (sessionYear.isBlank() || busy) return@LaunchedEffect
        loadingSession = true
        try {
            val marks = sessionExams.flatMap { e ->
                try { examsRepo.marksForExam(e.examId) } catch (_: Exception) { emptyList() }
            }
            val attMap = linkedMapOf<String, List<Triple<String, String, Status>>>()
            for (c in classes) {
                val list = try {
                    attReportsRepo.marksBetween(c.classId, "$sessionYear-01-01", "$sessionYear-12-31")
                } catch (_: Exception) {
                    emptyList()
                }
                attMap[c.classId] = list.map { Triple(it.studentId, it.date, it.status) }
            }
            sessionMarks = marks
            attMarksByClass = attMap
            problem = ""
        } catch (_: Exception) {
            problem = "Could not read records for Session $sessionYear."
        }
        loadingSession = false
    }

    val attendanceClassByStudent = remember(attMarksByClass) {
        buildMap {
            for ((cid, list) in attMarksByClass) {
                for ((sid, _, _) in list) {
                    putIfAbsent(sid, cid)
                }
            }
        }
    }

    val sessionPayments = remember(payments, sessionYear) {
        payments.filter { p -> p.lines.any { it.sessionYear == sessionYear } }
    }

    val visibleClasses = remember(classes, isClassTeacherOnly, access) {
        if (!isClassTeacherOnly) classes
        else access.managedClassesFor(classes) { it.classTeacher }
    }

    LaunchedEffect(isClassTeacherOnly, visibleClasses) {
        if (isClassTeacherOnly && visibleClasses.none { it.classId == classId }) {
            classId = visibleClasses.firstOrNull()?.classId.orEmpty()
        }
    }

    val sessionStudents = remember(
        sessionYear, currentSessionYear, allStudents, classes, sessionMarks,
        sessionPayments, attendanceClassByStudent, isClassTeacherOnly, access,
    ) {
        val list = archiveStudentsForSession(
            sessionYear = sessionYear,
            isCurrentSession = sessionYear == currentSessionYear,
            allStudents = allStudents,
            classes = classes,
            sessionMarks = sessionMarks,
            sessionPayments = sessionPayments,
            attendanceClassByStudent = attendanceClassByStudent,
        )
        if (!isClassTeacherOnly) list
        else list.filter { st ->
            val ct = classes.firstOrNull { it.classId == st.classId }?.classTeacher
            access.canEditStudentInClass(st.classId, ct)
        }
    }

    val filteredStudents = remember(sessionStudents, classId, statusFilter, search) {
        val needle = search.trim().lowercase()
        sessionStudents.filter { s ->
            if (classId.isNotBlank() && s.classId != classId) return@filter false
            if (statusFilter.isNotBlank() && normalStudentStatus(s.status, s.studentStatus) != statusFilter) {
                return@filter false
            }
            if (needle.isEmpty()) return@filter true
            s.fullName.lowercase().contains(needle) ||
                s.rollNo.toString().contains(needle) ||
                s.regNo.orEmpty().lowercase().contains(needle)
        }
    }

    val classMap = remember(classes) { classes.associateBy { it.classId } }
    val resultClassId = classId.ifBlank { visibleClasses.firstOrNull()?.classId.orEmpty() }
    val resultStudents = remember(sessionStudents, resultClassId) {
        sessionStudents.filter { it.classId == resultClassId }
    }
    val resultMarks = remember(sessionMarks, selectedExamId, resultClassId) {
        sessionMarks.filter { it.examId == selectedExamId && it.classId == resultClassId }
    }
    val resultRows = remember(selectedExamId, resultClassId, resultMarks, resultStudents, subjects) {
        if (selectedExamId.isBlank() || resultClassId.isBlank()) emptyList()
        else {
            val withMarks = resultMarks.mapTo(mutableSetOf()) { it.studentId }
            val cohort = resultStudents.filter { it.studentId in withMarks }.ifEmpty { resultStudents }
            sheetFor(cohort, subjects, resultMarks, selectedExamId)
        }
    }
    val shownResults = remember(resultRows, meritOnly, hideAbsent) {
        val ordered = if (meritOnly) meritOrder(resultRows) else resultRows
        if (hideAbsent) ordered.filterNot { isAbsentFromExam(it.tabulation) } else ordered
    }

    val attendanceByStudent = remember(attMarksByClass, classId, filteredStudents) {
        val allMarks = if (classId.isNotBlank()) {
            attMarksByClass[classId].orEmpty()
        } else {
            attMarksByClass.values.flatten()
        }
        attendanceBreakdown(filteredStudents.map { it.studentId }, allMarks)
    }

    val feeSummary = remember(maySeeMoney, sessionPayments, sessionYear, filteredStudents, classId, search) {
        if (!maySeeMoney || sessionYear.isBlank()) null
        else {
            val allowedIds = if (classId.isNotBlank() || search.isNotBlank()) {
                filteredStudents.mapTo(mutableSetOf()) { it.studentId }
            } else null
            archiveFeeSummary(sessionPayments, sessionYear, allowedIds)
        }
    }
    val sessionReceipts = remember(maySeeMoney, sessionPayments, sessionYear, filteredStudents, classId, search) {
        if (!maySeeMoney || sessionYear.isBlank()) emptyList()
        else {
            val allowedIds = if (classId.isNotBlank() || search.isNotBlank()) {
                filteredStudents.mapTo(mutableSetOf()) { it.studentId }
            } else null
            sessionReceiptsForYear(sessionPayments, sessionYear).filter {
                allowedIds == null || it.studentId in allowedIds
            }
        }
    }

    AdminScaffold(
        title = "Session Archive",
        subtitle = "Showing Session ${sessionYear.ifBlank { "—" }} data only",
        onBack = onBack,
    ) {
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Picker(
                    "Session year",
                    years.map { it to if (it == currentSessionYear) "Session $it (current)" else "Session $it" },
                    sessionYear,
                ) { sessionYear = it }

                Row(
                    Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(top = 8.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    FilterChip(
                        selected = tab == ArchiveTab.STUDENTS,
                        onClick = { tab = ArchiveTab.STUDENTS },
                        label = { Text("Students") },
                    )
                    FilterChip(
                        selected = tab == ArchiveTab.RESULTS,
                        onClick = { tab = ArchiveTab.RESULTS },
                        label = { Text("Results") },
                    )
                    FilterChip(
                        selected = tab == ArchiveTab.ATTENDANCE,
                        onClick = { tab = ArchiveTab.ATTENDANCE },
                        label = { Text("Attendance") },
                    )
                    if (maySeeMoney) {
                        FilterChip(
                            selected = tab == ArchiveTab.FEES,
                            onClick = { tab = ArchiveTab.FEES },
                            label = { Text("Fees") },
                        )
                    }
                }

                val classOptions = buildList {
                    if (tab != ArchiveTab.RESULTS && (!isClassTeacherOnly || visibleClasses.size > 1)) {
                        add("" to if (isClassTeacherOnly) "All my sections" else "All sections")
                    }
                    visibleClasses.forEach { add(it.classId to it.displayName) }
                }
                Picker("Section", classOptions, if (tab == ArchiveTab.RESULTS) resultClassId else classId) {
                    classId = it
                }

                if (tab == ArchiveTab.STUDENTS) {
                    Picker(
                        "Status",
                        listOf("" to "Any status") + STUDENT_STATUSES.map { it to it },
                        statusFilter,
                    ) { statusFilter = it }
                }

                if (tab != ArchiveTab.RESULTS) {
                    OutlinedTextField(
                        value = search,
                        onValueChange = { search = it },
                        label = { Text("Search name, roll or reg no.") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth().padding(top = 6.dp),
                    )
                }

                Problem(problem)
            }
        }

        if (busy || loadingSession) {
            Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
                Text("Loading Session $sessionYear archive…", modifier = Modifier.padding(16.dp))
            }
            return@AdminScaffold
        }

        when (tab) {
            ArchiveTab.STUDENTS -> {
                Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
                    Column(Modifier.padding(16.dp)) {
                        Text(
                            "Students in Session $sessionYear (${filteredStudents.size})",
                            style = MaterialTheme.typography.titleMedium,
                        )
                        if (filteredStudents.isEmpty()) {
                            Text("No student records found for Session $sessionYear.", color = Muted, modifier = Modifier.padding(top = 8.dp))
                        } else {
                            filteredStudents.forEach { s ->
                                val st = normalStudentStatus(s.status, s.studentStatus)
                                Row(
                                    Modifier.fillMaxWidth().clickable { onOpenStudent(s.studentId) }
                                        .padding(vertical = 8.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text("${s.rollNo}", fontWeight = FontWeight.Bold, modifier = Modifier.padding(end = 12.dp))
                                    Column(Modifier.weight(1f)) {
                                        Text(s.fullName, fontWeight = FontWeight.Medium)
                                        Text(
                                            listOfNotNull(
                                                "${s.className} - ${s.section}",
                                                "Session ${s.session?.ifBlank { null } ?: sessionYear}",
                                                normalGroup(s.groupName).ifEmpty { null },
                                                normalPrivilege(s.privilege),
                                                st,
                                            ).joinToString(" · "),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = Muted,
                                        )
                                    }
                                }
                                HorizontalDivider(color = Line)
                            }
                        }
                    }
                }
            }

            ArchiveTab.RESULTS -> {
                Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
                    Column(Modifier.padding(16.dp)) {
                        Text("Results in Session $sessionYear", style = MaterialTheme.typography.titleMedium)
                        if (sessionExams.isEmpty()) {
                            Text("No exams recorded under Session $sessionYear.", color = Muted, modifier = Modifier.padding(top = 8.dp))
                        } else {
                            Picker(
                                "Exam ($sessionYear)",
                                sessionExams.map { it.examId to "${it.examName} ${it.examYear}" },
                                selectedExamId,
                            ) { selectedExamId = it }

                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                modifier = Modifier.padding(top = 6.dp),
                            ) {
                                FilterChip(
                                    selected = !meritOnly,
                                    onClick = { meritOnly = false },
                                    label = { Text("By roll") },
                                )
                                FilterChip(
                                    selected = meritOnly,
                                    onClick = { meritOnly = true },
                                    label = { Text("Merit order") },
                                )
                                FilterChip(
                                    selected = hideAbsent,
                                    onClick = { hideAbsent = !hideAbsent },
                                    label = { Text("Hide absent") },
                                )
                            }

                            Text(
                                "${classMap[resultClassId]?.displayName ?: resultClassId} · ${shownResults.size} student(s)",
                                style = MaterialTheme.typography.bodySmall,
                                color = Muted,
                                modifier = Modifier.padding(vertical = 8.dp),
                            )

                            shownResults.forEach { r ->
                                Row(
                                    Modifier.fillMaxWidth()
                                        .clickable {
                                            if (selectedExamId.isNotBlank()) {
                                                onOpenReport(selectedExamId, r.student.studentId)
                                            }
                                        }
                                        .padding(vertical = 8.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(
                                        "${r.position ?: "—"}",
                                        fontWeight = FontWeight.Bold,
                                        modifier = Modifier.padding(end = 10.dp),
                                    )
                                    Column(Modifier.weight(1f)) {
                                        Text("${r.student.fullName} (Roll ${r.student.rollNo})", fontWeight = FontWeight.Medium)
                                        val statusText = when {
                                            r.tabulation.incomplete -> "Incomplete"
                                            r.tabulation.failed.isNotEmpty() -> "Failed: ${r.tabulation.failed.joinToString(", ")}"
                                            else -> "Passed"
                                        }
                                        Text(
                                            "GPA ${gpaText(r.tabulation.gpa)} (${r.tabulation.letter}) · Total ${totalMarks(r.tabulation)?.toInt() ?: "—"} · $statusText",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = Muted,
                                        )
                                    }
                                    TextButton(onClick = {
                                        if (selectedExamId.isNotBlank()) {
                                            onOpenReport(selectedExamId, r.student.studentId)
                                        }
                                    }) { Text("Card") }
                                }
                                HorizontalDivider(color = Line)
                            }
                        }
                    }
                }
            }

            ArchiveTab.ATTENDANCE -> {
                Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
                    Column(Modifier.padding(16.dp)) {
                        Text(
                            "Attendance in Session $sessionYear (${filteredStudents.size})",
                            style = MaterialTheme.typography.titleMedium,
                        )
                        if (filteredStudents.isEmpty()) {
                            Text("No attendance records found for Session $sessionYear.", color = Muted, modifier = Modifier.padding(top = 8.dp))
                        } else {
                            filteredStudents.forEach { s ->
                                val st: AttendanceStats? = attendanceByStudent[s.studentId]
                                Row(
                                    Modifier.fillMaxWidth().clickable { onOpenStudent(s.studentId) }
                                        .padding(vertical = 8.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text("${s.rollNo}", fontWeight = FontWeight.Bold, modifier = Modifier.padding(end = 12.dp))
                                    Column(Modifier.weight(1f)) {
                                        Text(s.fullName, fontWeight = FontWeight.Medium)
                                        Text(
                                            "${s.className} - ${s.section} · Marked ${st?.marked ?: 0} · Present ${st?.present ?: 0} · Absent ${st?.absent ?: 0} · Leave ${st?.leave ?: 0}",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = Muted,
                                        )
                                    }
                                    Text(
                                        st?.presentPercent?.let { "${it.toInt()}%" } ?: "—",
                                        fontWeight = FontWeight.Bold,
                                    )
                                }
                                HorizontalDivider(color = Line)
                            }
                        }
                    }
                }
            }

            ArchiveTab.FEES -> {
                if (maySeeMoney && feeSummary != null) {
                    Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
                        Column(Modifier.padding(16.dp)) {
                            Text("Fee Summary — Session $sessionYear", style = MaterialTheme.typography.titleMedium)
                            Spacer(Modifier.padding(top = 6.dp))
                            Text("Collected: ৳${money(feeSummary.collected)} (${feeSummary.receiptCount} receipts)", fontWeight = FontWeight.SemiBold)
                            Text("Discount allowed: ৳${money(feeSummary.discount)}", style = MaterialTheme.typography.bodySmall, color = Muted)
                            if (feeSummary.unpaidBilled > 0) {
                                Text("Unpaid challans: ৳${money(feeSummary.unpaidBilled)}", style = MaterialTheme.typography.bodySmall, color = Muted)
                            }
                            if (feeSummary.byHead.isNotEmpty()) {
                                HorizontalDivider(Modifier.padding(vertical = 8.dp), color = Line)
                                Text("By fee head ($sessionYear)", fontWeight = FontWeight.SemiBold)
                                feeSummary.byHead.forEach { (head, amt) ->
                                    Row(Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
                                        Text(head, modifier = Modifier.weight(1f))
                                        Text("৳${money(amt)}", fontWeight = FontWeight.Medium)
                                    }
                                }
                            }
                        }
                    }

                    Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
                        Column(Modifier.padding(16.dp)) {
                            Text("Receipts for Session $sessionYear (${sessionReceipts.size})", style = MaterialTheme.typography.titleMedium)
                            if (sessionReceipts.isEmpty()) {
                                Text("No fee receipts found for Session $sessionYear.", color = Muted, modifier = Modifier.padding(top = 8.dp))
                            } else {
                                sessionReceipts.forEach { r ->
                                    Row(
                                        Modifier.fillMaxWidth().clickable { onOpenReceipt(r.receiptNo) }
                                            .padding(vertical = 8.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Column(Modifier.weight(1f)) {
                                            Text("${r.receiptNo} · ${r.studentName}", fontWeight = FontWeight.Medium)
                                            Text(
                                                "${r.paymentDate} · ${r.classLabel} (Roll ${r.rollNo}) · ${r.lineSummary}",
                                                style = MaterialTheme.typography.bodySmall,
                                                color = Muted,
                                            )
                                        }
                                        Text("৳${money(r.sessionPaid)}", fontWeight = FontWeight.Bold)
                                    }
                                    HorizontalDivider(color = Line)
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

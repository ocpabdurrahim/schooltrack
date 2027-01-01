package io.github.ocpabdurrahim.schooltrack.ui

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import io.github.ocpabdurrahim.schooltrack.data.AdminRepository
import io.github.ocpabdurrahim.schooltrack.data.Candidate
import io.github.ocpabdurrahim.schooltrack.data.ClassAbove
import io.github.ocpabdurrahim.schooltrack.data.ClassRow
import io.github.ocpabdurrahim.schooltrack.data.Exam
import io.github.ocpabdurrahim.schooltrack.data.ExamsRepository
import io.github.ocpabdurrahim.schooltrack.data.Move
import io.github.ocpabdurrahim.schooltrack.data.Occupant
import io.github.ocpabdurrahim.schooltrack.data.PendingDecision
import io.github.ocpabdurrahim.schooltrack.data.PeopleRepository
import io.github.ocpabdurrahim.schooltrack.data.PromotionSort
import io.github.ocpabdurrahim.schooltrack.data.Standing
import io.github.ocpabdurrahim.schooltrack.data.StudentDetail
import io.github.ocpabdurrahim.schooltrack.data.Subject
import io.github.ocpabdurrahim.schooltrack.data.What
import io.github.ocpabdurrahim.schooltrack.data.fmtMark
import io.github.ocpabdurrahim.schooltrack.data.gpaText
import io.github.ocpabdurrahim.schooltrack.data.isAbsentFromExam
import io.github.ocpabdurrahim.schooltrack.data.layout
import io.github.ocpabdurrahim.schooltrack.data.marksTotal
import io.github.ocpabdurrahim.schooltrack.data.nextClassAbove
import io.github.ocpabdurrahim.schooltrack.data.normalStudentStatus
import io.github.ocpabdurrahim.schooltrack.data.normalizeSessionYear
import io.github.ocpabdurrahim.schooltrack.data.pendingResolutionPlan
import io.github.ocpabdurrahim.schooltrack.data.promotionPlan
import io.github.ocpabdurrahim.schooltrack.data.sheetFor
import io.github.ocpabdurrahim.schooltrack.data.shortGroup
import io.github.ocpabdurrahim.schooltrack.data.shortName
import io.github.ocpabdurrahim.schooltrack.data.sortMoves
import io.github.ocpabdurrahim.schooltrack.data.standing
import io.github.ocpabdurrahim.schooltrack.data.subjectRank
import io.github.ocpabdurrahim.schooltrack.data.subjectsForClass
import io.github.ocpabdurrahim.schooltrack.data.withCustomRolls
import kotlinx.coroutines.launch

/**
 * Moving a class up at the end of the year.
 *
 * The merit list of the final exam decides next year's roll numbers: first in
 * merit becomes roll 1. Class Ten has nowhere above it, so its students are
 * archived instead.
 *
 * Everything here is a PROPOSAL until the button is pressed. It rewrites every
 * child's class and roll number, which is why it is not done as a side effect
 * of publishing a result — and why the whole plan is on screen, named child by
 * child, before anything is written.
 *
 * The twin of web/src/pages/Promote.tsx.
 */
@Composable
fun PromoteScreen(
    onBack: () -> Unit,
    exams0: ExamsRepository = remember { ExamsRepository() },
    admin: AdminRepository = remember { AdminRepository() },
    people: PeopleRepository = remember { PeopleRepository() },
) {
    val scope = rememberCoroutineScope()

    var exams by remember { mutableStateOf<List<Exam>>(emptyList()) }
    var classes by remember { mutableStateOf<List<ClassRow>>(emptyList()) }
    var subjects by remember { mutableStateOf<List<Subject>>(emptyList()) }
    var activeSession by remember { mutableStateOf("") }
    var students by remember { mutableStateOf<List<StudentDetail>>(emptyList()) }
    var pendingList by remember { mutableStateOf<List<StudentDetail>>(emptyList()) }
    var allPendingByClass by remember { mutableStateOf<Map<String, Int>>(emptyMap()) }
    var into by remember { mutableStateOf<List<StudentDetail>>(emptyList()) }
    var marks by remember { mutableStateOf<List<io.github.ocpabdurrahim.schooltrack.data.ResultRow>>(emptyList()) }

    var examId by remember { mutableStateOf("") }
    var classId by remember { mutableStateOf("") }
    var takeAnyway by remember { mutableStateOf<Set<String>>(emptySet()) }
    var holdBack by remember { mutableStateOf<Set<String>>(emptySet()) }
    var pendingIds by remember { mutableStateOf<Set<String>>(emptySet()) }
    var customRolls by remember { mutableStateOf<Map<String, String>>(emptyMap()) }
    var pendingActions by remember { mutableStateOf<Map<String, PendingDecision>>(emptyMap()) }
    var pendingCustomRolls by remember { mutableStateOf<Map<String, String>>(emptyMap()) }
    var pendingWorking by remember { mutableStateOf(false) }
    var pendingProblem by remember { mutableStateOf("") }
    var pendingNote by remember { mutableStateOf("") }
    var appendRemaining by remember { mutableStateOf(false) }
    var hideAbsent by remember { mutableStateOf(false) }
    var sortBy by remember { mutableStateOf(PromotionSort.NEW_ROLL) }

    var busy by remember { mutableStateOf(true) }
    var working by remember { mutableStateOf(false) }
    var problem by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }

    suspend fun refreshPendingCounts() {
        try {
            val all = people.findStudents(null, "", includeLeft = true)
            val counts = mutableMapOf<String, Int>()
            for (s in all) {
                if (normalStudentStatus(s.status, s.studentStatus) != "Pending") continue
                counts[s.classId] = (counts[s.classId] ?: 0) + 1
            }
            allPendingByClass = counts
        } catch (_: Exception) {}
    }

    LaunchedEffect(Unit) {
        try {
            exams = exams0.listExams()
            classes = admin.listAllClasses()
            subjects = exams0.listSubjects()
            activeSession = normalizeSessionYear(runCatching { admin.getSettings() }.getOrNull()?.sessionLabel, "")
            // Only a final exam can move a class up, and only once published.
            examId = exams.firstOrNull { it.isFinal && it.published }?.examId.orEmpty()
            refreshPendingCounts()
        } catch (_: Exception) {
            problem = "Could not load the exams."
        }
        busy = false
    }

    val exam = exams.firstOrNull { it.examId == examId }
    val here = classes.firstOrNull { it.classId == classId }
    val above = here?.let {
        nextClassAbove(
            ClassAbove(it.classId, it.className, it.section),
            classes.map { c -> ClassAbove(c.classId, c.className, c.section) },
        )
    }

    LaunchedEffect(classId, examId, above?.classId) {
        if (classId.isBlank()) {
            students = emptyList(); pendingList = emptyList(); marks = emptyList(); into = emptyList()
            pendingActions = emptyMap(); pendingCustomRolls = emptyMap(); pendingProblem = ""; pendingNote = ""
            return@LaunchedEffect
        }
        busy = true
        try {
            val allInClass = people.findStudents(classId, "", includeLeft = true)
            students = allInClass.filter { it.status == "A" }
            pendingList = allInClass.filter { normalStudentStatus(it.status, it.studentStatus) == "Pending" }
            marks = if (examId.isNotBlank()) exams0.marksForExam(examId, classId) else emptyList()
            into = above?.let { people.findStudents(it.classId, "") } ?: emptyList()
            takeAnyway = emptySet()
            holdBack = emptySet()
            pendingIds = emptySet()
            customRolls = emptyMap()
            pendingActions = emptyMap()
            pendingCustomRolls = emptyMap()
            pendingProblem = ""
            pendingNote = ""
            appendRemaining = false
            note = ""
            problem = ""
        } catch (_: Exception) {
            problem = "Could not load that class."
        }
        busy = false
    }

    val noExam = examId.isBlank()
    val sheet = remember(students, subjects, marks, examId, noExam) {
        if (students.isEmpty() || noExam) emptyList() else sheetFor(students, subjects, marks, examId)
    }

    val candidates: List<Candidate> = remember(noExam, students, sheet) {
        if (noExam) {
            students.sortedWith(compareBy<StudentDetail> { it.rollNo }.thenBy { it.fullName }).map { s ->
                Candidate(
                    studentId = s.studentId,
                    fullName = s.fullName,
                    rollNo = s.rollNo.toInt(),
                    gpa = 5.0,
                    total = null,
                    failed = emptyList(),
                    incomplete = false,
                    groupName = s.groupName,
                    absentFromExam = false,
                )
            }
        } else {
            sheet.map { r ->
                Candidate(
                    studentId = r.student.studentId,
                    fullName = r.student.fullName,
                    rollNo = r.student.rollNo.toInt(),
                    gpa = r.tabulation.gpa,
                    total = marksTotal(r.tabulation.subjects.map { it.mark }).first,
                    failed = r.tabulation.failed,
                    incomplete = r.tabulation.incomplete,
                    groupName = r.student.groupName,
                    letter = r.tabulation.letter,
                    meritGpa = r.merit.gpa,
                    meritTotal = r.merit.total,
                    failedCount = r.merit.failed,
                    firstPaper = r.merit.firstPaper,
                    meritPosition = r.position,
                    absentFromExam = isAbsentFromExam(r.tabulation),
                )
            }
        }
    }

    val className = here?.className ?: students.firstOrNull()?.className.orEmpty()
    val tiePaper = remember(className, subjects, noExam) {
        if (className.isBlank() || noExam) null
        else subjectsForClass(subjects, className).minByOrNull { subjectRank(it) }
    }
    val streamed = remember(noExam, candidates, sheet, className) {
        if (noExam) candidates.any { !it.groupName.isNullOrBlank() }
        else layout(sheet.map { it.tabulation }, className).groupSlots.any { it.size > 1 }
    }

    val basePlan = remember(classId, above?.classId, candidates, into, appendRemaining, takeAnyway, holdBack, pendingIds) {
        promotionPlan(
            fromClassId = classId,
            toClassId = above?.classId,
            candidates = candidates,
            alreadyThere = into.size,
            takeAnyway = takeAnyway,
            remainingInTarget = into.map { Occupant(it.studentId, it.rollNo.toInt(), it.fullName) },
            appendRemaining = appendRemaining,
            holdBack = holdBack,
            setPending = pendingIds,
        )
    }

    val rollOverrides = remember(customRolls) {
        customRolls.mapValues { (_, raw) -> raw.trim().toIntOrNull() }
    }
    val rollChecked = remember(basePlan, rollOverrides) {
        if (basePlan.problem.isNotBlank()) {
            io.github.ocpabdurrahim.schooltrack.data.RollPlan(basePlan.moves)
        } else {
            withCustomRolls(basePlan.moves, rollOverrides)
        }
    }
    val plan = remember(basePlan, rollChecked) {
        basePlan.copy(moves = rollChecked.moves)
    }
    val rollProblem = rollChecked.problem

    val byId = remember(candidates) { candidates.associateBy { it.studentId } }
    val absentHiddenCount = remember(noExam, plan.moves, byId, takeAnyway) {
        if (noExam) 0
        else plan.moves.count { it.what != What.APPENDED && byId[it.studentId]?.absentFromExam == true && it.studentId !in takeAnyway }
    }
    val visibleMoves = remember(hideAbsent, noExam, plan.moves, byId, takeAnyway, sortBy) {
        val base = if (hideAbsent && !noExam) {
            plan.moves.filter { it.what == What.APPENDED || byId[it.studentId]?.absentFromExam != true || it.studentId in takeAnyway }
        } else {
            plan.moves
        }
        sortMoves(base, sortBy)
    }
    val incomingIds = remember(visibleMoves) {
        visibleMoves.filter { it.what != What.APPENDED }.map { it.studentId }.toSet()
    }
    val allManualMoving = incomingIds.isNotEmpty() && incomingIds.all { it !in holdBack }
    val eligibleIds = remember(visibleMoves, byId) {
        visibleMoves.filter { m ->
            if (m.what == What.APPENDED) return@filter false
            val c = byId[m.studentId]
            c == null || standing(c) != Standing.PASSED
        }.map { it.studentId }.toSet()
    }
    val allEligibleTicked = eligibleIds.isNotEmpty() && eligibleIds.all { it in takeAnyway }

    val goingUp = plan.moves.count { it.what == What.UP }
    val appending = plan.moves.count { it.what == What.APPENDED }
    val pendingArchived = plan.moves.count { it.what == What.ARCHIVED && it.archiveStatus == "Pending" }
    val archiving = plan.moves.count { it.what == What.ARCHIVED }
    val graduated = archiving - pendingArchived
    val staying = plan.moves.count { it.what == What.STAYS }
    val nonMovingIds = remember(visibleMoves) {
        visibleMoves.filter {
            it.what == What.STAYS || (it.what == What.ARCHIVED && it.archiveStatus == "Pending")
        }.map { it.studentId }.toSet()
    }
    val allNonMovingPending = nonMovingIds.isNotEmpty() && nonMovingIds.all { it in pendingIds }

    val pendingRollOverrides = remember(pendingCustomRolls) {
        buildMap<String, Int?> {
            for ((id, raw) in pendingCustomRolls) {
                val trimmed = raw.trim()
                if (trimmed.isNotEmpty()) put(id, trimmed.toIntOrNull())
            }
        }
    }
    val pendingPlan = remember(
        classId, above?.classId, pendingList, students, into, pendingActions, pendingRollOverrides,
    ) {
        pendingResolutionPlan(
            fromClassId = classId,
            toClassId = above?.classId,
            pendingStudents = pendingList,
            sameClassOccupants = students.map { Occupant(it.studentId, it.rollNo.toInt(), it.fullName) },
            nextClassOccupants = into.map { Occupant(it.studentId, it.rollNo.toInt(), it.fullName) },
            actions = pendingActions,
            customRolls = pendingRollOverrides,
        )
    }
    val pendingApplyingCount = pendingPlan.moves.count { it.action != PendingDecision.KEEP }

    val finals = exams.filter { it.isFinal }

    AdminScaffold(
        "Move a class up",
        listOfNotNull(
            exam?.let { it.examName + " " + it.examYear },
            here?.displayName,
            above?.className?.let { "to $it" } ?: here?.let { "to nowhere — archived" },
        ).joinToString(" · ").ifBlank { "Pick a final exam and a class" },
        onBack,
    ) {

        Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
            Column(Modifier.padding(16.dp)) {
                Text(
                    "The merit list of the final exam decides next year's roll " +
                        "numbers: first in merit becomes roll 1. Nothing is written " +
                        "until you press the button at the bottom, and a student's " +
                        "past results are not touched — a result remembers the class " +
                        "and roll it was entered under.",
                    style = MaterialTheme.typography.bodySmall,
                    color = Muted,
                )

                if (finals.isEmpty() && !noExam) {
                    Problem(
                        "No exam is marked as the final exam of the year. Tick " +
                            "\"the final exam of the year\" on one, in Exams and subjects.",
                    )
                }

                Picker(
                    "Exam (or Without exam)",
                    listOf("" to "Without exam (move all & decide rolls)") + finals.map {
                        it.examId to (
                            it.examName + " " + it.examYear +
                                if (it.published) "" else " (not published)"
                            )
                    },
                    examId,
                ) { examId = it }

                Picker("Class", classes.map { it.classId to it.displayName }, classId) {
                    classId = it
                }

                OutlinedTextField(
                    value = when {
                        above != null -> above.className
                        here != null -> "nowhere — archived"
                        else -> "—"
                    },
                    onValueChange = {},
                    readOnly = true,
                    label = { Text("Moving to") },
                    modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
                )

                if (exam != null && !exam.published) {
                    Problem(
                        "That exam is not published yet. Publish the result before " +
                            "moving the class up, so the merit list everyone can see " +
                            "is the one that decided the roll numbers.",
                    )
                }
                if (here != null && above == null) {
                    Text(
                        "There is no class above ${here.displayName}, so these students " +
                            "have finished with the school. They will be archived: kept " +
                            "with all their results, and off every register, mark sheet " +
                            "and fee list.",
                        style = MaterialTheme.typography.bodySmall,
                        color = Muted,
                        modifier = Modifier.padding(top = 8.dp),
                    )
                }
                if (above != null && into.isNotEmpty()) {
                    Row(
                        Modifier.fillMaxWidth().padding(top = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Checkbox(
                            checked = appendRemaining,
                            onCheckedChange = { appendRemaining = it },
                        )
                        Text(
                            "Append ${into.size} remaining student(s) in ${above.className} - ${above.section} " +
                                "after new merit rolls 1–$goingUp (remaining at ${goingUp + 1}+)",
                            style = MaterialTheme.typography.bodySmall,
                        )
                    }
                }
                Problem(problem)
                if (note.isNotEmpty()) {
                    Text(
                        note,
                        style = MaterialTheme.typography.bodyMedium,
                        color = Green,
                        modifier = Modifier.padding(top = 8.dp),
                    )
                }
                if (allPendingByClass.isNotEmpty()) {
                    Text(
                        "Pending students waiting decision:",
                        style = MaterialTheme.typography.bodySmall,
                        color = Muted,
                        modifier = Modifier.padding(top = 10.dp),
                    )
                    Row(
                        Modifier.fillMaxWidth().horizontalScroll(rememberScrollState())
                            .padding(top = 6.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        classes.filter { (allPendingByClass[it.classId] ?: 0) > 0 }.forEach { c ->
                            androidx.compose.material3.OutlinedButton(
                                onClick = { classId = c.classId },
                            ) { Text("${c.displayName} (${allPendingByClass[c.classId]})") }
                        }
                    }
                }
            }
        }

        // Not an error on the back of a success or when only Pending students remain.
        if (plan.problem.isNotEmpty() && note.isEmpty() && !(students.isEmpty() && pendingList.isNotEmpty())) {
            Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
                Column(Modifier.padding(16.dp)) { Problem(plan.problem) }
            }
        }

        if (!busy && plan.problem.isEmpty() && plan.moves.isNotEmpty()) {
            Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
                Column(Modifier.padding(16.dp)) {
                    // Joined rather than concatenated, so a count of nought
                    // cannot leave a dangling separator at the front.
                    Text(
                        listOfNotNull(
                            if (goingUp > 0) "$goingUp going up" else null,
                            if (appending > 0) "$appending remaining appended" else null,
                            if (pendingArchived > 0) "$pendingArchived pending (archived)" else null,
                            if (graduated > 0) "$graduated archived" else null,
                            if (staying > 0) "$staying staying down" else null,
                            if (hideAbsent && absentHiddenCount > 0) "$absentHiddenCount absent hidden" else null,
                        ).joinToString(" · ").ifEmpty { "Nothing to do" },
                        style = MaterialTheme.typography.titleMedium,
                    )
                    for (w in plan.warnings) {
                        Text(
                            w,
                            style = MaterialTheme.typography.bodySmall,
                            color = Muted,
                            modifier = Modifier.padding(top = 6.dp),
                        )
                    }

                    Picker(
                        "Sort by",
                        listOf(
                            PromotionSort.NEW_ROLL.name to "New roll",
                            PromotionSort.ROLL.name to "Current roll",
                        ),
                        sortBy.name,
                    ) { sortBy = PromotionSort.valueOf(it) }

                    if (!noExam) {
                        Row(
                            Modifier.fillMaxWidth().padding(top = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Checkbox(
                                checked = hideAbsent,
                                onCheckedChange = { hideAbsent = it },
                            )
                            Text("Hide absent students (no marks in any subject)")
                        }
                    }

                    if (above != null && (goingUp + appending) > 0) {
                        Row(
                            Modifier.fillMaxWidth().padding(top = 8.dp),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            androidx.compose.material3.OutlinedButton(
                                onClick = {
                                    val next = mutableMapOf<String, String>()
                                    for (m in basePlan.moves) {
                                        if (m.what == What.UP) next[m.studentId] = m.fromRoll.toString()
                                    }
                                    customRolls = next
                                },
                            ) { Text("Keep current rolls") }

                            if (customRolls.isNotEmpty()) {
                                TextButton(onClick = { customRolls = emptyMap() }) {
                                    Text("Auto 1–$goingUp")
                                }
                            }
                        }
                    }

                    if (noExam && incomingIds.isNotEmpty()) {
                        androidx.compose.material3.OutlinedButton(
                            onClick = {
                                if (allManualMoving) {
                                    holdBack = incomingIds
                                } else {
                                    holdBack = emptySet()
                                    pendingIds = pendingIds - incomingIds
                                }
                            },
                            modifier = Modifier.padding(top = 8.dp),
                        ) {
                            Text(
                                if (allManualMoving) {
                                    "Untick all Move up (${incomingIds.size})"
                                } else {
                                    "Tick all Move up (${incomingIds.size})"
                                },
                            )
                        }
                    } else if (!noExam && eligibleIds.isNotEmpty()) {
                        androidx.compose.material3.OutlinedButton(
                            onClick = {
                                if (allEligibleTicked) {
                                    takeAnyway = takeAnyway - eligibleIds
                                } else {
                                    takeAnyway = takeAnyway + eligibleIds
                                    pendingIds = pendingIds - eligibleIds
                                }
                            },
                            modifier = Modifier.padding(top = 8.dp),
                        ) {
                            Text(
                                if (allEligibleTicked) "Untick all Take up anyway (${eligibleIds.size})"
                                else "Tick all Take up anyway (${eligibleIds.size})",
                            )
                        }
                    }

                    if (nonMovingIds.isNotEmpty()) {
                        androidx.compose.material3.OutlinedButton(
                            onClick = {
                                if (allNonMovingPending) {
                                    pendingIds = pendingIds - nonMovingIds
                                } else {
                                    takeAnyway = takeAnyway - nonMovingIds
                                    pendingIds = pendingIds + nonMovingIds
                                }
                            },
                            modifier = Modifier.padding(top = 8.dp),
                        ) {
                            Text(
                                if (allNonMovingPending) "Clear Pending (${nonMovingIds.size})"
                                else "Set non-moving Pending (${nonMovingIds.size})",
                            )
                        }
                    }

                    Row(
                        Modifier.fillMaxWidth().horizontalScroll(rememberScrollState())
                            .padding(top = 10.dp),
                    ) {
                        Column {
                            Row(Modifier.padding(vertical = 6.dp)) {
                                if (!noExam) Cell("Pos", 44, bold = true)
                                Cell("Roll", 48, bold = true)
                                Cell("Name", 156, bold = true)
                                if (streamed) Cell("Grp", 44, bold = true)
                                if (!noExam) {
                                    Cell("GPA", 60, bold = true)
                                    Cell("Grd", 44, bold = true)
                                    Cell("Total", 56, bold = true)
                                    Cell("Fail", 44, bold = true)
                                    if (tiePaper != null) Cell(shortName(tiePaper.subjectName), 60, bold = true)
                                    Cell("Result", 160, bold = true)
                                }
                                Cell("New roll", 84, bold = true)
                                Row(Modifier.width(90.dp), verticalAlignment = Alignment.CenterVertically) {
                                    if (noExam) {
                                        Checkbox(
                                            checked = allManualMoving,
                                            enabled = incomingIds.isNotEmpty(),
                                            onCheckedChange = { on ->
                                                if (on) {
                                                    holdBack = emptySet()
                                                    pendingIds = pendingIds - incomingIds
                                                } else {
                                                    holdBack = incomingIds
                                                }
                                            },
                                        )
                                        Text(
                                            "Move up",
                                            style = MaterialTheme.typography.bodySmall,
                                            fontWeight = FontWeight.SemiBold,
                                        )
                                    } else {
                                        Checkbox(
                                            checked = allEligibleTicked,
                                            enabled = eligibleIds.isNotEmpty(),
                                            onCheckedChange = { on ->
                                                if (on) {
                                                    takeAnyway = takeAnyway + eligibleIds
                                                    pendingIds = pendingIds - eligibleIds
                                                } else {
                                                    takeAnyway = takeAnyway - eligibleIds
                                                }
                                            },
                                        )
                                        Text(
                                            "Move up",
                                            style = MaterialTheme.typography.bodySmall,
                                            fontWeight = FontWeight.SemiBold,
                                        )
                                    }
                                }
                                Cell("Pending", 72, bold = true)
                            }
                            if (visibleMoves.isEmpty()) {
                                Text(
                                    "All students in this section are absent (no marks entered yet).",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = Muted,
                                    modifier = Modifier.padding(vertical = 10.dp),
                                )
                            }
                            visibleMoves.forEach { m ->
                                if (m.what == What.APPENDED) {
                                    Row(
                                        Modifier.fillMaxWidth().padding(vertical = 4.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        if (!noExam) Cell("—", 44)
                                        Cell("${m.fromRoll}", 48)
                                        Cell("${m.fullName} · remaining", 156)
                                        if (streamed) Cell("—", 44)
                                        if (!noExam) {
                                            Cell("—", 60)
                                            Cell("·", 44)
                                            Cell("—", 56)
                                            Cell("—", 44)
                                            if (tiePaper != null) Cell("—", 60)
                                            Cell("Remaining — appended", 160)
                                        }
                                        OutlinedTextField(
                                            value = customRolls[m.studentId] ?: (m.toRoll?.toString() ?: ""),
                                            onValueChange = { v -> customRolls = customRolls + (m.studentId to v) },
                                            singleLine = true,
                                            modifier = Modifier.width(84.dp).padding(end = 6.dp),
                                        )
                                        Row(Modifier.width(90.dp)) {}
                                        Row(Modifier.width(72.dp)) {}
                                    }
                                    return@forEach
                                }
                                val c = byId[m.studentId]
                                val how = c?.let { standing(it) } ?: Standing.INCOMPLETE
                                val failedCount = c?.failedCount ?: c?.failed?.size ?: 0
                                val meritTotal = c?.meritTotal ?: c?.total
                                val showBracketed = c?.incomplete == true && c.meritGpa != null
                                val gpaLabel = if (showBracketed) {
                                    "(${gpaText(c?.meritGpa)})"
                                } else {
                                    gpaText(c?.gpa)
                                }
                                val nameLabel = m.fullName + when {
                                    noExam -> ""
                                    c?.absentFromExam == true -> " · absent"
                                    c?.incomplete == true -> " · marks not all in"
                                    else -> ""
                                }
                                Row(
                                    Modifier.fillMaxWidth().padding(vertical = 4.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    if (!noExam) Cell(c?.meritPosition?.toString() ?: "—", 44, bold = true)
                                    Cell("${m.fromRoll}", 48)
                                    Cell(nameLabel, 156)
                                    if (streamed) Cell(shortGroup(c?.groupName), 44)
                                    if (!noExam) {
                                        Cell(gpaLabel, 60, bold = c?.incomplete == false)
                                        Cell(if (c?.incomplete == true) "·" else (c?.letter ?: "—"), 44)
                                        Cell(meritTotal?.let { fmtMark(it) } ?: "—", 56)
                                        Cell(if (failedCount > 0) "$failedCount" else "—", 44)
                                        if (tiePaper != null) {
                                            Cell(c?.firstPaper?.let { fmtMark(it) } ?: "—", 60)
                                        }
                                        Cell(
                                            when (how) {
                                                Standing.PASSED -> "Passed"
                                                Standing.FAILED ->
                                                    "Failed " + c?.failed.orEmpty().joinToString(", ")
                                                Standing.INCOMPLETE ->
                                                    if (c?.absentFromExam == true) "Absent (no marks)"
                                                    else "Marks not all in"
                                            },
                                            160,
                                        )
                                    }
                                    if (m.what == What.UP && above != null) {
                                        OutlinedTextField(
                                            value = customRolls[m.studentId] ?: (m.toRoll?.toString() ?: ""),
                                            onValueChange = { v -> customRolls = customRolls + (m.studentId to v) },
                                            singleLine = true,
                                            modifier = Modifier.width(84.dp).padding(end = 6.dp),
                                        )
                                    } else {
                                        Cell(
                                            when (m.what) {
                                                What.ARCHIVED ->
                                                    if (m.archiveStatus == "Pending") "pending" else "archived"
                                                What.STAYS -> "stays"
                                                else -> "${m.toRoll}"
                                            },
                                            84,
                                            bold = true,
                                        )
                                    }
                                    Row(Modifier.width(90.dp)) {
                                        if (noExam || how == Standing.PASSED) {
                                            Checkbox(
                                                checked = m.studentId !in holdBack && m.studentId !in pendingIds,
                                                onCheckedChange = { on ->
                                                    if (on) {
                                                        holdBack = holdBack - m.studentId
                                                        pendingIds = pendingIds - m.studentId
                                                    } else {
                                                        holdBack = holdBack + m.studentId
                                                    }
                                                },
                                            )
                                        } else {
                                            Checkbox(
                                                checked = m.studentId in takeAnyway && m.studentId !in pendingIds,
                                                onCheckedChange = { on ->
                                                    if (on) {
                                                        takeAnyway = takeAnyway + m.studentId
                                                        pendingIds = pendingIds - m.studentId
                                                    } else {
                                                        takeAnyway = takeAnyway - m.studentId
                                                    }
                                                },
                                            )
                                        }
                                    }
                                    Row(Modifier.width(72.dp)) {
                                        Checkbox(
                                            checked = m.studentId in pendingIds,
                                            onCheckedChange = { on ->
                                                if (on) {
                                                    takeAnyway = takeAnyway - m.studentId
                                                    pendingIds = pendingIds + m.studentId
                                                } else {
                                                    pendingIds = pendingIds - m.studentId
                                                }
                                            },
                                        )
                                    }
                                }
                            }
                        }
                    }

                    Problem(rollProblem)

                    Text(
                        if (noExam) {
                            "No exam selected: every student appears in current roll order. " +
                                "Untick anyone staying down and edit any New roll number directly."
                        } else {
                            "Follows Merit list order (GPA → fewer failed → total marks → " +
                                "${tiePaper?.subjectName ?: "first paper"} → roll). Untick a passing student to keep them in the same class, or edit New roll numbers directly."
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = Muted,
                        modifier = Modifier.padding(top = 8.dp),
                    )

                    Row(
                        Modifier.fillMaxWidth().padding(top = 12.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Button(
                            enabled = !working && rollProblem.isEmpty() && (goingUp + archiving) > 0 &&
                                (noExam || exam?.published == true),
                            onClick = {
                                working = true; problem = ""; note = ""
                                scope.launch {
                                    try {
                                        val (up, gone) =
                                            admin.carryOutPromotion(plan.moves, classes, activeSession.ifBlank { null })
                                        note = "$up student(s) moved up" +
                                            (if (appending > 0) ", $appending remaining appended after them" else "") +
                                            (if (pendingArchived > 0) ", $pendingArchived set to Pending (archived)" else "") +
                                            (if (gone > pendingArchived) " and ${gone - pendingArchived} graduated & archived" else "") +
                                            ". Their results stay exactly where they were."
                                        val allInClass = people.findStudents(classId, "", includeLeft = true)
                                        students = allInClass.filter { it.status == "A" }
                                        pendingList = allInClass.filter {
                                            normalStudentStatus(it.status, it.studentStatus) == "Pending"
                                        }
                                        into = above?.let { people.findStudents(it.classId, "") } ?: emptyList()
                                        takeAnyway = emptySet()
                                        holdBack = emptySet()
                                        pendingIds = emptySet()
                                        customRolls = emptyMap()
                                        appendRemaining = false
                                        refreshPendingCounts()
                                    } catch (_: Exception) {
                                        problem = "That could not be saved. Nothing was changed."
                                    }
                                    working = false
                                }
                            },
                        ) {
                            Text(
                                when {
                                    working -> "Working…"
                                    archiving > 0 && goingUp == 0 ->
                                        if (pendingArchived == archiving) {
                                            "Set $pendingArchived student(s) Pending"
                                        } else {
                                            "Archive $archiving student(s)"
                                        }
                                    else -> "Move $goingUp student(s) up"
                                },
                            )
                        }
                        TextButton(onClick = onBack) { Text("Not now") }
                    }
                }
            }
        }

        if (!busy && classId.isNotBlank() && (pendingList.isNotEmpty() || pendingNote.isNotEmpty())) {
            Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
                Column(Modifier.padding(16.dp)) {
                    Text(
                        "Pending students in ${here?.displayName ?: "this class"} (${pendingList.size})",
                        style = MaterialTheme.typography.titleMedium,
                    )
                    Text(
                        "Promote to ${above?.let { "${it.className} - ${it.section}" } ?: "next class"} " +
                            "or set Regular (Running) in ${here?.displayName ?: "this class"} with a chosen New roll.",
                        style = MaterialTheme.typography.bodySmall,
                        color = Muted,
                        modifier = Modifier.padding(top = 4.dp),
                    )
                    if (pendingNote.isNotEmpty()) {
                        Text(
                            pendingNote,
                            style = MaterialTheme.typography.bodyMedium,
                            color = Green,
                            modifier = Modifier.padding(top = 8.dp),
                        )
                    }
                    if (pendingList.isNotEmpty()) {
                        Row(
                            Modifier.fillMaxWidth().horizontalScroll(rememberScrollState())
                                .padding(top = 10.dp),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            if (above != null) {
                                androidx.compose.material3.OutlinedButton(
                                    onClick = {
                                        pendingActions = pendingList.associate {
                                            it.studentId to PendingDecision.PROMOTE
                                        }
                                    },
                                ) { Text("Promote all to ${above.className}") }
                            }
                            androidx.compose.material3.OutlinedButton(
                                onClick = {
                                    pendingActions = pendingList.associate {
                                        it.studentId to PendingDecision.SAME_CLASS
                                    }
                                },
                            ) { Text("Set all Regular in ${here?.className ?: "same class"}") }
                            androidx.compose.material3.OutlinedButton(
                                onClick = {
                                    pendingActions = pendingList.associate {
                                        it.studentId to PendingDecision.KEEP
                                    }
                                },
                            ) { Text("Keep all Pending") }
                            if (pendingApplyingCount > 0) {
                                androidx.compose.material3.OutlinedButton(
                                    onClick = {
                                        val next = mutableMapOf<String, String>()
                                        for (s in pendingList) {
                                            if ((pendingActions[s.studentId] ?: PendingDecision.KEEP) != PendingDecision.KEEP) {
                                                next[s.studentId] = s.rollNo.toString()
                                            }
                                        }
                                        pendingCustomRolls = next
                                    },
                                ) { Text("Keep old rolls") }
                                if (pendingCustomRolls.isNotEmpty()) {
                                    TextButton(onClick = { pendingCustomRolls = emptyMap() }) {
                                        Text("Auto free rolls")
                                    }
                                }
                            }
                        }

                        val decisionChoices = buildList {
                            add(PendingDecision.KEEP.name to "Keep Pending")
                            if (above != null) {
                                add(
                                    PendingDecision.PROMOTE.name to
                                        "Promote to ${above.className} - ${above.section} (Regular)",
                                )
                            }
                            add(
                                PendingDecision.SAME_CLASS.name to
                                    "Set Regular in ${here?.displayName ?: "same class"}",
                            )
                        }

                        pendingPlan.moves.forEach { m ->
                            Card(Modifier.fillMaxWidth().padding(top = 10.dp)) {
                                Column(Modifier.padding(12.dp)) {
                                    Text(
                                        "${m.fullName} (Old roll ${m.fromRoll})",
                                        fontWeight = FontWeight.SemiBold,
                                    )
                                    Picker("Decision", decisionChoices, m.action.name) { picked ->
                                        pendingActions = pendingActions +
                                            (m.studentId to PendingDecision.valueOf(picked))
                                    }
                                    if (m.action != PendingDecision.KEEP) {
                                        OutlinedTextField(
                                            value = pendingCustomRolls[m.studentId]
                                                ?: (m.toRoll?.toString() ?: ""),
                                            onValueChange = { v ->
                                                pendingCustomRolls =
                                                    pendingCustomRolls + (m.studentId to v)
                                            },
                                            label = { Text("New roll") },
                                            singleLine = true,
                                            modifier = Modifier.fillMaxWidth().padding(top = 6.dp),
                                        )
                                    }
                                }
                            }
                        }

                        Problem(pendingPlan.problem)
                        Problem(pendingProblem)

                        Button(
                            enabled = !pendingWorking && pendingApplyingCount > 0 &&
                                pendingPlan.problem.isEmpty(),
                            onClick = {
                                pendingWorking = true
                                pendingProblem = ""
                                pendingNote = ""
                                scope.launch {
                                    try {
                                        val (promotedCount, restoredCount) =
                                            admin.resolvePendingStudents(pendingPlan.moves, classes, activeSession.ifBlank { null })
                                        pendingNote = listOfNotNull(
                                            if (promotedCount > 0) {
                                                "$promotedCount promoted to ${above?.className ?: "next class"} as Running"
                                            } else null,
                                            if (restoredCount > 0) {
                                                "$restoredCount set Regular (Running) in ${here?.displayName ?: "same class"}"
                                            } else null,
                                        ).joinToString(", ") + "."
                                        val allInClass = people.findStudents(
                                            classId, "", includeLeft = true,
                                        )
                                        students = allInClass.filter { it.status == "A" }
                                        pendingList = allInClass.filter {
                                            normalStudentStatus(it.status, it.studentStatus) == "Pending"
                                        }
                                        into = above?.let { people.findStudents(it.classId, "") }
                                            ?: emptyList()
                                        pendingActions = emptyMap()
                                        pendingCustomRolls = emptyMap()
                                        refreshPendingCounts()
                                    } catch (_: Exception) {
                                        pendingProblem =
                                            "Could not update pending students. Nothing was changed."
                                    }
                                    pendingWorking = false
                                }
                            },
                            modifier = Modifier.padding(top = 12.dp),
                        ) {
                            Text(
                                if (pendingWorking) "Saving…"
                                else "Apply to $pendingApplyingCount pending student(s)",
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun Cell(text: String, width: Int, bold: Boolean = false) {
    Text(
        text,
        style = MaterialTheme.typography.bodySmall,
        fontWeight = if (bold) FontWeight.SemiBold else FontWeight.Normal,
        modifier = Modifier.width(width.dp).padding(end = 6.dp),
    )
}

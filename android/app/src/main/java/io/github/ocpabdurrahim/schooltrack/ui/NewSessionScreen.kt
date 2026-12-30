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
import io.github.ocpabdurrahim.schooltrack.data.FeesRepository
import io.github.ocpabdurrahim.schooltrack.data.Move
import io.github.ocpabdurrahim.schooltrack.data.Occupant
import io.github.ocpabdurrahim.schooltrack.data.PeopleRepository
import io.github.ocpabdurrahim.schooltrack.data.ResultRow
import io.github.ocpabdurrahim.schooltrack.data.SchoolSettings
import io.github.ocpabdurrahim.schooltrack.data.Standing
import io.github.ocpabdurrahim.schooltrack.data.StructureRow
import io.github.ocpabdurrahim.schooltrack.data.StudentDetail
import io.github.ocpabdurrahim.schooltrack.data.Subject
import io.github.ocpabdurrahim.schooltrack.data.What
import io.github.ocpabdurrahim.schooltrack.data.defaultSessionExams
import io.github.ocpabdurrahim.schooltrack.data.marksTotal
import io.github.ocpabdurrahim.schooltrack.data.nextClassAbove
import io.github.ocpabdurrahim.schooltrack.data.nextSessionYear
import io.github.ocpabdurrahim.schooltrack.data.normalizeSessionYear
import io.github.ocpabdurrahim.schooltrack.data.promotionPlan
import io.github.ocpabdurrahim.schooltrack.data.ratesToCopy
import io.github.ocpabdurrahim.schooltrack.data.sheetFor
import io.github.ocpabdurrahim.schooltrack.data.standing
import io.github.ocpabdurrahim.schooltrack.data.topDownPromotionOrder
import kotlinx.coroutines.launch

private data class ClassRolloverPreview(
    val cls: ClassRow,
    val above: ClassAbove?,
    val total: Int,
    val upCount: Int,
    val appendedCount: Int,
    val archivedCount: Int,
    val staysCount: Int,
    val moves: List<Move>,
    val problem: String,
)

/**
 * Year-end session rollover in one place, without wiping or overwriting
 * historical data.
 */
@Composable
fun NewSessionScreen(
    onBack: () -> Unit,
    onOpenPromote: () -> Unit,
    admin: AdminRepository = remember { AdminRepository() },
    examsRepo: ExamsRepository = remember { ExamsRepository() },
    feesRepo: FeesRepository = remember { FeesRepository() },
    peopleRepo: PeopleRepository = remember { PeopleRepository() },
) {
    val scope = rememberCoroutineScope()

    var settings by remember { mutableStateOf<SchoolSettings?>(null) }
    var allClasses by remember { mutableStateOf<List<ClassRow>>(emptyList()) }
    var exams by remember { mutableStateOf<List<Exam>>(emptyList()) }
    var subjects by remember { mutableStateOf<List<Subject>>(emptyList()) }
    var structure by remember { mutableStateOf<List<StructureRow>>(emptyList()) }
    var students by remember { mutableStateOf<List<StudentDetail>>(emptyList()) }
    var marksByClass by remember { mutableStateOf<Map<String, List<ResultRow>>>(emptyMap()) }

    var sourceSession by remember { mutableStateOf(feesRepo.currentYear()) }
    var targetSession by remember { mutableStateOf((feesRepo.currentYear().toInt() + 1).toString()) }
    var promoExamId by remember { mutableStateOf("") }

    var doUpdateSetup by remember { mutableStateOf(true) }
    var doCopyRates by remember { mutableStateOf(true) }
    var doCreateExams by remember { mutableStateOf(true) }
    var doPromote by remember { mutableStateOf(true) }
    var appendRemaining by remember { mutableStateOf(true) }
    var takeNonPassing by remember { mutableStateOf(false) }
    var archivePending by remember { mutableStateOf(false) }

    var busy by remember { mutableStateOf(true) }
    var loadingMarks by remember { mutableStateOf(false) }
    var working by remember { mutableStateOf(false) }
    var problem by remember { mutableStateOf("") }
    var log by remember { mutableStateOf<List<String>>(emptyList()) }

    suspend fun loadSchool(preserveInputs: Boolean) {
        busy = true
        try {
            val s = admin.getSettings()
            val c = admin.listAllClasses()
            val e = examsRepo.listExams()
            val sub = examsRepo.listSubjects()
            val st = feesRepo.listStructure()
            val activeStudents = peopleRepo.findStudents(null, "")

            settings = s
            allClasses = c
            exams = e
            subjects = sub
            structure = st
            students = activeStudents

            if (!preserveInputs) {
                val curLabel = s?.sessionLabel?.trim()?.takeIf { it.isNotEmpty() }
                    ?: feesRepo.currentYear()
                val curYr = normalizeSessionYear(curLabel, feesRepo.currentYear())
                sourceSession = curLabel
                targetSession = nextSessionYear(curLabel, (curYr.toInt() + 1).toString())
                val preferred = e.firstOrNull { it.isFinal && it.published && it.examYear == curYr }
                    ?: e.firstOrNull { it.isFinal && it.published }
                    ?: e.firstOrNull { it.isFinal && it.examYear == curYr }
                    ?: e.firstOrNull { it.examYear == curYr }
                promoExamId = preferred?.examId.orEmpty()
            }
            problem = ""
        } catch (_: Exception) {
            problem = "Could not load the school data."
        }
        busy = false
    }

    LaunchedEffect(Unit) { loadSchool(false) }

    val activeClasses = remember(allClasses) {
        topDownPromotionOrder(allClasses.filter { it.active })
    }

    LaunchedEffect(promoExamId, activeClasses) {
        if (promoExamId.isBlank() || activeClasses.isEmpty()) {
            marksByClass = emptyMap()
            return@LaunchedEffect
        }
        loadingMarks = true
        try {
            val map = linkedMapOf<String, List<ResultRow>>()
            for (c in activeClasses) {
                map[c.classId] = examsRepo.marksForExam(promoExamId, c.classId)
            }
            marksByClass = map
        } catch (_: Exception) {
            problem = "Could not read exam marks for promotion preview."
        }
        loadingMarks = false
    }

    val sourceYear = remember(sourceSession) {
        normalizeSessionYear(sourceSession, feesRepo.currentYear())
    }
    val targetYear = remember(targetSession) {
        normalizeSessionYear(targetSession, targetSession.trim())
    }
    val plannedRates = remember(structure, sourceYear, targetYear) {
        ratesToCopy(structure, sourceYear, targetYear)
    }
    val plannedExams = remember(targetYear, exams) {
        defaultSessionExams(targetYear, exams)
    }

    val studentsByClass = remember(students) { students.groupBy { it.classId } }

    val classPlans = remember(
        activeClasses,
        studentsByClass,
        promoExamId,
        subjects,
        marksByClass,
        appendRemaining,
        takeNonPassing,
        archivePending,
    ) {
        val classList = activeClasses.map { ClassAbove(it.classId, it.className, it.section) }
        val remaining = mutableMapOf<String, List<StudentDetail>>()
        for (c in activeClasses) {
            remaining[c.classId] = studentsByClass[c.classId].orEmpty()
        }

        activeClasses.map { cls ->
            val above = nextClassAbove(ClassAbove(cls.classId, cls.className, cls.section), classList)
            val roster = studentsByClass[cls.classId].orEmpty()
            if (roster.isEmpty()) {
                return@map ClassRolloverPreview(cls, above, 0, 0, 0, 0, 0, emptyList(), "")
            }

            val candidates = if (promoExamId.isNotBlank()) {
                sheetFor(roster, subjects, marksByClass[cls.classId].orEmpty(), promoExamId).map { r ->
                    val (obtained, _) = marksTotal(r.tabulation.subjects.map { it.mark })
                    Candidate(
                        studentId = r.student.studentId,
                        fullName = r.student.fullName,
                        rollNo = r.student.rollNo.toInt(),
                        gpa = r.tabulation.gpa,
                        total = obtained,
                        failed = r.tabulation.failed,
                        incomplete = r.tabulation.incomplete,
                        groupName = r.student.groupName,
                        letter = r.tabulation.letter,
                        meritGpa = r.merit.gpa,
                        meritTotal = r.merit.total,
                        failedCount = r.merit.failed,
                        firstPaper = r.merit.firstPaper,
                        meritPosition = r.position,
                    )
                }
            } else {
                roster.sortedBy { it.rollNo }.map { s ->
                    Candidate(
                        studentId = s.studentId,
                        fullName = s.fullName,
                        rollNo = s.rollNo.toInt(),
                        gpa = 5.0,
                        total = null,
                        failed = emptyList(),
                        incomplete = false,
                    )
                }
            }

            val takeAnyway = if (takeNonPassing || promoExamId.isBlank()) {
                candidates.filter { standing(it) != Standing.PASSED }.map { it.studentId }.toSet()
            } else {
                emptySet()
            }
            val setPending = if (archivePending && !takeNonPassing && promoExamId.isNotBlank()) {
                candidates.filter { standing(it) != Standing.PASSED }.map { it.studentId }.toSet()
            } else {
                emptySet()
            }

            val targetOccupants = above?.let { remaining[it.classId].orEmpty() }.orEmpty()
            val plan = promotionPlan(
                fromClassId = cls.classId,
                toClassId = above?.classId,
                candidates = candidates,
                alreadyThere = targetOccupants.size,
                takeAnyway = takeAnyway,
                remainingInTarget = targetOccupants.map {
                    Occupant(it.studentId, it.rollNo.toInt(), it.fullName)
                },
                appendRemaining = appendRemaining,
                setPending = setPending,
            )

            if (plan.problem.isBlank()) {
                val stayingIds = plan.moves.filter { it.what == What.STAYS }.map { it.studentId }.toSet()
                remaining[cls.classId] = roster.filter { it.studentId in stayingIds }
            }

            ClassRolloverPreview(
                cls = cls,
                above = above,
                total = roster.size,
                upCount = plan.moves.count { it.what == What.UP },
                appendedCount = plan.moves.count { it.what == What.APPENDED },
                archivedCount = plan.moves.count { it.what == What.ARCHIVED },
                staysCount = plan.moves.count { it.what == What.STAYS },
                moves = plan.moves,
                problem = plan.problem,
            )
        }
    }

    val blocked = classPlans.filter { it.problem.isNotBlank() }
    val totalUp = classPlans.sumOf { it.upCount }
    val totalAppended = classPlans.sumOf { it.appendedCount }
    val totalArchived = classPlans.sumOf { it.archivedCount }
    val totalStays = classPlans.sumOf { it.staysCount }
    val anythingSelected = doUpdateSetup || doCopyRates || doCreateExams || doPromote

    AdminScaffold(
        title = "Start a new session",
        subtitle = "Keep past session data and roll classes forward cleanly",
        onBack = onBack,
    ) {
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Text(
                    "Moves the whole school into a new academic year while keeping all past " +
                        "session data untouched. Previous receipts, dues, attendance, marks, " +
                        "and tabulation sheets stay intact under their own year and exam.",
                    style = MaterialTheme.typography.bodySmall,
                    color = Muted,
                )

                if (busy) {
                    Text("Loading school setup…", modifier = Modifier.padding(top = 12.dp))
                } else {
                    Field("Copy rates from session", sourceSession) { sourceSession = it }
                    Field("New session", targetSession) { targetSession = it }

                    val examChoices = listOf("" to "Keep current roll numbers (no exam merit)") +
                        exams.map {
                            it.examId to buildString {
                                append(it.examName).append(" ").append(it.examYear)
                                if (it.isFinal) append(" · Final")
                                if (!it.published) append(" (unpublished)")
                            }
                        }
                    Picker("Exam deciding new roll numbers", examChoices, promoExamId) {
                        promoExamId = it
                    }

                    CheckLine(
                        checked = doUpdateSetup,
                        onCheckedChange = { doUpdateSetup = it },
                        label = "Update School setup session to \"${targetSession.trim().ifBlank { "—" }}\"",
                    )
                    CheckLine(
                        checked = doCopyRates,
                        onCheckedChange = { doCopyRates = it },
                        label = "Copy ${plannedRates.size} fee rate(s) from $sourceYear to $targetYear (existing $targetYear rates kept)",
                    )
                    CheckLine(
                        checked = doCreateExams,
                        onCheckedChange = { doCreateExams = it },
                        label = if (plannedExams.isNotEmpty()) {
                            "Create exams: " + plannedExams.joinToString(" & ") { it.examName }
                        } else {
                            "Default exams for $targetYear already exist"
                        },
                    )
                    CheckLine(
                        checked = doPromote,
                        onCheckedChange = { doPromote = it },
                        label = "Move active classes up top-down: $totalUp up" +
                            (if (totalAppended > 0) ", $totalAppended appended" else "") +
                            ", $totalArchived archived, $totalStays staying",
                    )

                    if (doPromote) {
                        CheckLine(
                            checked = appendRemaining,
                            onCheckedChange = { appendRemaining = it },
                            label = "Append remaining students in each class after newly promoted students (merit 1..K, remaining K+1+)",
                        )
                    }

                    if (doPromote && promoExamId.isNotBlank()) {
                        CheckLine(
                            checked = takeNonPassing,
                            onCheckedChange = {
                                takeNonPassing = it
                                if (it) archivePending = false
                            },
                            label = "Take non-passing / incomplete students up too",
                        )
                        if (!takeNonPassing) {
                            CheckLine(
                                checked = archivePending,
                                onCheckedChange = { archivePending = it },
                                label = "Set non-moving / undecided students to Pending (archived off active registers & fees; unblocks classes below)",
                            )
                        }
                    }
                }

                Problem(problem)

                if (log.isNotEmpty()) {
                    Card(Modifier.fillMaxWidth().padding(top = 10.dp)) {
                        Column(Modifier.padding(12.dp)) {
                            Text("Completed", fontWeight = FontWeight.SemiBold)
                            log.forEach { entry ->
                                Text("• $entry", style = MaterialTheme.typography.bodySmall)
                            }
                        }
                    }
                }

                Row(
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    modifier = Modifier.padding(top = 12.dp),
                ) {
                    Button(
                        enabled = !busy && !working && !loadingMarks && anythingSelected &&
                            (!doPromote || blocked.isEmpty()),
                        onClick = {
                            if (targetSession.isBlank() || targetYear.isBlank()) {
                                problem = "Enter a valid target session year first (e.g. 2027)."
                                return@Button
                            }
                            working = true
                            problem = ""
                            val done = mutableListOf<String>()
                            scope.launch {
                                try {
                                    val s = settings
                                    if (doUpdateSetup && s != null) {
                                        admin.saveSettings(s.copy(sessionLabel = targetSession.trim()))
                                        done += "Updated School setup session to \"${targetSession.trim()}\"."
                                    }
                                    if (doCopyRates) {
                                        for (r in plannedRates) {
                                            feesRepo.saveStructure(
                                                r.feeHeadId, r.className, r.sessionYear, r.amount,
                                            )
                                        }
                                        done += "Copied ${plannedRates.size} fee rate row(s) to $targetYear."
                                    }
                                    if (doCreateExams) {
                                        for (ex in plannedExams) {
                                            examsRepo.saveExam(
                                                Exam(
                                                    examId = "",
                                                    examName = ex.examName,
                                                    examYear = ex.examYear,
                                                    periodLabel = "",
                                                    published = false,
                                                    sortOrder = ex.sortOrder.toLong(),
                                                    isFinal = ex.isFinal,
                                                ),
                                            )
                                        }
                                        done += if (plannedExams.isNotEmpty()) {
                                            "Created exams: " + plannedExams.joinToString(", ") { it.examName }
                                        } else {
                                            "Default exams for $targetYear already existed."
                                        }
                                    }
                                    if (doPromote) {
                                        var promoted = 0
                                        var archived = 0
                                        for (p in classPlans) {
                                            if (p.moves.isEmpty()) continue
                                            val (up, arch) = admin.carryOutPromotion(p.moves, allClasses, targetYear)
                                            promoted += up
                                            archived += arch
                                        }
                                        done += "Moved up $promoted student(s) and archived $archived graduating student(s)."
                                    }
                                    log = done
                                    loadSchool(true)
                                } catch (_: Exception) {
                                    problem = "Part of the rollover could not be saved."
                                    if (done.isNotEmpty()) log = done
                                }
                                working = false
                            }
                        },
                    ) { Text(if (working) "Starting…" else "Start new session & move up") }

                    OutlinedButton(onClick = onOpenPromote) {
                        Text("Move one class")
                    }
                }
            }
        }

        if (doPromote && !busy) {
            Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
                Column(Modifier.padding(16.dp)) {
                    Text(
                        if (loadingMarks) "Promotion preview · reading marks…" else "Promotion preview (top-down)",
                        style = MaterialTheme.typography.titleMedium,
                    )
                    if (blocked.isNotEmpty()) {
                        Problem(
                            "${blocked.size} class(es) are blocked because someone stays down in the destination " +
                                "class. Tick \"Take non-passing / incomplete students up too\" or move classes manually.",
                        )
                    }
                    classPlans.forEachIndexed { index, p ->
                        if (index > 0) HorizontalDivider(Modifier.padding(vertical = 8.dp))
                        Row(
                            Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(Modifier.weight(1f)) {
                                Text(p.cls.displayName, fontWeight = FontWeight.Medium)
                                Text(
                                    p.above?.let { "→ ${it.className} - ${it.section}" } ?: "→ Archive (leaving)",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = Muted,
                                )
                            }
                            Text(
                                "${p.upCount} up · ${p.appendedCount} app · ${p.archivedCount} arch · ${p.staysCount} stay",
                                style = MaterialTheme.typography.bodySmall,
                            )
                        }
                        if (p.problem.isNotBlank()) {
                            Text(
                                p.problem,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.error,
                                modifier = Modifier.padding(top = 4.dp),
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun CheckLine(
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
    label: String,
) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier.fillMaxWidth().padding(top = 6.dp),
    ) {
        Checkbox(checked = checked, onCheckedChange = onCheckedChange)
        Text(
            label,
            style = MaterialTheme.typography.bodySmall,
            modifier = Modifier.padding(start = 4.dp),
        )
    }
}

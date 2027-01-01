package io.github.ocpabdurrahim.schooltrack.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Card
import androidx.compose.material3.Checkbox
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import io.github.ocpabdurrahim.schooltrack.data.AttendanceReportsRepository
import io.github.ocpabdurrahim.schooltrack.data.AppI18n
import io.github.ocpabdurrahim.schooltrack.data.AttendanceRepository
import io.github.ocpabdurrahim.schooltrack.data.AttendanceStats
import io.github.ocpabdurrahim.schooltrack.data.Exam
import io.github.ocpabdurrahim.schooltrack.data.ExamsRepository
import io.github.ocpabdurrahim.schooltrack.data.PeopleRepository
import io.github.ocpabdurrahim.schooltrack.data.CombinedRanking
import io.github.ocpabdurrahim.schooltrack.data.Progress
import io.github.ocpabdurrahim.schooltrack.data.ProgressFilter
import io.github.ocpabdurrahim.schooltrack.data.ProgressSort
import io.github.ocpabdurrahim.schooltrack.data.SchoolClass
import io.github.ocpabdurrahim.schooltrack.data.Access
import io.github.ocpabdurrahim.schooltrack.data.StudentResult
import io.github.ocpabdurrahim.schooltrack.data.Subject
import io.github.ocpabdurrahim.schooltrack.data.Weights
import io.github.ocpabdurrahim.schooltrack.data.attendanceBreakdown
import io.github.ocpabdurrahim.schooltrack.data.combinedRankings
import io.github.ocpabdurrahim.schooltrack.data.filterProgressResults
import io.github.ocpabdurrahim.schooltrack.data.gpaText
import io.github.ocpabdurrahim.schooltrack.data.isClassTeacherRole
import io.github.ocpabdurrahim.schooltrack.data.examsForActiveSession
import io.github.ocpabdurrahim.schooltrack.data.overallPercent
import io.github.ocpabdurrahim.schooltrack.data.pctText
import io.github.ocpabdurrahim.schooltrack.data.percentText
import io.github.ocpabdurrahim.schooltrack.data.progressFor
import io.github.ocpabdurrahim.schooltrack.data.sheetFor
import io.github.ocpabdurrahim.schooltrack.data.signed
import io.github.ocpabdurrahim.schooltrack.data.sortProgressResults
import io.github.ocpabdurrahim.schooltrack.data.visibleClassesFor

/**
 * One student, two exams, side by side.
 *
 * The phone's version of the printed progress report: pick the two exams and
 * a section, tap a student, and read whether they are doing better than last
 * time. The arithmetic is Progress.kt, twinned with the web, so the figure a
 * teacher reads at the gate is the figure on the sheet in the office.
 */
@Composable
fun ProgressScreen(
    access: Access? = null,
    archiveSession: String? = null,
    headerContent: (@Composable () -> Unit)? = null,
    repo: ExamsRepository = remember { ExamsRepository() },
    people: PeopleRepository = remember { PeopleRepository() },
    classesRepo: AttendanceRepository = remember { AttendanceRepository() },
    reportsRepo: AttendanceReportsRepository = remember { AttendanceReportsRepository() },
    admin: io.github.ocpabdurrahim.schooltrack.data.AdminRepository = remember { io.github.ocpabdurrahim.schooltrack.data.AdminRepository() },
    onOpenStudent: (String) -> Unit,
    onBack: () -> Unit,
) {
    val printHtml = rememberHtmlPrinter()
    var settings by remember { mutableStateOf<io.github.ocpabdurrahim.schooltrack.data.SchoolSettings?>(null) }
    var exams by remember { mutableStateOf<List<Exam>>(emptyList()) }
    var subjects by remember { mutableStateOf<List<Subject>>(emptyList()) }
    var classes by remember { mutableStateOf<List<SchoolClass>>(emptyList()) }
    var beforeId by remember { mutableStateOf("") }
    var afterId by remember { mutableStateOf("") }
    var classId by remember { mutableStateOf("") }
    var before by remember { mutableStateOf<List<StudentResult>>(emptyList()) }
    var after by remember { mutableStateOf<List<StudentResult>>(emptyList()) }
    var attendanceByStudent by remember { mutableStateOf<Map<String, AttendanceStats>>(emptyMap()) }
    var busy by remember { mutableStateOf(true) }
    var problem by remember { mutableStateOf("") }

    LaunchedEffect(access, archiveSession) {
        val loadedSettings = admin.getSettings()
        settings = loadedSettings
        try {
            val allExams = repo.listExams()
            subjects = repo.listSubjects()
            val rawClasses = admin.listAllClasses()
            val isCt = access?.isClassTeacherRole == true
            val baseClasses = (if (isCt) rawClasses.filter { it.active } else rawClasses).map {
                SchoolClass(it.classId, it.displayName, it.className, it.section, it.classTeacher)
            }
            classes = if (access != null) {
                access.visibleClassesFor(baseClasses) { it.classTeacher }
            } else {
                baseClasses
            }
            exams = if (archiveSession != null) {
                allExams.filter { it.examYear.trim() == archiveSession }
            } else {
                examsForActiveSession(
                    allExams,
                    loadedSettings?.sessionLabel,
                    java.time.Year.now().value.toString(),
                )
            }
            // listExams is newest first, so the later exam is the first of
            // them and the earlier one the next: the pair usually wanted.
            afterId = exams.firstOrNull()?.examId.orEmpty()
            beforeId = (exams.getOrNull(1) ?: exams.firstOrNull())?.examId.orEmpty()
            classId = classes.firstOrNull()?.classId.orEmpty()
            if (isCt && classes.isEmpty()) {
                problem = "No class has been assigned to you yet. Ask an administrator to assign you in Classes."
            } else if (exams.isEmpty() && archiveSession != null) {
                before = emptyList()
                after = emptyList()
                attendanceByStudent = emptyMap()
                problem = "No exams found for Session $archiveSession."
            } else {
                problem = ""
            }
        } catch (_: Exception) {
            problem = "Could not read the exams."
        }
        busy = false
    }

    LaunchedEffect(beforeId, afterId, classId, subjects, exams, classes) {
        if (beforeId.isBlank() || afterId.isBlank() || classId.isBlank()) {
            before = emptyList()
            after = emptyList()
            attendanceByStudent = emptyMap()
            return@LaunchedEffect
        }
        busy = true
        try {
            val roll = people.findStudents(classId, "")
            val wasMarks = repo.marksForExam(beforeId, classId)
            val nowMarks = repo.marksForExam(afterId, classId)
            val classInfo = classes.firstOrNull { it.classId == classId }
            val (cohorts, unionCohort) = if (classInfo != null) {
                repo.cohortForMarkSets(
                    people = people,
                    roster = roll,
                    markSets = listOf(wasMarks, nowMarks),
                    classId = classInfo.classId,
                    className = classInfo.className,
                    section = classInfo.section,
                )
            } else {
                listOf(roll, roll) to roll
            }
            // Ranked within each exam separately against the historical cohort
            // that sat in this section -- promoted/archived students stay included.
            before = sheetFor(cohorts.firstOrNull() ?: roll, subjects, wasMarks, beforeId)
            after = sheetFor(unionCohort, subjects, nowMarks, afterId)
            val year = exams.firstOrNull { it.examId == afterId }?.examYear?.takeIf { it.isNotBlank() }
                ?: exams.firstOrNull { it.examId == beforeId }?.examYear?.takeIf { it.isNotBlank() }
                ?: classesRepo.todayInDhaka().substring(0, 4)
            val attMarks = try {
                reportsRepo.marksBetween(classId, "$year-01-01", "$year-12-31")
            } catch (_: Exception) {
                emptyList()
            }
            attendanceByStudent = attendanceBreakdown(
                unionCohort.map { it.studentId },
                attMarks.map { Triple(it.studentId, it.date, it.status) },
            )
            problem = ""
        } catch (_: Exception) {
            problem = "Could not read that section."
        }
        busy = false
    }

    val earlier = exams.firstOrNull { it.examId == beforeId }
    val later = exams.firstOrNull { it.examId == afterId }
    val same = beforeId == afterId && beforeId.isNotBlank()

    var combined by remember { mutableStateOf(false) }
    var earlierShare by remember { mutableStateOf(30) }
    var sortBy by remember { mutableStateOf(ProgressSort.ROLL) }
    var hideBeforeAbsent by remember { mutableStateOf(false) }
    var hideBeforeUnentered by remember { mutableStateOf(false) }
    var hideAfterAbsent by remember { mutableStateOf(false) }
    var hideAfterUnentered by remember { mutableStateOf(false) }
    val filtered = hideBeforeAbsent || hideBeforeUnentered || hideAfterAbsent || hideAfterUnentered
    val weights = if (combined) {
        Weights(earlierShare.toDouble(), (100 - earlierShare).toDouble())
    } else {
        null
    }
    val combinedById = if (weights != null) {
        combinedRankings(after, before, weights)
    } else {
        emptyMap()
    }
    val visible = filterProgressResults(
        after,
        before,
        ProgressFilter(
            hideBeforeAbsent = hideBeforeAbsent,
            hideBeforeUnentered = hideBeforeUnentered,
            hideAfterAbsent = hideAfterAbsent,
            hideAfterUnentered = hideAfterUnentered,
        ),
    )
    val wanted = sortProgressResults(visible, before, sortBy, weights)
    val beforeById = before.associateBy { it.student.studentId }

    AdminScaffold(
        "Progress report",
        listOfNotNull(
            archiveSession?.let { "Session $it" },
            listOfNotNull(
                earlier?.let { it.examName + " " + it.examYear },
                later?.let { it.examName + " " + it.examYear },
            ).joinToString(" → ").ifBlank { null },
        ).joinToString(" · ").ifBlank { "Pick two exams" },
        onBack,
    ) {
        headerContent?.invoke()
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Picker(
                    "Earlier exam",
                    exams.map { it.examId to (it.examName + " " + it.examYear) },
                    beforeId,
                ) { beforeId = it }
                Picker(
                    "Later exam",
                    exams.map { it.examId to (it.examName + " " + it.examYear) },
                    afterId,
                ) { afterId = it }
                Picker(
                    "Section",
                    classes.map { it.classId to it.displayName },
                    classId,
                ) { classId = it }
                Picker(
                    "Sort by",
                    buildList {
                        add(ProgressSort.ROLL.name to "Roll number")
                        if (combined) add(ProgressSort.MERIT_COMBINED.name to "Merit list (combined)")
                        add(ProgressSort.MERIT_AFTER.name to "Merit list (later exam)")
                        add(ProgressSort.MERIT_BEFORE.name to "Merit list (earlier exam)")
                    },
                    sortBy.name,
                ) { sortBy = ProgressSort.valueOf(it) }

                val earlierLabel = earlier?.let { it.examName + " " + it.examYear } ?: "Earlier exam"
                val laterLabel = later?.let { it.examName + " " + it.examYear } ?: "Later exam"

                Text(
                    earlierLabel,
                    style = MaterialTheme.typography.labelLarge,
                    modifier = Modifier.padding(top = 10.dp),
                )
                Row(
                    Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Checkbox(checked = hideBeforeAbsent, onCheckedChange = { hideBeforeAbsent = it })
                    Text("Hide absent")
                }
                Row(
                    Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Checkbox(checked = hideBeforeUnentered, onCheckedChange = { hideBeforeUnentered = it })
                    Text("Hide marks not entered")
                }

                Text(
                    laterLabel,
                    style = MaterialTheme.typography.labelLarge,
                    modifier = Modifier.padding(top = 8.dp),
                )
                Row(
                    Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Checkbox(checked = hideAfterAbsent, onCheckedChange = { hideAfterAbsent = it })
                    Text("Hide absent")
                }
                Row(
                    Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Checkbox(checked = hideAfterUnentered, onCheckedChange = { hideAfterUnentered = it })
                    Text("Hide marks not entered")
                }

                // An OPTION, off until it is asked for, so a school that only
                // wants the comparison sees exactly what it saw before. The
                // split is the school's own: many count the half-yearly for 30
                // and the annual for 70, which is not a decision to guess at.
                Row(
                    Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Checkbox(
                        checked = combined,
                        onCheckedChange = { next ->
                            combined = next
                            if (next) {
                                if (sortBy == ProgressSort.MERIT_AFTER || sortBy == ProgressSort.ROLL) {
                                    sortBy = ProgressSort.MERIT_COMBINED
                                }
                            } else if (sortBy == ProgressSort.MERIT_COMBINED) {
                                sortBy = ProgressSort.MERIT_AFTER
                            }
                        },
                    )
                    Text("Count a percentage from both exams")
                }
                if (combined) {
                    Field(
                        (earlier?.examName ?: "Earlier exam") + " counts (%)",
                        earlierShare.toString(),
                        numeric = true,
                    ) { typed ->
                        val n = typed.filter { it.isDigit() }.take(3).toIntOrNull() ?: 0
                        earlierShare = n.coerceIn(0, 100)
                    }
                    Text(
                        (later?.examName ?: "Later exam") + " counts " +
                            (100 - earlierShare) + "%. Each exam becomes a percentage " +
                            "first and the two are then weighed, so the split means " +
                            "what it says even when the papers are out of different " +
                            "totals.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 4.dp),
                    )
                }

                if (same) {
                    Text(
                        "Pick two different exams. An exam compared with itself has " +
                            "nothing to report.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.error,
                        modifier = Modifier.padding(top = 8.dp),
                    )
                }
                Problem(problem)
            }
        }

        if (!same) {
            Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
                Column(Modifier.padding(16.dp)) {
                    Row(
                        Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            when {
                                busy -> "Working…"
                                filtered && after.isNotEmpty() ->
                                    "${wanted.size} of ${after.size} student(s)"
                                else -> "${wanted.size} student(s)"
                            },
                            style = MaterialTheme.typography.titleMedium,
                        )
                        if (wanted.isNotEmpty() && earlier != null && later != null && !busy) {
                            PrintPdfButton(label = "Print ${wanted.size} report(s)") {
                                val hiBefore = io.github.ocpabdurrahim.schooltrack.data.highestBySubject(before)
                                val hiAfter = io.github.ocpabdurrahim.schooltrack.data.highestBySubject(after)
                                val hipBefore = io.github.ocpabdurrahim.schooltrack.data.highestByPaper(before)
                                val hipAfter = io.github.ocpabdurrahim.schooltrack.data.highestByPaper(after)
                                val printRows = wanted.map { r ->
                                    val was = beforeById[r.student.studentId]
                                    io.github.ocpabdurrahim.schooltrack.data.ProgressPrintStudent(
                                        student = r.student,
                                        was = was?.tabulation,
                                        now = r.tabulation,
                                        posBefore = was?.position,
                                        posAfter = r.position,
                                        attendance = attendanceByStudent[r.student.studentId],
                                        combinedRank = combinedById[r.student.studentId],
                                    )
                                }
                                val clsName = wanted.firstOrNull()?.student?.className.orEmpty()
                                val secName = wanted.firstOrNull()?.student?.section.orEmpty()
                                val html = io.github.ocpabdurrahim.schooltrack.data.progressReportsPrintHtml(
                                    settings = settings,
                                    beforeExam = earlier,
                                    afterExam = later,
                                    className = clsName,
                                    section = secName,
                                    rows = printRows,
                                    highestBefore = hiBefore,
                                    highestAfter = hiAfter,
                                    highestPapersBefore = hipBefore,
                                    highestPapersAfter = hipAfter,
                                    hideBeforeAbsent = hideBeforeAbsent,
                                    hideBeforeUnentered = hideBeforeUnentered,
                                    hideAfterAbsent = hideAfterAbsent,
                                    hideAfterUnentered = hideAfterUnentered,
                                    weights = weights,
                                )
                                printHtml("Progress Report - ${later.examName}", html, true)
                            }
                        }
                    }
                    wanted.forEach { r ->
                        val was = beforeById[r.student.studentId]
                        val p = progressFor(
                            was?.tabulation,
                            r.tabulation,
                            positionBefore = was?.position,
                            positionAfter = r.position,
                        )
                        val comb = combinedById[r.student.studentId]
                        val rank = when (sortBy) {
                            ProgressSort.MERIT_COMBINED -> comb?.position
                            ProgressSort.MERIT_AFTER -> r.position
                            ProgressSort.MERIT_BEFORE -> was?.position
                            ProgressSort.ROLL -> if (weights != null) comb?.position else null
                        }
                        ProgressRow(
                            r,
                            p,
                            weights,
                            comb,
                            rank,
                            attendanceByStudent[r.student.studentId],
                        ) { onOpenStudent(r.student.studentId) }
                        HorizontalDivider()
                    }
                    if (!busy && wanted.isEmpty()) {
                        Text(
                            if (after.isEmpty()) "No students in this section."
                            else "No students match the active filters.",
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun ProgressRow(
    r: StudentResult,
    p: Progress,
    weights: Weights?,
    combinedRank: CombinedRanking?,
    rank: Int?,
    att: AttendanceStats?,
    onOpen: () -> Unit,
) {
    val better = (p.gpaChange ?: 0.0) > 0
    val worse = (p.gpaChange ?: 0.0) < 0
    val lang by AppI18n.lang.collectAsState()
    val tint = when {
        p.gpaChange == null -> MaterialTheme.colorScheme.onSurfaceVariant
        better -> MaterialTheme.colorScheme.primary
        worse -> MaterialTheme.colorScheme.error
        else -> MaterialTheme.colorScheme.onSurfaceVariant
    }

    Row(
        Modifier.fillMaxWidth().clickable { onOpen() }.padding(vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(
            AppI18n.fmtNum(r.student.rollNo, lang),
            fontWeight = FontWeight.Bold,
            modifier = Modifier.width(32.dp),
        )
        Column(Modifier.weight(1f)) {
            Text(
                AppI18n.studentDisplayName(r.student.fullName, r.student.fullNameBn, lang),
                style = MaterialTheme.typography.bodyMedium,
            )
            Text(
                (rank?.let { "#${AppI18n.fmtNum(it, lang)}  ·  " } ?: "") +
                    "GPA " + gpaText(p.gpaBefore) + " → " + gpaText(p.gpaAfter) +
                    "  ·  ${AppI18n.tr("Total", lang)} " + (p.totalBefore?.let { AppI18n.fmtNum(it.toInt(), lang) } ?: "—") +
                    " → " + (p.totalAfter?.let { AppI18n.fmtNum(it.toInt(), lang) } ?: "—") +
                    (p.positionChange?.let {
                        "  ·  " + (if (it == 0) AppI18n.bi("same place", "অপরিবর্তিত", lang) else "${AppI18n.fmtNum(signed(it.toDouble()), lang)} ${AppI18n.bi("places", "ধাপ", lang)}")
                    } ?: ""),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            if (att != null && att.marked > 0) {
                Text(
                    "${AppI18n.tr("Present", lang)} ${AppI18n.fmtNum(att.present, lang)} (${AppI18n.fmtNum(percentText(att.presentPercent), lang)})  ·  " +
                        "${AppI18n.tr("Absent", lang)} ${AppI18n.fmtNum(att.absent, lang)} (${AppI18n.fmtNum(percentText(att.absentPercent), lang)})  ·  " +
                        "${AppI18n.fmtNum(att.marked, lang)} ${AppI18n.bi("marked", "কার্যদিবস", lang)}",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
        Column(horizontalAlignment = Alignment.End) {
            if (weights != null) {
                Text(
                    AppI18n.fmtNum(
                        pctText(combinedRank?.combinedPercent ?: overallPercent(p, weights)),
                        lang,
                    ),
                    fontWeight = FontWeight.Bold,
                    style = MaterialTheme.typography.bodyMedium,
                )
            }
            Text(signed(p.gpaChange, 2), fontWeight = FontWeight.Bold, color = tint)
            Text(
                when (p.verdict) {
                    "better" -> AppI18n.bi("improved", "উন্নতি", lang)
                    "worse" -> AppI18n.bi("slipped", "অবনতি", lang)
                    "same" -> AppI18n.bi("steady", "অপরিবর্তিত", lang)
                    else -> AppI18n.bi("not complete", "অসম্পূর্ণ", lang)
                },
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

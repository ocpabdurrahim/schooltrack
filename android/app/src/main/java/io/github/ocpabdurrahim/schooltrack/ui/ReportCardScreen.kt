package io.github.ocpabdurrahim.schooltrack.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Card
import androidx.compose.material3.FilterChip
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
import io.github.ocpabdurrahim.schooltrack.data.AppI18n
import io.github.ocpabdurrahim.schooltrack.data.AdminRepository
import io.github.ocpabdurrahim.schooltrack.data.AttendanceSummary
import io.github.ocpabdurrahim.schooltrack.data.ClassRow
import io.github.ocpabdurrahim.schooltrack.data.Exam
import io.github.ocpabdurrahim.schooltrack.data.ExamsRepository
import io.github.ocpabdurrahim.schooltrack.data.PeopleRepository
import io.github.ocpabdurrahim.schooltrack.data.Sitting
import io.github.ocpabdurrahim.schooltrack.data.StudentDetail
import io.github.ocpabdurrahim.schooltrack.data.Tabulation
import io.github.ocpabdurrahim.schooltrack.data.UnitLine
import io.github.ocpabdurrahim.schooltrack.data.asSitter
import io.github.ocpabdurrahim.schooltrack.data.gpaText
import io.github.ocpabdurrahim.schooltrack.data.markSheet
import io.github.ocpabdurrahim.schooltrack.data.percentText
import io.github.ocpabdurrahim.schooltrack.data.satAs
import io.github.ocpabdurrahim.schooltrack.data.sheetFor
import io.github.ocpabdurrahim.schooltrack.data.sittingName
import io.github.ocpabdurrahim.schooltrack.data.subjectsForClass

/**
 * One student's progress report — the phone's version of the printed card.
 *
 * Attendance is on it because a report without it tells half the story, and
 * this app owns both. Position comes from the whole section, so the section's
 * marks are read even though one student is shown; if that read is refused the
 * position is simply left off rather than failing the screen.
 */
@Composable
fun ReportCardScreen(
    examId: String,
    studentId: String,
    isGuardian: Boolean,
    onBack: () -> Unit,
    exams: ExamsRepository = remember { ExamsRepository() },
    people: PeopleRepository = remember { PeopleRepository() },
    admin: AdminRepository = remember { AdminRepository() },
) {
    val lang by AppI18n.lang.collectAsState()
    var schoolName by remember { mutableStateOf("") }
    var schoolBn by remember { mutableStateOf("") }
    var headTeacher by remember { mutableStateOf("") }
    var schoolSettings by remember { mutableStateOf<io.github.ocpabdurrahim.schooltrack.data.SchoolSettings?>(null) }
    var exam by remember { mutableStateOf<Exam?>(null) }
    var student by remember { mutableStateOf<StudentDetail?>(null) }
    var tabulation by remember { mutableStateOf<Tabulation?>(null) }
    var position by remember { mutableStateOf<Int?>(null) }
    var outOf by remember { mutableStateOf(0) }
    var sat by remember { mutableStateOf<Sitting?>(null) }
    var classes by remember { mutableStateOf<List<ClassRow>>(emptyList()) }
    var attendance by remember { mutableStateOf<AttendanceSummary?>(null) }
    var problem by remember { mutableStateOf("") }

    var lines by remember { mutableStateOf<List<UnitLine>>(emptyList()) }
    var detailed by remember { mutableStateOf(false) }

    LaunchedEffect(examId, studentId) {
        try {
            admin.getSettings()?.let {
                schoolSettings = it
                schoolName = it.instituteName
                schoolBn = it.instituteNameBn.orEmpty()
                headTeacher = it.headTeacher.orEmpty()
            }
            val all = exams.listExams()
            val e = all.firstOrNull { it.examId == examId }
            val s = people.getStudent(studentId)
            exam = e
            student = s
            if (e == null || s == null) { problem = "Could not build this report."; return@LaunchedEffect }

            // A parent must not read a result that is still being entered.
            if (isGuardian && !e.published) {
                problem = "This report is not published yet."
                return@LaunchedEffect
            }

            val subjects = exams.listSubjects()
            val mine = exams.marksForStudent(studentId)
            val allClasses = try {
                AdminRepository().listAllClasses()
            } catch (_: Exception) {
                emptyList()
            }
            classes = allClasses
            val examMarks = mine.filter { it.examId == examId }
            val where = satAs(examMarks)
            sat = where
            val sitter = io.github.ocpabdurrahim.schooltrack.data.studentAsSat(s, examMarks, allClasses)
            val own = sheetFor(listOf(sitter), subjects, mine, examId).first()
            tabulation = own.tabulation
            // The same lines the printed mark sheet is built from, so the
            // phone and the paper can never disagree.
            lines = markSheet(subjects, sitter.asSitter(), examMarks)

            try {
                // The cohort comes from the MARKS, not from the class roster.
                // Restore each classmate's sitting class so promoted students
                // are evaluated under the exam's historical subjects.
                val marks = exams.marksForExam(examId, where?.classId ?: s.classId)
                val ids = marks.map { it.studentId }.distinct()
                val classmates = ids.mapNotNull { people.getStudent(it) }.map { cm ->
                    io.github.ocpabdurrahim.schooltrack.data.studentAsSat(
                        cm,
                        marks.filter { it.studentId == cm.studentId },
                        allClasses,
                    )
                }
                if (classmates.size > 1) {
                    val sheet = sheetFor(classmates, subjects, marks, examId)
                    // Out of everyone whose marks for this exam carry this
                    // class, which is who sat it -- not the roster.
                    //
                    // Every one of them has a position now, unfinished results
                    // included (Merit.kt), so this is the whole cohort. It used
                    // to be the finished ones only, and a section mid-entry
                    // showed "of 6" out of forty.
                    val ranked = sheet.size
                    position = if (ranked > 1) {
                        sheet.firstOrNull { it.student.studentId == studentId }?.position
                    } else {
                        null
                    }
                    outOf = ranked
                }
            } catch (_: Exception) {
                // no position on this copy
            }

            attendance = try {
                val year = e.examYear.ifBlank { people.startOfYear().substring(0, 4) }
                people.attendanceFor(studentId, "$year-01-01")
            } catch (_: Exception) {
                null
            }
        } catch (_: Exception) {
            problem = "Could not build this report."
        }
    }

    AdminScaffold(
        "Progress report",
        listOfNotNull(student?.fullName, exam?.let { it.examName + " " + it.examYear })
            .joinToString(" · "),
        onBack,
    ) {
        Problem(problem)

        val t = tabulation
        val s = student
        if (t != null && s != null) {
            Card(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(16.dp)) {
                    val displaySchoolName = AppI18n.schoolNameFor(schoolName, schoolBn, lang)
                    if (displaySchoolName.isNotEmpty()) {
                        Text(displaySchoolName, style = MaterialTheme.typography.titleLarge)
                    }
                    Text(
                        "PROGRESS REPORT — " + (exam?.examName?.uppercase().orEmpty()) + " " +
                            exam?.examYear.orEmpty(),
                        style = MaterialTheme.typography.labelLarge,
                    )
                    if (exam?.published == false) {
                        Text(
                            "Not published yet — parents cannot see this.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.error,
                            modifier = Modifier.padding(top = 4.dp),
                        )
                    }

                    HorizontalDivider(Modifier.padding(vertical = 10.dp))
                    Row(
                        Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text("Name", color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text(AppI18n.studentDisplayName(s.fullName, s.fullNameBn, lang))
                    }
                    Row(
                        Modifier.fillMaxWidth().padding(top = 4.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text("Class", color = MaterialTheme.colorScheme.onSurfaceVariant)
                        // The class this exam was SAT in. A promoted
                        // student's older report used to print their new class
                        // here, which is the right marks under the wrong
                        // heading.
                        Text(
                            (sittingName(sat, classes, s.className + " - " + s.section)
                                .ifBlank { "—" }) +
                                " · Roll " + (sat?.rollNo ?: s.rollNo),
                        )
                    }
                    HorizontalDivider(Modifier.padding(vertical = 10.dp))

                    // Two shapes of the same sheet: brief is what goes home,
                    // detailed is what a disputed mark is settled with.
                    val printHtml = rememberHtmlPrinter()
                    Row(
                        Modifier.fillMaxWidth().padding(bottom = 8.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        FilterChip(
                            selected = !detailed,
                            onClick = { detailed = false },
                            label = { Text("Brief") },
                        )
                        FilterChip(
                            selected = detailed,
                            onClick = { detailed = true },
                            label = { Text("Detailed") },
                        )
                        androidx.compose.foundation.layout.Spacer(Modifier.weight(1f))
                        PrintPdfButton(
                            label = "Print / PDF",
                            enabled = exam != null,
                        ) {
                            val e = exam ?: return@PrintPdfButton
                            val satNow = sat
                            val satLabel = sittingName(satNow, classes, "${s.className} - ${s.section}")
                            val printStudent = if (satNow != null) {
                                s.copy(
                                    className = satLabel.ifBlank { s.className },
                                    section = if (satLabel.isNotBlank()) "" else s.section,
                                    rollNo = satNow.rollNo ?: s.rollNo,
                                )
                            } else {
                                s
                            }
                            val settings = schoolSettings ?: io.github.ocpabdurrahim.schooltrack.data.SchoolSettings(
                                instituteName = schoolName,
                                instituteNameBn = schoolBn.ifBlank { null },
                                headTeacher = headTeacher,
                            )
                            printHtml(
                                "Report Card - ${s.fullName}",
                                io.github.ocpabdurrahim.schooltrack.data.reportCardPrintHtml(
                                    settings = settings,
                                    exam = e,
                                    student = printStudent,
                                    tabulation = t,
                                    position = position,
                                    outOf = outOf,
                                    classes = attendance?.marked ?: 0,
                                    attendance = attendance?.present ?: 0,
                                    detailed = detailed,
                                    absent = attendance?.absent ?: 0,
                                ),
                                false,
                            )
                        }
                    }

                    lines.forEach { u ->
                        Row(
                            Modifier.fillMaxWidth().padding(vertical = 6.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(Modifier.weight(1f)) {
                                val lang = AppI18n.current()
                                Text(
                                    AppI18n.subjectDisplayName(u.unitName, null, lang) +
                                        if (u.isOptional) " (${AppI18n.bi("optional", "ঐচ্ছিক", lang)})" else "",
                                    style = MaterialTheme.typography.bodyMedium,
                                )
                                Text(
                                    if (u.isOptional && u.marks == null && !u.absent) {
                                        AppI18n.bi("4th subject — not sat", "৪র্থ বিষয় — নেয়নি", lang)
                                    } else {
                                        "${AppI18n.bi("out of", "পূর্ণমান", lang)} ${AppI18n.fmtNum(u.fullMarks.toInt(), lang)}"
                                    },
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                            Text(
                                when {
                                    u.absent -> AppI18n.tr("Absent", AppI18n.current())
                                    u.marks != null -> AppI18n.fmtNum(u.marks.toInt(), AppI18n.current())
                                    u.soFar != null -> "(" + AppI18n.fmtNum(u.soFar.toInt(), AppI18n.current()) + ")"
                                    else -> "—"
                                },
                                modifier = Modifier.padding(end = 16.dp),
                            )
                            Text(
                                u.letter,
                                fontWeight = FontWeight.Bold,
                                color = if (u.letter == "F") MaterialTheme.colorScheme.error
                                else MaterialTheme.colorScheme.onSurface,
                            )
                        }

                        if (detailed) {
                            val detLang = AppI18n.current()
                            u.papers.forEach { p ->
                                val parts = p.parts.entries.joinToString("  ") { (name, v) ->
                                    AppI18n.trPart(name, detLang) + " " + (v?.let { AppI18n.fmtNum(it.toInt(), detLang) } ?: "—")
                                }
                                Text(
                                    (if (u.papers.size > 1) AppI18n.subjectDisplayName(p.subjectName, null, detLang) + " — " else "") +
                                        (if (parts.isEmpty()) AppI18n.bi("one mark", "একক নম্বর", detLang) else parts) +
                                        "   = " + (p.marks?.let { AppI18n.fmtNum(it.toInt(), detLang) } ?: "—") +
                                        "/" + AppI18n.fmtNum(p.fullMarks.toInt(), detLang),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.padding(start = 8.dp, bottom = 4.dp),
                                )
                            }
                            if (u.failedParts.isNotEmpty()) {
                                Text(
                                    u.failedParts.joinToString(" & ") { AppI18n.trPart(it, detLang) } +
                                        AppI18n.bi(
                                            " below the pass mark — this subject is F.",
                                            " পাস নম্বরের নিচে — বিষয়টি F।",
                                            detLang,
                                        ),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.error,
                                    modifier = Modifier.padding(start = 8.dp, bottom = 4.dp),
                                )
                            }
                        }
                        HorizontalDivider()
                    }

                    Row(
                        Modifier.fillMaxWidth().padding(top = 14.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        val sumLang = AppI18n.current()
                        Stat2(gpaText(t.gpa), "GPA")
                        Stat2(t.letter, AppI18n.tr("Grade", sumLang))
                        if (position != null) {
                            Stat2(
                                AppI18n.fmtNum(position, sumLang),
                                AppI18n.bi("of $outOf", "মোট ${AppI18n.fmtNum(outOf, sumLang)}", sumLang),
                            )
                        }
                        attendance?.takeIf { it.marked > 0 }?.let {
                            Stat2("${AppI18n.fmtNum(it.present, sumLang)} (${AppI18n.fmtNum(percentText(it.percent), sumLang)})", AppI18n.tr("Present", sumLang))
                            Stat2("${AppI18n.fmtNum(it.absent, sumLang)} (${AppI18n.fmtNum(percentText(it.absentPercent), sumLang)})", AppI18n.tr("Absent", sumLang))
                        }
                    }

                    if (t.failed.isNotEmpty()) {
                        val fLang = AppI18n.current()
                        Text(
                            "${AppI18n.tr("Failed", fLang)}: " + t.failed.joinToString(", ") {
                                AppI18n.subjectDisplayName(it, null, fLang)
                            },
                            color = MaterialTheme.colorScheme.error,
                            modifier = Modifier.padding(top = 12.dp),
                        )
                    }
                    if (t.incomplete) {
                        Text(
                            "Some marks have not been entered, so there is no GPA yet.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(top = 12.dp),
                        )
                    }
                    if (headTeacher.isNotEmpty()) {
                        Text(
                            headTeacher,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(top = 24.dp),
                        )
                        Text(
                            "Head teacher",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun Stat2(value: String, label: String) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Text(value, style = MaterialTheme.typography.headlineSmall)
        Text(
            label,
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

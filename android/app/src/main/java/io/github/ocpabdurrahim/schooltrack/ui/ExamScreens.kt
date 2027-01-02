package io.github.ocpabdurrahim.schooltrack.ui

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.Checkbox
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import io.github.ocpabdurrahim.schooltrack.data.AdminRepository
import io.github.ocpabdurrahim.schooltrack.data.AttendanceRepository
import io.github.ocpabdurrahim.schooltrack.data.Access
import io.github.ocpabdurrahim.schooltrack.data.canEnterMarks
import io.github.ocpabdurrahim.schooltrack.data.AppI18n
import io.github.ocpabdurrahim.schooltrack.data.AppLang
import io.github.ocpabdurrahim.schooltrack.data.ExamEntryLock
import io.github.ocpabdurrahim.schooltrack.data.classesFor
import io.github.ocpabdurrahim.schooltrack.data.hasPapers
import io.github.ocpabdurrahim.schooltrack.data.subjectsFor
import io.github.ocpabdurrahim.schooltrack.data.Component
import io.github.ocpabdurrahim.schooltrack.data.EnteredMark
import io.github.ocpabdurrahim.schooltrack.data.Exam
import io.github.ocpabdurrahim.schooltrack.data.ExamsRepository
import io.github.ocpabdurrahim.schooltrack.data.GROUPS
import io.github.ocpabdurrahim.schooltrack.data.MARK_HEADINGS
import io.github.ocpabdurrahim.schooltrack.data.MarkFill
import io.github.ocpabdurrahim.schooltrack.data.MarkPaste
import io.github.ocpabdurrahim.schooltrack.data.PartsSheet
import io.github.ocpabdurrahim.schooltrack.data.PeopleRepository
import io.github.ocpabdurrahim.schooltrack.data.RELIGIONS
import io.github.ocpabdurrahim.schooltrack.data.ResultRow
import io.github.ocpabdurrahim.schooltrack.data.RollEntry
import io.github.ocpabdurrahim.schooltrack.data.SchoolClass
import io.github.ocpabdurrahim.schooltrack.data.StudentDetail
import io.github.ocpabdurrahim.schooltrack.data.StudentResult
import io.github.ocpabdurrahim.schooltrack.data.Subject
import io.github.ocpabdurrahim.schooltrack.data.TemplateStudent
import io.github.ocpabdurrahim.schooltrack.data.Typed
import io.github.ocpabdurrahim.schooltrack.data.ZipEntry
import io.github.ocpabdurrahim.schooltrack.data.asSitter
import io.github.ocpabdurrahim.schooltrack.data.cellText
import io.github.ocpabdurrahim.schooltrack.data.cleanMark
import io.github.ocpabdurrahim.schooltrack.data.examEntryLockReason
import io.github.ocpabdurrahim.schooltrack.data.examLockMessage
import io.github.ocpabdurrahim.schooltrack.data.gpaText
import io.github.ocpabdurrahim.schooltrack.data.gradeDistribution
import io.github.ocpabdurrahim.schooltrack.data.gradeFor
import io.github.ocpabdurrahim.schooltrack.data.gradeForSubject
import io.github.ocpabdurrahim.schooltrack.data.historicalCohort
import io.github.ocpabdurrahim.schooltrack.data.meritOrder
import io.github.ocpabdurrahim.schooltrack.data.overMax
import io.github.ocpabdurrahim.schooltrack.data.parseMarkParts
import io.github.ocpabdurrahim.schooltrack.data.partsAndTotal
import io.github.ocpabdurrahim.schooltrack.data.periodLabelFor
import io.github.ocpabdurrahim.schooltrack.data.isClassTeacherRole
import io.github.ocpabdurrahim.schooltrack.data.examsForActiveSession
import io.github.ocpabdurrahim.schooltrack.data.normalizeSessionYear
import io.github.ocpabdurrahim.schooltrack.data.visibleClassesFor
import io.github.ocpabdurrahim.schooltrack.data.safeFileName
import io.github.ocpabdurrahim.schooltrack.data.sheetColumns
import io.github.ocpabdurrahim.schooltrack.data.subjectsForClass
import io.github.ocpabdurrahim.schooltrack.data.fmtMark
import io.github.ocpabdurrahim.schooltrack.data.sheetFor
import io.github.ocpabdurrahim.schooltrack.data.shortName
import io.github.ocpabdurrahim.schooltrack.data.subjectRank
import io.github.ocpabdurrahim.schooltrack.data.singleMark
import io.github.ocpabdurrahim.schooltrack.data.sitsSubject
import io.github.ocpabdurrahim.schooltrack.data.subjectMarkFor
import io.github.ocpabdurrahim.schooltrack.data.subjectStats
import io.github.ocpabdurrahim.schooltrack.data.subjectsForClass
import io.github.ocpabdurrahim.schooltrack.data.templateFileName
import io.github.ocpabdurrahim.schooltrack.data.templateRows
import io.github.ocpabdurrahim.schooltrack.data.totalMarks
import io.github.ocpabdurrahim.schooltrack.data.typedFrom
import io.github.ocpabdurrahim.schooltrack.data.xlsxOf
import io.github.ocpabdurrahim.schooltrack.data.zip
import androidx.compose.ui.focus.FocusRequester
import kotlinx.coroutines.launch

// ===========================================================================
// exams and subjects

/**
 * The patterns a Bangladeshi secondary school actually uses, so setting up
 * twenty subjects is one tap each rather than typing nine numbers.
 *
 * The pass mark on each part is its own, not a share of the subject's: a paper
 * can total 68 out of 100 and still be F because the MCQ pass is 10. English
 * carries pass 0 because those papers have no part-level pass — the subject's
 * own 33% is the only bar.
 *
 * The same list is in web/src/pages/Exams.tsx.
 */
private val PART_PATTERNS: List<Pair<String, List<Component>>> = listOf(
    "One mark" to emptyList(),
    "CQ 70 + MCQ 30" to listOf(Component("CQ", 70.0, 23.0), Component("MCQ", 30.0, 10.0)),
    "CQ 50 + MCQ 25 + Practical 25" to listOf(
        Component("CQ", 50.0, 17.0),
        Component("MCQ", 25.0, 8.0),
        Component("PRACTICAL", 25.0, 8.0),
    ),
    "CQ 25 + MCQ 25" to listOf(Component("CQ", 25.0, 8.0), Component("MCQ", 25.0, 8.0)),
    "Written 100" to listOf(Component("WRITTEN", 100.0, 0.0)),
)

private fun patternLabel(en: String, lang: AppLang): String = when (en) {
    "One mark" -> AppI18n.bi("One mark", "একক নম্বর", lang)
    "CQ 70 + MCQ 30" -> AppI18n.bi("CQ 70 + MCQ 30", "সৃজনশীল ৭০ + বহুনির্বাচনি ৩০", lang)
    "CQ 50 + MCQ 25 + Practical 25" -> AppI18n.bi("CQ 50 + MCQ 25 + Practical 25", "সৃজনশীল ৫০ + বহুনির্বাচনি ২৫ + ব্যবহারিক ২৫", lang)
    "CQ 25 + MCQ 25" -> AppI18n.bi("CQ 25 + MCQ 25", "সৃজনশীল ২৫ + বহুনির্বাচনি ২৫", lang)
    "Written 100" -> AppI18n.bi("Written 100", "লিখিত ১০০", lang)
    else -> en
}

private fun localizedExamLockMessage(exam: Exam?, activeSession: String, lang: AppLang): String? {
    if (exam == null) return null
    return when (examEntryLockReason(exam, activeSession)) {
        ExamEntryLock.PUBLISHED -> AppI18n.bi(
            "This exam is published. Mark entry fields are hidden until an administrator unpublishes it.",
            "এই পরীক্ষাটি প্রকাশিত হয়েছে। অ্যাডমিন প্রকাশনা বাতিল না করা পর্যন্ত নম্বর এন্ট্রির ঘরগুলো বন্ধ থাকবে।",
            lang,
        )
        ExamEntryLock.PAST_SESSION -> {
            val active = normalizeSessionYear(activeSession, "")
            AppI18n.bi(
                "${exam.examName} ${exam.examYear} belongs to a past session (active session is $active). Mark entry fields are hidden for past sessions.",
                "${AppI18n.trExamName("${exam.examName} ${exam.examYear}", lang)} পূর্ববর্তী শিক্ষাবর্ষের পরীক্ষা (বর্তমান শিক্ষাবর্ষ ${AppI18n.fmtNum(active, lang)})। পূর্ববর্তী শিক্ষাবর্ষের নম্বর এন্ট্রি বন্ধ রাখা হয়েছে।",
                lang,
            )
        }
        null -> null
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ExamsScreen(
    onBack: () -> Unit,
    exams: ExamsRepository = remember { ExamsRepository() },
    admin: AdminRepository = remember { AdminRepository() },
) {
    val scope = rememberCoroutineScope()
    val lang by AppI18n.lang.collectAsState()
    var examList by remember { mutableStateOf<List<Exam>>(emptyList()) }
    var subjects by remember { mutableStateOf<List<Subject>>(emptyList()) }
    var classNames by remember { mutableStateOf<List<String>>(emptyList()) }

    var exam by remember { mutableStateOf(Exam("", "", "", "", false, 0)) }
    var subject by remember { mutableStateOf(Subject("", "")) }
    var busy by remember { mutableStateOf(true) }
    var problem by remember { mutableStateOf("") }

    suspend fun load() {
        try {
            examList = exams.listExams()
            subjects = exams.listSubjects()
            classNames = admin.listAllClasses().filter { it.active }.map { it.className }.distinct()
        } catch (_: Exception) {
            problem = AppI18n.bi("Could not read the exams.", "পরীক্ষাগুলো লোড করা যায়নি।", lang)
        }
        busy = false
    }

    LaunchedEffect(Unit) {
        exam = exam.copy(examYear = java.time.Year.now().value.toString())
        load()
    }

    AdminScaffold(
        AppI18n.bi("Exams and subjects", "পরীক্ষা ও বিষয়", lang),
        AppI18n.bi("What is examined, and who sits what", "কোন কোন পরীক্ষা ও বিষয় এবং কে কোন বিষয়ে অংশ নেবে", lang),
        onBack,
    ) {
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Text(AppI18n.tr("Exams", lang), style = MaterialTheme.typography.titleMedium)
                examList.forEach { e ->
                    Row(
                        Modifier.fillMaxWidth().clickable { exam = e; problem = "" }
                            .padding(vertical = 10.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(
                                AppI18n.trExamName("${e.examName} ${e.examYear}", lang),
                                style = MaterialTheme.typography.bodyLarge,
                            )
                            Text(
                                (if (e.isFinal) "${AppI18n.bi("final", "বার্ষিক/চূড়ান্ত", lang)}  ·  " else "") +
                                    (if (e.sortOrder > 0) "#${AppI18n.fmtNum(e.sortOrder, lang)}  ·  " else "") +
                                    AppI18n.fmtNum(e.periodLabel, lang) +
                                    if (e.published) "  ·  ${AppI18n.bi("published", "প্রকাশিত", lang)}" else "",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        Text(AppI18n.tr("Edit", lang), color = MaterialTheme.colorScheme.primary)
                    }
                    HorizontalDivider()
                }

                Field(AppI18n.bi("Exam name", "পরীক্ষার নাম", lang), exam.examName) { exam = exam.copy(examName = it) }
                Field(AppI18n.bi("Year", "সাল", lang), exam.examYear) { exam = exam.copy(examYear = it) }
                Field(
                    AppI18n.bi("Order in the year", "বছরের ক্রম", lang),
                    if (exam.sortOrder == 0L) "" else exam.sortOrder.toString(),
                    numeric = true,
                ) { exam = exam.copy(sortOrder = it.toLongOrNull() ?: 0) }
                Text(
                    AppI18n.bi(
                        "The order decides how the exams line up on a parent's results report: 1 for " +
                            "the first exam of the year, 2 for the next. The name cannot do it — " +
                            "\"Annual\" sorts before \"Half yearly\" alphabetically but comes after it " +
                            "in the year. Left empty, the report falls back to that alphabetical order " +
                            "and does not call it progress.",
                        "এই ক্রম অনুযায়ী অভিভাবকের ফলাফল প্রতিবেদনে পরীক্ষাগুলো সাজানো হয়: প্রথম পরীক্ষার জন্য ১, পরেরটির জন্য ২। খালি রাখলে নামের বর্ণানুক্রমে সাজবে এবং অগ্রগতি হিসেবে দেখানো হবে না।",
                        lang,
                    ),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 8.dp),
                )
                Row(
                    Modifier.fillMaxWidth().padding(top = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Checkbox(
                        checked = exam.isFinal,
                        onCheckedChange = { exam = exam.copy(isFinal = it) },
                    )
                    Column(Modifier.padding(start = 4.dp)) {
                        Text(
                            AppI18n.bi("The final exam of the year", "বছরের চূড়ান্ত (বার্ষিক) পরীক্ষা", lang),
                            style = MaterialTheme.typography.bodyMedium,
                        )
                        Text(
                            AppI18n.bi(
                                "Annual for most classes, Test for Class Ten. Once it is " +
                                    "published, its merit list can move a class up: first in " +
                                    "merit becomes roll 1 of the next class. A tick rather " +
                                    "than a guess from the name, because an exam named " +
                                    "slightly differently next year would otherwise silently " +
                                    "stop promoting the school.",
                                "অধিকাংশ শ্রেণির জন্য বার্ষিক, দশম শ্রেণির জন্য নির্বাচনী। প্রকাশিত হলে এর মেধাতালিকা অনুযায়ী শিক্ষার্থীরা পরবর্তী শ্রেণিতে উত্তীর্ণ হবে।",
                                lang,
                            ),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }

                Text(
                    AppI18n.bi(
                        "Period label: ${periodLabelFor(exam.examName.ifBlank { "EXAM" }, exam.examYear)} — the same text the fee module uses.",
                        "পিরিয়ড লেবেল: ${AppI18n.fmtNum(periodLabelFor(exam.examName.ifBlank { "EXAM" }, exam.examYear), lang)} — ফি মডিউলেও এই নাম ব্যবহৃত হয়।",
                        lang,
                    ),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 8.dp),
                )

                Button(
                    enabled = !busy,
                    onClick = {
                        if (exam.examName.isBlank()) {
                            problem = AppI18n.bi("An exam needs a name.", "পরীক্ষার একটি নাম দিন।", lang)
                            return@Button
                        }
                        busy = true; problem = ""
                        scope.launch {
                            try {
                                exams.saveExam(exam)
                                exam = Exam("", "", java.time.Year.now().value.toString(), "", false, 0)
                                load()
                            } catch (_: Exception) {
                                problem = AppI18n.bi(REFUSED, "সংরক্ষণ করা যায়নি। আপনার অ্যাকাউন্ট থেকে এটি পরিবর্তন করার অনুমতি নেই।", lang)
                                busy = false
                            }
                        }
                    },
                    modifier = Modifier.padding(top = 12.dp),
                ) {
                    Text(
                        if (exam.examId.isBlank()) AppI18n.bi("Add exam", "পরীক্ষা যোগ করুন", lang)
                        else AppI18n.bi("Save exam", "পরীক্ষা সংরক্ষণ করুন", lang),
                    )
                }
                Problem(problem)
            }
        }

        Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
            Column(Modifier.padding(16.dp)) {
                Text(AppI18n.tr("Subjects", lang), style = MaterialTheme.typography.titleMedium)
                subjects.forEach { s ->
                    Row(
                        Modifier.fillMaxWidth().clickable { subject = s; problem = "" }
                            .padding(vertical = 10.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(
                                AppI18n.subjectDisplayName(s.subjectName, s.subjectNameBn, lang) +
                                    if (s.isOptional) "  (${AppI18n.bi("4th subject", "৪র্থ বিষয়", lang)})" else "",
                                style = MaterialTheme.typography.bodyLarge,
                            )
                            Text(
                                (if (s.classNames.isEmpty()) AppI18n.bi("no class", "কোনো শ্রেণি নেই", lang)
                                else s.classNames.joinToString(", ") { AppI18n.trClassName(it, lang) }) +
                                    "  ·  ${AppI18n.fmtNum(s.fullMarks.toInt(), lang)} ${AppI18n.bi("marks", "নম্বর", lang)}" +
                                    if (s.groupNames.isEmpty() ||
                                        s.groupNames.size == GROUPS.size
                                    ) {
                                        ""
                                    } else {
                                        "  ·  " + AppI18n.bi(
                                            "${s.groupNames.joinToString(" and ")} only",
                                            "শুধু ${s.groupNames.joinToString(" ও ") { AppI18n.tr(it, lang) }}",
                                            lang,
                                        )
                                    } +
                                    if (s.religions.isEmpty() ||
                                        s.religions.size == RELIGIONS.size
                                    ) {
                                        ""
                                    } else {
                                        "  ·  " + AppI18n.bi(
                                            "${s.religions.joinToString(" and ")} only",
                                            "শুধু ${s.religions.joinToString(" ও ") { AppI18n.tr(it, lang) }}",
                                            lang,
                                        )
                                    },
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        Text(AppI18n.tr("Edit", lang), color = MaterialTheme.colorScheme.primary)
                    }
                    HorizontalDivider()
                }

                Field(AppI18n.tr("Subject", lang), subject.subjectName) { subject = subject.copy(subjectName = it) }
                Field(AppI18n.tr("Code", lang), subject.subjectCode.orEmpty()) { subject = subject.copy(subjectCode = it) }
                Field(AppI18n.tr("Full marks", lang), subject.fullMarks.toInt().toString(), numeric = true) {
                    subject = subject.copy(fullMarks = it.toDoubleOrNull() ?: 100.0)
                }

                Text(
                    AppI18n.bi("Marked in parts", "অংশভিত্তিক নম্বর বিভাজন", lang),
                    style = MaterialTheme.typography.labelMedium,
                    modifier = Modifier.padding(top = 12.dp),
                )
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    PART_PATTERNS.forEach { pattern ->
                        FilterChip(
                            selected = subject.components == pattern.second,
                            onClick = {
                                subject = subject.copy(
                                    components = pattern.second,
                                    fullMarks = if (pattern.second.isEmpty()) subject.fullMarks
                                    else pattern.second.sumOf { it.max },
                                )
                            },
                            label = { Text(patternLabel(pattern.first, lang)) },
                        )
                    }
                }
                if (subject.components.isNotEmpty()) {
                    Text(
                        AppI18n.bi(
                            "Out of ${subject.fullMarks.toInt()} in total. A part below its own pass mark fails the whole subject, however high the total: " +
                                subject.components.joinToString(", ") {
                                    "${it.name} passes at ${it.pass.toInt()}"
                                } + ".",
                            "মোট ${AppI18n.fmtNum(subject.fullMarks.toInt(), lang)} নম্বরের মধ্যে। মোট নম্বর বেশি হলেও কোনো অংশে পাস নম্বরের নিচে পেলে পুরো বিষয়ে অকৃতকার্য হয়: " +
                                subject.components.joinToString(", ") {
                                    "${AppI18n.trPart(it.name, lang)} পাস ${AppI18n.fmtNum(it.pass.toInt(), lang)}"
                                } + "।",
                            lang,
                        ),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }

                Field(
                    AppI18n.bi("Graded together with (BAN, ENG)", "একসাথে গ্রেডিং গ্রুপ (যেমন BAN, ENG)", lang),
                    subject.combineGroup.orEmpty(),
                    modifier = Modifier.padding(top = 8.dp),
                ) { subject = subject.copy(combineGroup = it.trim().uppercase().ifBlank { null }) }
                Text(
                    AppI18n.bi(
                        "Papers given the same tag become ONE subject on the marksheet — put BAN " +
                            "on both Bangla papers and they are graded as a single subject out of " +
                            "200, the way the board counts them.",
                        "একই ট্যাগযুক্ত পত্রগুলো নম্বরপত্রে একটি বিষয় হিসেবে গণ্য হয় — যেমন বাংলা ১ম ও ২য় পত্রে BAN দিলে বোর্ডের নিয়মে ২০০ নম্বরের একটি বিষয় হিসেবে গ্রেড হয়।",
                        lang,
                    ),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )

                Text(
                    AppI18n.bi("Classes that sit it", "যেসব শ্রেণির জন্য প্রযোজ্য", lang),
                    style = MaterialTheme.typography.labelMedium,
                    modifier = Modifier.padding(top = 12.dp),
                )
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    classNames.forEach { n ->
                        FilterChip(
                            selected = n in subject.classNames,
                            onClick = {
                                subject = subject.copy(
                                    classNames = if (n in subject.classNames) subject.classNames - n
                                    else subject.classNames + n,
                                )
                            },
                            label = { Text(AppI18n.trClassName(n, lang)) },
                        )
                    }
                }

                Text(
                    AppI18n.bi("Groups that sit it", "যেসব বিভাগের জন্য প্রযোজ্য", lang),
                    style = MaterialTheme.typography.labelMedium,
                    modifier = Modifier.padding(top = 12.dp),
                )
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    GROUPS.forEach { n ->
                        FilterChip(
                            selected = n in subject.groupNames,
                            onClick = {
                                subject = subject.copy(
                                    groupNames = if (n in subject.groupNames) {
                                        subject.groupNames - n
                                    } else {
                                        subject.groupNames + n
                                    },
                                )
                            },
                            label = { Text(AppI18n.tr(n, lang)) },
                        )
                    }
                }
                Text(
                    if (subject.groupNames.isEmpty() || subject.groupNames.size == GROUPS.size) {
                        AppI18n.bi(
                            "Tick none and the whole class sits it — Bangla, English, Mathematics. " +
                                "Tick some and it becomes a group paper: Physics for Science, " +
                                "Accounting for Business Studies.",
                            "কোনোটি না বাছাই করলে পুরো শ্রেণির শিক্ষার্থীরাই পরীক্ষা দেবে (যেমন বাংলা, ইংরেজি, গণিত)। নির্দিষ্ট বিভাগ বাছাই করলে শুধু সেই বিভাগের বিষয় হবে।",
                            lang,
                        )
                    } else {
                        AppI18n.bi(
                            "Only ${subject.groupNames.joinToString(" and ")} students will be " +
                                "asked for this mark, and only their results will wait for it.",
                            "শুধু ${subject.groupNames.joinToString(" ও ") { AppI18n.tr(it, lang) }} বিভাগের শিক্ষার্থীদের জন্য এই বিষয়ের নম্বর প্রযোজ্য হবে।",
                            lang,
                        )
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )

                Text(
                    AppI18n.bi("Religions that sit it", "যেসব ধর্মের জন্য প্রযোজ্য", lang),
                    style = MaterialTheme.typography.labelMedium,
                    modifier = Modifier.padding(top = 12.dp),
                )
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    RELIGIONS.forEach { n ->
                        FilterChip(
                            selected = n in subject.religions,
                            onClick = {
                                subject = subject.copy(
                                    religions = if (n in subject.religions) {
                                        subject.religions - n
                                    } else {
                                        subject.religions + n
                                    },
                                )
                            },
                            label = { Text(AppI18n.tr(n, lang)) },
                        )
                    }
                }
                Text(
                    if (subject.religions.isEmpty() || subject.religions.size == RELIGIONS.size) {
                        AppI18n.bi(
                            "Only the two religion papers need this. Tick Islam on Islam & Moral " +
                                "Education and Hindu on Hindu Religion; everything else is left alone.",
                            "শুধুমাত্র ধর্মীয় বিষয়ের জন্য এটি নির্বাচন করুন (যেমন ইসলামের জন্য ইসলাম, হিন্দুর জন্য হিন্দু)। অন্য বিষয়গুলো খালি রাখুন।",
                            lang,
                        )
                    } else {
                        AppI18n.bi(
                            "Only ${subject.religions.joinToString(" and ")} students will be asked for this mark.",
                            "শুধু ${subject.religions.joinToString(" ও ") { AppI18n.tr(it, lang) }} ধর্মের শিক্ষার্থীদের জন্য এই বিষয়ের নম্বর চাওয়া হবে।",
                            lang,
                        )
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )

                Row(
                    Modifier.fillMaxWidth().padding(top = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Checkbox(
                        checked = subject.isOptional,
                        onCheckedChange = { subject = subject.copy(isOptional = it) },
                    )
                    Text(AppI18n.tr("Optional (4th subject)", lang))
                }
                Text(
                    AppI18n.bi(
                        "An optional subject only ever helps: points above 2.00 are added, it is " +
                            "not counted in the average, and failing it does not fail the student.",
                        "ঐচ্ছিক বিষয়ে ২.০০-এর বেশি পয়েন্ট মোট জিপিএ-তে যোগ হয় এবং এতে অকৃতকার্য হলেও শিক্ষার্থী ফেল করে না।",
                        lang,
                    ),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )

                Button(
                    enabled = !busy,
                    onClick = {
                        if (subject.subjectName.isBlank()) {
                            problem = AppI18n.bi("A subject needs a name.", "বিষয়ের একটি নাম দিন।", lang)
                            return@Button
                        }
                        if (subject.classNames.isEmpty()) {
                            problem = AppI18n.bi("Tick at least one class that sits this subject.", "অন্তত একটি শ্রেণি নির্বাচন করুন।", lang)
                            return@Button
                        }
                        busy = true; problem = ""
                        scope.launch {
                            try {
                                // Every group ticked says the same thing as
                                // none ticked — the whole class sits it — so
                                // it is stored the shorter way, and a group
                                // added later is covered without coming back.
                                exams.saveSubject(
                                    subject.copy(
                                        groupNames = if (
                                            subject.groupNames.size == GROUPS.size
                                        ) emptyList() else subject.groupNames,
                                        religions = if (
                                            subject.religions.size == RELIGIONS.size
                                        ) emptyList() else subject.religions,
                                    ),
                                )
                                subject = Subject("", "")
                                load()
                            } catch (_: Exception) {
                                problem = AppI18n.bi(REFUSED, "সংরক্ষণ করা যায়নি। আপনার অ্যাকাউন্ট থেকে এটি পরিবর্তন করার অনুমতি নেই।", lang)
                                busy = false
                            }
                        }
                    },
                    modifier = Modifier.padding(top = 12.dp),
                ) {
                    Text(
                        if (subject.subjectId.isBlank()) AppI18n.bi("Add subject", "বিষয় যোগ করুন", lang)
                        else AppI18n.tr("Save subject", lang),
                    )
                }
            }
        }
    }
}

// ===========================================================================
// mark entry

@Composable
fun MarkEntryScreen(
    access: Access,
    onBack: () -> Unit,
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
    var subjectId by remember { mutableStateOf("") }
    var students by remember { mutableStateOf<List<StudentDetail>>(emptyList()) }
    // Every subject's marks for this exam and class, for the sheets below.
    var allMarks by remember { mutableStateOf<List<ResultRow>>(emptyList()) }
    // Blank form, or the same form with the marks already in it? One switch
    // rather than four buttons: the filled sheet IS the blank one with its
    // boxes filled, and reads back through the same parser.
    var withMarks by remember { mutableStateOf(false) }
    var entries by remember { mutableStateOf<Map<String, Typed>>(emptyMap()) }
    var busy by remember { mutableStateOf(true) }
    var note by remember { mutableStateOf("") }
    var problem by remember { mutableStateOf("") }
    ErrorSound(problem)

    // the paste panel: a tally read, filled into the grid, and saved by the
    // ordinary Save button like anything typed in by hand
    var fromFile by remember { mutableStateOf("") }

    // A spreadsheet of parts, for a subject marked in CQ/MCQ/Prac.
    var partsRead by remember { mutableStateOf<PartsSheet?>(null) }
    var partsFilled by remember { mutableStateOf(0) }
    // Rolls the file named that this section has not got.
    var strangers by remember { mutableStateOf<List<Long>>(emptyList()) }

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
            // Their OWN first section, not the school's: landing a teacher on a
            // class they cannot mark would only produce a refusal at Save.
            classId = access.classesFor(classes) { it.classId }
                .firstOrNull()?.classId.orEmpty()
        } catch (_: Exception) {
            problem = AppI18n.bi("Could not read the exams.", "পরীক্ষাগুলো লোড করা যায়নি।", lang)
        }
        busy = false
    }

    val exam = exams.firstOrNull { it.examId == examId }
    val lockReason = examEntryLockReason(exam, activeSession)
    val lockMessage = localizedExamLockMessage(exam, activeSession, lang)
    val className = students.firstOrNull()?.className.orEmpty()
    // The RULE is the control (teachesPaper in firestore.rules); these two
    // lines only spare a teacher from being offered a paper that would be
    // refused at Save. An ADMIN sees everything, as they always did.
    val myClasses = access.classesFor(classes) { it.classId }
    val classSubjects = access.subjectsFor(
        classId,
        if (className.isBlank()) subjects else subjectsForClass(subjects, className),
    ) { it.subjectId }
    val subject = classSubjects.firstOrNull { it.subjectId == subjectId }
    val mayEnter = access.canEnterMarks(classId, subjectId)

    /**
     * The students who actually sit this paper.
     *
     * A Science paper is not handed to the Humanities half of the class, and a
     * sheet that listed them would invite a mark for a paper they never sat —
     * which the tabulation would then have to explain away.
     */
    val sitters = subject?.let { sub ->
        students.filter { sitsSubject(sub, it.asSitter()) }
    } ?: students
    val over = lockReason == null && subject != null &&
        sitters.any { overMax(subject, entries[it.studentId] ?: Typed()) }
    ErrorSound(if (over) "a mark is above the full marks or invalid" else "")
    val focusLock = remember { MarkFocusLock() }

    // ---- the blank forms ------------------------------------------------
    //
    // Handed out from here rather than from somebody's old copy, so the
    // columns are always the ones this subject is actually marked in and the
    // rolls are always this section's. A form that is a year out of date is
    // what makes an upload land on the wrong child.
    val context = LocalContext.current
    var pending by remember { mutableStateOf<Pair<String, ByteArray>?>(null) }
    var formNote by remember { mutableStateOf("") }

    val saveForm = rememberLauncherForActivityResult(
        ActivityResultContracts.CreateDocument("application/octet-stream"),
    ) { uri ->
        val waiting = pending
        pending = null
        if (uri == null || waiting == null) return@rememberLauncherForActivityResult
        formNote = try {
            context.contentResolver.openOutputStream(uri)?.use { it.write(waiting.second) }
                ?: throw IllegalStateException("could not write there")
            AppI18n.bi("Saved ${waiting.first}", "${waiting.first} সংরক্ষিত হয়েছে", lang)
        } catch (_: Exception) {
            AppI18n.bi("That file could not be written.", "ফাইলটি সংরক্ষণ করা যায়নি।", lang)
        }
    }

    /**
     * One student's row for a sheet: the roll, who they are, and — when the
     * sheet is to carry them — what is already entered for that subject.
     */
    fun asTemplateStudents(list: List<StudentDetail>, sub: Subject) =
        list.map { st ->
            val got = allMarks.firstOrNull {
                it.subjectId == sub.subjectId && it.studentId == st.studentId
            }
            TemplateStudent(
                rollNo = st.rollNo,
                fullName = st.fullName,
                groupName = st.groupName,
                entered = got?.let {
                    EnteredMark(
                        parts = it.parts.orEmpty(),
                        total = it.marks,
                        absent = it.absent,
                    )
                },
            )
        }

    fun offer(name: String, bytes: ByteArray) {
        formNote = ""
        pending = name to bytes
        saveForm.launch(name)
    }

    /**
     * A spreadsheet with one column per part, into the boxes below.
     *
     * Filling is not saving: this changes what is on screen, and the ordinary
     * Save marks button is still the only thing that writes anything.
     */
    val pickPartsFile = rememberGridPicker(
        onGrid = { name, grid ->
            problem = ""; note = ""; fromFile = name
            // A paper marked in parts wants a column per part; a paper
            // marked out of one number wants whichever word the sheet used.
            val comps = subject?.components.orEmpty().map { it.name }
            val got = parseMarkParts(grid, if (comps.isNotEmpty()) comps else MARK_HEADINGS)
            partsRead = got
            if (got.problem.isEmpty()) {
                val byRoll: Map<Long, String> =
                    sitters.associate { it.rollNo to it.studentId }
                var filled = 0
                var next = entries
                val unknown = mutableListOf<Long>()
                for (row in got.rows) {
                    // A roll this section has not got is left alone rather
                    // than guessed at -- but it is SAID, not silently
                    // dropped. A sheet of the wrong class's rolls would
                    // otherwise report four filled from five rows and leave
                    // the teacher to spot the missing one themselves.
                    val id = row.rollNo?.let { byRoll[it] }
                    if (id == null) {
                        row.rollNo?.let { unknown.add(it) }
                        continue
                    }
                    val was = next[id] ?: Typed()
                    val show = { v: Double ->
                        if (v == v.toLong().toDouble()) v.toLong().toString() else v.toString()
                    }
                    next = if (comps.isNotEmpty()) {
                        val parts: MutableMap<String, String> = was.parts.toMutableMap()
                        for ((name2, v) in row.parts.entries) parts[name2] = show(v)
                        next + (id to was.copy(parts = parts, absent = row.absent))
                    } else {
                        val one = singleMark(row)
                        if (one == null && !row.absent) continue
                        next + (id to was.copy(
                            marks = one?.let(show).orEmpty(),
                            absent = row.absent,
                        ))
                    }
                    filled += 1
                }
                partsFilled = filled
                strangers = unknown.toList()
                if (filled > 0) entries = next
            }
        },
        onProblem = { problem = it; fromFile = ""; partsRead = null },
    )

    LaunchedEffect(classId, examId, subjectId) {
        if (classId.isBlank() || examId.isBlank()) return@LaunchedEffect
        busy = true
        try {
            val roll = people.findStudents(classId, "")
            // Every subject's marks, not only the subject on screen: the
            // sheets below are offered for all of them at once, and the
            // screen has already paid for the query.
            val everything = repo.marksForExam(examId, classId)
            val marks = everything.filter { it.subjectId == subjectId }
            students = roll
            allMarks = everything
            entries = roll.associate { s ->
                val got = marks.firstOrNull { it.studentId == s.studentId }
                s.studentId to typedFrom(got?.marks, got?.parts, got?.absent ?: false)
            }
            problem = ""
            partsRead = null
        } catch (_: Exception) {
            problem = AppI18n.bi("Could not load the marks.", "নম্বরগুলো লোড করা যায়নি।", lang)
        }
        busy = false
    }

    LaunchedEffect(className, subjects) {
        if (classSubjects.isNotEmpty() && classSubjects.none { it.subjectId == subjectId }) {
            subjectId = classSubjects.first().subjectId
        }
    }

    AdminScaffold(
        AppI18n.bi("Mark entry", "নম্বর এন্ট্রি", lang),
        listOfNotNull(
            exam?.let { AppI18n.trExamName("${it.examName} ${it.examYear}", lang) },
            classes.firstOrNull { it.classId == classId }?.let { AppI18n.trClassName(it.displayName, lang) },
            subject?.let { AppI18n.subjectDisplayName(it.subjectName, it.subjectNameBn, lang) },
        ).joinToString(" · ").ifBlank { AppI18n.bi("Pick an exam", "পরীক্ষা নির্বাচন করুন", lang) },
        onBack,
    ) {
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Picker(
                    AppI18n.tr("Exam", lang),
                    exams.map { e ->
                        val lock = examEntryLockReason(e, activeSession)
                        val suffix = when (lock) {
                            io.github.ocpabdurrahim.schooltrack.data.ExamEntryLock.PUBLISHED -> " (${AppI18n.tr("Published", lang)})"
                            io.github.ocpabdurrahim.schooltrack.data.ExamEntryLock.PAST_SESSION -> AppI18n.bi(" (past session)", " (পূর্ববর্তী সেশন)", lang)
                            null -> ""
                        }
                        e.examId to (AppI18n.trExamName("${e.examName} ${e.examYear}", lang) + suffix)
                    },
                    examId,
                ) {
                    focusLock.clear()
                    examId = it
                }
                Picker(AppI18n.tr("Section", lang), myClasses.map { it.classId to AppI18n.trClassName(it.displayName, lang) }, classId) {
                    focusLock.clear()
                    classId = it
                }
                Picker(
                    AppI18n.tr("Subject", lang),
                    classSubjects.map {
                        it.subjectId to AppI18n.subjectDisplayName(it.subjectName, it.subjectNameBn, lang) +
                            if (it.isOptional) " (${AppI18n.bi("4th", "৪র্থ", lang)})" else ""
                    },
                    subjectId,
                ) {
                    focusLock.clear()
                    subjectId = it
                }

                if (!access.hasPapers) {
                    Problem(
                        AppI18n.bi(
                            "No papers have been given to you yet. Marks are entered one " +
                                "paper at a time, and an administrator decides which are " +
                                "yours on “Who can sign in”. Attendance and student lookup " +
                                "work as usual meanwhile.",
                            "আপনাকে এখনো কোনো বিষয় বরাদ্দ দেওয়া হয়নি। অ্যাডমিন 'ব্যবহারকারী ও অ্যাক্সেস' থেকে আপনার বিষয় নির্ধারণ করে দেবেন।",
                            lang,
                        ),
                    )
                }
                if (lockMessage != null) {
                    Problem(lockMessage)
                }
                if (access.hasPapers && classSubjects.isEmpty()) {
                    Problem(AppI18n.bi("No subject is assigned to this class yet.", "এই শ্রেণির জন্য এখনো কোনো বিষয় নির্ধারিত হয়নি।", lang))
                }
                Problem(problem)
            }
        }

        // ONE way in, for every paper: a spreadsheet.
        //
        // The paste box is gone. It could only ever carry one number per
        // student, which is fine for a paper marked out of 100 and useless
        // for one marked CQ + MCQ -- and here it quietly filled the single
        // mark field, which on a paper marked in parts is not even the field
        // this screen shows, so the marks went nowhere a teacher could see.
        // A spreadsheet says which column a number came from, because it has
        // columns, and it is the same shape as the paper form. Marks can
        // still be typed box by box below; this is the faster way in.
        val partColumns = subject?.components.orEmpty().map { it.name }
        Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
            Column(Modifier.padding(16.dp)) {
                Text(
                    AppI18n.bi("A spreadsheet of marks", "নম্বরের স্প্রেডশিট (এক্সেল/সিএসভি)", lang),
                    style = MaterialTheme.typography.titleMedium,
                )
                val subDisplay = subject?.let { AppI18n.subjectDisplayName(it.subjectName, it.subjectNameBn, lang) }.orEmpty()
                Text(
                    if (partColumns.isNotEmpty()) {
                        AppI18n.bi(
                            "${subject?.subjectName.orEmpty()} is marked in " +
                                partColumns.joinToString(" and ") +
                                ", so the sheet needs a column for each. Nothing is " +
                                "saved until you press Save marks.",
                            "$subDisplay-এ ${partColumns.joinToString(" ও ") { AppI18n.trPart(it, lang) }} অংশ রয়েছে, তাই শিটে প্রতিটির জন্য আলাদা কলাম থাকতে হবে। 'নম্বর সংরক্ষণ করুন' বোতামে চাপার আগে কোনো তথ্য সংরক্ষিত হয় না।",
                            lang,
                        )
                    } else {
                        AppI18n.bi(
                            "Marks for a whole section at once, off an .xlsx or a CSV. " +
                                "Nothing is saved until you press Save marks.",
                            "একটি .xlsx বা CSV ফাইল থেকে পুরো শাখার নম্বর একবারে তুলুন। 'নম্বর সংরক্ষণ করুন' বোতামে চাপার আগে কোনো তথ্য সংরক্ষিত হয় না।",
                            lang,
                        )
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = Muted,
                    modifier = Modifier.padding(top = 6.dp),
                )
                val classLabel = classes.firstOrNull { it.classId == classId }
                    ?.displayName ?: className
                val classDisplay = AppI18n.trClassName(classLabel, lang)

                OutlinedButton(
                    enabled = subject != null && sitters.isNotEmpty(),
                    onClick = {
                        val sub = subject ?: return@OutlinedButton
                        offer(
                            safeFileName(
                                templateFileName(classLabel, sub.subjectName, withMarks),
                            ),
                            xlsxOf(
                                templateRows(
                                    sub,
                                    asTemplateStudents(sitters, sub),
                                    classLabel,
                                    withMarks,
                                ),
                            ),
                        )
                    },
                    modifier = Modifier.fillMaxWidth().padding(top = 10.dp),
                ) {
                    Text(
                        if (withMarks) {
                            AppI18n.bi(
                                "${subject?.subjectName ?: "this subject"} — with the marks entered",
                                "${subDisplay.ifBlank { "এই বিষয়" }} — এন্ট্রিকৃত নম্বরসহ",
                                lang,
                            )
                        } else {
                            AppI18n.bi(
                                "Blank form for ${subject?.subjectName ?: "this subject"}",
                                "${subDisplay.ifBlank { "এই বিষয়ের" }} জন্য খালি ফর্ম",
                                lang,
                            )
                        },
                    )
                }

                OutlinedButton(
                    enabled = classSubjects.isNotEmpty() && students.isNotEmpty(),
                    onClick = {
                        // Each sheet carries only the students who SIT that
                        // paper — the same rule the boxes below use.
                        val files = classSubjects.map { sub ->
                            ZipEntry(
                                safeFileName(
                                    templateFileName(classLabel, sub.subjectName, withMarks),
                                ),
                                xlsxOf(
                                    templateRows(
                                        sub,
                                        asTemplateStudents(
                                            students.filter { sitsSubject(sub, it.asSitter()) },
                                            sub,
                                        ),
                                        classLabel,
                                        withMarks,
                                    ),
                                ),
                            )
                        }
                        offer(
                            safeFileName(
                                "$classLabel — " +
                                    (if (withMarks) "marks entered" else "blank mark sheets"),
                            ) + ".zip",
                            zip(files),
                        )
                    },
                    modifier = Modifier.fillMaxWidth().padding(top = 6.dp),
                ) {
                    Text(
                        if (withMarks) {
                            AppI18n.bi(
                                "Every subject in $classLabel, with marks",
                                "$classDisplay-এর সকল বিষয় (নম্বরসহ)",
                                lang,
                            )
                        } else {
                            AppI18n.bi(
                                "Every subject in $classLabel",
                                "$classDisplay-এর সকল বিষয়",
                                lang,
                            )
                        },
                    )
                }

                // Downloading what is already entered is how a mark gets
                // corrected in a spreadsheet, or kept as a record of the
                // exam. It is the same sheet, so it uploads straight back —
                // and an empty box still changes nothing, which is what
                // makes correcting one box safe.
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.padding(top = 4.dp),
                ) {
                    Checkbox(checked = withMarks, onCheckedChange = { withMarks = it })
                    Text(
                        AppI18n.bi("Include the marks already entered", "ইতিমধ্যে এন্ট্রি করা নম্বরসহ", lang),
                        style = MaterialTheme.typography.bodySmall,
                    )
                }

                if (formNote.isNotBlank()) {
                    Text(
                        formNote,
                        style = MaterialTheme.typography.bodySmall,
                        color = Green,
                        modifier = Modifier.padding(top = 6.dp),
                    )
                }

                if (lockReason == null) {
                    OutlinedButton(
                        onClick = pickPartsFile,
                        modifier = Modifier.fillMaxWidth().padding(top = 10.dp),
                    ) {
                        Text(
                            if (fromFile.isBlank()) {
                                AppI18n.bi("Choose an Excel or CSV file", "একটি এক্সেল বা সিএসভি ফাইল নির্বাচন করুন", lang)
                            } else {
                                AppI18n.bi("Choose another file", "অন্য একটি ফাইল নির্বাচন করুন", lang)
                            },
                        )
                    }
                    Text(
                        AppI18n.bi(
                            "One heading row, then a row per student: Roll, then " +
                                (
                                    if (partColumns.isNotEmpty()) {
                                        partColumns.joinToString(", ") +
                                            ", and a Total if you like — it is ignored " +
                                            "here, because it is worked out from the parts."
                                    } else {
                                        "Marks."
                                    }
                                    ) +
                                " Write A for absent. Leave a box empty rather than " +
                                "writing 0 in it: a zero is a mark.",
                            "প্রথম সারিতে শিরোনাম, এরপর প্রতি শিক্ষার্থীর জন্য এক সারি: রোল, তারপর " +
                                (
                                    if (partColumns.isNotEmpty()) {
                                        partColumns.joinToString(", ") { AppI18n.trPart(it, lang) } +
                                            " (এবং চাইলে মোট)।"
                                    } else {
                                        "নম্বর।"
                                    }
                                    ) +
                                " অনুপস্থিত থাকলে A লিখুন। নম্বর না থাকলে ০ না লিখে ঘর খালি রাখুন।",
                            lang,
                        ),
                        style = MaterialTheme.typography.bodySmall,
                        color = Muted,
                        modifier = Modifier.padding(top = 8.dp),
                    )
                    partsRead?.let { got ->
                        if (got.problem.isNotEmpty()) {
                            Problem(got.problem)
                        } else {
                            Text(
                                AppI18n.bi(
                                    "$partsFilled student(s) filled in from " +
                                        got.columns.keys.joinToString(" and ") +
                                        ". Check them below, then press Save marks.",
                                    "${got.columns.keys.joinToString(" ও ") { AppI18n.trPart(it, lang) }} থেকে ${AppI18n.fmtNum(partsFilled, lang)} জন শিক্ষার্থীর নম্বর পূরণ হয়েছে। নিচে যাচাই করে 'নম্বর সংরক্ষণ করুন' চাপুন।",
                                    lang,
                                ),
                                style = MaterialTheme.typography.bodyMedium,
                                color = Green,
                                modifier = Modifier.padding(top = 10.dp),
                            )
                        }
                        if (strangers.isNotEmpty()) {
                            Text(
                                AppI18n.bi(
                                    "This section has no roll " +
                                        strangers.joinToString(", ") +
                                        " — those rows were left out. Is the file for a " +
                                        "different class?",
                                    "এই শাখায় ${strangers.joinToString(", ") { AppI18n.fmtNum(it, lang) }} রোল নেই — ওই সারিগুলো বাদ দেওয়া হয়েছে।",
                                    lang,
                                ),
                                style = MaterialTheme.typography.bodySmall,
                                color = Muted,
                                modifier = Modifier.padding(top = 6.dp),
                            )
                        }
                        for (row in got.rows.filter { it.problem.isNotEmpty() }) {
                            Text(
                                AppI18n.bi("Row ${row.line}: ${row.problem}", "সারি ${AppI18n.fmtNum(row.line, lang)}: ${row.problem}", lang),
                                style = MaterialTheme.typography.bodySmall,
                                color = Muted,
                                modifier = Modifier.padding(top = 4.dp),
                            )
                        }
                    }
                }
            }
        }

        if (lockReason == null) {
        Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
            Column(Modifier.padding(16.dp)) {
                Text(
                    (if (busy) AppI18n.bi("Working…", "কাজ চলছে…", lang)
                    else AppI18n.bi("${sitters.size} student(s)", "${AppI18n.fmtNum(sitters.size, lang)} জন শিক্ষার্থী", lang)) +
                        (subject?.let {
                            "  ·  " + AppI18n.bi(
                                "out of ${it.fullMarks.toInt()}",
                                "পূর্ণমান ${AppI18n.fmtNum(it.fullMarks.toInt(), lang)}",
                                lang,
                            )
                        } ?: ""),
                    style = MaterialTheme.typography.titleMedium,
                )
                // Say why the sheet is shorter than the section, or a teacher
                // counting heads has no way to know the rest were left out on
                // purpose.
                val missing = students.size - sitters.size
                val only = subject?.let { it.groupNames + it.religions }.orEmpty()
                if (missing > 0 && only.isNotEmpty()) {
                    Text(
                        AppI18n.bi(
                            "$missing not shown — only ${only.joinToString(" and ")} students sit this paper.",
                            "${AppI18n.fmtNum(missing, lang)} জন দেখানো হয়নি — শুধু ${only.joinToString(" ও ") { AppI18n.tr(it, lang) }} শিক্ষার্থীরা এই বিষয়ে অংশ নেয়।",
                            lang,
                        ),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }

                val comps = subject?.components.orEmpty()
                val colsPerStudent = comps.size.coerceAtLeast(1)
                val boxRequesters = remember(sitters.size, colsPerStudent) {
                    List(sitters.size * colsPerStudent) { FocusRequester() }
                }

                sitters.forEachIndexed { rowIdx, s ->
                    val typed = entries[s.studentId] ?: Typed()
                    val absent = typed.absent
                    val totals = subject?.let { partsAndTotal(it, typed) }
                    val grade = subject?.let {
                        gradeForSubject(
                            subjectMarkFor(it, null).copy(
                                marks = totals?.second,
                                parts = totals?.first.orEmpty(),
                                absent = absent,
                            ),
                        )
                    }
                    Row(
                        Modifier.fillMaxWidth().padding(top = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            AppI18n.fmtNum(s.rollNo, lang),
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.width(28.dp),
                        )
                        Text(
                            AppI18n.studentDisplayName(s.fullName, s.fullNameBn, lang),
                            Modifier.weight(1f),
                            style = MaterialTheme.typography.bodyMedium,
                        )
                        Text(
                            grade?.letter.orEmpty(),
                            fontWeight = FontWeight.Bold,
                            color = if (grade?.letter == "F") MaterialTheme.colorScheme.error
                            else MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        if (comps.isEmpty()) {
                            val idx = rowIdx
                            MarkNumberField(
                                fieldKey = s.studentId + ":total",
                                label = AppI18n.tr("Marks", lang),
                                value = typed.marks,
                                max = subject?.fullMarks ?: 100.0,
                                enabled = !absent && !busy,
                                lock = focusLock,
                                requester = boxRequesters[idx],
                                nextRequester = boxRequesters.getOrNull(idx + 1),
                                isLast = idx == boxRequesters.lastIndex,
                                modifier = Modifier.weight(1f),
                                onBlockedMove = { problem = it },
                            ) {
                                problem = ""
                                entries = entries + (s.studentId to typed.copy(marks = cleanMark(it)))
                            }
                        } else {
                            comps.forEachIndexed { colIdx, c ->
                                val idx = rowIdx * colsPerStudent + colIdx
                                MarkNumberField(
                                    fieldKey = s.studentId + ":" + c.name,
                                    label = "${AppI18n.trPart(c.name, lang)} /${AppI18n.fmtNum(c.max.toInt(), lang)}",
                                    value = typed.parts[c.name].orEmpty(),
                                    max = c.max,
                                    enabled = !absent && !busy,
                                    lock = focusLock,
                                    requester = boxRequesters[idx],
                                    nextRequester = boxRequesters.getOrNull(idx + 1),
                                    isLast = idx == boxRequesters.lastIndex,
                                    modifier = Modifier.weight(1f).padding(end = 6.dp),
                                    onBlockedMove = { problem = it },
                                ) {
                                    problem = ""
                                    entries = entries + (
                                        s.studentId to typed.copy(
                                            parts = typed.parts + (c.name to cleanMark(it)),
                                        )
                                        )
                                }
                            }
                        }
                        Checkbox(
                            checked = absent,
                            onCheckedChange = {
                                if (it) {
                                    focusLock.clear(s.studentId + ":total")
                                    comps.forEach { c -> focusLock.clear(s.studentId + ":" + c.name) }
                                }
                                entries = entries + (s.studentId to typed.copy(absent = it))
                            },
                        )
                        Text(AppI18n.tr("Absent", lang), style = MaterialTheme.typography.bodySmall)
                    }
                    if (subject?.components.orEmpty().isNotEmpty()) {
                        Text(
                            totals?.second?.let {
                                "${AppI18n.tr("Total", lang)} ${AppI18n.fmtNum(it.toInt(), lang)} / ${AppI18n.fmtNum((subject?.fullMarks ?: 0.0).toInt(), lang)}"
                            } ?: "${AppI18n.tr("Total", lang)} —",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    if (grade != null && grade.failedParts.isNotEmpty()) {
                        Text(
                            grade.failedParts.joinToString(AppI18n.bi(" and ", " ও ", lang)) { AppI18n.trPart(it, lang) } +
                                AppI18n.bi(
                                    " below the pass mark — the subject is F.",
                                    " অংশে পাস নম্বরের নিচে — বিষয়টি F।",
                                    lang,
                                ),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.error,
                        )
                    }
                    HorizontalDivider()
                }

                if (over) {
                    Problem(
                        AppI18n.bi(
                            "One or more marks are invalid or above full marks.",
                            "এক বা একাধিক নম্বর অবৈধ বা পূর্ণমানের চেয়ে বেশি।",
                            lang,
                        ),
                    )
                }

                Button(
                    enabled = !busy && subject != null && sitters.isNotEmpty() &&
                        lockReason == null && !over && mayEnter,
                    onClick = {
                        val s = subject ?: return@Button
                        if (lockMessage != null) {
                            problem = lockMessage
                            return@Button
                        }
                        if (sitters.any { overMax(s, entries[it.studentId] ?: Typed()) }) {
                            problem = AppI18n.bi(
                                "Fix invalid mark fields before saving.",
                                "সংরক্ষণের আগে ভুল নম্বরের ঘরগুলো ঠিক করুন।",
                                lang,
                            )
                            return@Button
                        }
                        if (!access.canEnterMarks(classId, s.subjectId)) {
                            problem = AppI18n.bi(
                                "That paper is not yours to enter. Ask an administrator to add it to your papers.",
                                "এই বিষয়ের নম্বর এন্ট্রি করার অনুমতি আপনার নেই। অ্যাডমিনকে আপনার বিষয় তালিকায় যোগ করতে বলুন।",
                                lang,
                            )
                            return@Button
                        }
                        busy = true; problem = ""; note = ""
                        scope.launch {
                            try {
                                repo.saveMarks(
                                    sitters.map { st ->
                                        val typed = entries[st.studentId] ?: Typed()
                                        val (parts, total) = partsAndTotal(s, typed)
                                        ResultRow(
                                            examId = examId,
                                            studentId = st.studentId,
                                            subjectId = s.subjectId,
                                            subjectName = s.subjectName,
                                            marks = total,
                                            parts = parts,
                                            absent = typed.absent,
                                            classId = classId,
                                            rollNo = st.rollNo,
                                            fullMarks = s.fullMarks,
                                            isOptional = s.isOptional,
                                        )
                                    },
                                )
                                note = AppI18n.bi(
                                    "${sitters.size} marks saved.",
                                    "${AppI18n.fmtNum(sitters.size, lang)}-টি নম্বর সংরক্ষিত হয়েছে।",
                                    lang,
                                )
                            } catch (_: Exception) {
                                problem = AppI18n.bi(
                                    "That save was refused. Only a teacher or the head may enter marks.",
                                    "সংরক্ষণ করা যায়নি। শুধুমাত্র শিক্ষক বা প্রধান শিক্ষক নম্বর এন্ট্রি করতে পারেন।",
                                    lang,
                                )
                            }
                            busy = false
                        }
                    },
                    modifier = Modifier.padding(top = 12.dp),
                ) {
                    Text(
                        if (busy) AppI18n.tr("Saving…", lang)
                        else AppI18n.tr("Save marks", lang),
                    )
                }

                if (note.isNotEmpty()) {
                    Text(note, color = MaterialTheme.colorScheme.primary,
                         modifier = Modifier.padding(top = 8.dp))
                }
                Text(
                    AppI18n.bi(
                        "A blank box means not entered yet, which is not a zero: that student has no GPA until it is filled in.",
                        "খালি ঘর মানে এখনো নম্বর দেওয়া হয়নি, শূন্য নয়: সব ঘর পূরণ না হওয়া পর্যন্ত জিপিএ তৈরি হবে না।",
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

// ===========================================================================
// the two sheets
//
// TABULATION — the working grid: every subject's mark and grade, the total,
// GPA, grade and position, with subject statistics at the foot.
// RESULT SHEET — what goes on the noticeboard: merit order, passed or failed,
// with the grade distribution.
//
// Both are views over the same marks. Printing is on the web app; a sheet
// wants a sheet of paper.

@Composable
fun ResultsScreen(
    isAdmin: Boolean,
    onOpenStudent: (String) -> Unit,
    onEnterMarks: () -> Unit,
    onBack: () -> Unit,
    access: Access? = null,
    archiveSession: String? = null,
    headerContent: (@Composable () -> Unit)? = null,
    repo: ExamsRepository = remember { ExamsRepository() },
    people: PeopleRepository = remember { PeopleRepository() },
    attendance: AttendanceRepository = remember { AttendanceRepository() },
    admin: io.github.ocpabdurrahim.schooltrack.data.AdminRepository = remember { io.github.ocpabdurrahim.schooltrack.data.AdminRepository() },
) {
    val scope = rememberCoroutineScope()
    val lang by AppI18n.lang.collectAsState()
    val printHtml = rememberHtmlPrinter()
    var settings by remember { mutableStateOf<io.github.ocpabdurrahim.schooltrack.data.SchoolSettings?>(null) }
    var exams by remember { mutableStateOf<List<Exam>>(emptyList()) }
    var subjects by remember { mutableStateOf<List<Subject>>(emptyList()) }
    var classes by remember { mutableStateOf<List<SchoolClass>>(emptyList()) }
    var examId by remember { mutableStateOf("") }
    var classId by remember { mutableStateOf("") }
    var view by remember { mutableStateOf("tabulation") }
    var hideAbsent by remember { mutableStateOf(false) }
    var rows by remember { mutableStateOf<List<StudentResult>>(emptyList()) }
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
            examId = exams.firstOrNull()?.examId.orEmpty()
            classId = classes.firstOrNull()?.classId.orEmpty()
            if (isCt && classes.isEmpty()) {
                problem = AppI18n.bi(
                    "No class has been assigned to you yet. Ask an administrator to assign you in Classes.",
                    "আপনাকে এখনো কোনো শ্রেণির দায়িত্ব দেওয়া হয়নি। অ্যাডমিনকে 'শ্রেণি ও শাখা' থেকে শ্রেণি নির্ধারণ করতে বলুন।",
                    lang,
                )
            } else if (exams.isEmpty()) {
                rows = emptyList()
                problem = if (archiveSession != null) {
                    AppI18n.bi(
                        "No exams found for Session $archiveSession.",
                        "শিক্ষাবর্ষ ${AppI18n.fmtNum(archiveSession, lang)}-এর কোনো পরীক্ষা পাওয়া যায়নি।",
                        lang,
                    )
                } else {
                    AppI18n.bi(
                        "No exams found for the current session yet. Previous sessions' results are in Archive.",
                        "চলতি শিক্ষাবর্ষের কোনো পরীক্ষা এখনো পাওয়া যায়নি। পূর্ববর্তী শিক্ষাবর্ষের ফলাফল আর্কাইভে রয়েছে।",
                        lang,
                    )
                }
            } else {
                problem = ""
            }
        } catch (_: Exception) {
            problem = AppI18n.bi("Could not read the exams.", "পরীক্ষাগুলো লোড করা যায়নি।", lang)
        }
        busy = false
    }

    LaunchedEffect(examId, classId, subjects, classes) {
        if (examId.isBlank() || classId.isBlank()) {
            rows = emptyList()
            return@LaunchedEffect
        }
        busy = true
        try {
            val roster = people.findStudents(classId, "")
            val marks = repo.marksForExam(examId, classId)
            val classInfo = classes.firstOrNull { it.classId == classId }
            val students = if (classInfo != null) {
                repo.cohortForMarks(
                    people = people,
                    roster = roster,
                    marks = marks,
                    classId = classInfo.classId,
                    className = classInfo.className,
                    section = classInfo.section,
                )
            } else {
                roster
            }
            rows = sheetFor(students, subjects, marks, examId)
            problem = ""
        } catch (_: Exception) {
            problem = AppI18n.bi("Could not build the sheet.", "ফলাফল শিট তৈরি করা যায়নি।", lang)
        }
        busy = false
    }

    val exam = exams.firstOrNull { it.examId == examId }
    val className = rows.firstOrNull()?.student?.className.orEmpty()
    val columns = if (className.isBlank()) emptyList() else sheetColumns(subjects, className)
    val complete = rows.count { !it.tabulation.incomplete }
    val passed = rows.count { (it.tabulation.gpa ?: 0.0) > 0 }
    val stats = subjectStats(rows, columns)
    val distribution = gradeDistribution(rows)
    val shown = when (view) {
        "tabulation" -> rows
        "merit" -> {
            val ordered = meritOrder(rows)
            if (hideAbsent) ordered.filterNot { io.github.ocpabdurrahim.schooltrack.data.isAbsentFromExam(it.tabulation) }
            else ordered
        }
        else -> meritOrder(rows)
    }
    // The paper a tie is broken on: the first of the school's order, which is
    // Bangla 1st Paper here. Named on the merit list so the figure beside it
    // can be checked against the mark sheet.
    //
    // From the PAPERS, not from `columns`: those are the sheet's columns,
    // where Bangla 1st and 2nd have already been combined into one unit out
    // of 200. The tie is broken on the first paper's own mark, so the label
    // has to name the first paper and not the unit it ends up inside.
    val tiePaper = if (className.isBlank()) null
    else subjectsForClass(subjects, className).minByOrNull { subjectRank(it) }

    AdminScaffold(
        when (view) {
            "sheet" -> AppI18n.tr("Result sheet", lang)
            "merit" -> AppI18n.tr("Merit list", lang)
            else -> AppI18n.tr("Tabulation sheet", lang)
        },
        listOfNotNull(
            archiveSession?.let { AppI18n.tr("Session $it", lang) },
            exam?.let { AppI18n.trExamName("${it.examName} ${it.examYear}", lang) },
            classes.firstOrNull { it.classId == classId }?.let { AppI18n.trClassName(it.displayName, lang) },
        ).joinToString(" · ").ifBlank { AppI18n.bi("Pick an exam", "পরীক্ষা নির্বাচন করুন", lang) },
        onBack,
    ) {
        headerContent?.invoke()
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                if (archiveSession == null) {
                    // People look for "upload results" here, where the results are.
                    // The marks themselves are entered one subject at a time, and a
                    // file is read in on that screen.
                    TextButton(onClick = onEnterMarks, modifier = Modifier.align(Alignment.End)) {
                        Text(AppI18n.bi("Enter or upload marks", "নম্বর এন্ট্রি বা আপলোড করুন", lang))
                    }
                }
                Picker(
                    AppI18n.bi("Exam", "পরীক্ষা", lang),
                    exams.map { it.examId to AppI18n.trExamName("${it.examName} ${it.examYear}", lang) },
                    examId,
                ) {
                    examId = it
                }
                Picker(
                    AppI18n.bi("Section", "শাখা", lang),
                    classes.map { it.classId to AppI18n.trClassName(it.displayName, lang) },
                    classId,
                ) { classId = it }
                Picker(
                    AppI18n.bi("Sheet", "তালিকার ধরন", lang),
                    listOf(
                        "tabulation" to AppI18n.bi("Tabulation (marks and grades)", "ট্যাবুলেশন (নম্বর ও গ্রেড)", lang),
                        "sheet" to AppI18n.bi("Result sheet (merit order)", "ফলাফল শিট (মেধাক্রম)", lang),
                        "merit" to AppI18n.bi("Merit list (ranked, with the tie-breaks)", "মেধাতালিকা (বিস্তারিত মেধাক্রমসহ)", lang),
                    ),
                    view,
                ) { view = it }

                if (view == "merit") {
                    Row(
                        Modifier.fillMaxWidth().padding(top = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        androidx.compose.material3.Checkbox(
                            checked = hideAbsent,
                            onCheckedChange = { hideAbsent = it },
                        )
                        Text(
                            AppI18n.bi(
                                "Hide absent students (no marks in any subject)",
                                "অনুপস্থিত শিক্ষার্থীদের আড়াল করুন (কোনো বিষয়ে নম্বর নেই)",
                                lang,
                            ),
                        )
                    }
                }

                Row(
                    Modifier.fillMaxWidth().padding(top = 12.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (isAdmin && exam != null && archiveSession == null) {
                        Button(
                            enabled = !busy,
                            onClick = {
                                busy = true
                                scope.launch {
                                    try {
                                        repo.publishExam(exam.examId, !exam.published)
                                        exams = examsForActiveSession(
                                            repo.listExams(),
                                            settings?.sessionLabel,
                                            java.time.Year.now().value.toString(),
                                        )
                                    } catch (_: Exception) {
                                        problem = AppI18n.bi(
                                            "Only an administrator may publish a result.",
                                            "শুধুমাত্র অ্যাডমিন ফলাফল প্রকাশ করতে পারেন।",
                                            lang,
                                        )
                                    }
                                    busy = false
                                }
                            },
                        ) {
                            Text(
                                if (exam.published) AppI18n.bi("Unpublish", "অপ্রকাশিত করুন", lang)
                                else AppI18n.bi("Publish result", "ফলাফল প্রকাশ করুন", lang),
                            )
                        }
                    }
                    if (exam != null && rows.isNotEmpty()) {
                        val sectionLabel = rows.firstOrNull()?.student?.section.orEmpty()
                        PrintPdfButton(
                            label = AppI18n.bi("Print / Save PDF", "প্রিন্ট / পিডিএফ সংরক্ষণ", lang),
                            enabled = !busy,
                        ) {
                            val html = when (view) {
                                "sheet" -> io.github.ocpabdurrahim.schooltrack.data.resultSheetPrintHtml(
                                    settings, exam, className, sectionLabel, rows,
                                )
                                "merit" -> io.github.ocpabdurrahim.schooltrack.data.meritListPrintHtml(
                                    settings, exam, className, sectionLabel, shown,
                                )
                                else -> io.github.ocpabdurrahim.schooltrack.data.tabulationPrintHtml(
                                    settings, exam, className, sectionLabel, rows, columns,
                                )
                            }
                            val title = when (view) {
                                "sheet" -> AppI18n.bi("Result sheet - ${exam.examName}", "ফলাফল শিট - ${AppI18n.trExamName(exam.examName, lang)}", lang)
                                "merit" -> AppI18n.bi("Merit list - ${exam.examName}", "মেধাতালিকা - ${AppI18n.trExamName(exam.examName, lang)}", lang)
                                else -> AppI18n.bi("Tabulation sheet - ${exam.examName}", "ট্যাবুলেশন শিট - ${AppI18n.trExamName(exam.examName, lang)}", lang)
                            }
                            printHtml(title, html, view == "tabulation")
                        }
                    }
                }
                Problem(problem)
            }
        }

        Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
            Column(Modifier.padding(16.dp)) {
                Text(
                    if (busy) AppI18n.bi("Working…", "কাজ চলছে…", lang)
                    else if (view == "merit" && hideAbsent)
                        AppI18n.bi(
                            "${shown.size} of ${rows.size} student(s) shown  ·  $complete complete  ·  $passed passed",
                            "${AppI18n.fmtNum(rows.size, lang)} জনের মধ্যে ${AppI18n.fmtNum(shown.size, lang)} জন প্রদর্শিত  ·  ${AppI18n.fmtNum(complete, lang)} সম্পন্ন  ·  ${AppI18n.fmtNum(passed, lang)} উত্তীর্ণ",
                            lang,
                        )
                    else AppI18n.bi(
                        "${rows.size} student(s)  ·  $complete complete  ·  $passed passed",
                        "${AppI18n.fmtNum(rows.size, lang)} জন শিক্ষার্থী  ·  ${AppI18n.fmtNum(complete, lang)} সম্পন্ন  ·  ${AppI18n.fmtNum(passed, lang)} উত্তীর্ণ",
                        lang,
                    ),
                    style = MaterialTheme.typography.titleMedium,
                )

                shown.forEach { r ->
                    Row(
                        Modifier.fillMaxWidth().clickable { onOpenStudent(r.student.studentId) }
                            .padding(vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            if (view == "tabulation") AppI18n.fmtNum(r.student.rollNo, lang)
                            else (r.position?.let { AppI18n.fmtNum(it, lang) } ?: "—"),
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.width(32.dp),
                        )
                        Column(Modifier.weight(1f)) {
                            Text(
                                AppI18n.studentDisplayName(r.student.fullName, r.student.fullNameBn, lang),
                                style = MaterialTheme.typography.bodyMedium,
                            )

                            if (view == "tabulation") {
                                // Each student's OWN subjects, named short: a
                                // Science row and a Humanities row sit under
                                // the same headings, so the cell has to say
                                // which paper it holds. Nothing is skipped and
                                // nothing is a dot, because the row is built
                                // from what this student sits.
                                // In the school's order, which is what
                                // tabulation.subjects is already in -- see
                                // SubjectOrder.kt. There is no need to sort
                                // them into slots the way the printed sheet
                                // does: that is for lining fixed columns up
                                // across streams, and here every cell names
                                // its own paper.
                                val cells = r.tabulation.subjects
                                Row(Modifier.horizontalScroll(rememberScrollState())) {
                                    cells.forEach { s ->
                                        // Two tiers, as on the printed sheet
                                        // (CellParts.kt, twinned with the web):
                                        // the parts small above, the total and
                                        // the letter below. The parts are what
                                        // explain an F on a high total, since a
                                        // part below ITS own pass mark fails the
                                        // whole subject.
                                        val t = cellText(s)
                                        Column(
                                            Modifier.padding(end = 12.dp),
                                            horizontalAlignment = Alignment.CenterHorizontally,
                                        ) {
                                            Row {
                                                if (t.parts.isEmpty()) {
                                                    // A blank line keeps the
                                                    // totals on one line across
                                                    // the row, so the chips read
                                                    // as a row and not a stagger.
                                                    Text(
                                                        " ",
                                                        style = MaterialTheme.typography.labelSmall,
                                                    )
                                                }
                                                t.parts.forEachIndexed { i, p ->
                                                    // A LINE divides one paper
                                                    // from the next; a space
                                                    // divides the parts of one
                                                    // paper. Without it English's
                                                    // two numbers -- its 1st and
                                                    // 2nd paper -- look exactly
                                                    // like the CQ and MCQ beside
                                                    // them in every other subject.
                                                    if (p.opensPaper) {
                                                        Box(
                                                            Modifier
                                                                .padding(horizontal = 3.dp)
                                                                .width(1.dp)
                                                                .height(9.dp)
                                                                .background(
                                                                    MaterialTheme.colorScheme
                                                                        .outlineVariant,
                                                                ),
                                                        )
                                                    }
                                                    Text(
                                                        AppI18n.fmtNum(p.text, lang),
                                                        style = MaterialTheme.typography.labelSmall,
                                                        fontWeight = if (p.failed)
                                                            FontWeight.Bold else null,
                                                        color = if (p.failed)
                                                            MaterialTheme.colorScheme.error
                                                        else MaterialTheme.colorScheme.onSurfaceVariant,
                                                        modifier = Modifier.padding(
                                                            start = when {
                                                                i == 0 || p.opensPaper -> 0.dp
                                                                else -> 3.dp
                                                            },
                                                        ),
                                                    )
                                                }
                                            }
                                            val subjTitle = if (lang == io.github.ocpabdurrahim.schooltrack.data.AppLang.BN) {
                                                AppI18n.subjectDisplayName(s.mark.subjectName, null, lang)
                                            } else {
                                                shortName(s.mark.subjectName)
                                            }
                                            Text(
                                                subjTitle + " " + AppI18n.fmtNum(t.main, lang) +
                                                    (if (t.letter.isEmpty()) "" else " " + t.letter),
                                                style = MaterialTheme.typography.bodySmall,
                                                color = if (s.grade.letter == "F")
                                                    MaterialTheme.colorScheme.error
                                                else MaterialTheme.colorScheme.onSurfaceVariant,
                                            )
                                        }
                                    }
                                }
                                Text(
                                    AppI18n.tr("Total", lang) + " " +
                                        (totalMarks(r.tabulation)?.let { AppI18n.fmtNum(it.toInt(), lang) } ?: "—"),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            } else if (view == "merit") {
                                Text(
                                    AppI18n.tr("Roll", lang) + " " + AppI18n.fmtNum(r.student.rollNo, lang) +
                                        "  ·  " + AppI18n.tr("Total", lang) + " " +
                                        (r.merit.total?.let { AppI18n.fmtNum(fmtMark(it), lang) } ?: "—") +
                                        (if (r.merit.failed > 0)
                                            "  ·  " + AppI18n.fmtNum(r.merit.failed, lang) + " " + AppI18n.tr("Failed", lang) else "") +
                                        (r.merit.firstPaper?.let {
                                            "  ·  " + (tiePaper?.let { p ->
                                                if (lang == io.github.ocpabdurrahim.schooltrack.data.AppLang.BN) {
                                                    AppI18n.subjectDisplayName(p.subjectName, p.subjectNameBn, lang)
                                                } else {
                                                    shortName(p.subjectName)
                                                }
                                            } ?: AppI18n.bi("1st paper", "১ম পত্র", lang)) + " " + AppI18n.fmtNum(fmtMark(it), lang)
                                        } ?: "") +
                                        (if (r.tabulation.incomplete)
                                            "  ·  " + AppI18n.bi("marks not all in", "সব নম্বর এন্ট্রি হয়নি", lang) else ""),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = if (r.merit.failed > 0)
                                        MaterialTheme.colorScheme.error
                                    else MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            } else {
                                Text(
                                    AppI18n.tr("Roll", lang) + " " + AppI18n.fmtNum(r.student.rollNo, lang) + "  ·  " + AppI18n.tr("Total", lang) + " " +
                                        (totalMarks(r.tabulation)?.let { AppI18n.fmtNum(it.toInt(), lang) } ?: "—") +
                                        "  ·  " + when {
                                            r.tabulation.incomplete -> AppI18n.bi("marks not all in", "সব নম্বর এন্ট্রি হয়নি", lang)
                                            r.tabulation.letter == "F" ->
                                                AppI18n.tr("Failed", lang) + if (r.tabulation.failed.isNotEmpty())
                                                    " — " + r.tabulation.failed.joinToString(", ") {
                                                        AppI18n.subjectDisplayName(it, null, lang)
                                                    }
                                                else ""
                                            else -> AppI18n.tr("Passed", lang)
                                        },
                                    style = MaterialTheme.typography.bodySmall,
                                    color = if (r.tabulation.letter == "F")
                                        MaterialTheme.colorScheme.error
                                    else MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        }
                        Column(horizontalAlignment = Alignment.End) {
                            Text(
                                gpaText(r.tabulation.gpa),
                                fontWeight = FontWeight.Bold,
                                color = if (r.tabulation.letter == "F")
                                    MaterialTheme.colorScheme.error
                                else MaterialTheme.colorScheme.onSurface,
                            )
                            Text(
                                r.tabulation.letter +
                                    (if (view == "tabulation")
                                        (r.position?.let { "  ·  ${AppI18n.bi("merit", "মেধাক্রম", lang)} ${AppI18n.fmtNum(it, lang)}" } ?: "") else ""),
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                    HorizontalDivider()
                }

                if (!busy && rows.isEmpty()) Text(AppI18n.bi("No students in this section.", "এই শাখায় কোনো শিক্ষার্থী নেই।", lang))
            }
        }

        if (view == "tabulation" && stats.isNotEmpty()) {
            Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
                Column(Modifier.padding(16.dp)) {
                    Text(AppI18n.bi("By subject", "বিষয়ভিত্তিক পরিসংখ্যান", lang), style = MaterialTheme.typography.titleMedium)
                    stats.forEach { s ->
                        Row(
                            Modifier.fillMaxWidth().padding(vertical = 6.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Column(Modifier.weight(1f)) {
                                Text(AppI18n.subjectDisplayName(s.subjectName, null, lang), style = MaterialTheme.typography.bodyMedium)
                                Text(
                                    "${AppI18n.bi("highest", "সর্বোচ্চ", lang)} " + (s.highest?.toInt()?.let { AppI18n.fmtNum(it, lang) } ?: "—") +
                                        "  ·  ${AppI18n.bi("lowest", "সর্বনিম্ন", lang)} " + (s.lowest?.toInt()?.let { AppI18n.fmtNum(it, lang) } ?: "—") +
                                        "  ·  ${AppI18n.bi("average", "গড়", lang)} " + (s.average?.let { AppI18n.fmtNum(it, lang) } ?: "—"),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                            Text(
                                AppI18n.bi(
                                    "${s.failed} failed",
                                    "${AppI18n.fmtNum(s.failed, lang)} অকৃতকার্য",
                                    lang,
                                ),
                                style = MaterialTheme.typography.bodySmall,
                                color = if (s.failed > 0) MaterialTheme.colorScheme.error
                                else MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        HorizontalDivider()
                    }
                    Text(
                        AppI18n.bi(
                            "Statistics ignore a mark that has not been entered, and count an " +
                                "absence as a fail. The optional subject adds to the total, and " +
                                "to the GPA only above 2.00.",
                            "এন্ট্রি না করা নম্বর পরিসংখ্যানে ধরা হয় না, এবং অনুপস্থিতি অকৃতকার্য হিসেবে গণ্য হয়। ঐচ্ছিক বিষয়ের নম্বর মোটে যোগ হয় এবং ২.০০-এর ওপরের পয়েন্ট জিপিএ-তে যোগ হয়।",
                            lang,
                        ),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 8.dp),
                    )
                }
            }
        }

        if (view == "sheet" && rows.isNotEmpty()) {
            Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
                Column(Modifier.padding(16.dp)) {
                    Text(AppI18n.tr("Summary", lang), style = MaterialTheme.typography.titleMedium)
                    Row(
                        Modifier.fillMaxWidth().padding(top = 6.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(AppI18n.bi("Appeared", "অংশগ্রহণকারী", lang), color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text(AppI18n.fmtNum(rows.size, lang))
                    }
                    Row(
                        Modifier.fillMaxWidth().padding(top = 4.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(AppI18n.bi("Passed", "উত্তীর্ণ", lang), color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text(
                            AppI18n.fmtNum(passed, lang) +
                                if (complete > 0) "  (${AppI18n.fmtNum(passed * 100 / complete, lang)}%)" else "",
                        )
                    }
                    distribution.forEach { (letter, count) ->
                        Row(
                            Modifier.fillMaxWidth().padding(top = 4.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(letter, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Text(AppI18n.fmtNum(count, lang))
                        }
                    }
                    PrintPdfButton(
                        label = AppI18n.bi("Print / Save PDF", "প্রিন্ট / পিডিএফ সংরক্ষণ", lang),
                        enabled = !busy && exam != null && rows.isNotEmpty(),
                        modifier = Modifier.padding(top = 10.dp),
                    ) {
                        val e = exam ?: return@PrintPdfButton
                        val sec = rows.firstOrNull()?.student?.section.orEmpty()
                        printHtml(
                            AppI18n.bi(
                                "Result sheet - ${e.examName}",
                                "ফলাফল শিট - ${AppI18n.trExamName(e.examName, lang)}",
                                lang,
                            ),
                            io.github.ocpabdurrahim.schooltrack.data.resultSheetPrintHtml(
                                settings, e, className, sec, rows,
                            ),
                            false,
                        )
                    }
                }
            }
        }
    }
}

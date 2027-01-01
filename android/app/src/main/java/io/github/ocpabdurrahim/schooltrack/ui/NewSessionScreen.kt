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
import io.github.ocpabdurrahim.schooltrack.data.AdminRepository
import io.github.ocpabdurrahim.schooltrack.data.AppI18n
import io.github.ocpabdurrahim.schooltrack.data.AppLang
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

private fun trPromotionProblem(raw: String, lang: AppLang): String {
    if (lang == AppLang.EN || raw.isBlank()) return raw
    val m = Regex("already has (\\d+) student").find(raw)
    if (m != null) {
        val n = AppI18n.fmtNum(m.groupValues[1], lang)
        return "পরবর্তী শ্রেণিতে আগে থেকেই $n জন শিক্ষার্থী রয়েছে, তাই নতুন রোল নম্বরের সাথে সংঘর্ষ হবে। আগে তাদের উত্তীর্ণ বা আর্কাইভ করুন।"
    }
    return when {
        "No class was chosen" in raw -> "উত্তীর্ণ করার জন্য কোনো শ্রেণি নির্বাচন করা হয়নি।"
        "no students on the roll" in raw -> "এই শ্রেণিতে কোনো শিক্ষার্থী নেই।"
        else -> raw
    }
}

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
    val lang by AppI18n.lang.collectAsState()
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
            problem = AppI18n.bi("Could not load the school data.", "বিদ্যালয়ের তথ্য লোড করা যায়নি।", lang)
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
            problem = AppI18n.bi(
                "Could not read exam marks for promotion preview.",
                "উত্তীর্ণ প্রাক্‌দর্শনের জন্য পরীক্ষার নম্বর পড়া যায়নি।",
                lang,
            )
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

    val srcYrFmt = AppI18n.fmtNum(sourceYear, lang)
    val tgtYrFmt = AppI18n.fmtNum(targetYear, lang)
    val tgtLabelFmt = AppI18n.fmtNum(targetSession.trim().ifBlank { "—" }, lang)

    AdminScaffold(
        title = AppI18n.bi("Start a new session", "নতুন শিক্ষাবর্ষ শুরু করুন", lang),
        subtitle = AppI18n.bi(
            "Keep past session data and roll classes forward cleanly",
            "আগের শিক্ষাবর্ষের তথ্য অক্ষুণ্ণ রেখে শ্রেণিসমূহ নতুন বর্ষে নিয়ে যান",
            lang,
        ),
        onBack = onBack,
    ) {
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Text(
                    AppI18n.bi(
                        "Moves the whole school into a new academic year while keeping all past " +
                            "session data untouched. Previous receipts, dues, attendance, marks, " +
                            "and tabulation sheets stay intact under their own year and exam.",
                        "পূর্ববর্তী শিক্ষাবর্ষের সকল তথ্য অক্ষুণ্ণ রেখে পুরো বিদ্যালয়কে নতুন শিক্ষাবর্ষে " +
                            "স্থানান্তর করে। আগের রসিদ, বকেয়া, উপস্থিতি, নম্বর ও ট্যাবুলেশন শিট নিজ নিজ বর্ষ ও পরীক্ষায় সংরক্ষিত থাকবে।",
                        lang,
                    ),
                    style = MaterialTheme.typography.bodySmall,
                    color = Muted,
                )

                if (busy) {
                    Text(
                        AppI18n.bi("Loading school setup…", "বিদ্যালয়ের সেটআপ লোড হচ্ছে…", lang),
                        modifier = Modifier.padding(top = 12.dp),
                    )
                } else {
                    Field(AppI18n.bi("Copy rates from session", "কোন শিক্ষাবর্ষ থেকে ফি হার কপি হবে", lang), sourceSession) {
                        sourceSession = it
                    }
                    Field(AppI18n.bi("New session", "নতুন শিক্ষাবর্ষ", lang), targetSession) {
                        targetSession = it
                    }

                    val examChoices = listOf(
                        "" to AppI18n.bi(
                            "Keep current roll numbers (no exam merit)",
                            "বর্তমান রোল নম্বর বহাল রাখুন (পরীক্ষার মেধাক্রম ছাড়া)",
                            lang,
                        ),
                    ) + exams.map {
                        it.examId to buildString {
                            append(AppI18n.trExamName(it.examName, lang))
                            append(" ")
                            append(AppI18n.fmtNum(it.examYear, lang))
                            if (it.isFinal) append(" · " + AppI18n.bi("Final", "বার্ষিক", lang))
                            if (!it.published) append(" (" + AppI18n.bi("unpublished", "অপ্রকাশিত", lang) + ")")
                        }
                    }
                    Picker(
                        AppI18n.bi("Exam deciding new roll numbers", "নতুন রোল নির্ধারণকারী পরীক্ষা", lang),
                        examChoices,
                        promoExamId,
                    ) {
                        promoExamId = it
                    }

                    CheckLine(
                        checked = doUpdateSetup,
                        onCheckedChange = { doUpdateSetup = it },
                        label = AppI18n.bi(
                            "Update School setup session to \"${targetSession.trim().ifBlank { "—" }}\"",
                            "বিদ্যালয় সেটআপে শিক্ষাবর্ষ \"$tgtLabelFmt\"-এ হালনাগাদ করুন",
                            lang,
                        ),
                    )
                    CheckLine(
                        checked = doCopyRates,
                        onCheckedChange = { doCopyRates = it },
                        label = AppI18n.bi(
                            "Copy ${plannedRates.size} fee rate(s) from $sourceYear to $targetYear (existing $targetYear rates kept)",
                            "$srcYrFmt থেকে $tgtYrFmt বর্ষে ${AppI18n.fmtNum(plannedRates.size, lang)}টি ফি হার কপি করুন (বিদ্যমান $tgtYrFmt হার অপরিবর্তিত থাকবে)",
                            lang,
                        ),
                    )
                    CheckLine(
                        checked = doCreateExams,
                        onCheckedChange = { doCreateExams = it },
                        label = if (plannedExams.isNotEmpty()) {
                            AppI18n.bi(
                                "Create exams: " + plannedExams.joinToString(" & ") { it.examName },
                                "পরীক্ষা তৈরি করুন: " + plannedExams.joinToString(" ও ") { AppI18n.trExamName(it.examName, lang) },
                                lang,
                            )
                        } else {
                            AppI18n.bi(
                                "Default exams for $targetYear already exist",
                                "$tgtYrFmt বর্ষের নির্ধারিত পরীক্ষাসমূহ আগে থেকেই আছে",
                                lang,
                            )
                        },
                    )
                    CheckLine(
                        checked = doPromote,
                        onCheckedChange = { doPromote = it },
                        label = AppI18n.bi(
                            "Move active classes up top-down: $totalUp up" +
                                (if (totalAppended > 0) ", $totalAppended appended" else "") +
                                ", $totalArchived archived, $totalStays staying",
                            "উপর থেকে নিচে সক্রিয় শ্রেণি উত্তীর্ণ করুন: ${AppI18n.fmtNum(totalUp, lang)} জন উত্তীর্ণ" +
                                (if (totalAppended > 0) ", ${AppI18n.fmtNum(totalAppended, lang)} জন সংযুক্ত" else "") +
                                ", ${AppI18n.fmtNum(totalArchived, lang)} জন আর্কাইভ, ${AppI18n.fmtNum(totalStays, lang)} জন একই শ্রেণিতে",
                            lang,
                        ),
                    )

                    if (doPromote) {
                        CheckLine(
                            checked = appendRemaining,
                            onCheckedChange = { appendRemaining = it },
                            label = AppI18n.bi(
                                "Append remaining students in each class after newly promoted students (merit 1..K, remaining K+1+)",
                                "প্রতি শ্রেণিতে নতুন উত্তীর্ণদের পরে পূর্বের থাকা শিক্ষার্থীদের রোল ক্রমে যুক্ত করুন (মেধাক্রম ১..K, অবশিষ্ট K+১+)",
                                lang,
                            ),
                        )
                    }

                    if (doPromote && promoExamId.isNotBlank()) {
                        CheckLine(
                            checked = takeNonPassing,
                            onCheckedChange = {
                                takeNonPassing = it
                                if (it) archivePending = false
                            },
                            label = AppI18n.bi(
                                "Take non-passing / incomplete students up too",
                                "অকৃতকার্য / অসম্পূর্ণ ফলাফলের শিক্ষার্থীদেরও পরবর্তী শ্রেণিতে উত্তীর্ণ করুন",
                                lang,
                            ),
                        )
                        if (!takeNonPassing) {
                            CheckLine(
                                checked = archivePending,
                                onCheckedChange = { archivePending = it },
                                label = AppI18n.bi(
                                    "Set non-moving / undecided students to Pending (archived off active registers & fees; unblocks classes below)",
                                    "অ-উত্তীর্ণ / অনিশ্চিত শিক্ষার্থীদের Pending হিসেবে আর্কাইভ করুন (সক্রিয় হাজিরা ও ফি তালিকা থেকে বাদ যাবে; নিচের শ্রেণি চালু হবে)",
                                    lang,
                                ),
                            )
                        }
                    }
                }

                Problem(problem)

                if (log.isNotEmpty()) {
                    Card(Modifier.fillMaxWidth().padding(top = 10.dp)) {
                        Column(Modifier.padding(12.dp)) {
                            Text(
                                AppI18n.bi("Completed", "সম্পন্ন হয়েছে", lang),
                                fontWeight = FontWeight.SemiBold,
                            )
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
                                problem = AppI18n.bi(
                                    "Enter a valid target session year first (e.g. 2027).",
                                    "প্রথমে একটি সঠিক নতুন শিক্ষাবর্ষ লিখুন (যেমন ২০২৭)।",
                                    lang,
                                )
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
                                        done += AppI18n.bi(
                                            "Updated School setup session to \"${targetSession.trim()}\".",
                                            "বিদ্যালয় সেটআপে শিক্ষাবর্ষ \"$tgtLabelFmt\"-এ হালনাগাদ করা হয়েছে।",
                                            lang,
                                        )
                                    }
                                    if (doCopyRates) {
                                        for (r in plannedRates) {
                                            feesRepo.saveStructure(
                                                r.feeHeadId, r.className, r.sessionYear, r.amount,
                                            )
                                        }
                                        done += AppI18n.bi(
                                            "Copied ${plannedRates.size} fee rate row(s) to $targetYear.",
                                            "$tgtYrFmt বর্ষে ${AppI18n.fmtNum(plannedRates.size, lang)}টি ফি হার কপি করা হয়েছে।",
                                            lang,
                                        )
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
                                            AppI18n.bi(
                                                "Created exams: " + plannedExams.joinToString(", ") { it.examName },
                                                "তৈরিকৃত পরীক্ষা: " + plannedExams.joinToString(", ") { AppI18n.trExamName(it.examName, lang) },
                                                lang,
                                            )
                                        } else {
                                            AppI18n.bi(
                                                "Default exams for $targetYear already existed.",
                                                "$tgtYrFmt বর্ষের নির্ধারিত পরীক্ষাসমূহ আগে থেকেই ছিল।",
                                                lang,
                                            )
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
                                        done += AppI18n.bi(
                                            "Moved up $promoted student(s) and archived $archived graduating student(s).",
                                            "${AppI18n.fmtNum(promoted, lang)} জন শিক্ষার্থী পরবর্তী শ্রেণিতে উত্তীর্ণ এবং ${AppI18n.fmtNum(archived, lang)} জন বিদায়ী শিক্ষার্থী আর্কাইভ হয়েছে।",
                                            lang,
                                        )
                                    }
                                    log = done
                                    loadSchool(true)
                                } catch (_: Exception) {
                                    problem = AppI18n.bi(
                                        "Part of the rollover could not be saved.",
                                        "নতুন শিক্ষাবর্ষ শুরুর কিছু অংশ সংরক্ষণ করা যায়নি।",
                                        lang,
                                    )
                                    if (done.isNotEmpty()) log = done
                                }
                                working = false
                            }
                        },
                    ) {
                        Text(
                            if (working) AppI18n.bi("Starting…", "শুরু হচ্ছে…", lang)
                            else AppI18n.bi("Start new session & move up", "নতুন বর্ষ শুরু ও উত্তীর্ণ করুন", lang),
                        )
                    }

                    OutlinedButton(onClick = onOpenPromote) {
                        Text(AppI18n.bi("Move one class", "একটি শ্রেণি উত্তীর্ণ করুন", lang))
                    }
                }
            }
        }

        if (doPromote && !busy) {
            Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
                Column(Modifier.padding(16.dp)) {
                    Text(
                        if (loadingMarks) {
                            AppI18n.bi("Promotion preview · reading marks…", "উত্তীর্ণ প্রাক্‌দর্শন · নম্বর পড়া হচ্ছে…", lang)
                        } else {
                            AppI18n.bi("Promotion preview (top-down)", "উত্তীর্ণ প্রাক্‌দর্শন (উপর থেকে নিচে)", lang)
                        },
                        style = MaterialTheme.typography.titleMedium,
                    )
                    if (blocked.isNotEmpty()) {
                        Problem(
                            AppI18n.bi(
                                "${blocked.size} class(es) are blocked because someone stays down in the destination " +
                                    "class. Tick \"Take non-passing / incomplete students up too\" or move classes manually.",
                                "গন্তব্য শ্রেণিতে শিক্ষার্থী থেকে যাওয়ায় ${AppI18n.fmtNum(blocked.size, lang)}টি শ্রেণি আটকে আছে। " +
                                    "\"অকৃতকার্য / অসম্পূর্ণ ফলাফলের শিক্ষার্থীদেরও পরবর্তী শ্রেণিতে উত্তীর্ণ করুন\" টিক দিন অথবা আলাদাভাবে শ্রেণি উত্তীর্ণ করুন।",
                                lang,
                            ),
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
                                Text(
                                    trClassDisplay(p.cls.className, p.cls.section, p.cls.displayName, lang),
                                    fontWeight = FontWeight.Medium,
                                )
                                Text(
                                    p.above?.let {
                                        "→ " + trClassDisplay(it.className, it.section, "${it.className} - ${it.section}", lang)
                                    } ?: AppI18n.bi("→ Archive (leaving)", "→ আর্কাইভ (বিদায়ী)", lang),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = Muted,
                                )
                            }
                            Text(
                                AppI18n.bi(
                                    "${p.upCount} up · ${p.appendedCount} app · ${p.archivedCount} arch · ${p.staysCount} stay",
                                    "${AppI18n.fmtNum(p.upCount, lang)} উত্তীর্ণ · ${AppI18n.fmtNum(p.appendedCount, lang)} যুক্ত · ${AppI18n.fmtNum(p.archivedCount, lang)} আর্কাইভ · ${AppI18n.fmtNum(p.staysCount, lang)} থাকছে",
                                    lang,
                                ),
                                style = MaterialTheme.typography.bodySmall,
                            )
                        }
                        if (p.problem.isNotBlank()) {
                            Text(
                                trPromotionProblem(p.problem, lang),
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

package io.github.ocpabdurrahim.schooltrack.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import io.github.ocpabdurrahim.schooltrack.data.Access
import io.github.ocpabdurrahim.schooltrack.data.AdminRepository
import io.github.ocpabdurrahim.schooltrack.data.AppI18n
import io.github.ocpabdurrahim.schooltrack.data.AppLang
import io.github.ocpabdurrahim.schooltrack.data.AttendanceRepository
import io.github.ocpabdurrahim.schooltrack.data.BuilderRowState
import io.github.ocpabdurrahim.schooltrack.data.Collectable
import io.github.ocpabdurrahim.schooltrack.data.CustomFeeItem
import io.github.ocpabdurrahim.schooltrack.data.FeeHead
import io.github.ocpabdurrahim.schooltrack.data.FeeHeadGroup
import io.github.ocpabdurrahim.schooltrack.data.FeesRepository
import io.github.ocpabdurrahim.schooltrack.data.Frequency
import io.github.ocpabdurrahim.schooltrack.data.PaymentLine
import io.github.ocpabdurrahim.schooltrack.data.PeopleRepository
import io.github.ocpabdurrahim.schooltrack.data.SchoolClass
import io.github.ocpabdurrahim.schooltrack.data.SchoolSettings
import io.github.ocpabdurrahim.schooltrack.data.StudentDetail
import io.github.ocpabdurrahim.schooltrack.data.annualSummaryFor
import io.github.ocpabdurrahim.schooltrack.data.buildCustomLine
import io.github.ocpabdurrahim.schooltrack.data.calcRowTotals
import io.github.ocpabdurrahim.schooltrack.data.cleanMark
import io.github.ocpabdurrahim.schooltrack.data.effectivePrivilege
import io.github.ocpabdurrahim.schooltrack.data.expandGroupToLines
import io.github.ocpabdurrahim.schooltrack.data.explainPrivilege
import io.github.ocpabdurrahim.schooltrack.data.feeClassesFor
import io.github.ocpabdurrahim.schooltrack.data.groupCollectables
import io.github.ocpabdurrahim.schooltrack.data.initialBuilderRows
import io.github.ocpabdurrahim.schooltrack.data.isClassTeacherRole
import io.github.ocpabdurrahim.schooltrack.data.isFeeEligibleStudent
import io.github.ocpabdurrahim.schooltrack.data.matches
import io.github.ocpabdurrahim.schooltrack.data.money
import io.github.ocpabdurrahim.schooltrack.data.normalStudentStatus
import io.github.ocpabdurrahim.schooltrack.data.normalizeSessionYear
import io.github.ocpabdurrahim.schooltrack.data.qtyPresetsFor
import io.github.ocpabdurrahim.schooltrack.data.searchNeedle
import io.github.ocpabdurrahim.schooltrack.data.sessionPickYears
import io.github.ocpabdurrahim.schooltrack.data.studentMatchesSession
import kotlinx.coroutines.launch
import java.util.Locale
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min
import kotlin.math.round

private fun round2(n: Double): Double = round(n * 100.0) / 100.0

private fun fmtPlain(n: Double): String =
    if (n == n.toLong().toDouble()) n.toLong().toString() else String.format(Locale.US, "%.2f", n)

private fun trClassLabelCollect(label: String, lang: AppLang): String {
    if (lang == AppLang.EN) return label
    val parts = label.split(" - ", limit = 2)
    return if (parts.size == 2) "${AppI18n.trClassName(parts[0], lang)} - ${parts[1]}" else AppI18n.trClassName(label, lang)
}

private fun trPrivilegeExplainCollect(privilege: String, lang: AppLang): String {
    val raw = explainPrivilege(privilege)
    if (lang == AppLang.EN) return raw
    return when (raw) {
        "no waiver — the full rate" -> "কোনো মওকুফ নেই — পূর্ণ হার"
        "no tuition fee" -> "বেতন সম্পূর্ণ মওকুফ"
        "50% off tuition" -> "বেতন ৫০% মওকুফ"
        else -> raw
    }
}

private fun trFreqBadge(freq: Frequency, lang: AppLang): String = when (freq) {
    Frequency.MONTHLY -> AppI18n.bi("Monthly", "মাসিক", lang)
    Frequency.EXAM -> AppI18n.bi("Per Exam", "প্রতি পরীক্ষা", lang)
    Frequency.PER_ABSENCE -> AppI18n.bi("Per Absence", "প্রতি অনুপস্থিতি", lang)
    Frequency.ONE_TIME -> AppI18n.bi("Annual", "বার্ষিক", lang)
}

private fun trQtyUnit(freq: Frequency, lang: AppLang): String = when (freq) {
    Frequency.MONTHLY -> AppI18n.bi("Months", "মাস", lang)
    Frequency.EXAM -> AppI18n.bi("Terms", "পর্ব", lang)
    Frequency.PER_ABSENCE -> AppI18n.bi("Days", "দিন", lang)
    Frequency.ONE_TIME -> AppI18n.bi("Times / Year", "বার / বছর", lang)
}

private val PERIOD_PREFIX_BN = mapOf(
    "JAN" to "জানু", "FEB" to "ফেব্রু", "MAR" to "মার্চ", "APR" to "এপ্রিল",
    "MAY" to "মে", "JUN" to "জুন", "JUL" to "জুলাই", "AUG" to "আগস্ট",
    "SEP" to "সেপ্টে", "OCT" to "অক্টো", "NOV" to "নভে", "DEC" to "ডিসে",
    "SESSION" to "সেশন", "EXTRA" to "অতিরিক্ত", "ABSENCE" to "অনুপস্থিতি", "ABS" to "অনু.",
)

private fun trPeriodCollect(period: String, lang: AppLang): String {
    if (lang == AppLang.EN) return period
    val dashIdx = period.indexOf('-')
    if (dashIdx > 0) {
        val prefix = period.substring(0, dashIdx).uppercase()
        val rest = period.substring(dashIdx + 1)
        val bnPrefix = PERIOD_PREFIX_BN[prefix]
        if (bnPrefix != null) return "$bnPrefix-${AppI18n.toBanglaDigits(rest)}"
    }
    return AppI18n.toBanglaDigits(period)
}

private fun trPresetLabel(label: String, lang: AppLang): String {
    if (lang == AppLang.EN) return label
    return when {
        label == "0.5x (Half)" -> "০.৫x (অর্ধেক)"
        label == "1x (Full)" -> "১x (পূর্ণ)"
        label == "1 day" -> "১ দিন"
        label.startsWith("Remaining (") -> {
            val inner = label.removePrefix("Remaining (").removeSuffix(")")
                .replace(" mos", " মাস").replace(" mo", " মাস")
            "বাকি (${AppI18n.toBanglaDigits(inner)})"
        }
        label.startsWith("All (") -> {
            val inner = label.removePrefix("All (").removeSuffix(")")
                .replace(" days", " দিন").replace(" day", " দিন")
            "সব (${AppI18n.toBanglaDigits(inner)})"
        }
        label.endsWith(" mos") || label.endsWith(" mo") -> {
            val n = label.substringBefore(" ")
            "${AppI18n.toBanglaDigits(n)} মাস"
        }
        label.endsWith(" Terms") || label.endsWith(" Term") -> {
            val n = label.substringBefore(" ")
            "${AppI18n.toBanglaDigits(n)} পর্ব"
        }
        else -> AppI18n.toBanglaDigits(label)
    }
}

private fun trSelectedPeriodSummary(group: FeeHeadGroup, qty: Double, lang: AppLang): String {
    if (group.isFullyPaid) {
        return group.periods.joinToString(", ") { trPeriodCollect(it.periodLabel, lang) }
    }
    if (qty <= 0.0) {
        return AppI18n.bi(
            "${group.unpaid.size} unpaid period(s) available",
            "${AppI18n.fmtNum(group.unpaid.size, lang)}টি অপরিশোধিত মেয়াদ বাকি",
            lang,
        )
    }
    val count = min(group.unpaid.size, max(1, ceil(qty).toInt()))
    val slice = group.unpaid.take(count).map { trPeriodCollect(it.periodLabel, lang) }
    if (slice.size <= 3) return slice.joinToString(", ")
    return "${slice.first()} .. ${slice.last()} (${AppI18n.fmtNum(slice.size, lang)})"
}

/**
 * Collect Student Fee & Issue Receipt / Challan.
 *
 * Parity twin of web/src/pages/Collect.tsx: cascading filters, annual
 * summary with "Fill Remaining Year Fees", grouped multi-item builder with qty
 * presets and custom fee items, and Immediate Paid Receipt vs Unpaid 3-Part
 * Challan mode.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun CollectScreen(
    email: String,
    onCollected: (String) -> Unit,
    onBack: () -> Unit,
    access: Access? = null,
    onOpenReceipts: (() -> Unit)? = null,
    onOpenDues: (() -> Unit)? = null,
    onOpenStudentFees: ((String) -> Unit)? = null,
    fees: FeesRepository = remember { FeesRepository() },
    people: PeopleRepository = remember { PeopleRepository() },
    attendance: AttendanceRepository = remember { AttendanceRepository() },
    admin: AdminRepository = remember { AdminRepository() },
) {
    val scope = rememberCoroutineScope()
    val lang by AppI18n.lang.collectAsState()
    val isClassTeacherOnly = access?.isClassTeacherRole == true

    var classes by remember { mutableStateOf<List<SchoolClass>>(emptyList()) }
    var students by remember { mutableStateOf<List<StudentDetail>>(emptyList()) }
    var heads by remember { mutableStateOf<List<FeeHead>>(emptyList()) }

    // Session & cascading filters
    var year by remember { mutableStateOf(fees.currentYear()) }
    var sessionLabel by remember { mutableStateOf<String?>(null) }
    var schoolSettings by remember { mutableStateOf<SchoolSettings?>(null) }
    val years = remember(sessionLabel) { sessionPickYears(fees.currentYear(), sessionLabel) }

    var className by remember { mutableStateOf("") }
    var classId by remember { mutableStateOf("") }
    var groupFilter by remember { mutableStateOf("") }
    var rollFilter by remember { mutableStateOf("") }
    var search by remember { mutableStateOf("") }
    var student by remember { mutableStateOf<StudentDetail?>(null) }

    // Builder state
    var collectables by remember { mutableStateOf<List<Collectable>>(emptyList()) }
    var rows by remember { mutableStateOf<Map<String, BuilderRowState>>(emptyMap()) }
    var customItems by remember { mutableStateOf<List<CustomFeeItem>>(emptyList()) }
    var hidePaid by remember { mutableStateOf(true) }
    var includePrevDues by remember { mutableStateOf(true) }

    // Payment mode & receipt fields
    var immediatePayment by remember { mutableStateOf(true) }
    var method by remember { mutableStateOf("Cash") }
    var date by remember { mutableStateOf(fees.todayDate()) }
    var remarks by remember { mutableStateOf("") }

    var loadingRoster by remember { mutableStateOf(true) }
    var busy by remember { mutableStateOf(false) }
    var submitting by remember { mutableStateOf(false) }
    var problem by remember { mutableStateOf("") }

    LaunchedEffect(access) {
        loadingRoster = true
        try {
            val loadedClasses = attendance.listClasses()
            val allStudents = try { people.findStudents(null, "") } catch (_: Exception) { emptyList() }
            val loadedHeads = try { fees.listFeeHeads().filter { it.active } } catch (_: Exception) { emptyList() }
            val settings = try { admin.getSettings() } catch (_: Exception) { null }

            val scopedClasses = if (access != null) {
                access.feeClassesFor(loadedClasses) { it.classTeacher }
            } else {
                loadedClasses
            }
            val allowedIds = scopedClasses.map { it.classId }.toSet()
            val activeYear = normalizeSessionYear(settings?.sessionLabel, "")

            classes = scopedClasses
            students = if (isClassTeacherOnly) {
                allStudents.filter {
                    it.classId in allowedIds && studentMatchesSession(it.session, activeYear)
                }
            } else {
                allStudents
            }
            heads = loadedHeads
            schoolSettings = settings
            sessionLabel = settings?.sessionLabel
            if (activeYear.isNotEmpty()) year = activeYear

            if (isClassTeacherOnly && scopedClasses.isNotEmpty()) {
                className = scopedClasses[0].className
                if (scopedClasses.size == 1) classId = scopedClasses[0].classId
            } else if (isClassTeacherOnly && scopedClasses.isEmpty()) {
                problem = AppI18n.bi(
                    "No class is assigned to you yet. Ask an administrator to assign your class.",
                    "আপনার জন্য এখনো কোনো শ্রেণি নির্ধারিত হয়নি। অ্যাডমিনকে শ্রেণি নির্ধারণ করতে বলুন।",
                    lang,
                )
            }
        } catch (_: Exception) {
            problem = AppI18n.bi("Could not load classes and students.", "শ্রেণি ও শিক্ষার্থীদের তালিকা লোড করা যায়নি।", lang)
        }
        loadingRoster = false
    }

    val classNames = remember(classes) { classes.map { it.className }.distinct() }
    val sectionOptions = remember(classes, className) {
        if (className.isEmpty()) classes else classes.filter { it.className == className }
    }
    val scopeByClassSection = remember(students, className, classId) {
        students.filter {
            (className.isEmpty() || it.className == className) &&
                (classId.isEmpty() || it.classId == classId)
        }
    }
    val groupOptions = remember(scopeByClassSection) {
        scopeByClassSection.mapNotNull { it.groupName?.trim()?.takeIf(String::isNotEmpty) }
            .distinct()
            .sorted()
    }
    val rollOptions = remember(scopeByClassSection, groupFilter) {
        scopeByClassSection
            .filter { groupFilter.isEmpty() || it.groupName?.trim().orEmpty() == groupFilter }
            .groupBy { it.rollNo }
            .entries
            .sortedBy { it.key }
    }
    val matchingStudents = remember(scopeByClassSection, groupFilter, rollFilter, search) {
        val needle = searchNeedle(search)
        scopeByClassSection.filter { s ->
            (groupFilter.isEmpty() || s.groupName?.trim().orEmpty() == groupFilter) &&
                (rollFilter.isEmpty() || s.rollNo.toString() == rollFilter) &&
                s.matches(needle)
        }
    }

    fun pickClass(nextClassName: String) {
        className = nextClassName
        classId = ""
        groupFilter = ""
        rollFilter = ""
        if (student != null && nextClassName.isNotEmpty() && student?.className != nextClassName) {
            student = null
        }
    }

    fun pickSection(nextClassId: String) {
        classId = nextClassId
        groupFilter = ""
        rollFilter = ""
        if (student != null && nextClassId.isNotEmpty() && student?.classId != nextClassId) {
            student = null
        }
    }

    fun pickRoll(nextRoll: String) {
        rollFilter = nextRoll
        if (nextRoll.isEmpty()) return
        val matches = scopeByClassSection.filter {
            (groupFilter.isEmpty() || it.groupName?.trim().orEmpty() == groupFilter) &&
                it.rollNo.toString() == nextRoll
        }
        if (matches.size == 1) {
            student = matches[0]
            problem = ""
        }
    }

    fun chooseStudent(id: String) {
        val pickedStudent = students.firstOrNull { it.studentId == id }
        student = pickedStudent
        problem = ""
        if (pickedStudent != null && !isFeeEligibleStudent(pickedStudent.status, pickedStudent.studentStatus)) {
            hidePaid = false
        }
        if (pickedStudent != null) {
            className = pickedStudent.className
            classId = pickedStudent.classId
            groupFilter = pickedStudent.groupName?.trim().orEmpty()
            rollFilter = pickedStudent.rollNo.toString()
        }
    }

    fun resetFilters() {
        if (isClassTeacherOnly && classes.isNotEmpty()) {
            val firstGrade = classes[0].className
            val secs = classes.filter { it.className == firstGrade }
            className = firstGrade
            classId = if (secs.size == 1) secs[0].classId else ""
        } else {
            className = ""
            classId = ""
        }
        groupFilter = ""
        rollFilter = ""
        search = ""
        student = null
        collectables = emptyList()
        rows = emptyMap()
        customItems = emptyList()
        problem = ""
    }

    // Load collectables whenever student or session changes
    LaunchedEffect(student, year, includePrevDues) {
        val s = student
        if (s == null) {
            collectables = emptyList()
            rows = emptyMap()
            return@LaunchedEffect
        }
        busy = true
        problem = ""
        try {
            val prevYear = ((year.toIntOrNull() ?: 0) - 1).toString()
            val prevDues = if (includePrevDues) {
                fees.collectablesFor(s, prevYear).filter { it.outstanding > 0.0 }
            } else {
                emptyList()
            }
            val cs = prevDues + fees.collectablesFor(s, year)
            collectables = cs
            rows = initialBuilderRows(groupCollectables(cs))
        } catch (_: Exception) {
            problem = AppI18n.bi("Could not load fee items for this student.", "এই শিক্ষার্থীর ফি আইটেম লোড করা যায়নি।", lang)
        }
        busy = false
    }

    val groups = remember(collectables) { groupCollectables(collectables) }
    val summary = remember(groups) { annualSummaryFor(groups) }

    val paidGroupsCount = groups.count { it.isFullyPaid }
    val visibleGroups = if (hidePaid) groups.filter { !it.isFullyPaid } else groups
    val selectableGroups = visibleGroups.filter { !it.isFullyPaid }

    val allVisibleChecked = (selectableGroups.isNotEmpty() || customItems.isNotEmpty()) &&
        selectableGroups.all { rows[it.key]?.checked == true } &&
        customItems.all { it.checked }

    fun toggleAllVisible(on: Boolean) {
        val next = rows.toMutableMap()
        for (g in selectableGroups) {
            val cur = next[g.key] ?: BuilderRowState(
                checked = false,
                unitRate = String.format(Locale.US, "%.2f", g.baseRate),
                qty = fmtPlain(g.defaultQty),
                discount = "0",
            )
            val curQty = cur.qty.toDoubleOrNull() ?: 0.0
            next[g.key] = cur.copy(
                checked = on,
                qty = if (on && curQty <= 0.0) fmtPlain(if (g.defaultQty > 0.0) g.defaultQty else 1.0) else cur.qty,
            )
        }
        rows = next
        customItems = customItems.map { it.copy(checked = on) }
    }

    fun fillRemainingFees() {
        val next = rows.toMutableMap()
        for (g in groups) {
            if (g.isFullyPaid) continue
            next[g.key] = BuilderRowState(
                checked = true,
                unitRate = String.format(Locale.US, "%.2f", g.baseRate),
                qty = fmtPlain(g.remainingQty),
                discount = "0",
            )
        }
        rows = next
        problem = ""
    }

    fun updateRow(feeHeadId: String, transform: (BuilderRowState) -> BuilderRowState) {
        val cur = rows[feeHeadId] ?: BuilderRowState(checked = true, unitRate = "0", qty = "1", discount = "0")
        rows = rows + (feeHeadId to transform(cur))
    }

    fun addCustomItem() {
        val defaultHead = heads.firstOrNull()
        customItems = customItems + CustomFeeItem(
            id = "${System.currentTimeMillis()}-${customItems.size}",
            feeHeadId = defaultHead?.feeHeadId.orEmpty(),
            periodLabel = "EXTRA-$year",
            unitRate = "100",
            qty = "1",
            discount = "0",
            checked = true,
        )
    }

    val lines = remember(groups, rows, customItems, heads, year) {
        buildList<PaymentLine> {
            for (g in groups) {
                addAll(expandGroupToLines(g, rows[g.key], year))
            }
            for (item in customItems) {
                val h = heads.firstOrNull { it.feeHeadId == item.feeHeadId }
                buildCustomLine(item, h, year)?.let(::add)
            }
        }
    }

    val collectingTotal = remember(lines) { round2(lines.sumOf { it.amountPaid }) }
    val collectingDiscount = remember(lines) { round2(lines.sumOf { it.discountAmount }) }
    val balanceAfter = max(0.0, round2(summary.remainingDue - collectingTotal - collectingDiscount))

    val sCurrent = student
    val privilege = sCurrent?.let {
        effectivePrivilege(it.privilege, it.gender, year, schoolSettings)
    } ?: "General"

    AdminScaffold(
        AppI18n.bi("Collect Student Fee", "শিক্ষার্থীর ফি আদায়", lang),
        sCurrent?.let {
            "${AppI18n.studentDisplayName(it.fullName, it.fullNameBn, lang)} · " +
                "${AppI18n.trClassName(it.className, lang)} - ${it.section} · " +
                "${AppI18n.bi("Roll #", "রোল #", lang)}${AppI18n.fmtNum(it.rollNo, lang)}"
        } ?: AppI18n.bi(
            "Bill multiple fee items (Tuition, Session, Exams, Lab)",
            "একাধিক ফি খাত একসাথে বিল করুন (বেতন, সেশন, পরীক্ষা, ল্যাব)",
            lang,
        ),
        onBack,
    ) {
        // Quick action bar matching Web header links
        if (onOpenReceipts != null || onOpenStudentFees != null || onOpenDues != null) {
            FlowRow(
                Modifier.fillMaxWidth().padding(bottom = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                if (onOpenReceipts != null) {
                    OutlinedButton(onClick = onOpenReceipts) {
                        Text(AppI18n.bi("Receipts", "রসিদসমূহ", lang))
                    }
                }
                if (sCurrent != null && onOpenStudentFees != null) {
                    OutlinedButton(onClick = { onOpenStudentFees(sCurrent.studentId) }) {
                        Text(AppI18n.bi("View Student Fee Statement", "শিক্ষার্থীর ফি বিবরণী দেখুন", lang))
                    }
                } else if (onOpenDues != null) {
                    OutlinedButton(onClick = onOpenDues) {
                        Text(AppI18n.bi("View Class Dues", "শ্রেণির বকেয়া দেখুন", lang))
                    }
                }
            }
        }

        // 1. Select Session & Student
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Row(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        AppI18n.bi("Select Session & Student", "শিক্ষাবর্ষ ও শিক্ষার্থী নির্বাচন", lang),
                        style = MaterialTheme.typography.titleMedium,
                    )
                    TextButton(onClick = ::resetFilters) {
                        Text(AppI18n.bi("Reset Filters", "ফিল্টার রিসেট", lang))
                    }
                }

                Picker(
                    AppI18n.bi("Session", "শিক্ষাবর্ষ", lang),
                    years.map { it to AppI18n.fmtNum(it, lang) },
                    year,
                ) { year = it }

                val classOptions = buildList {
                    if (!isClassTeacherOnly || classNames.size > 1) {
                        add(
                            "" to if (isClassTeacherOnly) {
                                AppI18n.bi("All My Classes", "আমার সকল শ্রেণি", lang)
                            } else {
                                AppI18n.bi("All Classes", "সকল শ্রেণি", lang)
                            },
                        )
                    }
                    classNames.forEach { add(it to AppI18n.trClassName(it, lang)) }
                }
                Picker(AppI18n.bi("Class / Grade", "শ্রেণি", lang), classOptions, className) { pickClass(it) }

                val secOptions = buildList {
                    if (!isClassTeacherOnly || sectionOptions.size > 1) {
                        add(
                            "" to if (isClassTeacherOnly) {
                                AppI18n.bi("All My Sections", "আমার সকল শাখা", lang)
                            } else {
                                AppI18n.bi("All Sections", "সকল শাখা", lang)
                            },
                        )
                    }
                    sectionOptions.forEach { c ->
                        add(
                            c.classId to if (className.isNotEmpty()) {
                                c.section.ifBlank { trClassLabelCollect(c.displayName, lang) }
                            } else {
                                trClassLabelCollect(c.displayName, lang)
                            },
                        )
                    }
                }
                Picker(AppI18n.bi("Section", "শাখা", lang), secOptions, classId) { pickSection(it) }

                val grpOptions = listOf(
                    "" to if (groupOptions.isNotEmpty()) {
                        AppI18n.bi("All Groups", "সকল বিভাগ", lang)
                    } else {
                        AppI18n.bi("All Groups (N/A)", "সকল বিভাগ (প্রযোজ্য নয়)", lang)
                    },
                ) + groupOptions.map { it to AppI18n.tr(it, lang) }
                if (groupOptions.isNotEmpty()) {
                    Picker(AppI18n.bi("Group", "বিভাগ", lang), grpOptions, groupFilter) {
                        groupFilter = it
                        rollFilter = ""
                    }
                }

                val rOptions = listOf("" to AppI18n.bi("All Rolls", "সকল রোল", lang)) + rollOptions.map { (roll, list) ->
                    roll.toString() to if (list.size == 1) {
                        AppI18n.bi(
                            "Roll #$roll — ${list[0].fullName}",
                            "রোল #${AppI18n.fmtNum(roll, lang)} — ${AppI18n.studentDisplayName(list[0].fullName, list[0].fullNameBn, lang)}",
                            lang,
                        )
                    } else {
                        AppI18n.bi(
                            "Roll #$roll (${list.size} students)",
                            "রোল #${AppI18n.fmtNum(roll, lang)} (${AppI18n.fmtNum(list.size, lang)} জন শিক্ষার্থী)",
                            lang,
                        )
                    }
                }
                Picker(AppI18n.bi("Roll No", "রোল নং", lang), rOptions, rollFilter) { pickRoll(it) }

                val stOptions = listOf(
                    "" to when {
                        loadingRoster -> AppI18n.bi("Loading students…", "শিক্ষার্থী লোড হচ্ছে…", lang)
                        matchingStudents.isNotEmpty() -> AppI18n.bi(
                            "Select Student (${matchingStudents.size})",
                            "শিক্ষার্থী নির্বাচন করুন (${AppI18n.fmtNum(matchingStudents.size, lang)})",
                            lang,
                        )
                        else -> AppI18n.bi("No matching students found", "কোনো শিক্ষার্থী পাওয়া যায়নি", lang)
                    },
                ) + matchingStudents.map { st ->
                    st.studentId to buildString {
                        append(
                            "${AppI18n.bi("Roll #", "রোল #", lang)}${AppI18n.fmtNum(st.rollNo, lang)} — " +
                                "${AppI18n.studentDisplayName(st.fullName, st.fullNameBn, lang)} " +
                                "(${AppI18n.trClassName(st.className, lang)} - ${st.section}",
                        )
                        if (!st.groupName.isNullOrBlank()) append(", ${AppI18n.tr(st.groupName, lang)}")
                        append(")")
                        if (!st.regNo.isNullOrBlank()) append(" [${AppI18n.fmtNum(st.regNo, lang)}]")
                    }
                }
                Picker(
                    AppI18n.bi(
                        "Student (${matchingStudents.size} matching)",
                        "শিক্ষার্থী (${AppI18n.fmtNum(matchingStudents.size, lang)} জন মিলেছে)",
                        lang,
                    ),
                    stOptions,
                    student?.studentId.orEmpty(),
                ) { id -> if (id.isNotEmpty()) chooseStudent(id) else student = null }

                Field(AppI18n.bi("Quick Search (Name, Reg# or Roll...)", "দ্রুত খুঁজুন (নাম, রেজি# বা রোল...)", lang), search) { search = it }

                if (search.trim().length >= 2 && matchingStudents.isNotEmpty()) {
                    Column(Modifier.fillMaxWidth().padding(top = 6.dp)) {
                        matchingStudents.take(6).forEach { st ->
                            Row(
                                Modifier
                                    .fillMaxWidth()
                                    .clickable {
                                        chooseStudent(st.studentId)
                                        search = ""
                                    }
                                    .padding(vertical = 8.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(
                                    "${AppI18n.bi("Roll #", "রোল #", lang)}${AppI18n.fmtNum(st.rollNo, lang)} · " +
                                        "${AppI18n.studentDisplayName(st.fullName, st.fullNameBn, lang)} " +
                                        "(${AppI18n.trClassName(st.className, lang)} - ${st.section})",
                                    style = MaterialTheme.typography.bodyMedium,
                                    modifier = Modifier.weight(1f),
                                )
                                Text(AppI18n.bi("Choose", "বেছে নিন", lang), color = MaterialTheme.colorScheme.primary)
                            }
                            HorizontalDivider()
                        }
                    }
                }

                if (year != fees.currentYear()) {
                    Text(
                        AppI18n.bi(
                            "$year is a past session. Rates are read from the student's current class card — verify before collecting arrears.",
                            "${AppI18n.fmtNum(year, lang)} পূর্ববর্তী শিক্ষাবর্ষ। শিক্ষার্থীর বর্তমান শ্রেণির হার অনুযায়ী ফি দেখানো হয়েছে — বকেয়া আদায়ের আগে যাচাই করুন।",
                            lang,
                        ),
                        style = MaterialTheme.typography.bodySmall,
                        color = Muted,
                        modifier = Modifier.padding(top = 8.dp),
                    )
                }

                if (sCurrent != null) {
                    Spacer(Modifier.padding(top = 6.dp))
                    val privilegeLabel = if (privilege == "General") {
                        AppI18n.bi("General", "সাধারণ", lang)
                    } else {
                        AppI18n.tr(privilege, lang)
                    }
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        StatusBadge(
                            AppI18n.bi("Category: $privilege", "ধরন: $privilegeLabel", lang),
                            when (privilege) {
                                "Scholarship" -> GreenSoft to Green
                                "Donor family" -> AmberSoft to Amber
                                "Half fee" -> LineSoft to InkSoft
                                else -> LineSoft to Muted
                            },
                        )
                        if (!isFeeEligibleStudent(sCurrent.status, sCurrent.studentStatus)) {
                            val stLabel = normalStudentStatus(sCurrent.status, sCurrent.studentStatus)
                            StatusBadge(
                                AppI18n.bi(
                                    "$stLabel — excluded from fees",
                                    "${AppI18n.tr(stLabel, lang)} — ফি থেকে অব্যাহতিপ্রাপ্ত",
                                    lang,
                                ),
                                BadSoft to Bad,
                            )
                        }
                        StatusBadge(
                            buildString {
                                append(
                                    "${AppI18n.trClassName(sCurrent.className, lang)} - ${sCurrent.section} • " +
                                        "${AppI18n.bi("Roll #", "রোল #", lang)}${AppI18n.fmtNum(sCurrent.rollNo, lang)}",
                                )
                                if (!sCurrent.groupName.isNullOrBlank()) append(" • ${AppI18n.tr(sCurrent.groupName, lang)}")
                                if (!sCurrent.admissionDate.isNullOrBlank()) {
                                    append(" • ${AppI18n.bi("Admitted", "ভর্তি", lang)} ${AppI18n.fmtNum(sCurrent.admissionDate, lang)}")
                                }
                            },
                            LineSoft to InkSoft,
                        )
                    }
                    Text(
                        trPrivilegeExplainCollect(privilege, lang),
                        style = MaterialTheme.typography.bodySmall,
                        color = Muted,
                        modifier = Modifier.padding(top = 6.dp),
                    )

                    // Annual Fee Status Box
                    Column(
                        Modifier
                            .fillMaxWidth()
                            .padding(top = 10.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .background(LineSoft)
                            .padding(12.dp),
                    ) {
                        Text(
                            AppI18n.bi(
                                "Annual Fee Status ($year)",
                                "বার্ষিক ফি অবস্থা (${AppI18n.fmtNum(year, lang)})",
                                lang,
                            ),
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.Bold,
                        )
                        Text(
                            buildString {
                                append("${AppI18n.bi("Net Expected", "মোট প্রদেয়", lang)}: ৳${AppI18n.fmtNum(money(summary.netAnnualTotal), lang)}")
                                append(" • ${AppI18n.bi("Paid to Date", "এ পর্যন্ত পরিশোধিত", lang)}: ৳${AppI18n.fmtNum(money(summary.totalPaid), lang)}")
                                if (summary.totalDiscount > 0.0) {
                                    append(" • ${AppI18n.bi("Discount", "ছাড়", lang)}: ৳${AppI18n.fmtNum(money(summary.totalDiscount), lang)}")
                                }
                                append(" • ${AppI18n.bi("Remaining Due", "অবশিষ্ট বকেয়া", lang)}: ৳${AppI18n.fmtNum(money(summary.remainingDue), lang)}")
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = if (summary.remainingDue > 0.0) Bad else Green,
                            modifier = Modifier.padding(top = 4.dp),
                        )
                        if (summary.remainingDue > 0.0) {
                            OutlinedButton(
                                onClick = ::fillRemainingFees,
                                modifier = Modifier.padding(top = 8.dp),
                            ) {
                                Text(AppI18n.bi("Fill Remaining Year Fees", "বাকি বছরের ফি পূরণ করুন", lang))
                            }
                        }
                    }
                }
                Problem(problem)
            }
        }

        // 2. Multi-Item Fee Builder
        Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
            Column(Modifier.padding(16.dp)) {
                Row(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        AppI18n.bi("Fee Items & Breakdown", "ফি আইটেম ও বিবরণ", lang),
                        style = MaterialTheme.typography.titleMedium,
                    )
                    if (sCurrent != null) {
                        OutlinedButton(onClick = ::addCustomItem) {
                            Text(AppI18n.bi("+ Custom Item", "+ কাস্টম আইটেম", lang))
                        }
                    }
                }

                if (sCurrent != null && (paidGroupsCount > 0 || selectableGroups.isNotEmpty() || customItems.isNotEmpty())) {
                    FlowRow(
                        Modifier.fillMaxWidth().padding(top = 6.dp),
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                        verticalArrangement = Arrangement.Center,
                    ) {
                        if (selectableGroups.isNotEmpty() || customItems.isNotEmpty()) {
                            Row(
                                Modifier.clickable { toggleAllVisible(!allVisibleChecked) },
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Checkbox(
                                    checked = allVisibleChecked,
                                    onCheckedChange = { toggleAllVisible(it) },
                                )
                                Text(AppI18n.bi("Select all", "সব নির্বাচন", lang), style = MaterialTheme.typography.bodySmall)
                            }
                        }
                        Row(
                            Modifier.clickable { includePrevDues = !includePrevDues },
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Checkbox(checked = includePrevDues, onCheckedChange = { includePrevDues = it })
                            Text(
                                AppI18n.bi(
                                    "Include ${(year.toIntOrNull() ?: 0) - 1} dues",
                                    "${AppI18n.fmtNum(((year.toIntOrNull() ?: 0) - 1).toString(), lang)} সালের বকেয়া অন্তর্ভুক্ত করুন",
                                    lang,
                                ),
                                style = MaterialTheme.typography.bodySmall,
                            )
                        }
                        if (paidGroupsCount > 0) {
                            Row(
                                Modifier.clickable { hidePaid = !hidePaid },
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Checkbox(checked = hidePaid, onCheckedChange = { hidePaid = it })
                                Text(
                                    if (hidePaid) {
                                        AppI18n.bi(
                                            "Hide paid ($paidGroupsCount hidden)",
                                            "পরিশোধিত লুকান (${AppI18n.fmtNum(paidGroupsCount, lang)}টি লুকানো)",
                                            lang,
                                        )
                                    } else {
                                        AppI18n.bi("Hide paid fees", "পরিশোধিত ফি লুকান", lang)
                                    },
                                    style = MaterialTheme.typography.bodySmall,
                                )
                            }
                        }
                    }
                }

                when {
                    sCurrent == null -> Text(
                        AppI18n.bi(
                            "Please select a student above to load class fee items.",
                            "শ্রেণির ফি আইটেম দেখতে উপরে একজন শিক্ষার্থী নির্বাচন করুন।",
                            lang,
                        ),
                        style = MaterialTheme.typography.bodyMedium,
                        color = Muted,
                        modifier = Modifier.padding(top = 10.dp),
                    )
                    busy -> Text(
                        AppI18n.bi(
                            "Loading fee items for ${sCurrent.fullName}…",
                            "${AppI18n.studentDisplayName(sCurrent.fullName, sCurrent.fullNameBn, lang)}-এর ফি আইটেম লোড হচ্ছে…",
                            lang,
                        ),
                        modifier = Modifier.padding(top = 10.dp),
                    )
                    visibleGroups.isEmpty() && customItems.isEmpty() -> Text(
                        if (groups.isEmpty()) {
                            AppI18n.bi(
                                "No fee rates are set for ${sCurrent.className} in $year. Set them under Fee setup or add a custom item.",
                                "${AppI18n.fmtNum(year, lang)} শিক্ষাবর্ষে ${AppI18n.trClassName(sCurrent.className, lang)}-এর কোনো ফি হার নির্ধারিত নেই। ফি সেটআপ থেকে নির্ধারণ করুন অথবা কাস্টম আইটেম যোগ করুন।",
                                lang,
                            )
                        } else {
                            AppI18n.bi(
                                "Every fee item for this session is already paid. Uncheck \"Hide paid\" to review them.",
                                "এই শিক্ষাবর্ষের সকল ফি ইতোমধ্যে পরিশোধিত। দেখতে \"পরিশোধিত ফি লুকান\" টিকচিহ্ন সরান।",
                                lang,
                            )
                        },
                        style = MaterialTheme.typography.bodyMedium,
                        color = Muted,
                        modifier = Modifier.padding(top = 10.dp),
                    )
                    else -> {
                        visibleGroups.forEach { g ->
                            GroupFeeRowCard(
                                group = g,
                                state = rows[g.key] ?: BuilderRowState(
                                    checked = false,
                                    unitRate = String.format(Locale.US, "%.2f", g.baseRate),
                                    qty = fmtPlain(g.defaultQty),
                                    discount = "0",
                                ),
                                lang = lang,
                                selectedYear = year,
                                onUpdate = { transform -> updateRow(g.key, transform) },
                            )
                        }
                    }
                }

                if (sCurrent != null) {
                    customItems.forEach { item ->
                        CustomFeeRowCard(
                            item = item,
                            heads = heads,
                            lang = lang,
                            onChange = { next ->
                                customItems = customItems.map { if (it.id == item.id) next else it }
                            },
                            onRemove = {
                                customItems = customItems.filter { it.id != item.id }
                            },
                        )
                    }
                }

                if (sCurrent != null && (visibleGroups.isNotEmpty() || customItems.isNotEmpty())) {
                    Row(
                        Modifier.fillMaxWidth().padding(top = 12.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            AppI18n.bi("Multi-Item Calculated Total:", "নির্বাচিত আইটেমের মোট:", lang),
                            style = MaterialTheme.typography.bodyMedium,
                            color = InkSoft,
                        )
                        Text(
                            "৳${AppI18n.fmtNum(money(collectingTotal), lang)}",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                }
            }
        }

        // 3. Payment Collection Summary & Receipt Controls
        if (sCurrent != null) {
            Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
                Column(Modifier.padding(16.dp)) {
                    Row(
                        Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            AppI18n.bi("Payment & Receipt", "পেমেন্ট ও রসিদ", lang),
                            style = MaterialTheme.typography.titleMedium,
                        )
                        val (badgeText, badgeColors) = when {
                            lines.isEmpty() -> AppI18n.bi("NONE SELECTED", "কিছু নির্বাচিত নয়", lang) to (LineSoft to Muted)
                            !immediatePayment -> AppI18n.bi("UNPAID CHALLAN", "অপরিশোধিত চালান", lang) to (BadSoft to Bad)
                            balanceAfter == 0.0 -> AppI18n.bi("SETTLED IN FULL", "সম্পূর্ণ পরিশোধিত", lang) to (GreenSoft to Green)
                            else -> AppI18n.bi("PARTIAL COLLECTION", "আংশিক আদায়", lang) to (AmberSoft to Amber)
                        }
                        StatusBadge(badgeText, badgeColors)
                    }

                    Column(
                        Modifier
                            .fillMaxWidth()
                            .padding(top = 8.dp)
                            .clip(RoundedCornerShape(8.dp))
                            .background(LineSoft)
                            .padding(10.dp),
                    ) {
                        Text(
                            buildString {
                                append("${AppI18n.bi("Session Remaining", "শিক্ষাবর্ষের বাকি", lang)}: ৳${AppI18n.fmtNum(money(summary.remainingDue), lang)}")
                                append(
                                    " • ${
                                        if (immediatePayment) {
                                            AppI18n.bi("Collecting Now", "এখন আদায়", lang)
                                        } else {
                                            AppI18n.bi("Challan Billed", "চালান বিল", lang)
                                        }
                                    }: ৳${AppI18n.fmtNum(money(collectingTotal), lang)}",
                                )
                                if (collectingDiscount > 0.0) {
                                    append(" • ${AppI18n.bi("Discount", "ছাড়", lang)}: ৳${AppI18n.fmtNum(money(collectingDiscount), lang)}")
                                }
                                append(
                                    " • ${
                                        if (immediatePayment) {
                                            AppI18n.bi("Balance After", "পরবর্তী বকেয়া", lang)
                                        } else {
                                            AppI18n.bi("Balance If Paid", "পরিশোধের পর বকেয়া", lang)
                                        }
                                    }: ৳${AppI18n.fmtNum(money(balanceAfter), lang)}",
                                )
                            },
                            style = MaterialTheme.typography.bodySmall,
                            fontWeight = FontWeight.Medium,
                        )
                    }

                    Row(
                        Modifier
                            .fillMaxWidth()
                            .padding(top = 10.dp)
                            .clip(RoundedCornerShape(8.dp))
                            .background(if (immediatePayment) GreenSoft else BadSoft)
                            .clickable { immediatePayment = !immediatePayment }
                            .padding(horizontal = 8.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Checkbox(
                            checked = immediatePayment,
                            onCheckedChange = { immediatePayment = it },
                        )
                        Column(Modifier.padding(start = 4.dp)) {
                            Text(
                                AppI18n.bi("Immediate payment (mark as Paid)", "তাৎক্ষণিক পরিশোধ (পরিশোধিত হিসেবে চিহ্নিত)", lang),
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = FontWeight.SemiBold,
                            )
                            Text(
                                if (immediatePayment) {
                                    AppI18n.bi(
                                        "Paid now — updates student balance and collection totals immediately.",
                                        "এখনই পরিশোধ — শিক্ষার্থীর বকেয়া ও মোট আদায় তাৎক্ষণিক হালনাগাদ হবে।",
                                        lang,
                                    )
                                } else {
                                    AppI18n.bi(
                                        "Unpaid mode — issues a 3-Part Challan marked Unpaid until collected later.",
                                        "অপরিশোধিত মোড — পরে আদায় না হওয়া পর্যন্ত 'অপরিশোধিত' ৩-অংশের চালান তৈরি হবে।",
                                        lang,
                                    )
                                },
                                style = MaterialTheme.typography.bodySmall,
                                color = Muted,
                            )
                        }
                    }

                    Picker(
                        AppI18n.bi("Payment Method", "পেমেন্ট মাধ্যম", lang),
                        listOf("Cash", "bKash", "Nagad", "Bank", "Card").map { it to AppI18n.tr(it, lang) },
                        method,
                    ) { method = it }
                    Field(
                        if (immediatePayment) AppI18n.bi("Receipt Date", "রসিদের তারিখ", lang)
                        else AppI18n.bi("Issue Date", "ইস্যুর তারিখ", lang),
                        date,
                    ) { date = it }
                    Field(
                        AppI18n.bi("Remarks / Transaction Ref (Optional)", "মন্তব্য / ট্রানজেকশন রেফারেন্স (ঐচ্ছিক)", lang),
                        remarks,
                    ) { remarks = it }

                    Text(
                        AppI18n.bi(
                            "${lines.size} line${if (lines.size == 1) "" else "s"} ready · ",
                            "${AppI18n.fmtNum(lines.size, lang)}টি আইটেম প্রস্তুত · ",
                            lang,
                        ) + if (immediatePayment) {
                            AppI18n.bi(
                                "Sequential receipt number assigned as Paid.",
                                "ধারাবাহিক রসিদ নম্বর পরিশোধিত হিসেবে যুক্ত হবে।",
                                lang,
                            )
                        } else {
                            AppI18n.bi(
                                "Sequential challan number assigned as Unpaid.",
                                "ধারাবাহিক চালান নম্বর অপরিশোধিত হিসেবে যুক্ত হবে।",
                                lang,
                            )
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = Muted,
                        modifier = Modifier.padding(top = 10.dp),
                    )

                    Row(
                        Modifier.fillMaxWidth().padding(top = 12.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        OutlinedButton(
                            enabled = !submitting,
                            onClick = ::resetFilters,
                        ) { Text(AppI18n.bi("Clear", "পরিষ্কার", lang)) }

                        Button(
                            enabled = !submitting && !busy && lines.isNotEmpty() &&
                                (collectingTotal > 0.0 || collectingDiscount > 0.0),
                            modifier = Modifier.weight(1f),
                            onClick = {
                                submitting = true
                                problem = ""
                                scope.launch {
                                    try {
                                        onCollected(
                                            fees.collectPayment(
                                                student = sCurrent,
                                                lines = lines,
                                                method = method,
                                                paymentDate = date,
                                                remarks = remarks,
                                                createdBy = email,
                                                status = if (immediatePayment) "PAID" else "UNPAID",
                                            ),
                                        )
                                    } catch (_: Exception) {
                                        problem = AppI18n.bi(
                                            "That payment was refused. Only the head, accounts staff, or the class teacher may collect fees.",
                                            "পেমেন্টটি প্রত্যাখ্যাত হয়েছে। শুধু প্রধান শিক্ষক, হিসাবরক্ষক বা শ্রেণি শিক্ষক ফি আদায় করতে পারেন।",
                                            lang,
                                        )
                                        submitting = false
                                    }
                                }
                            },
                        ) {
                            Text(
                                when {
                                    submitting -> if (immediatePayment) {
                                        AppI18n.bi("Issuing Receipt…", "রসিদ তৈরি হচ্ছে…", lang)
                                    } else {
                                        AppI18n.bi("Issuing Challan…", "চালান তৈরি হচ্ছে…", lang)
                                    }
                                    immediatePayment -> AppI18n.bi(
                                        "Collect ৳${money(collectingTotal)} & Issue Receipt",
                                        "৳${AppI18n.fmtNum(money(collectingTotal), lang)} আদায় ও রসিদ",
                                        lang,
                                    )
                                    else -> AppI18n.bi(
                                        "Issue Unpaid Challan (৳${money(collectingTotal)})",
                                        "অপরিশোধিত চালান ইস্যু (৳${AppI18n.fmtNum(money(collectingTotal), lang)})",
                                        lang,
                                    )
                                },
                            )
                        }
                    }

                    Problem(problem)
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun GroupFeeRowCard(
    group: FeeHeadGroup,
    state: BuilderRowState,
    lang: AppLang,
    selectedYear: String,
    onUpdate: ((BuilderRowState) -> BuilderRowState) -> Unit,
) {
    val qtyNum = state.qty.toDoubleOrNull() ?: 0.0
    val totals = if (group.isFullyPaid) null else calcRowTotals(state)
    val presets = qtyPresetsFor(group)

    Column(
        Modifier
            .fillMaxWidth()
            .padding(top = 10.dp)
            .border(1.dp, Line, RoundedCornerShape(10.dp))
            .background(if (group.isFullyPaid) LineSoft else Color.White, RoundedCornerShape(10.dp))
            .padding(10.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Checkbox(
                checked = !group.isFullyPaid && state.checked,
                enabled = !group.isFullyPaid,
                onCheckedChange = { on ->
                    onUpdate { cur ->
                        val curQ = cur.qty.toDoubleOrNull() ?: 0.0
                        cur.copy(
                            checked = on,
                            qty = if (on && curQ <= 0.0) {
                                fmtPlain(if (group.defaultQty > 0.0) group.defaultQty else 1.0)
                            } else {
                                cur.qty
                            },
                        )
                    }
                },
            )
            Column(Modifier.weight(1f)) {
                Text(
                    AppI18n.trFeeHead(group.head.headName, lang),
                    style = MaterialTheme.typography.bodyLarge,
                    fontWeight = FontWeight.SemiBold,
                )
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                    modifier = Modifier.padding(top = 4.dp),
                ) {
                    val freqColors = when (group.head.frequency) {
                        Frequency.MONTHLY -> LineSoft to InkSoft
                        Frequency.EXAM -> GreenSoft to Green
                        Frequency.PER_ABSENCE -> BadSoft to Bad
                        Frequency.ONE_TIME -> LineSoft to Muted
                    }
                    StatusBadge(trFreqBadge(group.head.frequency, lang), freqColors)
                    if (group.sessionYear.isNotEmpty() && group.sessionYear != selectedYear) {
                        StatusBadge(
                            AppI18n.bi(
                                "${group.sessionYear} due",
                                "${AppI18n.fmtNum(group.sessionYear, lang)} সালের বকেয়া",
                                lang,
                            ),
                            BadSoft to Bad,
                        )
                    }
                    if (group.isFullyPaid) {
                        StatusBadge(
                            AppI18n.bi(
                                "Already Paid (${group.paidPeriodsCount}/${group.periods.size})",
                                "ইতোমধ্যে পরিশোধিত (${AppI18n.fmtNum(group.paidPeriodsCount, lang)}/${AppI18n.fmtNum(group.periods.size, lang)})",
                                lang,
                            ),
                            GreenSoft to Green,
                        )
                    } else if (group.paidAmount > 0.0 || group.paidDiscount > 0.0) {
                        StatusBadge(
                            AppI18n.bi(
                                "৳${money(group.paidAmount + group.paidDiscount)} Paid • ৳${money(group.remainingAmount)} Left",
                                "৳${AppI18n.fmtNum(money(group.paidAmount + group.paidDiscount), lang)} পরিশোধিত • ৳${AppI18n.fmtNum(money(group.remainingAmount), lang)} বাকি",
                                lang,
                            ),
                            LineSoft to InkSoft,
                        )
                    }
                }
            }
            Text(
                "৳${AppI18n.fmtNum(money(if (state.checked && totals != null) totals.subtotal else 0.0), lang)}",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
            )
        }

        Text(
            trSelectedPeriodSummary(group, if (state.checked) qtyNum else 0.0, lang) +
                if (group.waivedPerUnit > 0.0) {
                    AppI18n.bi(
                        " · ৳${money(group.waivedPerUnit)}/unit privilege waiver applied",
                        " · প্রতি এককে ৳${AppI18n.fmtNum(money(group.waivedPerUnit), lang)} মওকুফ প্রয়োগ করা হয়েছে",
                        lang,
                    )
                } else {
                    ""
                },
            style = MaterialTheme.typography.bodySmall,
            color = Muted,
            modifier = Modifier.padding(start = 12.dp, top = 2.dp),
        )

        if (!group.isFullyPaid) {
            if (presets.isNotEmpty()) {
                FlowRow(
                    Modifier.padding(top = 6.dp),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    presets.forEach { pr ->
                        FilterChip(
                            selected = state.checked && (state.qty.toDoubleOrNull() == pr.qty),
                            onClick = {
                                onUpdate { cur ->
                                    cur.copy(checked = true, qty = fmtPlain(pr.qty))
                                }
                            },
                            label = { Text(trPresetLabel(pr.label, lang)) },
                        )
                    }
                }
            }

            Row(
                Modifier.fillMaxWidth().padding(top = 6.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                SmallNumField(
                    label = AppI18n.bi("Rate (৳)", "হার (৳)", lang),
                    value = state.unitRate,
                    enabled = true,
                    modifier = Modifier.weight(1f),
                ) { raw -> onUpdate { it.copy(unitRate = cleanMark(raw)) } }

                SmallNumField(
                    label = trQtyUnit(group.head.frequency, lang),
                    value = state.qty,
                    enabled = true,
                    modifier = Modifier.weight(1f),
                ) { raw ->
                    val cleaned = cleanMark(raw)
                    val n = cleaned.toDoubleOrNull()
                    val clamped = if (n != null && n > group.remainingQty) fmtPlain(group.remainingQty) else cleaned
                    val active = (clamped.toDoubleOrNull() ?: 0.0) > 0.0
                    onUpdate { it.copy(qty = clamped, checked = active) }
                }

                SmallNumField(
                    label = AppI18n.bi("Disc (৳)", "ছাড় (৳)", lang),
                    value = state.discount,
                    enabled = state.checked,
                    modifier = Modifier.weight(1f),
                ) { raw -> onUpdate { it.copy(discount = cleanMark(raw)) } }
            }
        }
    }
}

@Composable
private fun CustomFeeRowCard(
    item: CustomFeeItem,
    heads: List<FeeHead>,
    lang: AppLang,
    onChange: (CustomFeeItem) -> Unit,
    onRemove: () -> Unit,
) {
    val totals = calcRowTotals(item)
    Column(
        Modifier
            .fillMaxWidth()
            .padding(top = 10.dp)
            .border(1.dp, Line, RoundedCornerShape(10.dp))
            .background(Color.White, RoundedCornerShape(10.dp))
            .padding(10.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Checkbox(
                checked = item.checked,
                onCheckedChange = { onChange(item.copy(checked = it)) },
            )
            Text(
                AppI18n.bi("Custom Fee Item", "কাস্টম ফি আইটেম", lang),
                style = MaterialTheme.typography.bodyMedium,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.weight(1f),
            )
            Text(
                "৳${AppI18n.fmtNum(money(if (item.checked) totals.subtotal else 0.0), lang)}",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
            )
            TextButton(onClick = onRemove) {
                Text(AppI18n.bi("Remove", "মুছুন", lang), color = Bad)
            }
        }

        Picker(
            AppI18n.bi("Fee head", "ফি খাত", lang),
            heads.map { it.feeHeadId to AppI18n.trFeeHead(it.headName, lang) },
            item.feeHeadId,
        ) { onChange(item.copy(feeHeadId = it)) }

        Field(AppI18n.bi("Period", "সময়কাল", lang), item.periodLabel) { onChange(item.copy(periodLabel = it)) }

        Row(
            Modifier.fillMaxWidth().padding(top = 6.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            SmallNumField(
                label = AppI18n.bi("Rate (৳)", "হার (৳)", lang),
                value = item.unitRate,
                enabled = true,
                modifier = Modifier.weight(1f),
            ) { onChange(item.copy(unitRate = cleanMark(it))) }

            SmallNumField(
                label = AppI18n.bi("Qty", "পরিমাণ", lang),
                value = item.qty,
                enabled = true,
                modifier = Modifier.weight(1f),
            ) { onChange(item.copy(qty = cleanMark(it))) }

            SmallNumField(
                label = AppI18n.bi("Disc (৳)", "ছাড় (৳)", lang),
                value = item.discount,
                enabled = item.checked,
                modifier = Modifier.weight(1f),
            ) { onChange(item.copy(discount = cleanMark(it))) }
        }
    }
}

@Composable
private fun SmallNumField(
    label: String,
    value: String,
    enabled: Boolean,
    modifier: Modifier = Modifier,
    onChange: (String) -> Unit,
) {
    OutlinedTextField(
        value = value,
        onValueChange = onChange,
        label = { Text(label, maxLines = 1) },
        singleLine = true,
        enabled = enabled,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
        modifier = modifier,
    )
}

@Composable
private fun StatusBadge(text: String, colors: Pair<Color, Color>) {
    Box(
        Modifier
            .clip(RoundedCornerShape(999.dp))
            .background(colors.first)
            .padding(horizontal = 8.dp, vertical = 3.dp),
    ) {
        Text(
            text = text,
            color = colors.second,
            style = MaterialTheme.typography.labelSmall,
            fontWeight = FontWeight.SemiBold,
        )
    }
}

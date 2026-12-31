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
import io.github.ocpabdurrahim.schooltrack.data.freqBadgeLabel
import io.github.ocpabdurrahim.schooltrack.data.groupCollectables
import io.github.ocpabdurrahim.schooltrack.data.initialBuilderRows
import io.github.ocpabdurrahim.schooltrack.data.isClassTeacherRole
import io.github.ocpabdurrahim.schooltrack.data.isFeeEligibleStudent
import io.github.ocpabdurrahim.schooltrack.data.matches
import io.github.ocpabdurrahim.schooltrack.data.money
import io.github.ocpabdurrahim.schooltrack.data.normalStudentStatus
import io.github.ocpabdurrahim.schooltrack.data.normalizeSessionYear
import io.github.ocpabdurrahim.schooltrack.data.qtyPresetsFor
import io.github.ocpabdurrahim.schooltrack.data.qtyUnitLabel
import io.github.ocpabdurrahim.schooltrack.data.searchNeedle
import io.github.ocpabdurrahim.schooltrack.data.selectedPeriodSummary
import io.github.ocpabdurrahim.schooltrack.data.sessionPickYears
import io.github.ocpabdurrahim.schooltrack.data.studentMatchesSession
import kotlinx.coroutines.launch
import java.util.Locale
import kotlin.math.max
import kotlin.math.round

private fun round2(n: Double): Double = round(n * 100.0) / 100.0

private fun fmtPlain(n: Double): String =
    if (n == n.toLong().toDouble()) n.toLong().toString() else String.format(Locale.US, "%.2f", n)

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
                problem = "No class is assigned to you yet. Ask an administrator to assign your class."
            }
        } catch (_: Exception) {
            problem = "Could not load classes and students."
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
    LaunchedEffect(student, year) {
        val s = student
        if (s == null) {
            collectables = emptyList()
            rows = emptyMap()
            return@LaunchedEffect
        }
        busy = true
        problem = ""
        try {
            val cs = fees.collectablesFor(s, year)
            collectables = cs
            rows = initialBuilderRows(groupCollectables(cs))
        } catch (_: Exception) {
            problem = "Could not load fee items for this student."
        }
        busy = false
    }

    val groups = remember(collectables) { groupCollectables(collectables) }
    val summary = remember(groups) { annualSummaryFor(groups) }

    val paidGroupsCount = groups.count { it.isFullyPaid }
    val visibleGroups = if (hidePaid) groups.filter { !it.isFullyPaid } else groups
    val selectableGroups = visibleGroups.filter { !it.isFullyPaid }

    val allVisibleChecked = (selectableGroups.isNotEmpty() || customItems.isNotEmpty()) &&
        selectableGroups.all { rows[it.head.feeHeadId]?.checked == true } &&
        customItems.all { it.checked }

    fun toggleAllVisible(on: Boolean) {
        val next = rows.toMutableMap()
        for (g in selectableGroups) {
            val cur = next[g.head.feeHeadId] ?: BuilderRowState(
                checked = false,
                unitRate = String.format(Locale.US, "%.2f", g.baseRate),
                qty = fmtPlain(g.defaultQty),
                discount = "0",
            )
            val curQty = cur.qty.toDoubleOrNull() ?: 0.0
            next[g.head.feeHeadId] = cur.copy(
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
            next[g.head.feeHeadId] = BuilderRowState(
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
                addAll(expandGroupToLines(g, rows[g.head.feeHeadId], year))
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
        "Collect Student Fee",
        sCurrent?.let { "${it.fullName} · ${it.className} - ${it.section} · Roll #${it.rollNo}" }
            ?: "Bill multiple fee items (Tuition, Session, Exams, Lab)",
        onBack,
    ) {
        // Quick action bar matching Web header links
        if (onOpenReceipts != null || onOpenStudentFees != null || onOpenDues != null) {
            FlowRow(
                Modifier.fillMaxWidth().padding(bottom = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                if (onOpenReceipts != null) {
                    OutlinedButton(onClick = onOpenReceipts) { Text("Receipts") }
                }
                if (sCurrent != null && onOpenStudentFees != null) {
                    OutlinedButton(onClick = { onOpenStudentFees(sCurrent.studentId) }) {
                        Text("View Student Fee Statement")
                    }
                } else if (onOpenDues != null) {
                    OutlinedButton(onClick = onOpenDues) { Text("View Class Dues") }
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
                    Text("Select Session & Student", style = MaterialTheme.typography.titleMedium)
                    TextButton(onClick = ::resetFilters) { Text("Reset Filters") }
                }

                Picker("Session", years.map { it to it }, year) { year = it }

                val classOptions = buildList {
                    if (!isClassTeacherOnly || classNames.size > 1) {
                        add("" to if (isClassTeacherOnly) "All My Classes" else "All Classes")
                    }
                    classNames.forEach { add(it to it) }
                }
                Picker("Class / Grade", classOptions, className) { pickClass(it) }

                val secOptions = buildList {
                    if (!isClassTeacherOnly || sectionOptions.size > 1) {
                        add("" to if (isClassTeacherOnly) "All My Sections" else "All Sections")
                    }
                    sectionOptions.forEach { c ->
                        add(
                            c.classId to if (className.isNotEmpty()) c.section.ifBlank { c.displayName } else c.displayName,
                        )
                    }
                }
                Picker("Section", secOptions, classId) { pickSection(it) }

                val grpOptions = listOf(
                    "" to if (groupOptions.isNotEmpty()) "All Groups" else "All Groups (N/A)",
                ) + groupOptions.map { it to it }
                if (groupOptions.isNotEmpty()) {
                    Picker("Group", grpOptions, groupFilter) {
                        groupFilter = it
                        rollFilter = ""
                    }
                }

                val rOptions = listOf("" to "All Rolls") + rollOptions.map { (roll, list) ->
                    roll.toString() to if (list.size == 1) {
                        "Roll #$roll — ${list[0].fullName}"
                    } else {
                        "Roll #$roll (${list.size} students)"
                    }
                }
                Picker("Roll No", rOptions, rollFilter) { pickRoll(it) }

                val stOptions = listOf(
                    "" to when {
                        loadingRoster -> "Loading students…"
                        matchingStudents.isNotEmpty() ->
                            "Select Student (${matchingStudents.size})"
                        else -> "No matching students found"
                    },
                ) + matchingStudents.map { st ->
                    st.studentId to buildString {
                        append("Roll #${st.rollNo} — ${st.fullName} (${st.className} - ${st.section}")
                        if (!st.groupName.isNullOrBlank()) append(", ${st.groupName}")
                        append(")")
                        if (!st.regNo.isNullOrBlank()) append(" [${st.regNo}]")
                    }
                }
                Picker(
                    "Student (${matchingStudents.size} matching)",
                    stOptions,
                    student?.studentId.orEmpty(),
                ) { id -> if (id.isNotEmpty()) chooseStudent(id) else student = null }

                Field("Quick Search (Name, Reg# or Roll...)", search) { search = it }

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
                                    "Roll #${st.rollNo} · ${st.fullName} (${st.className} - ${st.section})",
                                    style = MaterialTheme.typography.bodyMedium,
                                    modifier = Modifier.weight(1f),
                                )
                                Text("Choose", color = MaterialTheme.colorScheme.primary)
                            }
                            HorizontalDivider()
                        }
                    }
                }

                if (year != fees.currentYear()) {
                    Text(
                        "$year is a past session. Rates are read from the student's current class card — verify before collecting arrears.",
                        style = MaterialTheme.typography.bodySmall,
                        color = Muted,
                        modifier = Modifier.padding(top = 8.dp),
                    )
                }

                if (sCurrent != null) {
                    Spacer(Modifier.padding(top = 6.dp))
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        StatusBadge("Category: $privilege", when (privilege) {
                            "Scholarship" -> GreenSoft to Green
                            "Donor family" -> AmberSoft to Amber
                            "Half fee" -> LineSoft to InkSoft
                            else -> LineSoft to Muted
                        })
                        if (!isFeeEligibleStudent(sCurrent.status, sCurrent.studentStatus)) {
                            StatusBadge(
                                "${normalStudentStatus(sCurrent.status, sCurrent.studentStatus)} — excluded from fees",
                                BadSoft to Bad,
                            )
                        }
                        StatusBadge(
                            buildString {
                                append("${sCurrent.className} - ${sCurrent.section} • Roll #${sCurrent.rollNo}")
                                if (!sCurrent.groupName.isNullOrBlank()) append(" • ${sCurrent.groupName}")
                                if (!sCurrent.admissionDate.isNullOrBlank()) append(" • Admitted ${sCurrent.admissionDate}")
                            },
                            LineSoft to InkSoft,
                        )
                    }
                    Text(
                        explainPrivilege(privilege),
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
                            "Annual Fee Status ($year)",
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.Bold,
                        )
                        Text(
                            buildString {
                                append("Net Expected: ৳${money(summary.netAnnualTotal)}")
                                append(" • Paid to Date: ৳${money(summary.totalPaid)}")
                                if (summary.totalDiscount > 0.0) {
                                    append(" • Discount: ৳${money(summary.totalDiscount)}")
                                }
                                append(" • Remaining Due: ৳${money(summary.remainingDue)}")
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
                                Text("Fill Remaining Year Fees")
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
                    Text("Fee Items & Breakdown", style = MaterialTheme.typography.titleMedium)
                    if (sCurrent != null) {
                        OutlinedButton(onClick = ::addCustomItem) { Text("+ Custom Item") }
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
                                Text("Select all", style = MaterialTheme.typography.bodySmall)
                            }
                        }
                        if (paidGroupsCount > 0) {
                            Row(
                                Modifier.clickable { hidePaid = !hidePaid },
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Checkbox(checked = hidePaid, onCheckedChange = { hidePaid = it })
                                Text(
                                    if (hidePaid) "Hide paid ($paidGroupsCount hidden)" else "Hide paid fees",
                                    style = MaterialTheme.typography.bodySmall,
                                )
                            }
                        }
                    }
                }

                when {
                    sCurrent == null -> Text(
                        "Please select a student above to load class fee items.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = Muted,
                        modifier = Modifier.padding(top = 10.dp),
                    )
                    busy -> Text("Loading fee items for ${sCurrent.fullName}…", modifier = Modifier.padding(top = 10.dp))
                    visibleGroups.isEmpty() && customItems.isEmpty() -> Text(
                        if (groups.isEmpty()) {
                            "No fee rates are set for ${sCurrent.className} in $year. Set them under Fee setup or add a custom item."
                        } else {
                            "Every fee item for this session is already paid. Uncheck \"Hide paid\" to review them."
                        },
                        style = MaterialTheme.typography.bodyMedium,
                        color = Muted,
                        modifier = Modifier.padding(top = 10.dp),
                    )
                    else -> {
                        visibleGroups.forEach { g ->
                            GroupFeeRowCard(
                                group = g,
                                state = rows[g.head.feeHeadId] ?: BuilderRowState(
                                    checked = false,
                                    unitRate = String.format(Locale.US, "%.2f", g.baseRate),
                                    qty = fmtPlain(g.defaultQty),
                                    discount = "0",
                                ),
                                onUpdate = { transform -> updateRow(g.head.feeHeadId, transform) },
                            )
                        }
                    }
                }

                if (sCurrent != null) {
                    customItems.forEach { item ->
                        CustomFeeRowCard(
                            item = item,
                            heads = heads,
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
                            "Multi-Item Calculated Total:",
                            style = MaterialTheme.typography.bodyMedium,
                            color = InkSoft,
                        )
                        Text(
                            "৳${money(collectingTotal)}",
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
                        Text("Payment & Receipt", style = MaterialTheme.typography.titleMedium)
                        val (badgeText, badgeColors) = when {
                            lines.isEmpty() -> "NONE SELECTED" to (LineSoft to Muted)
                            !immediatePayment -> "UNPAID CHALLAN" to (BadSoft to Bad)
                            balanceAfter == 0.0 -> "SETTLED IN FULL" to (GreenSoft to Green)
                            else -> "PARTIAL COLLECTION" to (AmberSoft to Amber)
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
                                append("Session Remaining: ৳${money(summary.remainingDue)}")
                                append(" • ${if (immediatePayment) "Collecting Now" else "Challan Billed"}: ৳${money(collectingTotal)}")
                                if (collectingDiscount > 0.0) {
                                    append(" • Discount: ৳${money(collectingDiscount)}")
                                }
                                append(" • ${if (immediatePayment) "Balance After" else "Balance If Paid"}: ৳${money(balanceAfter)}")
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
                                "Immediate payment (mark as Paid)",
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = FontWeight.SemiBold,
                            )
                            Text(
                                if (immediatePayment) {
                                    "Paid now — updates student balance and collection totals immediately."
                                } else {
                                    "Unpaid mode — issues a 3-Part Challan marked Unpaid until collected later."
                                },
                                style = MaterialTheme.typography.bodySmall,
                                color = Muted,
                            )
                        }
                    }

                    Picker(
                        "Payment Method",
                        listOf("Cash", "bKash", "Nagad", "Bank", "Card").map { it to it },
                        method,
                    ) { method = it }
                    Field(if (immediatePayment) "Receipt Date" else "Issue Date", date) { date = it }
                    Field("Remarks / Transaction Ref (Optional)", remarks) { remarks = it }

                    Text(
                        "${lines.size} line${if (lines.size == 1) "" else "s"} ready · " +
                            if (immediatePayment) {
                                "Sequential receipt number assigned as Paid."
                            } else {
                                "Sequential challan number assigned as Unpaid."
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
                        ) { Text("Clear") }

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
                                        problem = "That payment was refused. Only the head, " +
                                            "accounts staff, or the class teacher may collect fees."
                                        submitting = false
                                    }
                                }
                            },
                        ) {
                            Text(
                                when {
                                    submitting -> if (immediatePayment) "Issuing Receipt…" else "Issuing Challan…"
                                    immediatePayment -> "Collect ৳${money(collectingTotal)} & Issue Receipt"
                                    else -> "Issue Unpaid Challan (৳${money(collectingTotal)})"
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
                    group.head.headName,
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
                    StatusBadge(freqBadgeLabel(group.head.frequency), freqColors)
                    if (group.isFullyPaid) {
                        StatusBadge(
                            "Already Paid (${group.paidPeriodsCount}/${group.periods.size})",
                            GreenSoft to Green,
                        )
                    } else if (group.paidAmount > 0.0 || group.paidDiscount > 0.0) {
                        StatusBadge(
                            "৳${money(group.paidAmount + group.paidDiscount)} Paid • ৳${money(group.remainingAmount)} Left",
                            LineSoft to InkSoft,
                        )
                    }
                }
            }
            Text(
                "৳${money(if (state.checked && totals != null) totals.subtotal else 0.0)}",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
            )
        }

        Text(
            selectedPeriodSummary(group, if (state.checked) qtyNum else 0.0) +
                if (group.waivedPerUnit > 0.0) {
                    " · ৳${money(group.waivedPerUnit)}/unit privilege waiver applied"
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
                            label = { Text(pr.label) },
                        )
                    }
                }
            }

            Row(
                Modifier.fillMaxWidth().padding(top = 6.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                SmallNumField(
                    label = "Rate (৳)",
                    value = state.unitRate,
                    enabled = true,
                    modifier = Modifier.weight(1f),
                ) { raw -> onUpdate { it.copy(unitRate = cleanMark(raw)) } }

                SmallNumField(
                    label = qtyUnitLabel(group.head.frequency),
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
                    label = "Disc (৳)",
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
                "Custom Fee Item",
                style = MaterialTheme.typography.bodyMedium,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.weight(1f),
            )
            Text(
                "৳${money(if (item.checked) totals.subtotal else 0.0)}",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
            )
            TextButton(onClick = onRemove) { Text("Remove", color = Bad) }
        }

        Picker(
            "Fee head",
            heads.map { it.feeHeadId to it.headName },
            item.feeHeadId,
        ) { onChange(item.copy(feeHeadId = it)) }

        Field("Period", item.periodLabel) { onChange(item.copy(periodLabel = it)) }

        Row(
            Modifier.fillMaxWidth().padding(top = 6.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            SmallNumField(
                label = "Rate (৳)",
                value = item.unitRate,
                enabled = true,
                modifier = Modifier.weight(1f),
            ) { onChange(item.copy(unitRate = cleanMark(it))) }

            SmallNumField(
                label = "Qty",
                value = item.qty,
                enabled = true,
                modifier = Modifier.weight(1f),
            ) { onChange(item.copy(qty = cleanMark(it))) }

            SmallNumField(
                label = "Disc (৳)",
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

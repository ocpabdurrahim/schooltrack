package io.github.ocpabdurrahim.schooltrack.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Card
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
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
import io.github.ocpabdurrahim.schooltrack.data.Exam
import io.github.ocpabdurrahim.schooltrack.data.ExamsRepository
import io.github.ocpabdurrahim.schooltrack.data.FeesRepository
import io.github.ocpabdurrahim.schooltrack.data.Payment
import io.github.ocpabdurrahim.schooltrack.data.PeopleRepository
import io.github.ocpabdurrahim.schooltrack.data.SchoolSettings
import io.github.ocpabdurrahim.schooltrack.data.StructureRow
import io.github.ocpabdurrahim.schooltrack.data.StudentDetail
import io.github.ocpabdurrahim.schooltrack.data.archiveFeeSummary
import io.github.ocpabdurrahim.schooltrack.data.availableSessionYears
import io.github.ocpabdurrahim.schooltrack.data.canCollectFees
import io.github.ocpabdurrahim.schooltrack.data.isAdmin
import io.github.ocpabdurrahim.schooltrack.data.money
import io.github.ocpabdurrahim.schooltrack.data.normalizeSessionYear
import io.github.ocpabdurrahim.schooltrack.data.previousSessionYears
import io.github.ocpabdurrahim.schooltrack.data.sessionReceiptsForYear

enum class ArchiveTab { STUDENTS, RESULTS, ATTENDANCE, FEES }
private enum class ArchiveResultsView { SHEETS, PROGRESS }
private enum class ArchiveAttendanceView { MONTHLY, LOW }
private enum class ArchiveFeesView { SUMMARY, RECEIPTS, DUES }

/**
 * Session-scoped Archive hub: renders the exact same screens as the current
 * session (Students, Results/Progress, Monthly/Low Attendance, Receipts & Dues
 * plus Fee Category Summary) for any previous academic session.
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
    @Suppress("UNUSED_PARAMETER") attReportsRepo: AttendanceReportsRepository = remember { AttendanceReportsRepository() },
) {
    val maySeeMoney = access.canCollectFees

    val tab = if (initialTab == ArchiveTab.FEES && !maySeeMoney) ArchiveTab.STUDENTS else initialTab
    var resultsView by remember { mutableStateOf(ArchiveResultsView.SHEETS) }
    var attendanceView by remember { mutableStateOf(ArchiveAttendanceView.MONTHLY) }
    var feesView by remember { mutableStateOf(ArchiveFeesView.RECEIPTS) }

    var settings by remember { mutableStateOf<SchoolSettings?>(null) }
    var exams by remember { mutableStateOf<List<Exam>>(emptyList()) }
    var allStudents by remember { mutableStateOf<List<StudentDetail>>(emptyList()) }
    var structure by remember { mutableStateOf<List<StructureRow>>(emptyList()) }
    var payments by remember { mutableStateOf<List<Payment>>(emptyList()) }

    var sessionYear by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(true) }
    var problem by remember { mutableStateOf("") }

    LaunchedEffect(maySeeMoney) {
        busy = true
        try {
            val s = runCatching { admin.getSettings() }.getOrNull()
            val e = runCatching { examsRepo.listExams() }.getOrDefault(emptyList())
            val stus = runCatching { peopleRepo.findStudents(null, "", includeLeft = true) }.getOrDefault(emptyList())
            val str = if (maySeeMoney) runCatching { feesRepo.listStructure() }.getOrDefault(emptyList()) else emptyList()
            val pays = if (maySeeMoney) runCatching { feesRepo.listAllPayments() }.getOrDefault(emptyList()) else emptyList()

            settings = s
            exams = e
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
            val prev = previousSessionYears(years, curYear)
            val fallbackPrev = ((curYear.toIntOrNull() ?: feesRepo.currentYear().toIntOrNull() ?: 2027) - 1).toString()
            val initial = prev.firstOrNull() ?: fallbackPrev
            if (sessionYear.isBlank() || (prev.isNotEmpty() && sessionYear !in prev)) {
                sessionYear = initial
            }
            problem = ""
        } catch (_: Exception) {
            problem = "Could not load archived sessions."
        }
        busy = false
    }

    val currentSessionYear = remember(settings, feesRepo) {
        normalizeSessionYear(settings?.sessionLabel, feesRepo.currentYear())
    }

    val prevYears = remember(settings, exams, structure, payments, allStudents, currentSessionYear) {
        val all = availableSessionYears(
            sessionLabel = settings?.sessionLabel,
            exams = exams,
            structure = structure,
            payments = payments,
            students = allStudents,
            currentYear = feesRepo.currentYear(),
        )
        val prev = previousSessionYears(all, currentSessionYear)
        if (prev.isNotEmpty()) prev
        else listOf(((currentSessionYear.toIntOrNull() ?: feesRepo.currentYear().toIntOrNull() ?: 2027) - 1).toString())
    }

    val headerCard: @Composable () -> Unit = {
        Card(Modifier.fillMaxWidth().padding(bottom = 12.dp)) {
            Column(Modifier.padding(14.dp)) {
                Picker(
                    "Archive · Previous session",
                    prevYears.map { it to "Session $it" },
                    sessionYear,
                ) { sessionYear = it }

                if (tab == ArchiveTab.RESULTS) {
                    FlowRow(
                        Modifier.fillMaxWidth().padding(top = 8.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        FilterChip(
                            selected = resultsView == ArchiveResultsView.SHEETS,
                            onClick = { resultsView = ArchiveResultsView.SHEETS },
                            label = { Text("Result / Tabulation / Merit") },
                        )
                        FilterChip(
                            selected = resultsView == ArchiveResultsView.PROGRESS,
                            onClick = { resultsView = ArchiveResultsView.PROGRESS },
                            label = { Text("Progress report") },
                        )
                    }
                }

                if (tab == ArchiveTab.ATTENDANCE) {
                    FlowRow(
                        Modifier.fillMaxWidth().padding(top = 8.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        FilterChip(
                            selected = attendanceView == ArchiveAttendanceView.MONTHLY,
                            onClick = { attendanceView = ArchiveAttendanceView.MONTHLY },
                            label = { Text("Monthly sheet") },
                        )
                        FilterChip(
                            selected = attendanceView == ArchiveAttendanceView.LOW,
                            onClick = { attendanceView = ArchiveAttendanceView.LOW },
                            label = { Text("Low attendance") },
                        )
                    }
                }

                if (tab == ArchiveTab.FEES && maySeeMoney) {
                    FlowRow(
                        Modifier.fillMaxWidth().padding(top = 8.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        FilterChip(
                            selected = feesView == ArchiveFeesView.RECEIPTS,
                            onClick = { feesView = ArchiveFeesView.RECEIPTS },
                            label = { Text("Receipts") },
                        )
                        FilterChip(
                            selected = feesView == ArchiveFeesView.DUES,
                            onClick = { feesView = ArchiveFeesView.DUES },
                            label = { Text("Dues") },
                        )
                        FilterChip(
                            selected = feesView == ArchiveFeesView.SUMMARY,
                            onClick = { feesView = ArchiveFeesView.SUMMARY },
                            label = { Text("Category summary") },
                        )
                    }
                }

                Problem(problem)
            }
        }
    }

    if (busy || sessionYear.isBlank()) {
        AdminScaffold("Session Archive", "Loading previous sessions…", onBack) {
            Text("Loading…")
        }
        return
    }

    key(sessionYear) {
        when (tab) {
            ArchiveTab.STUDENTS -> StudentsScreen(
                onOpen = onOpenStudent,
                onAdd = null,
                onEdit = null,
                onBack = onBack,
                canSeeMoney = maySeeMoney,
                access = access,
                archiveSession = sessionYear,
                headerContent = headerCard,
                people = peopleRepo,
                fees = feesRepo,
                exams = examsRepo,
                admin = admin,
            )

            ArchiveTab.RESULTS -> when (resultsView) {
                ArchiveResultsView.SHEETS -> ResultsScreen(
                    isAdmin = access.isAdmin,
                    onOpenStudent = onOpenStudent,
                    onEnterMarks = {},
                    onBack = onBack,
                    access = access,
                    archiveSession = sessionYear,
                    headerContent = headerCard,
                    repo = examsRepo,
                    people = peopleRepo,
                    admin = admin,
                )

                ArchiveResultsView.PROGRESS -> ProgressScreen(
                    access = access,
                    archiveSession = sessionYear,
                    headerContent = headerCard,
                    repo = examsRepo,
                    people = peopleRepo,
                    admin = admin,
                    onOpenStudent = onOpenStudent,
                    onBack = onBack,
                )
            }

            ArchiveTab.ATTENDANCE -> when (attendanceView) {
                ArchiveAttendanceView.MONTHLY -> MonthlySheetScreen(
                    onBack = onBack,
                    access = access,
                    archiveSession = sessionYear,
                    headerContent = headerCard,
                    people = peopleRepo,
                    admin = admin,
                    exams = examsRepo,
                    fees = feesRepo,
                )

                ArchiveAttendanceView.LOW -> LowAttendanceScreen(
                    onOpenStudent = onOpenStudent,
                    onBack = onBack,
                    access = access,
                    archiveSession = sessionYear,
                    headerContent = headerCard,
                    people = peopleRepo,
                    admin = admin,
                    exams = examsRepo,
                    fees = feesRepo,
                )
            }

            ArchiveTab.FEES -> if (maySeeMoney) {
                when (feesView) {
                    ArchiveFeesView.RECEIPTS -> ReceiptsScreen(
                        onOpen = onOpenReceipt,
                        onBack = onBack,
                        access = access,
                        archiveSession = sessionYear,
                        headerContent = headerCard,
                        fees = feesRepo,
                    )

                    ArchiveFeesView.DUES -> DuesScreen(
                        onBack = onBack,
                        access = access,
                        archiveSession = sessionYear,
                        headerContent = headerCard,
                        fees = feesRepo,
                        people = peopleRepo,
                        admin = admin,
                        exams = examsRepo,
                    )

                    ArchiveFeesView.SUMMARY -> {
                        val sessionPayments = remember(payments, sessionYear) {
                            payments.filter { p -> p.lines.any { it.sessionYear == sessionYear } }
                        }
                        val feeSummary = remember(sessionPayments, sessionYear) {
                            archiveFeeSummary(sessionPayments, sessionYear, null)
                        }
                        val sessionReceipts = remember(sessionPayments, sessionYear) {
                            sessionReceiptsForYear(sessionPayments, sessionYear)
                        }
                        AdminScaffold("Fee summary", "Session $sessionYear", onBack) {
                            headerCard()
                            Card(Modifier.fillMaxWidth()) {
                                Column(Modifier.padding(16.dp)) {
                                    Text("Category summary — Session $sessionYear", style = MaterialTheme.typography.titleMedium)
                                    Spacer(Modifier.padding(top = 6.dp))
                                    Text(
                                        "Collected: ৳${money(feeSummary.collected)} (${feeSummary.receiptCount} receipts)",
                                        fontWeight = FontWeight.SemiBold,
                                    )
                                    Text(
                                        "Discount allowed: ৳${money(feeSummary.discount)}",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = Muted,
                                    )
                                    if (feeSummary.unpaidBilled > 0) {
                                        Text(
                                            "Unpaid challans: ৳${money(feeSummary.unpaidBilled)}",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = Muted,
                                        )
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
                                    Text(
                                        "Receipts for Session $sessionYear (${sessionReceipts.size})",
                                        style = MaterialTheme.typography.titleMedium,
                                    )
                                    if (sessionReceipts.isEmpty()) {
                                        Text(
                                            "No fee receipts found for Session $sessionYear.",
                                            color = Muted,
                                            modifier = Modifier.padding(top = 8.dp),
                                        )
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
    }
}

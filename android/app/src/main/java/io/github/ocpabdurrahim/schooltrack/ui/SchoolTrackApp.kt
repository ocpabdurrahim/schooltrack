package io.github.ocpabdurrahim.schooltrack.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import io.github.ocpabdurrahim.schooltrack.data.AppI18n
import io.github.ocpabdurrahim.schooltrack.data.NoSchoolForAccount
import io.github.ocpabdurrahim.schooltrack.data.SchoolEntry
import io.github.ocpabdurrahim.schooltrack.data.Schools
import io.github.ocpabdurrahim.schooltrack.data.Access
import io.github.ocpabdurrahim.schooltrack.data.AccessRepository
import io.github.ocpabdurrahim.schooltrack.data.canAddOrEditStudents
import io.github.ocpabdurrahim.schooltrack.data.canCollectFees
import io.github.ocpabdurrahim.schooltrack.data.canEditStudents
import io.github.ocpabdurrahim.schooltrack.data.canSeeFinance
import io.github.ocpabdurrahim.schooltrack.data.isAdmin
import io.github.ocpabdurrahim.schooltrack.data.isFullAdmin
import kotlinx.coroutines.launch

enum class Screen {
    Home, Profile, Updates, Register, Scan, Students, Student, Children,
    Subjects, ClassRoutine,
    Setup, NewSession, ResetSchool, Backup, Classes, StaffAdmin, Users, StudentEdit, StudentsBatch,
    ExamSetup, MarkEntry, QuickMarks, ScanMarks, Results, ReportCard, Promote, ProgressReport,
    ArchiveStudents, ArchiveResults, ArchiveAttendance, ArchiveFees,
    Routine, SeatPlan, AdmitCards,
    MonthlySheet, LowAttendance, HolidayCalendar, StudentAttendance, StudentResults, StudentFees,
    Certificates, Certificate, IdCard,
    Payroll, PaySalary, SalaryRegister, Payslip,
    Expenses, IncomeExpense,
    FeeSetup, Collect, Receipts, Receipt, Dues,
    Courses, Signups,
}

/**
 * Sign-in gate. The access record — not the account — decides what is shown,
 * exactly as on the web: signing in successfully grants nothing by itself.
 */
@Composable
fun SchoolTrackApp(
    repo: AccessRepository = remember { AccessRepository() },
    /**
     * Which school just accepted a sign-in, so the root can rebuild
     * everything against it. NO DEFAULT: silently dropping this would leave
     * every repository pointed at the previous school.
     */
    onSignedInTo: (SchoolEntry) -> Unit,
) {
    var access by remember { mutableStateOf<Access>(Access.Loading) }
    // A REAL BACK STACK, so the handset's Back button goes back instead of
    // closing the app. Every screen is pushed when it opens and popped when it
    // closes. Home is the floor: there the BackHandler is off and Back belongs
    // to Android again, which leaves the app — what a home screen should do.
    val history = remember { mutableStateListOf(Screen.Home) }
    val screen = history.last()
    fun go(target: Screen) { if (history.last() != target) history.add(target) }
    // A few steps REPLACE the screen they came from: going back from a receipt
    // must not land on the collection form that has already been spent.
    fun replaceWith(target: Screen) { history[history.lastIndex] = target }
    fun back() { if (history.size > 1) history.removeAt(history.lastIndex) }
    fun home() { history.clear(); history.add(Screen.Home) }
    var openStudent by remember { mutableStateOf("") }
    var routineClassId by remember { mutableStateOf("") }
    var studentsGrade by remember { mutableStateOf("") }
    var editStudent by remember { mutableStateOf("") }
    var openReceipt by remember { mutableStateOf("") }
    var openExam by remember { mutableStateOf("") }
    var openDoc by remember { mutableStateOf("") }
    // the register opened from Home should show THIS month, not an empty one
    var openMonth by remember { mutableStateOf(java.time.YearMonth.now().toString()) }
    var openSlip by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()
    // Schools needs one to build a FirebaseApp and to remember the choice.
    val context = LocalContext.current

    suspend fun refresh() {
        access = if (repo.isSignedIn()) repo.resolve() else Access.SignedOut
    }

    LaunchedEffect(Unit) { refresh() }

    // The access record, FOLLOWED rather than read once. A paper given to a
    // teacher who already has the app open now reaches them where they are
    // standing, instead of at their next start; so does losing access.
    //
    // Keyed on the ADDRESS, not the record: a listener that re-sent the same
    // email would otherwise tear itself down and build itself up on every
    // change. Empty for everyone but staff, which is the only kind of person
    // allowed to read `members` at all.
    val staffEmail = (access as? Access.Staff)?.email.orEmpty()
    LaunchedEffect(staffEmail) {
        if (staffEmail.isEmpty()) return@LaunchedEffect
        repo.watchStaff(staffEmail).collect { access = it }
    }

    when (val current = access) {
        is Access.Loading -> LoadingScreen()
        is Access.SignedOut -> SignInScreen(
            // Not repo.signIn: that one talks to the school already chosen,
            // and at this point there may not be one. This asks the schools.
            onSignIn = { email, password ->
                val school = Schools.signInAnywhere(context, email, password)
                    ?: throw NoSchoolForAccount()
                onSignedInTo(school)
                // Still needed when the school did not change: the key above
                // only rebuilds when it does, and this screen must go either
                // way.
                refresh()
            },
            onForgot = { email -> Schools.resetPasswordAnywhere(context, email) },
        )
        else -> {
            // Back goes BACK. Without this the Activity closed instead, which is
            // what "the back button exits the app" meant. On Home it stays off,
            // so Back there leaves the app, as it should.
            BackHandler(enabled = history.size > 1) { back() }

            // Every screen is gated on the access record, not on the previous
            // screen. A guardian may reach only their own children's pages —
            // the rules enforce that server-side as well, but a refused read
            // shows as an error, and a parent should never see one for simply
            // tapping about.
            val isStaff = current is Access.Staff
            val mayOpen: (String) -> Boolean = { id ->
                isStaff || (current is Access.Guardian && id in current.studentIds)
            }

            Column(Modifier.fillMaxSize()) {
                val lang by AppI18n.lang.collectAsState()
                Surface(
                    color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 12.dp, vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(
                            AppI18n.bi("Language", "ভাষা", lang),
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.Medium,
                        )
                        LanguageToggle()
                    }
                }
                HorizontalDivider()
                OfflineSyncBanner()
                Box(Modifier.weight(1f).fillMaxWidth()) {
            when {
                screen == Screen.Scan && current is Access.Staff -> ScanScreen(
                    email = current.email,
                    access = current,
                    onBack = { back() },
                )

                screen == Screen.Register && current is Access.Staff -> RegisterScreen(
                    email = current.email,
                    access = current,
                    onBack = { back() },
                )

                screen == Screen.Students && isStaff -> StudentsScreen(
                    onOpen = { openStudent = it; go(Screen.Student) },
                    onAdd = if (current.canAddOrEditStudents) {
                        { editStudent = ""; go(Screen.StudentEdit) }
                    } else {
                        null
                    },
                    onEdit = if (current.canAddOrEditStudents) {
                        { id -> editStudent = id; go(Screen.StudentEdit) }
                    } else {
                        null
                    },
                    onBack = { back() },
                    canSeeMoney = current.canCollectFees,
                    access = current,
                    initialGrade = studentsGrade,
                )

                screen == Screen.Children && current is Access.Guardian -> ChildrenScreen(
                    studentIds = current.studentIds,
                    onOpen = { openStudent = it; go(Screen.Student) },
                    onBack = { back() },
                )

                screen == Screen.Student && mayOpen(openStudent) -> StudentScreen(
                    onOpenReport = { openExam = it; go(Screen.ReportCard) },
                    onOpenCard = { go(Screen.IdCard) },
                    onOpenAttendance = { go(Screen.StudentAttendance) },
                    onOpenResults = { go(Screen.StudentResults) },
                    onOpenFees = { go(Screen.StudentFees) },
                    isGuardian = current is Access.Guardian,
                    studentId = openStudent,
                    onEdit = if (current.canAddOrEditStudents) {
                        { editStudent = openStudent; go(Screen.StudentEdit) }
                    } else {
                        null
                    },
                    onAddAnother = if (current.canAddOrEditStudents) {
                        { editStudent = ""; replaceWith(Screen.StudentEdit) }
                    } else {
                        null
                    },
                    onBack = { back() },
                    access = current,
                )

                screen == Screen.StudentsBatch && current.canAddOrEditStudents -> StudentsBatchScreen(
                    onOpen = { openStudent = it; go(Screen.Student) },
                    onBack = { back() },
                    access = current,
                )

                screen == Screen.StudentEdit && current.canAddOrEditStudents -> StudentEditScreen(
                    studentId = editStudent,
                    onSaved = { id -> openStudent = id; replaceWith(Screen.Student) },
                    onBack = { back() },
                    email = (current as? Access.Staff)?.email.orEmpty(),
                    access = current,
                )

                screen == Screen.Profile && current is Access.Staff -> ProfileScreen(
                    access = current,
                    onBack = { back() },
                )

                screen == Screen.Subjects && isStaff -> SubjectsScreen(
                    access = current,
                    onOpenRoutine = { routineClassId = ""; go(Screen.ClassRoutine) },
                    onBack = { back() },
                )

                screen == Screen.ClassRoutine && (isStaff || current is Access.Guardian) -> ClassRoutineScreen(
                    access = current,
                    initialClassId = routineClassId,
                    onBack = { back() },
                )

                screen == Screen.Updates -> AppUpdateScreen(
                    onBack = { back() },
                )

                screen == Screen.Collect && current is Access.Staff &&
                    current.canCollectFees -> CollectScreen(
                    email = current.email,
                    access = current,
                    onCollected = { openReceipt = it; replaceWith(Screen.Receipt) },
                    onOpenReceipts = { go(Screen.Receipts) },
                    onOpenDues = { go(Screen.Dues) },
                    onOpenStudentFees = { sid -> openStudent = sid; go(Screen.StudentFees) },
                    onBack = { back() },
                )

                screen == Screen.Receipts && current.canCollectFees -> ReceiptsScreen(
                    access = current,
                    onOpen = { openReceipt = it; go(Screen.Receipt) },
                    onBack = { back() },
                )

                screen == Screen.Receipt && current.canCollectFees -> ReceiptScreen(
                    receiptNo = openReceipt,
                    access = current,
                    onCollectAnother = { replaceWith(Screen.Collect) },
                    onBack = { back() },
                )

                screen == Screen.Dues && current.canCollectFees ->
                    DuesScreen(access = current, onBack = { back() })

                screen == Screen.MarkEntry && isStaff ->
                    MarkEntryScreen(access = current, onBack = { back() })

                screen == Screen.QuickMarks && isStaff ->
                    QuickMarksScreen(access = current, onBack = { back() })

                screen == Screen.ScanMarks && isStaff ->
                    ScanMarksScreen(access = current, onBack = { back() })

                screen == Screen.Promote && current.isAdmin ->
                    PromoteScreen(onBack = { back() })

                screen == Screen.Results && isStaff -> ResultsScreen(
                    isAdmin = current.isAdmin,
                    access = current,
                    onOpenStudent = { openStudent = it; go(Screen.Student) },
                    onEnterMarks = { go(Screen.MarkEntry) },
                    onBack = { back() },
                )

                screen == Screen.ProgressReport && isStaff -> ProgressScreen(
                    access = current,
                    onOpenStudent = { openStudent = it; go(Screen.Student) },
                    onBack = { back() },
                )

                screen == Screen.ArchiveStudents && isStaff -> ArchiveScreen(
                    initialTab = ArchiveTab.STUDENTS,
                    access = current,
                    onOpenStudent = { openStudent = it; go(Screen.Student) },
                    onOpenReport = { ex, sid -> openExam = ex; openStudent = sid; go(Screen.ReportCard) },
                    onOpenReceipt = { openReceipt = it; go(Screen.Receipt) },
                    onBack = { back() },
                )

                screen == Screen.ArchiveResults && isStaff -> ArchiveScreen(
                    initialTab = ArchiveTab.RESULTS,
                    access = current,
                    onOpenStudent = { openStudent = it; go(Screen.Student) },
                    onOpenReport = { ex, sid -> openExam = ex; openStudent = sid; go(Screen.ReportCard) },
                    onOpenReceipt = { openReceipt = it; go(Screen.Receipt) },
                    onBack = { back() },
                )

                screen == Screen.ArchiveAttendance && isStaff -> ArchiveScreen(
                    initialTab = ArchiveTab.ATTENDANCE,
                    access = current,
                    onOpenStudent = { openStudent = it; go(Screen.Student) },
                    onOpenReport = { ex, sid -> openExam = ex; openStudent = sid; go(Screen.ReportCard) },
                    onOpenReceipt = { openReceipt = it; go(Screen.Receipt) },
                    onBack = { back() },
                )

                screen == Screen.ArchiveFees && current.canSeeFinance -> ArchiveScreen(
                    initialTab = ArchiveTab.FEES,
                    access = current,
                    onOpenStudent = { openStudent = it; go(Screen.Student) },
                    onOpenReport = { ex, sid -> openExam = ex; openStudent = sid; go(Screen.ReportCard) },
                    onOpenReceipt = { openReceipt = it; go(Screen.Receipt) },
                    onBack = { back() },
                )

                screen == Screen.ReportCard && mayOpen(openStudent) -> ReportCardScreen(
                    examId = openExam,
                    studentId = openStudent,
                    isGuardian = current is Access.Guardian,
                    onBack = { back() },
                )

                screen == Screen.Certificates && current is Access.Staff &&
                    current.canEditStudents -> CertificatesScreen(
                    email = current.email,
                    onOpen = { openDoc = it; go(Screen.Certificate) },
                    onBack = { back() },
                )

                screen == Screen.Certificate && current.canEditStudents -> CertificateScreen(
                    serialNo = openDoc,
                    onBack = { back() },
                )

                screen == Screen.IdCard && mayOpen(openStudent) -> IdCardScreen(
                    studentId = openStudent,
                    onBack = { back() },
                )

                screen == Screen.Expenses && current is Access.Staff &&
                    current.canSeeFinance -> ExpensesScreen(
                    email = current.email,
                    isAdmin = current.isAdmin,
                    onBack = { back() },
                )

                screen == Screen.IncomeExpense && current.canSeeFinance ->
                    IncomeExpenseScreen(onBack = { back() })

                screen == Screen.Payroll && current.isAdmin ->
                    SalaryStructureScreen(onBack = { back() })

                screen == Screen.PaySalary && current is Access.Staff && current.isAdmin ->
                    PaySalaryScreen(
                        email = current.email,
                        onPaid = { openMonth = it; replaceWith(Screen.SalaryRegister) },
                        onBack = { back() },
                    )

                screen == Screen.SalaryRegister && current.isAdmin -> SalaryRegisterScreen(
                    month = openMonth,
                    onOpenPayslip = { openSlip = it; go(Screen.Payslip) },
                    onBack = { back() },
                )

                screen == Screen.Payslip && current.isAdmin -> PayslipScreen(
                    id = openSlip,
                    onBack = { back() },
                )

                screen == Screen.ExamSetup && current.isAdmin ->
                    ExamsScreen(onBack = { back() })

                screen == Screen.Routine && current.isAdmin ->
                    RoutineScreen(onBack = { back() })

                // the plan is read by whoever is invigilating, not only the office
                screen == Screen.SeatPlan && isStaff ->
                    SeatPlanScreen(onBack = { back() })

                screen == Screen.AdmitCards && current.canEditStudents ->
                    AdmitCardsScreen(onBack = { back() })

                screen == Screen.MonthlySheet && isStaff ->
                    MonthlySheetScreen(access = current, onBack = { back() })

                // a parent opens these for their own child; staff for anyone
                screen == Screen.StudentAttendance && mayOpen(openStudent) ->
                    StudentAttendanceScreen(studentId = openStudent, onBack = { back() })

                screen == Screen.StudentFees && mayOpen(openStudent) ->
                    StudentFeesScreen(studentId = openStudent, onBack = { back() })

                screen == Screen.StudentResults && mayOpen(openStudent) -> StudentResultsScreen(
                    studentId = openStudent,
                    isGuardian = current is Access.Guardian,
                    onOpenReport = { openExam = it; go(Screen.ReportCard) },
                    onBack = { back() },
                )

                screen == Screen.LowAttendance && isStaff -> LowAttendanceScreen(
                    access = current,
                    onOpenStudent = { openStudent = it; go(Screen.Student) },
                    onBack = { back() },
                )

                // the calendar and the weekend decide every percentage, so only
                // the head may change them
                screen == Screen.HolidayCalendar && current.isAdmin ->
                    HolidaysScreen(onBack = { back() })

                screen == Screen.FeeSetup && current.isAdmin ->
                    FeeSetupScreen(onBack = { back() })

                screen == Screen.Setup && current.isAdmin ->
                    SchoolSetupScreen(
                        onBack = { back() },
                        onReset = { go(Screen.ResetSchool) },
                        onNewSession = { go(Screen.NewSession) },
                    )

                screen == Screen.NewSession && current.isAdmin ->
                    NewSessionScreen(
                        onBack = { back() },
                        onOpenPromote = { go(Screen.Promote) },
                    )

                screen == Screen.ResetSchool && current.isAdmin ->
                    ResetSchoolScreen(onBack = { back() })

                screen == Screen.Backup && current.isAdmin ->
                    BackupScreen(onBack = { back() })

                screen == Screen.Classes && current.isAdmin ->
                    ClassesScreen(onBack = { back() })

                screen == Screen.StaffAdmin && current.isAdmin ->
                    StaffScreen(
                        onBack = { back() },
                        email = (current as? Access.Staff)?.email.orEmpty(),
                    )

                screen == Screen.Users && current.isAdmin ->
                    UsersScreen(onBack = { back() }, canRemoveUsers = current.isFullAdmin)

                screen == Screen.Courses && current.isAdmin ->
                    CoursesScreen(onBack = { back() })

                // canEditStudents, not isAdmin: ADMIN and OFFICE, the same
                // pair the rules let read courseSignups. The office rings.
                screen == Screen.Signups && current.canEditStudents ->
                    SignupsScreen(onBack = { back() }, isAdmin = current.isAdmin)

                else -> HomeScreen(
                    access = current,
                    onOpenRegister = { go(Screen.Register) },
                    onOpenScan = { go(Screen.Scan) },
                    onOpenStudents = { studentsGrade = ""; go(Screen.Students) },
                    onOpenGrade = { grade -> studentsGrade = grade; go(Screen.Students) },
                    onOpenChildren = { go(Screen.Children) },
                    onOpen = { target ->
                        // "Add a student" in the menu is always a NEW one: without
                        // this it would reopen whoever was edited last.
                        if (target == Screen.StudentEdit) editStudent = ""
                        if (target == Screen.ClassRoutine) routineClassId = ""
                        if (target == Screen.Students) studentsGrade = ""
                        go(target)
                    },
                    // the dashboard opens a child straight from its card
                    onOpenStudent = { openStudent = it; go(Screen.Student) },
                    onOpenAttendance = { openStudent = it; go(Screen.StudentAttendance) },
                    onOpenResults = { openStudent = it; go(Screen.StudentResults) },
                    onOpenFees = { openStudent = it; go(Screen.StudentFees) },
                    onOpenRoutine = { cid -> routineClassId = cid; go(Screen.ClassRoutine) },
                    onSignOut = {
                        repo.signOut()
                        home()
                        scope.launch { refresh() }
                    },
                )
            }
                }
            }
        }
    }
}

package io.github.ocpabdurrahim.schooltrack.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.DrawerValue
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalDrawerSheet
import androidx.compose.material3.ModalNavigationDrawer
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.rememberDrawerState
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
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import io.github.ocpabdurrahim.schooltrack.SchoolTrackApp
import io.github.ocpabdurrahim.schooltrack.data.Access
import io.github.ocpabdurrahim.schooltrack.data.AppI18n
import io.github.ocpabdurrahim.schooltrack.data.AppLang
import io.github.ocpabdurrahim.schooltrack.data.classLabelFor
import io.github.ocpabdurrahim.schooltrack.update.UpdateState
import io.github.ocpabdurrahim.schooltrack.data.Schools
import io.github.ocpabdurrahim.schooltrack.data.JoinRequest
import io.github.ocpabdurrahim.schooltrack.data.JoinRequestRepository
import io.github.ocpabdurrahim.schooltrack.data.faultInRequest
import io.github.ocpabdurrahim.schooltrack.data.AdminRepository
import io.github.ocpabdurrahim.schooltrack.data.AttendanceSummary
import io.github.ocpabdurrahim.schooltrack.data.DashboardRepository
import io.github.ocpabdurrahim.schooltrack.data.DayKind
import io.github.ocpabdurrahim.schooltrack.data.MoneySnapshot
import io.github.ocpabdurrahim.schooltrack.data.PeopleRepository
import io.github.ocpabdurrahim.schooltrack.data.SchoolStats
import io.github.ocpabdurrahim.schooltrack.data.StudentBreakdown
import io.github.ocpabdurrahim.schooltrack.data.StudentDetail
import io.github.ocpabdurrahim.schooltrack.data.TrendDay
import io.github.ocpabdurrahim.schooltrack.data.canCollectFees
import io.github.ocpabdurrahim.schooltrack.data.canEditStudents
import io.github.ocpabdurrahim.schooltrack.data.canSeeFinance
import io.github.ocpabdurrahim.schooltrack.data.isAdmin
import io.github.ocpabdurrahim.schooltrack.data.isClassTeacherRole
import io.github.ocpabdurrahim.schooltrack.data.longDate
import io.github.ocpabdurrahim.schooltrack.data.longMonth
import io.github.ocpabdurrahim.schooltrack.data.money
import io.github.ocpabdurrahim.schooltrack.data.percentOf
import io.github.ocpabdurrahim.schooltrack.data.roleLabel
import io.github.ocpabdurrahim.schooltrack.data.trendSummary
import kotlinx.coroutines.launch
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * The dashboard — the Compose twin of web/src/pages/Home.tsx.
 *
 * Every panel is independent and renders only from figures that actually came
 * back. A teacher cannot read the staff collection or a payment, so those
 * panels are ABSENT for them — not empty, and not an error. A zero on a
 * dashboard is a claim ("nothing was collected today"), and making that claim
 * because the read was refused is worse than showing nothing at all.
 */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun HomeScreen(
    access: Access,
    onOpenRegister: () -> Unit,
    onOpenScan: () -> Unit,
    onOpenStudents: () -> Unit,
    onOpenGrade: (String) -> Unit = {},
    onOpenChildren: () -> Unit,
    onOpen: (Screen) -> Unit,
    onOpenStudent: (String) -> Unit,
    onOpenAttendance: (String) -> Unit,
    onOpenResults: (String) -> Unit,
    onOpenFees: (String) -> Unit,
    onOpenRoutine: (String) -> Unit = {},
    onSignOut: () -> Unit,
    people: PeopleRepository = remember { PeopleRepository() },
    admin: AdminRepository = remember { AdminRepository() },
    dash: DashboardRepository = remember { DashboardRepository() },
) {
    var schoolName by remember { mutableStateOf("") }
    var schoolBn by remember { mutableStateOf("") }
    var session by remember { mutableStateOf("") }
    var today by remember { mutableStateOf("") }
    var stats by remember { mutableStateOf<SchoolStats?>(null) }
    var breakdown by remember { mutableStateOf<StudentBreakdown?>(null) }
    var trend by remember { mutableStateOf<List<TrendDay>?>(null) }
    var cash by remember { mutableStateOf<MoneySnapshot?>(null) }
    var children by remember { mutableStateOf<List<Pair<StudentDetail, AttendanceSummary>>?>(null) }
    var loading by remember { mutableStateOf(true) }

    LaunchedEffect(access) {
        loading = true
        today = dash.today()
        // The name comes from settings/school, which an administrator edits in
        // the app. Nothing is hardcoded: this app is not tied to one school.
        admin.getSettings()?.let {
            schoolName = it.instituteName
            schoolBn = it.instituteNameBn.orEmpty()
            session = it.sessionLabel.orEmpty()
        }

        if (access is Access.Staff) {
            stats = try { people.schoolStats() } catch (_: Exception) { null }
            breakdown = try { dash.studentBreakdown() } catch (_: Exception) { null }
            trend = try { dash.attendanceTrend() } catch (_: Exception) { null }
            cash = if (access.canSeeFinance) {
                try { dash.moneySnapshot() } catch (_: Exception) { null }
            } else {
                null
            }
        }
        if (access is Access.Guardian) {
            children = access.studentIds.mapNotNull { id ->
                try {
                    people.getStudent(id)?.let { it to people.attendanceFor(id, people.startOfMonth()) }
                } catch (_: Exception) {
                    null
                }
            }
        }
        loading = false
    }

    val money = access.canSeeFinance
    val canCollect = access.canCollectFees
    val records = access.canEditStudents
    val admins = access.isAdmin
    val staff = access is Access.Staff

    val groups = menuFor(access)
    val lang by AppI18n.lang.collectAsState()
    val displaySchoolName = AppI18n.schoolNameFor(
        schoolName.ifBlank { Schools.chosen?.name }.orEmpty(),
        schoolBn,
        lang,
    )
    val drawer = rememberDrawerState(DrawerValue.Closed)
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val updater = (context.applicationContext as? SchoolTrackApp)?.updater
    val updateState by (updater?.state?.collectAsState() ?: remember { mutableStateOf(UpdateState.Idle) })

    // Back closes the drawer. This version of ModalNavigationDrawer does not do
    // it for us, so Back with the menu open left the app instead -- from the
    // dashboard there is nothing behind it. Composed deeper than the app's own
    // handler, so it wins while the drawer is open.
    BackHandler(enabled = drawer.isOpen) { scope.launch { drawer.close() } }

    ModalNavigationDrawer(
        drawerState = drawer,
        // A guardian has no menu at all, and a drawer that opens empty when the
        // screen is swiped is just a puzzle.
        gesturesEnabled = groups.isNotEmpty(),
        drawerContent = {
            MenuSheet(
                groups = groups,
                school = displaySchoolName,
                session = session,
                onPick = { target ->
                    scope.launch { drawer.close() }
                    onOpen(target)
                },
            )
        },
    ) {
    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        topBar = {
            TopAppBar(
                title = {
                    // Who you are signed in as, under the name of the app --
                    // the web app's top bar says the same thing. It matters
                    // more than it used to: marks are scoped to a teacher's own
                    // papers and a register to their own section, so "why can't
                    // I see Class 8?" is usually answered by the account rather
                    // than by the data. Falls back to the address, so it is
                    // never a blank line.
                    val who = when (access) {
                        is Access.Staff -> access.name.ifBlank { access.email }
                        is Access.Guardian -> access.name.ifBlank { access.email }
                        else -> ""
                    }
                    Column {
                        // THE SCHOOL, not the product. One app now opens two
                        // schools that look identical, and the only thing that
                        // distinguishes a fee recorded in the right place from
                        // one recorded in the wrong place is a line of text at
                        // the top. The product name is on the sign-in screen
                        // and the launcher; it does not need saying twice.
                        Text(
                            displaySchoolName.ifBlank { "SchoolTrack" },
                            fontWeight = FontWeight.Bold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        val sub = listOfNotNull(
                            session.trim().takeIf { it.isNotEmpty() }?.let { AppI18n.tr("Session $it", lang) },
                            who.takeIf { it.isNotEmpty() },
                        ).joinToString(" · ")
                        if (sub.isNotEmpty()) {
                            Text(
                                sub,
                                style = MaterialTheme.typography.bodySmall,
                                color = Muted,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                },
                navigationIcon = {
                    if (groups.isNotEmpty()) {
                        IconButton(onClick = { scope.launch { drawer.open() } }) {
                            Column(
                                Modifier.size(18.dp),
                                verticalArrangement = Arrangement.spacedBy(3.dp),
                            ) {
                                repeat(3) {
                                    Box(
                                        Modifier
                                            .fillMaxWidth()
                                            .height(2.dp)
                                            .clip(RoundedCornerShape(2.dp))
                                            .background(InkSoft),
                                    )
                                }
                            }
                        }
                    }
                },
                actions = {
                    // "Switch school" used to sit above Sign out, because the
                    // school was a choice made before the password and
                    // switching it kept both sessions. The school is no longer
                    // chosen at all -- it follows from who signs in -- so the
                    // way to the other school is to sign out and sign in as
                    // somebody who belongs there, which is what the menu now
                    // offers and all it needs to.
                    var menuOpen by remember { mutableStateOf(false) }
                    TextButton(onClick = { menuOpen = true }) {
                        Text("\u22EE", color = Muted, style = MaterialTheme.typography.titleMedium)
                    }
                    DropdownMenu(expanded = menuOpen, onDismissRequest = { menuOpen = false }) {
                        if (staff) {
                            DropdownMenuItem(
                                text = { Text(AppI18n.bi("My profile", "আমার প্রোফাইল", lang)) },
                                onClick = { menuOpen = false; onOpen(Screen.Profile) },
                            )
                        }
                        DropdownMenuItem(
                            text = { Text(AppI18n.bi("App update", "অ্যাপ আপডেট", lang)) },
                            onClick = { menuOpen = false; onOpen(Screen.Updates) },
                        )
                        DropdownMenuItem(
                            text = { Text(AppI18n.tr("Sign out", lang)) },
                            onClick = { menuOpen = false; onSignOut() },
                        )
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = Color.White,
                    titleContentColor = Ink,
                ),
            )
        },
    ) { bars ->
    Column(
        Modifier
            .fillMaxSize()
            .padding(bars)
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Hero(
            school = displaySchoolName,
            session = session,
            today = today,
            access = access,
        )

        if (updater != null && (
                updateState is UpdateState.Downloading ||
                    updateState is UpdateState.Ready ||
                    updateState is UpdateState.Installing
                )
        ) {
            SectionCard(AppI18n.bi("APP UPDATE", "অ্যাপ আপডেট", lang)) {
                when (val st = updateState) {
                    is UpdateState.Downloading -> {
                        val pct = (st.progress * 100).toInt()
                        Text(
                            AppI18n.bi(
                                "Downloading SchoolTrack ${st.release.version} ($pct%)…",
                                "SchoolTrack ${AppI18n.fmtNum(st.release.version, lang)} ডাউনলোড হচ্ছে (${AppI18n.fmtNum(pct, lang)}%)…",
                                lang,
                            ),
                            style = MaterialTheme.typography.bodyMedium,
                        )
                    }
                    is UpdateState.Installing -> {
                        Text(
                            AppI18n.bi(
                                "Installing SchoolTrack ${st.release.version}…",
                                "SchoolTrack ${AppI18n.fmtNum(st.release.version, lang)} ইনস্টল হচ্ছে…",
                                lang,
                            ),
                            style = MaterialTheme.typography.bodyMedium,
                        )
                    }
                    is UpdateState.Ready -> {
                        Text(
                            AppI18n.bi(
                                "SchoolTrack ${st.release.version} is ready",
                                "SchoolTrack ${AppI18n.fmtNum(st.release.version, lang)} প্রস্তুত",
                                lang,
                            ),
                            style = MaterialTheme.typography.bodyMedium,
                            fontWeight = FontWeight.SemiBold,
                        )
                        if (!updater.canInstall()) {
                            Text(
                                AppI18n.bi(
                                    "Allow SchoolTrack to install updates once so updates can install automatically.",
                                    "স্বয়ংক্রিয়ভাবে আপডেট ইনস্টল করতে SchoolTrack-কে একবার অনুমতি দিন।",
                                    lang,
                                ),
                                style = MaterialTheme.typography.bodySmall,
                                color = Muted,
                                modifier = Modifier.padding(top = 4.dp),
                            )
                            Button(
                                onClick = { updater.openInstallPermissionSettings() },
                                modifier = Modifier.padding(top = 8.dp),
                            ) { Text(AppI18n.bi("Allow updates in Settings", "সেটিংসে আপডেট অনুমতি দিন", lang)) }
                        } else {
                            Text(
                                if (updater.mayInstallSilently()) {
                                    AppI18n.bi(
                                        "Will install automatically in the background when you leave the app.",
                                        "আপনি অ্যাপ থেকে বের হলে স্বয়ংক্রিয়ভাবে ব্যাকগ্রাউন্ডে ইনস্টল হবে।",
                                        lang,
                                    )
                                } else {
                                    AppI18n.bi(
                                        "Tap Install now once — after that, future updates install automatically.",
                                        "একবার 'এখনই ইনস্টল করুন' চাপুন — এরপর ভবিষ্যতের আপডেট স্বয়ংক্রিয়ভাবে ইনস্টল হবে।",
                                        lang,
                                    )
                                },
                                style = MaterialTheme.typography.bodySmall,
                                color = Muted,
                                modifier = Modifier.padding(top = 4.dp),
                            )
                            Button(
                                onClick = { updater.installNow() },
                                modifier = Modifier.padding(top = 8.dp),
                            ) { Text(AppI18n.bi("Install now", "এখনই ইনস্টল করুন", lang)) }
                        }
                    }
                    else -> Unit
                }
            }
        }

        if (access is Access.None) {
            AskForAccess(access.email)
        }

        if (staff) {
            AttendanceToday(
                stats = stats,
                loading = loading && stats == null,
                onOpenRegister = onOpenRegister,
                onOpenScan = onOpenScan,
            )

            SchoolFigures(
                stats = stats,
                cash = cash,
                onOpenStudents = onOpenStudents,
                onOpenStaff = if (admins) { { onOpen(Screen.StaffAdmin) } } else null,
                onOpenClasses = if (admins) { { onOpen(Screen.Classes) } } else null,
                onOpenReceipts = if (canCollect) { { onOpen(Screen.Receipts) } } else null,
            )

            StudentDetailsCard(
                breakdown = breakdown,
                loading = loading && breakdown == null,
                onOpenStudents = onOpenStudents,
                onOpenGrade = onOpenGrade,
            )

            trend?.let { TrendCard(it, today) }
            cash?.let { MoneyCard(it, onOpen) }

            SectionCard(AppI18n.bi("GO STRAIGHT TO", "সরাসরি যান", lang)) {
                ButtonGrid(
                    buildList {
                        add(AppI18n.tr("My profile", lang) to { onOpen(Screen.Profile) })
                        add(AppI18n.tr("App update", lang) to { onOpen(Screen.Updates) })
                        if (records || access.isClassTeacherRole) {
                            add(AppI18n.tr("Add student", lang) to { onOpen(Screen.StudentEdit) })
                        }
                        add(AppI18n.tr("Mark attendance", lang) to onOpenRegister)
                        add(AppI18n.tr("Scan ID cards", lang) to onOpenScan)
                        add(AppI18n.tr("Monthly sheet", lang) to { onOpen(Screen.MonthlySheet) })
                        if (canCollect) add(AppI18n.tr("Collect fee", lang) to { onOpen(Screen.Collect) })
                        if (canCollect) add(AppI18n.tr("Dues", lang) to { onOpen(Screen.Dues) })
                        add(AppI18n.tr("Enter marks", lang) to { onOpen(Screen.MarkEntry) })
                        add(AppI18n.tr("Subjects", lang) to { onOpen(Screen.Subjects) })
                        add(AppI18n.tr("Class routine", lang) to { onOpen(Screen.ClassRoutine) })
                        add(AppI18n.tr("Results", lang) to { onOpen(Screen.Results) })
                        if (records) add(AppI18n.tr("Certificates", lang) to { onOpen(Screen.Certificates) })
                        if (admins) add(AppI18n.tr("Pay salary", lang) to { onOpen(Screen.PaySalary) })
                        if (admins) add(AppI18n.tr("Setup", lang) to { onOpen(Screen.Setup) })
                    },
                    filled = true,
                )
            }
        }

        if (access is Access.Guardian) {
            children?.forEach { (student, month) ->
                val childName = AppI18n.studentDisplayName(student.fullName, student.fullNameBn, lang)
                val secPart = student.section.trim().takeIf { it.isNotEmpty() }
                    ?.let { " - ${AppI18n.fmtNum(it, lang)}" }.orEmpty()
                SectionCard(
                    title = if (lang == AppLang.EN) childName.uppercase() else childName,
                    action = {
                        TextButton(onClick = { onOpenAttendance(student.studentId) }) {
                            Text(AppI18n.bi("Report", "রিপোর্ট", lang))
                        }
                    },
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Ring(month.percent?.roundToInt())
                        Spacer(Modifier.width(18.dp))
                        Column(Modifier.weight(1f)) {
                            Legend(AppI18n.tr("Present", lang), AppI18n.fmtNum(month.present, lang), Green)
                            Legend(
                                AppI18n.tr("Absent", lang),
                                AppI18n.fmtNum(max(0, month.marked - month.present), lang),
                                Bad,
                            )
                            Text(
                                "${AppI18n.trClassName(student.className, lang)}$secPart · ${AppI18n.tr("Roll", lang)} ${AppI18n.fmtNum(student.rollNo, lang)}",
                                style = MaterialTheme.typography.bodySmall,
                                color = Muted,
                                modifier = Modifier.padding(top = 6.dp),
                            )
                            Text(
                                if (month.marked == 0) {
                                    AppI18n.bi(
                                        "No days marked this month yet.",
                                        "এই মাসে এখনও কোনো দিনের হাজিরা নেওয়া হয়নি।",
                                        lang,
                                    )
                                } else {
                                    AppI18n.bi(
                                        "${month.marked} day${if (month.marked == 1) "" else "s"} marked this month.",
                                        "এই মাসে ${AppI18n.fmtNum(month.marked, lang)} দিন হাজিরা নেওয়া হয়েছে।",
                                        lang,
                                    )
                                },
                                style = MaterialTheme.typography.bodySmall,
                                color = Muted,
                            )

                        }
                    }

                    // Below the ring, not beside it: three links in the narrow
                    // column next to a 112dp ring ran off the side of the card.
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                        TextButton(
                            onClick = { onOpenResults(student.studentId) },
                            contentPadding = PaddingValues(0.dp),
                        ) { Text(AppI18n.tr("Results", lang)) }
                        TextButton(
                            onClick = { onOpenFees(student.studentId) },
                            contentPadding = PaddingValues(0.dp),
                        ) { Text(AppI18n.tr("Fees", lang)) }
                        TextButton(
                            onClick = { onOpenRoutine(student.classId) },
                            contentPadding = PaddingValues(0.dp),
                        ) { Text(AppI18n.bi("Routine", "রুটিন", lang)) }
                        TextButton(
                            onClick = { onOpenStudent(student.studentId) },
                            contentPadding = PaddingValues(0.dp),
                        ) { Text(AppI18n.bi("Student details", "শিক্ষার্থীর তথ্য", lang)) }
                    }
                }
            }
            if (children?.isEmpty() == true) {
                SectionCard(AppI18n.bi("MY CHILDREN", "আমার সন্তানেরা", lang)) {
                    Text(
                        AppI18n.bi(
                            "No student records are linked to this account yet.",
                            "এই অ্যাকাউন্টের সাথে এখনও কোনো শিক্ষার্থীর তথ্য যুক্ত হয়নি।",
                            lang,
                        ),
                        style = MaterialTheme.typography.bodyMedium,
                        color = Muted,
                    )
                }
            }
            SectionCard(AppI18n.bi("GO STRAIGHT TO", "সরাসরি যান", lang)) {
                ButtonGrid(listOf(AppI18n.tr("My children", lang) to onOpenChildren), filled = true)
            }
        }

        Spacer(Modifier.height(16.dp))
    }
    }
    }
}

/* -------------------------------------------------------------------------
   the band at the top
   ------------------------------------------------------------------------- */

@Composable
private fun Hero(
    school: String,
    session: String,
    today: String,
    access: Access,
) {
    val lang by AppI18n.lang.collectAsState()
    Box(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(18.dp))
            .background(Brush.linearGradient(listOf(GreenDarkest, Green, GreenBright)))
            .padding(20.dp),
    ) {
        Column {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    Modifier
                        .size(48.dp)
                        .clip(RoundedCornerShape(14.dp))
                        .background(Color.White.copy(alpha = 0.16f)),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        initialsOf(school.ifEmpty { "School" }),
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                        color = Color.White,
                    )
                }
                Spacer(Modifier.width(14.dp))
                Column(Modifier.weight(1f)) {
                    Text(
                        school.ifEmpty { "SchoolTrack" },
                        style = MaterialTheme.typography.titleLarge,
                        fontWeight = FontWeight.Bold,
                        color = Color.White,
                    )
                    Text(
                        listOfNotNull(
                            session.takeIf { it.isNotBlank() }?.let { AppI18n.fmtNum(it, lang) },
                            today.takeIf { it.isNotEmpty() }?.let { fmtLongDate(it, lang) },
                        ).joinToString(" · "),
                        style = MaterialTheme.typography.bodySmall,
                        color = Color.White.copy(alpha = 0.85f),
                    )
                }
            }

            Row(
                Modifier.fillMaxWidth().padding(top = 14.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                val label = when (access) {
                    is Access.Staff -> AppI18n.tr(roleLabel(access.role), lang)
                    is Access.Guardian -> AppI18n.bi(
                        "Guardian · ${access.studentIds.size} student${if (access.studentIds.size == 1) "" else "s"}",
                        "অভিভাবক · ${AppI18n.fmtNum(access.studentIds.size, lang)} জন শিক্ষার্থী",
                        lang,
                    )
                    else -> AppI18n.bi("No access", "অনুমতি নেই", lang)
                }
                Box(
                    Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .background(Color.White.copy(alpha = 0.18f))
                        .padding(horizontal = 12.dp, vertical = 5.dp),
                ) {
                    Text(
                        label,
                        style = MaterialTheme.typography.labelMedium,
                        color = Color.White,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
                Spacer(Modifier.weight(1f))
                val who = when (access) {
                    is Access.Staff -> access.name
                    is Access.Guardian -> access.name
                    is Access.None -> access.email
                    else -> ""
                }
                // Sign out is in the bar above, on this screen and every other
                Text(
                    who,
                    style = MaterialTheme.typography.bodySmall,
                    color = Color.White.copy(alpha = 0.85f),
                )
            }
        }
    }
}

/** "Matkhola ML High School" → "MM". Two letters fit the square; three crowd it. */
internal fun initialsOf(name: String): String {
    val words = name.trim().split(Regex("\\s+")).filter { it.any(Char::isLetterOrDigit) }
    return when {
        words.isEmpty() -> "S"
        words.size == 1 -> words[0].take(2).uppercase()
        else -> (words.first().first().toString() + words.last().first()).uppercase()
    }
}

/* -------------------------------------------------------------------------
   today's attendance
   ------------------------------------------------------------------------- */

@Composable
private fun AttendanceToday(
    stats: SchoolStats?,
    loading: Boolean,
    onOpenRegister: () -> Unit,
    onOpenScan: () -> Unit,
) {
    val lang by AppI18n.lang.collectAsState()
    if (loading) {
        SectionCard(AppI18n.bi("ATTENDANCE TODAY", "আজকের উপস্থিতি", lang)) {
            Text(AppI18n.tr("Loading…", lang), style = MaterialTheme.typography.bodyMedium, color = Muted)
        }
        return
    }
    if (stats == null) return

    val marked = stats.markedToday ?: 0
    val present = stats.presentToday ?: 0
    val absent = max(0, marked - present)
    // Unmarked is the rest of the roll — known only when the student count came
    // back, and never counted as absent.
    val unmarked = stats.students?.let { max(0, it - marked) }

    SectionCard(
        title = AppI18n.bi("ATTENDANCE TODAY", "আজকের উপস্থিতি", lang),
        action = { TextButton(onClick = onOpenRegister) { Text(AppI18n.bi("Register", "হাজিরা খাতা", lang)) } },
    ) {
        if (!stats.takenToday && marked == 0) {
            Box(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(10.dp))
                    .background(AmberSoft)
                    .padding(14.dp),
            ) {
                Text(
                    AppI18n.bi("Not taken yet today.", "আজ এখনও হাজিরা নেওয়া হয়নি।", lang),
                    style = MaterialTheme.typography.bodyMedium,
                    color = Amber,
                    fontWeight = FontWeight.SemiBold,
                )
            }
            ButtonGrid(
                listOf(
                    AppI18n.tr("Scan ID cards", lang) to onOpenScan,
                    AppI18n.bi("Mark the register", "উপস্থিতি নিন", lang) to onOpenRegister,
                ),
                filled = true,
            )
        } else {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Ring(percentOf(present, marked))
                Spacer(Modifier.width(18.dp))
                Column(Modifier.weight(1f)) {
                    Legend(AppI18n.tr("Present", lang), AppI18n.fmtNum(present, lang), Green)
                    Legend(AppI18n.tr("Absent", lang), AppI18n.fmtNum(absent, lang), Bad)
                    if (unmarked != null) {
                        Legend(
                            AppI18n.bi("Not marked", "নেওয়া হয়নি", lang),
                            AppI18n.fmtNum(unmarked, lang),
                            Line,
                        )
                    }
                    if (unmarked != null && unmarked > 0) {
                        Text(
                            AppI18n.bi(
                                "$unmarked still to mark.",
                                "আরও ${AppI18n.fmtNum(unmarked, lang)} জনের হাজিরা বাকি।",
                                lang,
                            ),
                            style = MaterialTheme.typography.bodySmall,
                            color = Muted,
                            modifier = Modifier.padding(top = 6.dp),
                        )
                    }
                }
            }
        }
    }
}

/** A donut. Nothing marked draws no figure at all, rather than a zero. */
@Composable
private fun Ring(percent: Int?, diameter: Dp = 112.dp) {
    val lang by AppI18n.lang.collectAsState()
    val poor = percent != null && percent < 75
    val arc = if (poor) Bad else Green

    Box(Modifier.size(diameter), contentAlignment = Alignment.Center) {
        Canvas(Modifier.fillMaxSize()) {
            val width = 13.dp.toPx()
            val inset = width / 2
            val box = Size(size.width - width, size.height - width)
            drawArc(
                color = Line,
                startAngle = -90f,
                sweepAngle = 360f,
                useCenter = false,
                topLeft = Offset(inset, inset),
                size = box,
                style = Stroke(width),
            )
            if (percent != null && percent > 0) {
                drawArc(
                    color = arc,
                    startAngle = -90f,
                    sweepAngle = 360f * percent / 100f,
                    useCenter = false,
                    topLeft = Offset(inset, inset),
                    size = box,
                    style = Stroke(width, cap = StrokeCap.Round),
                )
            }
        }
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(
                if (percent == null) "—" else "${AppI18n.fmtNum(percent, lang)}%",
                style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.Bold,
                color = arc,
            )
            Text(AppI18n.bi("PRESENT", "উপস্থিত", lang), style = MaterialTheme.typography.labelSmall, color = Muted)
        }
    }
}

@Composable
private fun Legend(label: String, value: String, dot: Color) {
    Row(
        Modifier.fillMaxWidth().padding(vertical = 3.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(9.dp).clip(RoundedCornerShape(3.dp)).background(dot))
        Spacer(Modifier.width(9.dp))
        Text(label, style = MaterialTheme.typography.bodyMedium)
        Spacer(Modifier.weight(1f))
        Text(value, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Bold)
    }
}

/* -------------------------------------------------------------------------
   the figures
   ------------------------------------------------------------------------- */

@Composable
private fun SchoolFigures(
    stats: SchoolStats?,
    cash: MoneySnapshot?,
    onOpenStudents: () -> Unit,
    onOpenStaff: (() -> Unit)?,
    onOpenClasses: (() -> Unit)?,
    onOpenReceipts: (() -> Unit)?,
) {
    val figLang by AppI18n.lang.collectAsState()
    // A refused count is left out of the row completely; it is not a zero.
    val figures = buildList {
        stats?.students?.let { add(Figure(AppI18n.tr("Students", figLang).uppercase(), AppI18n.fmtNum(it, figLang), AppI18n.bi("on the roll", "তালিকাভুক্ত", figLang), onOpenStudents)) }
        stats?.staff?.let { add(Figure(AppI18n.tr("Staff", figLang).uppercase(), AppI18n.fmtNum(it, figLang), AppI18n.bi("teaching and office", "শিক্ষক ও কর্মচারী", figLang), onOpenStaff)) }
        stats?.classes?.let { add(Figure(AppI18n.bi("SECTIONS", "শাখা", figLang), AppI18n.fmtNum(it, figLang), AppI18n.tr("Classes and sections", figLang), onOpenClasses)) }
        cash?.let {
            add(
                Figure(
                    AppI18n.bi("TODAY'S FEES", "আজকের আদায়", figLang),
                    AppI18n.fmtNum(money(it.collectedToday), figLang),
                    AppI18n.bi(
                        "${it.receipts} receipt${if (it.receipts == 1) "" else "s"} this month",
                        "এই মাসে ${AppI18n.fmtNum(it.receipts, figLang)}টি রসিদ",
                        figLang,
                    ),
                    onOpenReceipts,
                ),
            )
        }
    }
    if (figures.isEmpty()) return

    SectionCard(AppI18n.bi("THE SCHOOL", "বিদ্যালয়", figLang)) {
        figures.chunked(2).forEach { row ->
            Row(
                Modifier.fillMaxWidth().padding(bottom = 10.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                row.forEach { FigureCard(it, Modifier.weight(1f)) }
                if (row.size == 1) Spacer(Modifier.weight(1f))
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun StudentDetailsCard(
    breakdown: StudentBreakdown?,
    loading: Boolean,
    onOpenStudents: () -> Unit,
    onOpenGrade: (String) -> Unit = {},
) {
    val lang by AppI18n.lang.collectAsState()
    if (loading) {
        SectionCard(AppI18n.bi("STUDENT DETAILS", "শিক্ষার্থীদের বিবরণ", lang)) {
            Text(AppI18n.tr("Loading…", lang), style = MaterialTheme.typography.bodyMedium, color = Muted)
        }
        return
    }
    if (breakdown == null || breakdown.classes.isEmpty()) return

    val total = breakdown.overall.total
    val pct: (Int) -> Int = { part -> if (total > 0) (part * 100.0 / total).roundToInt() else 0 }

    SectionCard(
        title = AppI18n.bi("STUDENT DETAILS", "শিক্ষার্থীদের বিবরণ", lang),
        action = {
            TextButton(onClick = onOpenStudents) {
                Text(AppI18n.bi("Students", "শিক্ষার্থী", lang))
            }
        },
    ) {
        val summaryFigures = buildList {
            add(
                Figure(
                    AppI18n.bi("TOTAL", "মোট", lang),
                    AppI18n.fmtNum(breakdown.overall.total, lang),
                    AppI18n.bi("active on roll", "সক্রিয় শিক্ষার্থী", lang),
                    onOpenStudents,
                ),
            )
            add(
                Figure(
                    AppI18n.bi("BOYS", "ছাত্র", lang),
                    AppI18n.fmtNum(breakdown.overall.boys, lang),
                    "${AppI18n.fmtNum(pct(breakdown.overall.boys), lang)}%",
                    onOpenStudents,
                ),
            )
            add(
                Figure(
                    AppI18n.bi("GIRLS", "ছাত্রী", lang),
                    AppI18n.fmtNum(breakdown.overall.girls, lang),
                    "${AppI18n.fmtNum(pct(breakdown.overall.girls), lang)}%",
                    onOpenStudents,
                ),
            )
            if (breakdown.overall.other > 0) {
                add(
                    Figure(
                        AppI18n.bi("UNSPECIFIED", "অনির্ধারিত", lang),
                        AppI18n.fmtNum(breakdown.overall.other, lang),
                        AppI18n.bi("gender missing", "লিঙ্গ নেই", lang),
                        onOpenStudents,
                    ),
                )
            }
        }
        summaryFigures.chunked(2).forEach { row ->
            Row(
                Modifier.fillMaxWidth().padding(bottom = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                row.forEach { FigureCard(it, Modifier.weight(1f)) }
                if (row.size == 1) Spacer(Modifier.weight(1f))
            }
        }

        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            val cardShape = RoundedCornerShape(12.dp)
            breakdown.classes.forEach { cls ->
                Column(
                    Modifier
                        .fillMaxWidth()
                        .clip(cardShape)
                        .background(Color.White)
                        .border(BorderStroke(1.dp, Line), cardShape)
                        .clickable { onOpenGrade(cls.className) }
                        .padding(14.dp),
                ) {
                    Row(
                        Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            AppI18n.trClassName(cls.className, lang),
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.weight(1f),
                        )
                        Text(
                            AppI18n.fmtNum(cls.counts.total, lang),
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold,
                            color = Green,
                        )
                    }

                    FlowRow(
                        Modifier.fillMaxWidth().padding(top = 6.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        GenderBadge(
                            "${AppI18n.bi("Boys", "ছাত্র", lang)}: ${AppI18n.fmtNum(cls.counts.boys, lang)}",
                            Color(0xFFEBF5FF),
                            Color(0xFF175CD3),
                        )
                        GenderBadge(
                            "${AppI18n.bi("Girls", "ছাত্রী", lang)}: ${AppI18n.fmtNum(cls.counts.girls, lang)}",
                            Color(0xFFFCE7F3),
                            Color(0xFFBE185D),
                        )
                        if (cls.counts.other > 0) {
                            GenderBadge(
                                "${AppI18n.bi("Other", "অন্যান্য", lang)}: ${AppI18n.fmtNum(cls.counts.other, lang)}",
                                LineSoft,
                                InkSoft,
                            )
                        }
                    }

                    if (cls.hasGroups && cls.groups.isNotEmpty()) {
                        HorizontalDivider(Modifier.padding(vertical = 8.dp), color = LineSoft)
                        Text(
                            AppI18n.bi("BY GROUP", "বিভাগভিত্তিক", lang),
                            style = MaterialTheme.typography.labelSmall,
                            color = Muted,
                            modifier = Modifier.padding(bottom = 4.dp),
                        )
                        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            cls.groups.forEach { grp ->
                                val gName = if (grp.groupName == "Unassigned") {
                                    AppI18n.bi("Unassigned", "বিভাগহীন", lang)
                                } else {
                                    AppI18n.tr(grp.groupName, lang)
                                }
                                Row(
                                    Modifier.fillMaxWidth(),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(
                                        gName,
                                        style = MaterialTheme.typography.bodySmall,
                                        fontWeight = FontWeight.SemiBold,
                                        color = InkSoft,
                                        modifier = Modifier.weight(1f),
                                    )
                                    val split = buildString {
                                        append(AppI18n.fmtNum(grp.counts.total, lang))
                                        append(" (")
                                        append(AppI18n.fmtNum(grp.counts.boys, lang))
                                        append(AppI18n.bi("B", " ছাত্র", lang))
                                        append(" · ")
                                        append(AppI18n.fmtNum(grp.counts.girls, lang))
                                        append(AppI18n.bi("G", " ছাত্রী", lang))
                                        if (grp.counts.other > 0) {
                                            append(" · ")
                                            append(AppI18n.fmtNum(grp.counts.other, lang))
                                        }
                                        append(")")
                                    }
                                    Text(
                                        split,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = Muted,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun GenderBadge(text: String, bg: Color, fg: Color) {
    Box(
        Modifier
            .clip(RoundedCornerShape(999.dp))
            .background(bg)
            .padding(horizontal = 10.dp, vertical = 3.dp),
    ) {
        Text(
            text,
            style = MaterialTheme.typography.labelSmall,
            fontWeight = FontWeight.SemiBold,
            color = fg,
        )
    }
}

private data class Figure(
    val label: String,
    val value: String,
    val foot: String,
    val onClick: (() -> Unit)?,
)

@Composable
private fun FigureCard(figure: Figure, modifier: Modifier = Modifier) {
    val shape = RoundedCornerShape(12.dp)
    val go = figure.onClick
    Column(
        modifier
            .clip(shape)
            .background(Color.White)
            .border(BorderStroke(1.dp, Line), shape)
            .let { if (go != null) it.clickable(onClick = go) else it }
            .padding(14.dp),
    ) {
        Text(figure.label, style = MaterialTheme.typography.labelSmall, color = Muted)
        Text(
            figure.value,
            style = MaterialTheme.typography.headlineSmall,
            fontWeight = FontWeight.Bold,
            modifier = Modifier.padding(top = 6.dp),
        )
        Text(figure.foot, style = MaterialTheme.typography.bodySmall, color = Muted)
    }
}

/* -------------------------------------------------------------------------
   the last seven days
   ------------------------------------------------------------------------- */

@Composable
private fun TrendCard(days: List<TrendDay>, today: String) {
    val lang by AppI18n.lang.collectAsState()
    val summary = trendSummary(days)

    SectionCard(AppI18n.bi("LAST SEVEN DAYS", "গত সাত দিন", lang)) {
        Row(
            Modifier.fillMaxWidth().height(120.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalAlignment = Alignment.Bottom,
        ) {
            days.forEach { d ->
                Column(
                    Modifier.weight(1f).fillMaxHeight(),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Bottom,
                ) {
                    if (d.kind == DayKind.WORKING && d.percent != null) {
                        Text(
                            "${AppI18n.fmtNum(d.percent, lang)}%",
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.Bold,
                            color = InkSoft,
                        )
                    }
                    // A weekend or a holiday draws a stub, not a bar: a blank
                    // Tuesday should explain itself without opening the calendar.
                    val height: Dp = when {
                        d.kind != DayKind.WORKING -> 8.dp
                        d.marked == 0 -> 8.dp
                        else -> max(5, ((d.percent ?: 0) * 0.82).roundToInt()).dp
                    }
                    val colour = when {
                        d.kind == DayKind.HOLIDAY -> Color(0xFFF7DDB4)
                        d.kind == DayKind.WEEKEND -> Line
                        d.marked == 0 -> LineSoft
                        d.date == today -> GreenDeep
                        else -> Green
                    }
                    Box(
                        Modifier
                            .fillMaxWidth()
                            .height(height)
                            .clip(RoundedCornerShape(topStart = 6.dp, topEnd = 6.dp))
                            .background(colour),
                    )
                    Text(
                        AppI18n.trDay(shortWeekday(d.date), lang),
                        style = MaterialTheme.typography.labelSmall,
                        color = InkSoft,
                        modifier = Modifier.padding(top = 5.dp),
                    )
                    Text(
                        AppI18n.fmtNum(d.date.takeLast(2), lang),
                        style = MaterialTheme.typography.labelSmall,
                        color = Muted,
                    )
                }
            }
        }

        Text(
            if (summary.average == null) {
                AppI18n.bi(
                    "Nothing has been marked in the last seven days.",
                    "গত সাত দিনে কোনো উপস্থিতি নেওয়া হয়নি।",
                    lang,
                )
            } else {
                AppI18n.bi(
                    "${summary.average}% present across ${summary.taken} of " +
                        "${summary.working} working day${if (summary.working == 1) "" else "s"}" +
                        if (summary.missed.isEmpty()) {
                            ""
                        } else {
                            " · nothing marked on " + summary.missed.joinToString(", ") { it.takeLast(2) }
                        },
                    "গত ${AppI18n.fmtNum(summary.working, lang)} কার্যদিবসের মধ্যে ${AppI18n.fmtNum(summary.taken, lang)} দিনে উপস্থিতি ${AppI18n.fmtNum(summary.average, lang)}%" +
                        if (summary.missed.isEmpty()) {
                            ""
                        } else {
                            " · হাজিরা নেওয়া হয়নি: " + summary.missed.joinToString(", ") { AppI18n.fmtNum(it.takeLast(2), lang) }
                        },
                    lang,
                )
            },
            style = MaterialTheme.typography.bodySmall,
            color = Muted,
            modifier = Modifier.padding(top = 12.dp),
        )
    }
}

private fun shortWeekday(date: String): String =
    java.time.LocalDate.parse(date)
        .dayOfWeek
        .getDisplayName(java.time.format.TextStyle.SHORT, java.util.Locale.UK)

private fun fmtLongDate(date: String, lang: AppLang): String {
    if (lang == AppLang.EN) return longDate(date)
    val d = runCatching { java.time.LocalDate.parse(date) }.getOrNull() ?: return date
    val dayBn = AppI18n.trDay(d.dayOfWeek.name, AppLang.BN)
    val monthBn = MONTH_BN.getOrElse(d.monthValue - 1) { "" }
    return "$dayBn, ${AppI18n.fmtNum(d.dayOfMonth, lang)} $monthBn ${AppI18n.fmtNum(d.year, lang)}"
}

private fun fmtLongMonth(month: String, lang: AppLang): String {
    if (lang == AppLang.EN) return longMonth(month).uppercase()
    val d = runCatching { java.time.LocalDate.parse("$month-01") }.getOrNull() ?: return month
    val monthBn = MONTH_BN.getOrElse(d.monthValue - 1) { "" }
    return "$monthBn ${AppI18n.fmtNum(d.year, lang)}"
}

private val MONTH_BN = listOf(
    "জানুয়ারি", "ফেব্রুয়ারি", "মার্চ", "এপ্রিল", "মে", "জুন",
    "জুলাই", "আগস্ট", "সেপ্টেম্বর", "অক্টোবর", "নভেম্বর", "ডিসেম্বর",
)

/* -------------------------------------------------------------------------
   money
   ------------------------------------------------------------------------- */

@Composable
private fun MoneyCard(cash: MoneySnapshot, onOpen: (Screen) -> Unit) {
    val lang by AppI18n.lang.collectAsState()
    val scale = max(cash.collectedMonth, cash.spentMonth ?: 0.0)

    SectionCard(
        title = fmtLongMonth(cash.month, lang),
        action = {
            TextButton(onClick = { onOpen(Screen.IncomeExpense) }) {
                Text(AppI18n.bi("Full report", "সম্পূর্ণ হিসাব", lang))
            }
        },
    ) {
        MoneyLine(AppI18n.bi("Collected", "আদায়", lang), cash.collectedMonth, scale, Green, lang)
        cash.spentMonth?.let { MoneyLine(AppI18n.bi("Spent", "ব্যয়", lang), it, scale, Amber, lang) }
        cash.net?.let {
            Row(
                Modifier.fillMaxWidth().padding(top = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        AppI18n.bi("Net", "নিট", lang),
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Text(
                        AppI18n.bi(
                            "collected, not charged — dues are not income",
                            "আদায়কৃত অর্থ, ধার্যকৃত নয় — বকেয়া আয় হিসেবে গণ্য নয়",
                            lang,
                        ),
                        style = MaterialTheme.typography.bodySmall,
                        color = Muted,
                    )
                }
                Text(
                    AppI18n.fmtNum(money(it), lang),
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                    color = if (it >= 0) Green else Bad,
                )
            }
        }

        if (cash.latest.isNotEmpty()) {
            Text(
                AppI18n.bi("LATEST RECEIPTS", "সর্বশেষ রসিদসমূহ", lang),
                style = MaterialTheme.typography.labelSmall,
                color = Muted,
                modifier = Modifier.padding(top = 18.dp, bottom = 4.dp),
            )
            cash.latest.forEach { p ->
                Row(
                    Modifier
                        .fillMaxWidth()
                        .clickable { onOpen(Screen.Receipts) }
                        .padding(vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(Modifier.weight(1f)) {
                        Text(
                            AppI18n.studentDisplayName(p.studentName, null, lang),
                            style = MaterialTheme.typography.bodyMedium,
                            fontWeight = FontWeight.SemiBold,
                        )
                        Text(
                            "${classLabelFor(p.classLabel, lang)} · ${AppI18n.tr("Roll", lang)} ${AppI18n.fmtNum(p.rollNo, lang)} · ${AppI18n.fmtNum(p.paymentDate, lang)}",
                            style = MaterialTheme.typography.bodySmall,
                            color = Muted,
                        )
                    }
                    Text(
                        AppI18n.fmtNum(money(p.totalAmount), lang),
                        style = MaterialTheme.typography.bodyLarge,
                        fontWeight = FontWeight.Bold,
                    )
                }
            }
        }
    }
}

@Composable
private fun MoneyLine(label: String, amount: Double, scale: Double, colour: Color, lang: AppLang) {
    Row(
        Modifier.fillMaxWidth().padding(top = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(label, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
            Spacer(Modifier.height(6.dp))
            Box(
                Modifier
                    .fillMaxWidth()
                    .height(8.dp)
                    .clip(RoundedCornerShape(4.dp))
                    .background(LineSoft),
            ) {
                val fraction = if (scale <= 0.0) 0f else (amount / scale).toFloat().coerceIn(0f, 1f)
                Box(
                    Modifier
                        .fillMaxWidth(fraction)
                        .height(8.dp)
                        .clip(RoundedCornerShape(4.dp))
                        .background(colour),
                )
            }
        }
        Spacer(Modifier.width(14.dp))
        Text(
            AppI18n.fmtNum(money(amount), lang),
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.Bold,
            color = colour,
        )
    }
}

/* -------------------------------------------------------------------------
   the rest of the app
   ------------------------------------------------------------------------- */

/* -------------------------------------------------------------------------
   the menu
   ------------------------------------------------------------------------- */

/**
 * The drawer: the same six groups the web shows as a menubar, one open at a
 * time. Material's drawer, not a hand-rolled panel, so the back gesture and
 * the scrim behave the way every other app on the handset behaves.
 */
@Composable
private fun MenuSheet(
    groups: List<MenuGroup>,
    school: String,
    session: String = "",
    onPick: (Screen) -> Unit,
) {
    var open by remember { mutableStateOf<String?>(null) }
    val lang by AppI18n.lang.collectAsState()

    ModalDrawerSheet(drawerContainerColor = Color.White) {
        Column(Modifier.verticalScroll(rememberScrollState()).padding(vertical = 14.dp)) {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(
                    Modifier
                        .size(26.dp)
                        .clip(RoundedCornerShape(8.dp))
                        .background(Brush.linearGradient(listOf(GreenDeep, GreenBright))),
                )
                Spacer(Modifier.width(11.dp))
                Column {
                    Text(
                        "SchoolTrack",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                    )
                    val meta = listOfNotNull(
                        school.takeIf { it.isNotEmpty() },
                        session.trim().takeIf { it.isNotEmpty() }?.let { AppI18n.tr("Session $it", lang) },
                    ).joinToString(" · ")
                    if (meta.isNotEmpty()) {
                        Text(meta, style = MaterialTheme.typography.bodySmall, color = Muted)
                    }
                }
            }

            HorizontalDivider(Modifier.padding(top = 12.dp, bottom = 6.dp), color = Line)

            groups.forEach { group ->
                val isOpen = open == group.label
                Row(
                    Modifier
                        .fillMaxWidth()
                        .clickable { open = if (isOpen) null else group.label }
                        .padding(horizontal = 20.dp, vertical = 14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        AppI18n.tr(group.label, lang),
                        style = MaterialTheme.typography.bodyLarge,
                        fontWeight = FontWeight.SemiBold,
                        color = if (isOpen) GreenDeep else Ink,
                    )
                    Spacer(Modifier.weight(1f))
                    Chevron(isOpen)
                }

                if (isOpen) {
                    group.items.forEach { item ->
                        Column(
                            Modifier
                                .fillMaxWidth()
                                .clickable { onPick(item.screen) }
                                .padding(start = 34.dp, end = 20.dp, top = 9.dp, bottom = 9.dp),
                        ) {
                            Text(AppI18n.tr(item.label, lang), style = MaterialTheme.typography.bodyMedium)
                            item.hint?.let {
                                Text(AppI18n.tr(it, lang), style = MaterialTheme.typography.bodySmall, color = Muted)
                            }
                        }
                    }
                    Spacer(Modifier.height(6.dp))
                }
            }
        }
    }
}

@Composable
private fun Chevron(open: Boolean) {
    Canvas(Modifier.size(15.dp).rotate(if (open) 180f else 0f)) {
        val s = size.minDimension
        val stroke = 1.9.dp.toPx()
        drawLine(Muted, Offset(s * 0.24f, s * 0.4f), Offset(s * 0.5f, s * 0.66f), stroke, StrokeCap.Round)
        drawLine(Muted, Offset(s * 0.5f, s * 0.66f), Offset(s * 0.76f, s * 0.4f), stroke, StrokeCap.Round)
    }
}

/* -------------------------------------------------------------------------
   small pieces
   ------------------------------------------------------------------------- */

/**
 * The card somebody sees when their sign-in worked and nothing else did.
 *
 * It lets them leave a note asking to be let in. That is all it does: the
 * note grants nothing, and access still comes only from members/{email},
 * which an administrator writes. The point is to spare the school the step
 * of collecting addresses on paper — the teacher types their own, correctly,
 * and having confirmed it they have proved it is theirs.
 */
@Composable
private fun AskForAccess(
    email: String,
    requests: JoinRequestRepository = remember { JoinRequestRepository() },
) {
    val lang by AppI18n.lang.collectAsState()
    val scope = rememberCoroutineScope()
    var asked by remember { mutableStateOf(false) }
    var mine by remember { mutableStateOf<JoinRequest?>(null) }
    var name by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }
    var problem by remember { mutableStateOf("") }
    var saving by remember { mutableStateOf(false) }

    // An unconfirmed address cannot write the request at all — the rules
    // require email_verified, which is what stops a stranger filling the
    // queue with addresses that are not theirs. So the card has to say that
    // plainly rather than report a refusal as a network fault.
    val confirmed = requests.addressConfirmed()

    LaunchedEffect(email) {
        mine = requests.mine(email)
        asked = true
    }

    val waiting = mine?.status == "PENDING"
    val turnedDown = mine?.status == "DECLINED"

    SectionCard(
        if (waiting) AppI18n.bi("WAITING FOR APPROVAL", "অনুমোদনের অপেক্ষায়", lang)
        else AppI18n.bi("NO ACCESS RECORD", "অনুমতির রেকর্ড নেই", lang),
    ) {
        if (waiting) {
            Text(
                AppI18n.bi(
                    "Your request has been passed to the school office. Until an " +
                        "administrator approves it, $email can see nothing here — " +
                        "approval is what grants access, not signing in. Open the app " +
                        "again later to check.",
                    "আপনার অনুরোধ বিদ্যালয় অফিসে পাঠানো হয়েছে। অ্যাডমিন অনুমোদন না করা পর্যন্ত " +
                        "$email থেকে এখানে কিছু দেখা যাবে না — শুধু সাইন ইন করলে অ্যাক্সেস পাওয়া যায় না। পরে আবার অ্যাপ খুলে দেখুন।",
                    lang,
                ),
                style = MaterialTheme.typography.bodyMedium,
            )
            return@SectionCard
        }

        Text(
            AppI18n.bi(
                "Your sign-in worked, but nobody has been given access to this " +
                    "school under $email. Signing in by itself grants nothing. " +
                    if (turnedDown) {
                        "A previous request was turned down. If that was a mistake, " +
                            "say a little more and ask again."
                    } else {
                        "If you teach here, leave your name below and an " +
                            "administrator can let you in."
                    },
                "আপনার সাইন ইন সফল হয়েছে, কিন্তু $email-এ এখনও এই বিদ্যালয়ের অনুমতি দেওয়া হয়নি। শুধু সাইন ইন করলে অ্যাক্সেস পাওয়া যায় না। " +
                    if (turnedDown) {
                        "আগের একটি অনুরোধ প্রত্যাখ্যান করা হয়েছিল। ভুল হয়ে থাকলে বিস্তারিত লিখে আবার অনুরোধ করুন।"
                    } else {
                        "আপনি এখানে শিক্ষকতা করলে নিচে আপনার নাম লিখে দিন, অ্যাডমিন আপনাকে যুক্ত করবেন।"
                    },
                lang,
            ),
            style = MaterialTheme.typography.bodyMedium,
        )

        if (!asked) return@SectionCard

        if (!confirmed) {
            Text(
                AppI18n.bi(
                    "Confirm your email address first. We sent a link to $email when " +
                        "the account was made — open it, then start the app again. " +
                        "Until the address is confirmed the school cannot be sure the " +
                        "request is yours.",
                    "প্রথমে আপনার ইমেইল ঠিকানা নিশ্চিত করুন। অ্যাকাউন্ট তৈরির সময় $email-এ একটি লিংক পাঠানো হয়েছে — সেটি খুলে পুনরায় অ্যাপ চালু করুন।",
                    lang,
                ),
                style = MaterialTheme.typography.bodySmall,
                color = Bad,
                modifier = Modifier.padding(top = 12.dp),
            )
            return@SectionCard
        }

        Field(AppI18n.bi("Your name", "আপনার নাম", lang), name, modifier = Modifier.padding(top = 12.dp)) {
            name = it; problem = ""
        }
        Field(AppI18n.bi("What do you teach? (optional)", "আপনি কী পড়ান? (ঐচ্ছিক)", lang), note) {
            note = it; problem = ""
        }
        Text(
            AppI18n.bi(
                "So the office knows which papers to give you.",
                "যাতে অফিস বুঝতে পারে আপনাকে কোন বিষয়গুলো দিতে হবে।",
                lang,
            ),
            style = MaterialTheme.typography.bodySmall,
            color = Muted,
        )

        if (problem.isNotEmpty()) {
            Text(
                problem,
                style = MaterialTheme.typography.bodySmall,
                color = Bad,
                modifier = Modifier.padding(top = 8.dp),
            )
        }

        Button(
            enabled = !saving,
            modifier = Modifier.padding(top = 12.dp),
            onClick = {
                val fault = faultInRequest(name, note)
                if (fault.isNotEmpty()) { problem = fault; return@Button }
                problem = ""; saving = true
                scope.launch {
                    try {
                        requests.ask(email, name, note)
                        mine = JoinRequest(email, name.trim(), note.trim(), "PENDING")
                    } catch (_: Exception) {
                        problem = AppI18n.bi(
                            "That could not be sent. Check your connection and try again.",
                            "পাঠানো যায়নি। ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।",
                            lang,
                        )
                    } finally {
                        saving = false
                    }
                }
            },
        ) {
            Text(
                when {
                    saving -> AppI18n.bi("Sending…", "পাঠানো হচ্ছে…", lang)
                    turnedDown -> AppI18n.bi("Ask again", "আবার অনুরোধ করুন", lang)
                    else -> AppI18n.bi("Ask for access", "অ্যাক্সেসের অনুরোধ করুন", lang)
                },
            )
        }
    }
}

@Composable
private fun SectionCard(
    title: String,
    action: (@Composable () -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = Color.White),
        border = BorderStroke(1.dp, Line),
        elevation = CardDefaults.cardElevation(defaultElevation = 0.dp),
    ) {
        Column(Modifier.padding(16.dp)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text(
                    title,
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.Bold,
                    color = Muted,
                )
                Spacer(Modifier.weight(1f))
                action?.invoke()
            }
            Spacer(Modifier.height(10.dp))
            content()
        }
    }
}

/** Two to a row: a handset in the office is held one-handed over a queue. */
@Composable
private fun ButtonGrid(items: List<Pair<String, () -> Unit>>, filled: Boolean = false) {
    items.chunked(2).forEach { row ->
        Row(
            Modifier.fillMaxWidth().padding(top = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            row.forEach { (label, go) ->
                if (filled) {
                    FilledTonalButton(onClick = go, modifier = Modifier.weight(1f)) {
                        Text(label, style = MaterialTheme.typography.labelLarge)
                    }
                } else {
                    OutlinedButton(onClick = go, modifier = Modifier.weight(1f)) {
                        Text(label, style = MaterialTheme.typography.labelLarge)
                    }
                }
            }
            if (row.size == 1) Spacer(Modifier.weight(1f))
        }
    }
}

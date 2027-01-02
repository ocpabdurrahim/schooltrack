package io.github.ocpabdurrahim.schooltrack.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.MenuAnchorType
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import kotlinx.coroutines.launch
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import io.github.ocpabdurrahim.schooltrack.data.Access
import io.github.ocpabdurrahim.schooltrack.data.AdminRepository
import io.github.ocpabdurrahim.schooltrack.data.AppI18n
import io.github.ocpabdurrahim.schooltrack.data.AppLang
import io.github.ocpabdurrahim.schooltrack.data.AttendanceReportsRepository
import io.github.ocpabdurrahim.schooltrack.data.AttendanceRepository
import io.github.ocpabdurrahim.schooltrack.data.AttendanceTotal
import io.github.ocpabdurrahim.schooltrack.data.Dues
import io.github.ocpabdurrahim.schooltrack.data.ExamsRepository
import io.github.ocpabdurrahim.schooltrack.data.FeesRepository
import io.github.ocpabdurrahim.schooltrack.data.SchoolSettings
import io.github.ocpabdurrahim.schooltrack.data.effectiveAttendanceMonthStart
import io.github.ocpabdurrahim.schooltrack.data.effectiveAttendanceStartDate
import io.github.ocpabdurrahim.schooltrack.data.FilterChoices
import io.github.ocpabdurrahim.schooltrack.data.PeopleRepository
import io.github.ocpabdurrahim.schooltrack.data.SchoolClass
import io.github.ocpabdurrahim.schooltrack.data.StudentDetail
import io.github.ocpabdurrahim.schooltrack.data.StudentFilters
import io.github.ocpabdurrahim.schooltrack.data.Subject
import io.github.ocpabdurrahim.schooltrack.data.UNSET_FILTER
import io.github.ocpabdurrahim.schooltrack.data.activeFilterCount
import io.github.ocpabdurrahim.schooltrack.data.attendanceTotals
import io.github.ocpabdurrahim.schooltrack.data.canEditStudentInClass
import io.github.ocpabdurrahim.schooltrack.data.classLabelFor
import io.github.ocpabdurrahim.schooltrack.data.filterOptionsFor
import io.github.ocpabdurrahim.schooltrack.data.filterStudents
import io.github.ocpabdurrahim.schooltrack.data.formatClassLabel
import io.github.ocpabdurrahim.schooltrack.data.isClassTeacherRole
import io.github.ocpabdurrahim.schooltrack.data.loadArchiveCohort
import io.github.ocpabdurrahim.schooltrack.data.managedClassesFor
import io.github.ocpabdurrahim.schooltrack.data.money
import io.github.ocpabdurrahim.schooltrack.data.normalGroup
import io.github.ocpabdurrahim.schooltrack.data.normalPrivilege
import io.github.ocpabdurrahim.schooltrack.data.normalReligion
import io.github.ocpabdurrahim.schooltrack.data.normalSex
import io.github.ocpabdurrahim.schooltrack.data.normalStudentStatus
import io.github.ocpabdurrahim.schooltrack.data.normalizeSessionYear
import io.github.ocpabdurrahim.schooltrack.data.sexLabel
import io.github.ocpabdurrahim.schooltrack.data.studentMatchesSession

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun StudentsScreen(
    onOpen: (String) -> Unit,
    onAdd: (() -> Unit)?,
    onEdit: ((String) -> Unit)? = null,
    onBack: () -> Unit,
    canSeeMoney: Boolean = false,
    access: Access? = null,
    archiveSession: String? = null,
    initialGrade: String = "",
    headerContent: (@Composable () -> Unit)? = null,
    people: PeopleRepository = remember { PeopleRepository() },
    attendance: AttendanceRepository = remember { AttendanceRepository() },
    reports: AttendanceReportsRepository = remember { AttendanceReportsRepository() },
    fees: FeesRepository = remember { FeesRepository() },
    exams: ExamsRepository = remember { ExamsRepository() },
    admin: AdminRepository = remember { AdminRepository() },
) {
    var classes by remember { mutableStateOf<List<SchoolClass>>(emptyList()) }
    var classesLoaded by remember { mutableStateOf(false) }
    var activeSession by remember { mutableStateOf("") }
    var schoolSettings by remember { mutableStateOf<SchoolSettings?>(null) }
    var subjects by remember { mutableStateOf<List<Subject>>(emptyList()) }
    var selected by remember { mutableStateOf<SchoolClass?>(null) }
    // Arriving from a dashboard class card: that grade across all sections.
    // Picking a section clears it.
    var grade by remember(initialGrade) { mutableStateOf(initialGrade) }
    var expanded by remember { mutableStateOf(false) }
    var filters by remember { mutableStateOf(StudentFilters()) }
    var showFilters by remember { mutableStateOf(false) }
    var includeLeft by remember { mutableStateOf(false) }
    var allRows by remember { mutableStateOf<List<StudentDetail>>(emptyList()) }
    var busy by remember { mutableStateOf(true) }
    var problem by remember { mutableStateOf("") }
    var thisYear by remember { mutableStateOf(false) }
    var totals by remember { mutableStateOf<Map<String, AttendanceTotal>>(emptyMap()) }
    var owed by remember { mutableStateOf<Map<String, Dues>>(emptyMap()) }
    val lang by AppI18n.lang.collectAsState()
    val scope = rememberCoroutineScope()
    var editingBn by remember { mutableStateOf(false) }
    val bnDrafts = remember { mutableStateMapOf<String, String>() }
    var bnSaving by remember { mutableStateOf(false) }
    var bnNote by remember { mutableStateOf("") }

    fun canEditStudent(s: StudentDetail): Boolean {
        val rowTeacher = classes.firstOrNull { it.classId == s.classId }?.classTeacher
        return onEdit != null && (access == null || access.canEditStudentInClass(s.classId, rowTeacher))
    }

    val isClassTeacherOnly = access?.isClassTeacherRole == true
    val managedClasses = if (isClassTeacherOnly && access != null) {
        access.managedClassesFor(classes) { it.classTeacher }
    } else {
        classes
    }

    LaunchedEffect(archiveSession) {
        try {
            val loaded = attendance.listClasses()
            classes = loaded
            if (isClassTeacherOnly && access != null) {
                if (initialGrade.isBlank()) selected = access.managedClassesFor(loaded) { it.classTeacher }.firstOrNull()
            }
        } catch (_: Exception) {
            problem = AppI18n.bi("Could not read the class list.", "শ্রেণির তালিকা পড়া যায়নি।", lang)
        }
        schoolSettings = runCatching { admin.getSettings() }.getOrNull()
        activeSession = archiveSession ?: normalizeSessionYear(schoolSettings?.sessionLabel, "")
        classesLoaded = true
        subjects = try { exams.listSubjects() } catch (_: Exception) { emptyList() }
    }

    // Fetch once per section / active-toggle; typing and attribute filters run
    // in memory over the loaded list so narrowing costs zero extra reads.
    LaunchedEffect(selected, includeLeft, classesLoaded, isClassTeacherOnly, activeSession, archiveSession) {
        if ((isClassTeacherOnly || archiveSession != null) && !classesLoaded) return@LaunchedEffect
        busy = true
        problem = ""
        try {
            val loadedRows = if (archiveSession != null) {
                val cohort = loadArchiveCohort(
                    sessionYear = archiveSession,
                    includePayments = canSeeMoney,
                    peopleRepo = people,
                    examsRepo = exams,
                    attReportsRepo = reports,
                    feesRepo = fees,
                    admin = admin,
                )
                val myIds = managedClasses.map { it.classId }.toSet()
                cohort.filter { s ->
                    if (isClassTeacherOnly && s.classId !in myIds) return@filter false
                    val pick = selected
                    if (pick != null && s.classId != pick.classId) return@filter false
                    if (!includeLeft) {
                        val st = normalStudentStatus(s.status, s.studentStatus)
                        if (st == "Pending" || st == "Left on TC") return@filter false
                    }
                    true
                }
            } else if (isClassTeacherOnly) {
                val pick = selected
                when {
                    pick != null -> people.findStudents(pick.classId, "", includeLeft)
                    managedClasses.isNotEmpty() -> managedClasses.flatMap {
                        people.findStudents(it.classId, "", includeLeft)
                    }
                    else -> emptyList()
                }
            } else {
                people.findStudents(selected?.classId, "", includeLeft)
            }
            allRows = if (archiveSession == null && isClassTeacherOnly) {
                loadedRows.filter { studentMatchesSession(it.session, activeSession) }
            } else {
                loadedRows
            }
        } catch (_: Exception) {
            problem = AppI18n.bi("Could not search the students.", "শিক্ষার্থী খোঁজা যায়নি।", lang)
        }
        busy = false
    }

    val options = remember(allRows) { filterOptionsFor(allRows) }
    val rows = remember(allRows, filters, grade) {
        filterStudents(
            if (grade.isBlank()) allRows else allRows.filter { it.className == grade },
            filters,
        )
    }
    val filterCount = activeFilterCount(filters)
    val narrowed = filterCount > 0 || filters.text.isNotBlank()
    val subjectNames = remember(subjects, lang) {
        subjects.associate { it.subjectId to AppI18n.subjectDisplayName(it.subjectName, it.subjectNameBn, lang) }
    }

    // Attendance, once there is a section to fetch it for: one query for the
    // whole section, so a figure per student costs nothing extra. A year of
    // marks for the whole school is not worth pulling to decorate a list.
    LaunchedEffect(selected, allRows, thisYear, schoolSettings, archiveSession) {
        val section = selected
        if (section == null || allRows.isEmpty()) {
            totals = emptyMap()
            return@LaunchedEffect
        }
        totals = try {
            val to = archiveSession?.let { "$it-12-31" } ?: attendance.todayInDhaka()
            val from = if (archiveSession != null) {
                if (thisYear) "$archiveSession-01-01" else "$archiveSession-12-01"
            } else if (thisYear) {
                effectiveAttendanceStartDate(to, schoolSettings)
            } else {
                effectiveAttendanceMonthStart(to, schoolSettings)
            }
            val marks = reports.marksBetween(section.classId, from, to)
            attendanceTotals(
                allRows.map { it.studentId },
                marks.map { Triple(it.studentId, it.date, it.status) },
            )
        } catch (_: Exception) {
            emptyMap()
        }
    }

    // The money: three queries however many students are listed, so it does
    // not need a section first. ADMIN and ACCOUNTS only -- /payments is closed
    // to everybody else, so asking would only earn a refusal.
    LaunchedEffect(allRows, canSeeMoney, classesLoaded, activeSession) {
        if (!canSeeMoney || !classesLoaded || allRows.isEmpty()) {
            owed = emptyMap()
            return@LaunchedEffect
        }
        owed = try {
            fees.duesFor(allRows, activeSession.ifEmpty { fees.currentYear() })
                .associateBy { it.student.studentId }
        } catch (_: Exception) {
            emptyMap()
        }
    }

    fun choiceList(
        choices: FilterChoices,
        anyLabel: String,
        selectedValue: String,
        labelFor: (String) -> String = { it },
    ): List<Pair<String, String>> = buildList {
        add("" to anyLabel)
        choices.values.forEach { add(it to labelFor(it)) }
        if (selectedValue.isNotEmpty() && selectedValue != UNSET_FILTER &&
            selectedValue !in choices.values
        ) {
            add(selectedValue to labelFor(selectedValue))
        }
        if (choices.hasUnset || selectedValue == UNSET_FILTER) {
            add(UNSET_FILTER to AppI18n.bi("Not set", "নির্ধারিত নয়", lang))
        }
    }

    val showSession = options.sessions.hasChoices() || filters.session.isNotEmpty()
    val showGroup = options.groups.hasChoices() || filters.group.isNotEmpty()
    val showGender = options.genders.hasChoices() || filters.gender.isNotEmpty()
    val showReligion = options.religions.hasChoices() || filters.religion.isNotEmpty()
    val showOptional = options.optionals.hasChoices() || filters.optionalSubjectId.isNotEmpty()
    val showPrivilege = options.privileges.hasChoices() || filters.privilege.isNotEmpty()
    val showBlood = options.bloodGroups.hasChoices() || filters.bloodGroup.isNotEmpty()

    Column(Modifier.fillMaxSize().padding(16.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(
                if (archiveSession != null) {
                    AppI18n.bi(
                        "Students · Session $archiveSession",
                        "শিক্ষার্থী · শিক্ষাবর্ষ ${AppI18n.fmtNum(archiveSession, lang)}",
                        lang,
                    )
                } else {
                    AppI18n.tr("Students", lang)
                },
                style = MaterialTheme.typography.headlineSmall,
            )
            Spacer(Modifier.weight(1f))
            val showAdd = archiveSession == null && onAdd != null && (
                access == null || !access.isClassTeacherRole ||
                    access.managedClassesFor(classes) { it.classTeacher }.isNotEmpty()
                )
            if (showAdd) TextButton(onClick = onAdd!!) { Text(AppI18n.tr("Add", lang)) }
            TextButton(onClick = onBack) { Text(AppI18n.tr("Back", lang)) }
        }
        headerContent?.invoke()

        OutlinedTextField(
            value = filters.text,
            onValueChange = { filters = filters.copy(text = it) },
            label = { Text(AppI18n.bi("Name, roll or registration no.", "নাম, রোল বা রেজিস্ট্রেশন নম্বর", lang)) },
            singleLine = true,
            keyboardOptions = KeyboardOptions(
                keyboardType = KeyboardType.Text,
                imeAction = ImeAction.Search,
            ),
            modifier = Modifier.fillMaxWidth().padding(top = 12.dp),
        )

        val allSectionsLabel = AppI18n.bi(
            if (isClassTeacherOnly) "All my sections" else "All sections",
            if (isClassTeacherOnly) "আমার সব শাখা" else "সব শাখা",
            lang,
        )
        ExposedDropdownMenuBox(
            expanded = expanded,
            onExpandedChange = { expanded = !expanded },
            modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
        ) {
            OutlinedTextField(
                value = selected?.let { classLabelFor(it.displayName, lang) } ?: allSectionsLabel,
                onValueChange = {},
                readOnly = true,
                label = { Text(AppI18n.tr("Section", lang)) },
                trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = expanded) },
                modifier = Modifier.menuAnchor(MenuAnchorType.PrimaryNotEditable).fillMaxWidth(),
            )
            ExposedDropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
                if (!isClassTeacherOnly || managedClasses.size > 1) {
                    DropdownMenuItem(
                        text = { Text(allSectionsLabel) },
                        onClick = { selected = null; grade = ""; expanded = false },
                    )
                }
                managedClasses.forEach { c ->
                    DropdownMenuItem(
                        text = { Text(classLabelFor(c.displayName, lang)) },
                        onClick = { selected = c; grade = ""; expanded = false },
                    )
                }
            }
        }

        FlowRow(
            Modifier.fillMaxWidth().padding(top = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            if (grade.isNotBlank()) {
                FilterChip(
                    selected = true,
                    onClick = { grade = "" },
                    label = { Text("${AppI18n.trClassName(grade, lang)} ✕") },
                )
            }
            FilterChip(
                selected = !thisYear,
                onClick = { thisYear = false },
                label = {
                    Text(
                        archiveSession?.let {
                            AppI18n.bi("Dec $it", "ডিসেম্বর ${AppI18n.fmtNum(it, lang)}", lang)
                        } ?: AppI18n.bi("This month", "এই মাস", lang),
                    )
                },
            )
            FilterChip(
                selected = thisYear,
                onClick = { thisYear = true },
                label = {
                    Text(
                        archiveSession?.let {
                            AppI18n.bi("Full $it", "পূর্ণ ${AppI18n.fmtNum(it, lang)}", lang)
                        } ?: AppI18n.bi("This year", "এই বছর", lang),
                    )
                },
            )
            FilterChip(
                selected = showFilters || filterCount > 0,
                onClick = { showFilters = !showFilters },
                label = {
                    Text(
                        if (filterCount > 0) {
                            AppI18n.bi("Filters ($filterCount)", "ফিল্টার (${AppI18n.fmtNum(filterCount, lang)})", lang)
                        } else {
                            AppI18n.tr("Filter", lang)
                        },
                    )
                },
            )
            if (narrowed) {
                TextButton(onClick = { filters = StudentFilters() }) {
                    Text(AppI18n.tr("Clear", lang))
                }
            }
        }

        if (showFilters) {
            Column(Modifier.fillMaxWidth().padding(top = 4.dp)) {
                if (showSession) {
                    Picker(
                        AppI18n.tr("Session", lang),
                        choiceList(
                            options.sessions,
                            AppI18n.bi("Any session", "যেকোনো শিক্ষাবর্ষ", lang),
                            filters.session,
                        ) { AppI18n.fmtNum(it, lang) },
                        filters.session,
                    ) { filters = filters.copy(session = it) }
                }
                if (showGroup) {
                    Picker(
                        AppI18n.tr("Group", lang),
                        choiceList(
                            options.groups,
                            AppI18n.bi("Any group", "যেকোনো বিভাগ", lang),
                            filters.group,
                        ) { AppI18n.tr(it, lang) },
                        filters.group,
                    ) { filters = filters.copy(group = it) }
                }
                if (showGender) {
                    Picker(
                        AppI18n.tr("Gender", lang),
                        choiceList(
                            options.genders,
                            AppI18n.bi("Any", "যেকোনো", lang),
                            filters.gender,
                        ) {
                            val lbl = sexLabel(it)
                            AppI18n.bi(lbl, when (lbl) { "Male" -> "ছাত্র"; "Female" -> "ছাত্রী"; else -> lbl }, lang)
                        },
                        filters.gender,
                    ) { filters = filters.copy(gender = it) }
                }
                if (showReligion) {
                    Picker(
                        AppI18n.tr("Religion", lang),
                        choiceList(
                            options.religions,
                            AppI18n.bi("Any religion", "যেকোনো ধর্ম", lang),
                            filters.religion,
                        ) { AppI18n.tr(it, lang) },
                        filters.religion,
                    ) { filters = filters.copy(religion = it) }
                }
                if (showOptional) {
                    Picker(
                        AppI18n.bi("4th subject", "৪র্থ বিষয়", lang),
                        choiceList(
                            options.optionals,
                            AppI18n.bi("Any 4th subject", "যেকোনো ৪র্থ বিষয়", lang),
                            filters.optionalSubjectId,
                        ) { subjectNames[it] ?: it },
                        filters.optionalSubjectId,
                    ) { filters = filters.copy(optionalSubjectId = it) }
                }
                if (showPrivilege) {
                    Picker(
                        AppI18n.bi("Fee privilege", "বেতন সুবিধা", lang),
                        choiceList(
                            options.privileges,
                            AppI18n.bi("Any privilege", "যেকোনো সুবিধা", lang),
                            filters.privilege,
                        ) { AppI18n.tr(it, lang) },
                        filters.privilege,
                    ) { filters = filters.copy(privilege = it) }
                }
                if (showBlood) {
                    Picker(
                        AppI18n.bi("Blood group", "রক্তের গ্রুপ", lang),
                        choiceList(
                            options.bloodGroups,
                            AppI18n.bi("Any blood group", "যেকোনো রক্তের গ্রুপ", lang),
                            filters.bloodGroup,
                        ),
                        filters.bloodGroup,
                    ) { filters = filters.copy(bloodGroup = it) }
                }
                FilterChip(
                    selected = includeLeft,
                    onClick = { includeLeft = !includeLeft },
                    label = {
                        Text(
                            AppI18n.bi(
                                "Include Pending / Left on TC students",
                                "অপেক্ষমাণ / টিসি নেওয়া শিক্ষার্থীসহ দেখান",
                                lang,
                            ),
                        )
                    },
                    modifier = Modifier.padding(top = 6.dp),
                )
            }
        }

        Text(
            when {
                busy -> AppI18n.bi("Searching…", "খোঁজা হচ্ছে…", lang)
                problem.isNotEmpty() -> problem
                rows.isEmpty() -> AppI18n.bi("No student matched.", "কোনো শিক্ষার্থী পাওয়া যায়নি।", lang)
                narrowed -> AppI18n.bi(
                    "${rows.size} of ${allRows.size} student(s)",
                    "${AppI18n.fmtNum(allRows.size, lang)} জনের মধ্যে ${AppI18n.fmtNum(rows.size, lang)} জন শিক্ষার্থী",
                    lang,
                )
                else -> AppI18n.bi(
                    "${rows.size} student(s)",
                    "${AppI18n.fmtNum(rows.size, lang)} জন শিক্ষার্থী",
                    lang,
                )
            },
            style = MaterialTheme.typography.bodyMedium,
            color = if (problem.isNotEmpty()) MaterialTheme.colorScheme.error
            else MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(top = 12.dp, bottom = 4.dp),
        )

        if (!busy && rows.any(::canEditStudent)) {
            FlowRow(
                Modifier.fillMaxWidth().padding(bottom = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                if (!editingBn) {
                    OutlinedButton(
                        onClick = {
                            bnDrafts.clear()
                            for (s in allRows) {
                                if (!canEditStudent(s)) continue
                                val cur = s.fullNameBn?.trim()?.takeIf { it.isNotEmpty() }
                                    ?: AppI18n.transliterateNameToBn(s.fullName)
                                bnDrafts[s.studentId] = cur
                            }
                            bnNote = ""
                            editingBn = true
                        },
                    ) {
                        Text(AppI18n.bi("Fill & Edit Bangla names", "বাংলা নাম পূরণ ও সম্পাদনা", lang))
                    }
                } else {
                    Button(
                        enabled = !bnSaving,
                        onClick = {
                            val updates = allRows.mapNotNull { s ->
                                if (!canEditStudent(s)) return@mapNotNull null
                                if (s.studentId !in bnDrafts) return@mapNotNull null
                                val nextVal = bnDrafts[s.studentId].orEmpty().trim()
                                val prevVal = s.fullNameBn.orEmpty().trim()
                                if (nextVal != prevVal) s.studentId to nextVal else null
                            }
                            if (updates.isEmpty()) {
                                editingBn = false
                                bnNote = AppI18n.bi(
                                    "No Bangla name changes to save.",
                                    "সংরক্ষণের মতো কোনো পরিবর্তন নেই।",
                                    lang,
                                )
                                return@Button
                            }
                            bnSaving = true
                            problem = ""
                            bnNote = ""
                            scope.launch {
                                try {
                                    for ((id, value) in updates) {
                                        admin.saveStudentBanglaName(id, value)
                                    }
                                    val byId = updates.toMap()
                                    allRows = allRows.map { s ->
                                        byId[s.studentId]?.let { v ->
                                            s.copy(fullNameBn = v.ifBlank { null })
                                        } ?: s
                                    }
                                    editingBn = false
                                    bnNote = AppI18n.bi(
                                        "Saved ${updates.size} Bangla name(s).",
                                        "${AppI18n.fmtNum(updates.size, lang)}টি বাংলা নাম সংরক্ষিত হয়েছে।",
                                        lang,
                                    )
                                } catch (_: Exception) {
                                    problem = AppI18n.bi(
                                        "Could not save some Bangla names.",
                                        "কিছু বাংলা নাম সংরক্ষণ করা যায়নি।",
                                        lang,
                                    )
                                }
                                bnSaving = false
                            }
                        },
                    ) {
                        Text(
                            if (bnSaving) AppI18n.bi("Saving…", "সংরক্ষণ হচ্ছে…", lang)
                            else AppI18n.bi("Save Bangla names", "বাংলা নাম সংরক্ষণ", lang),
                        )
                    }
                    OutlinedButton(
                        enabled = !bnSaving,
                        onClick = {
                            for (s in allRows) {
                                if (!canEditStudent(s)) continue
                                if (bnDrafts[s.studentId].isNullOrBlank()) {
                                    bnDrafts[s.studentId] = AppI18n.transliterateNameToBn(s.fullName)
                                }
                            }
                        },
                    ) {
                        Text(AppI18n.bi("Fill blank", "খালি ঘর পূরণ", lang))
                    }
                    TextButton(enabled = !bnSaving, onClick = { editingBn = false }) {
                        Text(AppI18n.tr("Cancel", lang))
                    }
                }
            }
            if (bnNote.isNotEmpty()) {
                Text(
                    bnNote,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.padding(bottom = 6.dp),
                )
            }
        }

        Row(
            Modifier.fillMaxWidth().padding(bottom = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                AppI18n.tr("Roll", lang),
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.padding(end = 12.dp),
            )
            Row(Modifier.weight(1f)) {
                Text(
                    AppI18n.tr("Name", lang),
                    Modifier.weight(1.05f),
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    fontWeight = FontWeight.SemiBold,
                )
                Text(
                    AppI18n.bi("Bangla Name", "বাংলা নাম", lang),
                    Modifier.weight(0.95f).padding(start = 8.dp),
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }
        HorizontalDivider()

        LazyColumn(Modifier.fillMaxWidth()) {
            items(rows, key = { it.studentId }) { s ->
                Row(
                    Modifier
                        .fillMaxWidth()
                        .clickable(enabled = !editingBn) { onOpen(s.studentId) }
                        .padding(vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        AppI18n.fmtNum(s.rollNo, lang),
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.padding(end = 12.dp),
                    )
                    Column(Modifier.weight(1f)) {
                        val enrollStatus = io.github.ocpabdurrahim.schooltrack.data.normalStudentStatus(s.status, s.studentStatus)
                        val bnName = s.fullNameBn?.trim()?.takeIf { it.isNotEmpty() }
                            ?: AppI18n.transliterateNameToBn(s.fullName)
                        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                s.fullName + if (enrollStatus != "Running") "  (${AppI18n.tr(enrollStatus, lang)})" else "",
                                Modifier.weight(1.05f),
                                style = MaterialTheme.typography.bodyLarge,
                            )
                            if (editingBn && canEditStudent(s)) {
                                OutlinedTextField(
                                    value = bnDrafts[s.studentId] ?: "",
                                    onValueChange = { bnDrafts[s.studentId] = it },
                                    singleLine = true,
                                    enabled = !bnSaving,
                                    placeholder = { Text(bnName.ifBlank { "বাংলা নাম" }) },
                                    modifier = Modifier.weight(0.95f).padding(start = 8.dp),
                                )
                            } else {
                                Text(
                                    bnName.ifBlank { "—" },
                                    Modifier.weight(0.95f).padding(start = 8.dp),
                                    style = MaterialTheme.typography.bodyLarge,
                                    fontWeight = if (lang == AppLang.BN) FontWeight.SemiBold else FontWeight.Normal,
                                )
                            }
                        }
                        val grp = normalGroup(s.groupName)
                        val sex = normalSex(s.gender)
                        val rel = normalReligion(s.religion)
                        val priv = normalPrivilege(s.privilege)
                        val opt = s.optionalSubjectId?.trim().orEmpty()
                            .let { id -> if (id.isNotEmpty()) subjectNames[id] ?: id else "" }
                        val bg = s.bloodGroup?.trim()?.uppercase().orEmpty()
                        val sess = s.session?.trim().orEmpty()
                        val sexTxt = sex.ifEmpty { null }?.let {
                            val lbl = sexLabel(it)
                            AppI18n.bi(lbl, when (lbl) { "Male" -> "ছাত্র"; "Female" -> "ছাত্রী"; else -> lbl }, lang)
                        }
                        val meta = listOfNotNull(
                            classLabelFor(formatClassLabel(s.className, s.section), lang),
                            sess.ifEmpty { null }?.let { AppI18n.tr("Session $it", lang) },
                            grp.ifEmpty { null }?.let { AppI18n.tr(it, lang) },
                            sexTxt,
                            rel.ifEmpty { null }?.let { AppI18n.tr(it, lang) },
                            if (opt.isNotEmpty()) "${AppI18n.bi("4th", "৪র্থ", lang)}: $opt" else null,
                            if (priv != "Regular") AppI18n.tr(priv, lang) else null,
                            bg.ifEmpty { null },
                        ).joinToString("  ·  ")
                        Text(
                            meta,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )

                        val t = totals[s.studentId]
                        val d = owed[s.studentId]

                        // Each piece is coloured on its OWN merit. Colouring
                        // the whole line because money is owed paints 100%
                        // attendance as an alarm, which is how this first
                        // shipped: red has to mean one thing to be read at a
                        // glance.
                        val plain = MaterialTheme.colorScheme.onSurfaceVariant
                        val chase = MaterialTheme.colorScheme.error
                        val pieces = buildList<Pair<String, Boolean>> {
                            val pc = t?.percent
                            when {
                                selected == null -> Unit
                                t == null -> Unit
                                pc == null -> add(AppI18n.bi("register not taken", "হাজিরা নেওয়া হয়নি", lang) to false)
                                // The count as well as the percentage: nobody
                                // should have to guess what it is a
                                // percentage OF.
                                else -> add(
                                    AppI18n.bi(
                                        "present ${percent(pc)} (${t.present} of ${t.marked} day${if (t.marked == 1) "" else "s"})",
                                        "উপস্থিত ${AppI18n.fmtNum(percent(pc), lang)} (${AppI18n.fmtNum(t.marked, lang)} দিনের মধ্যে ${AppI18n.fmtNum(t.present, lang)} দিন)",
                                        lang,
                                    ) to (pc < 70),
                                )
                            }
                            if (d != null) {
                                add(
                                    AppI18n.bi(
                                        "paid ${money(d.paid)}",
                                        "পরিশোধিত ৳${AppI18n.fmtNum(money(d.paid), lang)}",
                                        lang,
                                    ) to false,
                                )
                                if (d.due > 0) {
                                    add(
                                        AppI18n.bi(
                                            "due ${money(d.due)}",
                                            "বকেয়া ৳${AppI18n.fmtNum(money(d.due), lang)}",
                                            lang,
                                        ) to true,
                                    )
                                }
                            }
                        }
                        if (pieces.isNotEmpty()) {
                            Text(
                                buildAnnotatedString {
                                    pieces.forEachIndexed { i, (text, chased) ->
                                        if (i > 0) append("  ·  ")
                                        withStyle(
                                            SpanStyle(if (chased) chase else plain),
                                        ) { append(text) }
                                    }
                                },
                                style = MaterialTheme.typography.bodySmall,
                            )
                        }
                    }
                    val rowTeacher = classes.firstOrNull { it.classId == s.classId }?.classTeacher
                    val canEditThis = onEdit != null && (
                        access == null || access.canEditStudentInClass(s.classId, rowTeacher)
                        )
                    if (canEditThis) {
                        TextButton(onClick = { onEdit!!(s.studentId) }) { Text(AppI18n.tr("Edit", lang)) }
                    }
                    Text("›", style = MaterialTheme.typography.titleLarge)
                }
                HorizontalDivider()
            }
        }
    }
}

/** The guardian's own landing list: just their children, no search. */
@Composable
fun ChildrenScreen(
    studentIds: List<String>,
    onOpen: (String) -> Unit,
    onBack: () -> Unit,
    people: PeopleRepository = remember { PeopleRepository() },
) {
    val lang by AppI18n.lang.collectAsState()
    var rows by remember { mutableStateOf<List<StudentDetail>>(emptyList()) }
    var busy by remember { mutableStateOf(true) }
    var problem by remember { mutableStateOf("") }

    LaunchedEffect(studentIds) {
        busy = true
        try {
            rows = studentIds.mapNotNull { people.getStudent(it) }
            if (rows.isEmpty() && studentIds.isNotEmpty()) {
                problem = AppI18n.bi(
                    "Those student records could not be read.",
                    "শিক্ষার্থীদের তথ্য পড়া যায়নি।",
                    lang,
                )
            }
        } catch (_: Exception) {
            problem = AppI18n.bi(
                "Those student records could not be read.",
                "শিক্ষার্থীদের তথ্য পড়া যায়নি।",
                lang,
            )
        }
        busy = false
    }

    Column(Modifier.fillMaxSize().padding(16.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(AppI18n.tr("My children", lang), style = MaterialTheme.typography.headlineSmall)
            Spacer(Modifier.weight(1f))
            TextButton(onClick = onBack) { Text(AppI18n.tr("Back", lang)) }
        }

        if (busy) Text(AppI18n.tr("Loading…", lang), modifier = Modifier.padding(top = 16.dp))
        if (problem.isNotEmpty()) {
            Text(
                problem,
                color = MaterialTheme.colorScheme.error,
                modifier = Modifier.padding(top = 16.dp),
            )
        }

        Column(Modifier.fillMaxWidth().padding(top = 8.dp)) {
            rows.forEach { s ->
                Row(
                    Modifier
                        .fillMaxWidth()
                        .clickable { onOpen(s.studentId) }
                        .padding(vertical = 14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column {
                        Text(
                            AppI18n.studentDisplayName(s.fullName, s.fullNameBn, lang),
                            style = MaterialTheme.typography.bodyLarge,
                        )
                        Text(
                            classLabelFor(formatClassLabel(s.className, s.section), lang) +
                                "  ·  ${AppI18n.tr("Roll", lang)} ${AppI18n.fmtNum(s.rollNo, lang)}",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    Text("›", style = MaterialTheme.typography.titleLarge)
                }
                HorizontalDivider()
            }
        }
    }
}

/** 92.5 -> "92.5%", 92.0 -> "92%": a whole number reads better than 92.0%. */
private fun percent(p: Double): String =
    if (p % 1.0 == 0.0) p.toInt().toString() + "%" else p.toString() + "%"

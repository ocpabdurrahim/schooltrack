package io.github.ocpabdurrahim.schooltrack.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import io.github.ocpabdurrahim.schooltrack.data.AppI18n
import io.github.ocpabdurrahim.schooltrack.data.AppLang
import io.github.ocpabdurrahim.schooltrack.data.AttendanceRepository
import io.github.ocpabdurrahim.schooltrack.data.Exam
import io.github.ocpabdurrahim.schooltrack.data.ExamOpsRepository
import io.github.ocpabdurrahim.schooltrack.data.ExamsRepository
import io.github.ocpabdurrahim.schooltrack.data.PeopleRepository
import io.github.ocpabdurrahim.schooltrack.data.Room
import io.github.ocpabdurrahim.schooltrack.data.RoomPlan
import io.github.ocpabdurrahim.schooltrack.data.RoutineEntry
import io.github.ocpabdurrahim.schooltrack.data.SchoolClass
import io.github.ocpabdurrahim.schooltrack.data.StudentDetail
import io.github.ocpabdurrahim.schooltrack.data.Subject
import io.github.ocpabdurrahim.schooltrack.data.examDates
import io.github.ocpabdurrahim.schooltrack.data.roomIdFor
import io.github.ocpabdurrahim.schooltrack.data.routineFor
import io.github.ocpabdurrahim.schooltrack.data.seatOf
import io.github.ocpabdurrahim.schooltrack.data.seatPlan
import io.github.ocpabdurrahim.schooltrack.data.subjectsForClass
import io.github.ocpabdurrahim.schooltrack.data.weekdayOf
import kotlinx.coroutines.launch

/**
 * Exam operations on the phone: the routine, the rooms, the seat plan and the
 * admit card — the twins of the web pages of the same names.
 *
 * Printing happens on the web; here the point is that the head can set a
 * routine from home, and an invigilator can look up who sits where without
 * finding the printed sheet.
 */

// ===========================================================================
// routine and rooms

@Composable
fun RoutineScreen(
    onBack: () -> Unit,
    exams: ExamsRepository = remember { ExamsRepository() },
    ops: ExamOpsRepository = remember { ExamOpsRepository() },
    attendance: AttendanceRepository = remember { AttendanceRepository() },
) {
    val scope = rememberCoroutineScope()
    val lang by AppI18n.lang.collectAsState()
    var examList by remember { mutableStateOf<List<Exam>>(emptyList()) }
    var classes by remember { mutableStateOf<List<SchoolClass>>(emptyList()) }
    var subjects by remember { mutableStateOf<List<Subject>>(emptyList()) }
    var rooms by remember { mutableStateOf<List<Room>>(emptyList()) }

    var examId by remember { mutableStateOf("") }
    var classId by remember { mutableStateOf("") }
    var subjectId by remember { mutableStateOf("") }
    var routine by remember { mutableStateOf<List<RoutineEntry>>(emptyList()) }

    var date by remember { mutableStateOf("") }
    var startTime by remember { mutableStateOf("10:00") }
    var endTime by remember { mutableStateOf("13:00") }

    var roomName by remember { mutableStateOf("") }
    var capacity by remember { mutableStateOf("30") }
    var columns by remember { mutableStateOf("2") }

    var busy by remember { mutableStateOf(true) }
    var problem by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }

    LaunchedEffect(Unit) {
        try {
            examList = exams.listExams()
            subjects = exams.listSubjects()
            classes = attendance.listClasses()
            rooms = ops.listRooms()
            examId = examList.firstOrNull()?.examId.orEmpty()
            classId = classes.firstOrNull()?.classId.orEmpty()
        } catch (_: Exception) {
            problem = AppI18n.bi("Could not read the exams.", "পরীক্ষাগুলো লোড করা যায়নি।", lang)
        }
        busy = false
    }

    LaunchedEffect(examId) {
        if (examId.isNotEmpty()) {
            routine = try { ops.getRoutine(examId) } catch (_: Exception) { emptyList() }
        }
    }

    val section = classes.firstOrNull { it.classId == classId }
    val className = section?.displayName?.substringBefore(" - ").orEmpty()
    val classSubjects = if (className.isEmpty()) subjects else subjectsForClass(subjects, className)

    LaunchedEffect(classId, subjects) {
        if (classSubjects.none { it.subjectId == subjectId }) {
            subjectId = classSubjects.firstOrNull()?.subjectId.orEmpty()
        }
    }

    val mine = routineFor(routine, classId)

    AdminScaffold(
        AppI18n.bi("Exam routine", "পরীক্ষার রুটিন", lang),
        examList.firstOrNull { it.examId == examId }
            ?.let { AppI18n.trExamName("${it.examName} ${it.examYear}", lang) },
        onBack,
    ) {

        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Picker(
                    AppI18n.bi("Exam", "পরীক্ষা", lang),
                    examList.map { it.examId to AppI18n.trExamName("${it.examName} ${it.examYear}", lang) },
                    examId,
                ) { examId = it }
                Picker(
                    AppI18n.bi("Section", "শাখা", lang),
                    classes.map { it.classId to AppI18n.trClassName(it.displayName, lang) },
                    classId,
                ) {
                    classId = it
                }
                Problem(problem)
                if (note.isNotEmpty()) {
                    Text(note, style = MaterialTheme.typography.bodyMedium,
                        modifier = Modifier.padding(top = 8.dp))
                }
            }
        }

        Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
            Column(Modifier.padding(16.dp)) {
                Text(AppI18n.bi("Set a paper", "বিষয় নির্ধারণ করুন", lang), style = MaterialTheme.typography.titleMedium)

                if (classSubjects.isEmpty()) {
                    Text(
                        AppI18n.bi(
                            "${className.ifBlank { "This section" }} sits no subjects yet. " +
                                "Tick it on the subjects under Exams first — otherwise there " +
                                "is nothing to timetable.",
                            "${if (className.isBlank()) "এই শাখায়" else AppI18n.trClassName(className, lang) + "-এ"} এখনো কোনো বিষয় নির্ধারিত নেই। " +
                                "আগে 'পরীক্ষা ও বিষয়' থেকে বিষয় যুক্ত করুন — নাহলে রুটিনে দেওয়ার মতো কিছু থাকবে না।",
                            lang,
                        ),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 8.dp),
                    )
                } else {
                    Picker(
                        AppI18n.bi("Subject", "বিষয়", lang),
                        classSubjects.map { it.subjectId to AppI18n.subjectDisplayName(it.subjectName, it.subjectNameBn, lang) },
                        subjectId,
                    ) { subjectId = it }
                    Field(AppI18n.bi("Date (YYYY-MM-DD)", "তারিখ (YYYY-MM-DD)", lang), date) { date = it }
                    Row(Modifier.fillMaxWidth()) {
                        Field(AppI18n.bi("From", "শুরু", lang), startTime, modifier = Modifier.weight(1f)) { startTime = it }
                        Field(AppI18n.bi("To", "শেষ", lang), endTime, modifier = Modifier.weight(1f)) { endTime = it }
                    }
                    Button(
                        enabled = !busy,
                        onClick = {
                            val subject = classSubjects.firstOrNull { it.subjectId == subjectId }
                            if (subject == null || date.isBlank()) {
                                problem = AppI18n.bi("Pick a subject and a date.", "একটি বিষয় ও তারিখ নির্বাচন করুন।", lang)
                                return@Button
                            }
                            busy = true; problem = ""; note = ""
                            scope.launch {
                                try {
                                    // the transaction re-reads and merges, so a
                                    // second quick tap cannot overwrite the first
                                    routine = ops.setPaper(
                                        examId,
                                        RoutineEntry(
                                            classId = classId,
                                            subjectId = subject.subjectId,
                                            subjectName = subject.subjectName,
                                            date = date,
                                            startTime = startTime,
                                            endTime = endTime,
                                        ),
                                    )
                                    note = AppI18n.bi(
                                        "${subject.subjectName} set for $date.",
                                        "${AppI18n.subjectDisplayName(subject.subjectName, subject.subjectNameBn, lang)} ${AppI18n.fmtNum(date, lang)} তারিখে নির্ধারণ করা হয়েছে।",
                                        lang,
                                    )
                                } catch (_: Exception) {
                                    problem = AppI18n.bi(
                                        "That was refused. Only an administrator may set the routine.",
                                        "সংরক্ষণ করা যায়নি। শুধুমাত্র অ্যাডমিন রুটিন নির্ধারণ করতে পারেন।",
                                        lang,
                                    )
                                }
                                busy = false
                            }
                        },
                        modifier = Modifier.padding(top = 12.dp),
                    ) { Text(AppI18n.bi("Set paper", "সময়সূচি যুক্ত করুন", lang)) }
                    Text(
                        AppI18n.bi(
                            "Setting a subject again moves it rather than adding a second sitting.",
                            "একই বিষয় আবার নির্ধারণ করলে নতুন সারি যোগ না হয়ে আগের সময়সূচি হালনাগাদ হবে।",
                            lang,
                        ),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 8.dp),
                    )
                }
            }
        }

        Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
            Column(Modifier.padding(16.dp)) {
                Text(AppI18n.trClassName(section?.displayName.orEmpty(), lang), style = MaterialTheme.typography.titleMedium)
                if (mine.isEmpty()) {
                    Text(
                        AppI18n.bi("No papers set for this section yet.", "এই শাখার জন্য এখনো কোনো পরীক্ষার সময়সূচি নেই।", lang),
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 8.dp),
                    )
                }
                mine.forEach { r ->
                    val subjBn = subjects.firstOrNull { it.subjectId == r.subjectId }?.subjectNameBn
                    Row(
                        Modifier.fillMaxWidth().padding(vertical = 10.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(AppI18n.subjectDisplayName(r.subjectName, subjBn, lang), style = MaterialTheme.typography.bodyLarge)
                            Text(
                                "${AppI18n.fmtNum(r.date, lang)} (${AppI18n.trDay(weekdayOf(r.date), lang)})  ·  " +
                                    "${AppI18n.fmtNum(r.startTime, lang)}–${AppI18n.fmtNum(r.endTime, lang)}",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        TextButton(
                            enabled = !busy,
                            onClick = {
                                busy = true
                                scope.launch {
                                    try {
                                        routine = ops.dropPaper(examId, r.classId, r.subjectId)
                                    } catch (_: Exception) {
                                        problem = AppI18n.bi("That change was refused.", "পরিবর্তনটি সংরক্ষণ করা যায়নি।", lang)
                                    }
                                    busy = false
                                }
                            },
                        ) { Text(AppI18n.bi("Remove", "মুছুন", lang)) }
                    }
                    HorizontalDivider()
                }
            }
        }

        Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
            Column(Modifier.padding(16.dp)) {
                Text(AppI18n.bi("Rooms", "কক্ষসমূহ", lang), style = MaterialTheme.typography.titleMedium)
                if (rooms.isEmpty()) {
                    Text(
                        AppI18n.bi(
                            "No rooms yet — the seat plan needs at least one.",
                            "এখনো কোনো কক্ষ যুক্ত করা হয়নি — আসন বিন্যাসের জন্য অন্তত একটি কক্ষ প্রয়োজন।",
                            lang,
                        ),
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 8.dp),
                    )
                }
                rooms.forEach { r ->
                    Row(
                        Modifier.fillMaxWidth().padding(vertical = 8.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(AppI18n.fmtNum(r.roomName, lang), style = MaterialTheme.typography.bodyLarge)
                        Text(
                            AppI18n.bi(
                                "${r.capacity} seats  ·  ${r.columns} across",
                                "${AppI18n.fmtNum(r.capacity, lang)} আসন  ·  ${AppI18n.fmtNum(r.columns, lang)} কলাম",
                                lang,
                            ),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    HorizontalDivider()
                }

                Field(AppI18n.bi("Room", "কক্ষের নাম", lang), roomName) { roomName = it }
                Row(Modifier.fillMaxWidth()) {
                    Field(AppI18n.bi("Seats", "আসন সংখ্যা", lang), capacity, numeric = true, modifier = Modifier.weight(1f)) {
                        capacity = it
                    }
                    Field(AppI18n.bi("Across", "কলাম সংখ্যা", lang), columns, numeric = true, modifier = Modifier.weight(1f)) {
                        columns = it
                    }
                }
                Button(
                    enabled = !busy,
                    onClick = {
                        if (roomName.isBlank()) {
                            problem = AppI18n.bi("A room needs a name.", "কক্ষের নাম দিন।", lang)
                            return@Button
                        }
                        busy = true; problem = ""
                        scope.launch {
                            try {
                                rooms = ops.saveRoom(
                                    Room(
                                        roomId = roomIdFor(roomName),
                                        roomName = roomName.trim(),
                                        capacity = capacity.toIntOrNull() ?: 30,
                                        columns = columns.toIntOrNull() ?: 2,
                                    ),
                                )
                                roomName = ""
                            } catch (_: Exception) {
                                problem = AppI18n.bi(
                                    "That was refused. Only an administrator may change the rooms.",
                                    "সংরক্ষণ করা যায়নি। শুধুমাত্র অ্যাডমিন কক্ষ পরিবর্তন করতে পারেন।",
                                    lang,
                                )
                            }
                            busy = false
                        }
                    },
                    modifier = Modifier.padding(top = 12.dp),
                ) { Text(AppI18n.bi("Save room", "কক্ষ সংরক্ষণ করুন", lang)) }
            }
        }
    }
}

// ===========================================================================
// seat plan

@Composable
fun SeatPlanScreen(
    onBack: () -> Unit,
    exams: ExamsRepository = remember { ExamsRepository() },
    ops: ExamOpsRepository = remember { ExamOpsRepository() },
    people: PeopleRepository = remember { PeopleRepository() },
    admin: io.github.ocpabdurrahim.schooltrack.data.AdminRepository = remember { io.github.ocpabdurrahim.schooltrack.data.AdminRepository() },
) {
    val lang by AppI18n.lang.collectAsState()
    val printHtml = rememberHtmlPrinter()
    var settings by remember { mutableStateOf<io.github.ocpabdurrahim.schooltrack.data.SchoolSettings?>(null) }
    var examList by remember { mutableStateOf<List<Exam>>(emptyList()) }
    var rooms by remember { mutableStateOf<List<Room>>(emptyList()) }
    var examId by remember { mutableStateOf("") }
    var routine by remember { mutableStateOf<List<RoutineEntry>>(emptyList()) }
    var date by remember { mutableStateOf("") }
    var students by remember { mutableStateOf<List<StudentDetail>>(emptyList()) }
    var busy by remember { mutableStateOf(true) }
    var problem by remember { mutableStateOf("") }

    LaunchedEffect(Unit) {
        settings = admin.getSettings()
        try {
            examList = exams.listExams()
            rooms = ops.listRooms()
            examId = examList.firstOrNull()?.examId.orEmpty()
        } catch (_: Exception) {
            problem = AppI18n.bi("Could not read the exams.", "পরীক্ষাগুলো লোড করা যায়নি।", lang)
        }
        busy = false
    }

    LaunchedEffect(examId) {
        if (examId.isEmpty()) return@LaunchedEffect
        busy = true
        routine = try { ops.getRoutine(examId) } catch (_: Exception) { emptyList() }
        val days = examDates(routine)
        if (date !in days) date = days.firstOrNull().orEmpty()
        busy = false
    }

    val sitting = routine.filter { it.date == date }.map { it.classId }.distinct()

    LaunchedEffect(sitting.joinToString("|")) {
        if (sitting.isEmpty()) { students = emptyList(); return@LaunchedEffect }
        busy = true
        students = try {
            sitting.flatMap { people.findStudents(it, "") }
        } catch (_: Exception) {
            problem = AppI18n.bi("Could not read the students.", "শিক্ষার্থীদের তথ্য লোড করা যায়নি।", lang)
            emptyList()
        }
        busy = false
    }

    val plan = seatPlan(students, rooms)

    AdminScaffold(
        AppI18n.bi("Seat plan", "আসন বিন্যাস", lang),
        examList.firstOrNull { it.examId == examId }
            ?.let { AppI18n.trExamName("${it.examName} ${it.examYear}", lang) },
        onBack,
    ) {

        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Picker(
                    AppI18n.bi("Exam", "পরীক্ষা", lang),
                    examList.map { it.examId to AppI18n.trExamName("${it.examName} ${it.examYear}", lang) },
                    examId,
                ) { examId = it }
                val days = examDates(routine)
                Picker(
                    AppI18n.bi("Exam day", "পরীক্ষার দিন", lang),
                    days.map { it to "${AppI18n.fmtNum(it, lang)} (${AppI18n.trDay(weekdayOf(it), lang)})" },
                    date,
                ) {
                    date = it
                }
                if (days.isEmpty()) {
                    Text(
                        AppI18n.bi(
                            "This exam has no routine yet — set the papers first.",
                            "এই পরীক্ষার রুটিন এখনো তৈরি হয়নি — আগে রুটিন নির্ধারণ করুন।",
                            lang,
                        ),
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 8.dp),
                    )
                }
                if (rooms.isEmpty()) {
                    Problem(
                        AppI18n.bi(
                            "There are no rooms yet. Add them on the routine screen.",
                            "কোনো কক্ষ যুক্ত করা হয়নি। রুটিন পর্দা থেকে কক্ষ যোগ করুন।",
                            lang,
                        ),
                    )
                }
                if (plan.unseated.isNotEmpty()) {
                    Problem(
                        AppI18n.bi(
                            "${plan.unseated.size} students did not fit in the rooms. Add a room or more seats.",
                            "${AppI18n.fmtNum(plan.unseated.size, lang)} জন শিক্ষার্থীর জন্য কক্ষে জায়গা হয়নি। আরও কক্ষ বা আসন যোগ করুন।",
                            lang,
                        ),
                    )
                }
                Problem(problem)
                if (busy) {
                    Text(AppI18n.bi("Working…", "কাজ চলছে…", lang), modifier = Modifier.padding(top = 8.dp))
                }
                Text(
                    AppI18n.bi(
                        "Two students of the same class are never seated side by side while another class still has someone waiting.",
                        "অন্য শ্রেণির শিক্ষার্থী বাকি থাকা অবস্থায় একই শ্রেণির দুজন শিক্ষার্থীকে পাশাপাশি বসানো হয় না।",
                        lang,
                    ),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 8.dp),
                )
                val selectedExam = examList.firstOrNull { it.examId == examId }
                if (selectedExam != null && plan.plans.isNotEmpty() && !busy) {
                    PrintPdfButton(
                        label = AppI18n.bi("Print / Save PDF", "প্রিন্ট / পিডিএফ সংরক্ষণ", lang),
                        modifier = Modifier.padding(top = 10.dp),
                    ) {
                        printHtml(
                            AppI18n.bi(
                                "Seat Plan - ${selectedExam.examName}",
                                "আসন বিন্যাস - ${AppI18n.trExamName(selectedExam.examName, lang)}",
                                lang,
                            ),
                            io.github.ocpabdurrahim.schooltrack.data.seatPlanPrintHtml(settings, selectedExam, plan),
                            false,
                        )
                    }
                }
            }
        }

        plan.plans.forEach { RoomPlanCard(it, lang) }
    }
}

@Composable
private fun RoomPlanCard(plan: RoomPlan, lang: AppLang) {
    Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
        Column(Modifier.padding(16.dp)) {
            Text(AppI18n.fmtNum(plan.room.roomName, lang), style = MaterialTheme.typography.titleMedium)
            Text(
                AppI18n.bi(
                    "${plan.seats.size} of ${plan.room.capacity} seats used",
                    "${AppI18n.fmtNum(plan.room.capacity, lang)}-টির মধ্যে ${AppI18n.fmtNum(plan.seats.size, lang)}-টি আসন ব্যবহৃত",
                    lang,
                ),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            plan.seats.forEach { seat ->
                Row(
                    Modifier.fillMaxWidth().padding(vertical = 8.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(
                        AppI18n.fmtNum(seat.seatNo, lang),
                        style = MaterialTheme.typography.bodyLarge,
                        fontWeight = FontWeight.Bold,
                    )
                    Column(Modifier.weight(1f).padding(start = 14.dp)) {
                        Text(
                            AppI18n.studentDisplayName(seat.student.fullName, seat.student.fullNameBn, lang),
                            style = MaterialTheme.typography.bodyLarge,
                        )
                        Text(
                            "${AppI18n.trClassName(seat.student.className, lang)}" +
                                (if (seat.student.section.isNotBlank()) " - ${seat.student.section}" else "") +
                                "  ·  ${AppI18n.tr("Roll", lang)} ${AppI18n.fmtNum(seat.student.rollNo, lang)}",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
                HorizontalDivider()
            }
        }
    }
}

// ===========================================================================
// admit cards

@Composable
fun AdmitCardsScreen(
    onBack: () -> Unit,
    exams: ExamsRepository = remember { ExamsRepository() },
    ops: ExamOpsRepository = remember { ExamOpsRepository() },
    attendance: AttendanceRepository = remember { AttendanceRepository() },
    people: PeopleRepository = remember { PeopleRepository() },
    admin: io.github.ocpabdurrahim.schooltrack.data.AdminRepository = remember { io.github.ocpabdurrahim.schooltrack.data.AdminRepository() },
) {
    val lang by AppI18n.lang.collectAsState()
    val printHtml = rememberHtmlPrinter()
    var settings by remember { mutableStateOf<io.github.ocpabdurrahim.schooltrack.data.SchoolSettings?>(null) }
    var examList by remember { mutableStateOf<List<Exam>>(emptyList()) }
    var classes by remember { mutableStateOf<List<SchoolClass>>(emptyList()) }
    var rooms by remember { mutableStateOf<List<Room>>(emptyList()) }

    var examId by remember { mutableStateOf("") }
    var classId by remember { mutableStateOf("") }
    var routine by remember { mutableStateOf<List<RoutineEntry>>(emptyList()) }
    var byClass by remember { mutableStateOf<Map<String, List<StudentDetail>>>(emptyMap()) }

    var busy by remember { mutableStateOf(true) }
    var problem by remember { mutableStateOf("") }

    LaunchedEffect(Unit) {
        settings = admin.getSettings()
        try {
            examList = exams.listExams()
            classes = attendance.listClasses()
            rooms = ops.listRooms()
            examId = examList.firstOrNull()?.examId.orEmpty()
            classId = classes.firstOrNull()?.classId.orEmpty()
        } catch (_: Exception) {
            problem = AppI18n.bi("Could not read the exams.", "পরীক্ষাগুলো লোড করা যায়নি।", lang)
        }
        busy = false
    }

    LaunchedEffect(examId) {
        if (examId.isNotEmpty()) {
            routine = try { ops.getRoutine(examId) } catch (_: Exception) { emptyList() }
        }
    }

    // every class with a paper in this exam, because the seat plan interleaves
    // them — a card cannot be built from one section alone
    val examClasses = routine.map { it.classId }.distinct().sorted()

    LaunchedEffect(examClasses.joinToString("|"), classId) {
        val wanted = (examClasses + classId).filter { it.isNotEmpty() }.distinct()
        if (wanted.isEmpty()) return@LaunchedEffect
        busy = true
        byClass = try {
            wanted.associateWith { people.findStudents(it, "") }
        } catch (_: Exception) {
            problem = AppI18n.bi("Could not read the students.", "শিক্ষার্থীদের তথ্য লোড করা যায়নি।", lang)
            emptyMap()
        }
        busy = false
    }

    /** One seat plan per exam day, exactly as the seat plan screen builds it. */
    val seatsByDate = examDates(routine).associateWith { day ->
        val sitting = routine.filter { it.date == day }.map { it.classId }.distinct()
        seatPlan(sitting.flatMap { byClass[it].orEmpty() }, rooms).plans
    }

    val mine = routineFor(routine, classId)
    val students = byClass[classId].orEmpty()

    AdminScaffold(
        AppI18n.bi("Admit cards", "প্রবেশপত্র", lang),
        examList.firstOrNull { it.examId == examId }
            ?.let { AppI18n.trExamName("${it.examName} ${it.examYear}", lang) },
        onBack,
    ) {

        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Picker(
                    AppI18n.bi("Exam", "পরীক্ষা", lang),
                    examList.map { it.examId to AppI18n.trExamName("${it.examName} ${it.examYear}", lang) },
                    examId,
                ) { examId = it }
                Picker(
                    AppI18n.bi("Section", "শাখা", lang),
                    classes.map { it.classId to AppI18n.trClassName(it.displayName, lang) },
                    classId,
                ) {
                    classId = it
                }
                if (mine.isEmpty()) {
                    Problem(
                        AppI18n.bi(
                            "This section has no papers in this exam. Set the routine first.",
                            "এই পরীক্ষায় এই শাখার কোনো বিষয় নির্ধারিত নেই। আগে রুটিন নির্ধারণ করুন।",
                            lang,
                        ),
                    )
                } else if (rooms.isEmpty()) {
                    Text(
                        AppI18n.bi(
                            "No rooms are set up, so the cards show no room or seat.",
                            "কোনো কক্ষ নির্ধারিত না থাকায় প্রবেশপত্রে কক্ষ ও আসন দেখাবে না।",
                            lang,
                        ),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 8.dp),
                    )
                }
                Problem(problem)
                if (busy) Text(AppI18n.bi("Working…", "কাজ চলছে…", lang), modifier = Modifier.padding(top = 8.dp))
                val selectedExam = examList.firstOrNull { it.examId == examId }
                if (selectedExam != null && mine.isNotEmpty() && students.isNotEmpty() && !busy) {
                    PrintPdfButton(
                        label = AppI18n.bi(
                            "Print ${students.size} admit card(s)",
                            "${AppI18n.fmtNum(students.size, lang)}-টি প্রবেশপত্র প্রিন্ট করুন",
                            lang,
                        ),
                        modifier = Modifier.padding(top = 10.dp),
                    ) {
                        val allPlans = seatsByDate.values.flatten()
                        printHtml(
                            AppI18n.bi(
                                "Admit Cards - ${selectedExam.examName}",
                                "প্রবেশপত্র - ${AppI18n.trExamName(selectedExam.examName, lang)}",
                                lang,
                            ),
                            io.github.ocpabdurrahim.schooltrack.data.admitCardsPrintHtml(
                                settings, selectedExam, students, routine, allPlans,
                            ),
                            false,
                        )
                    }
                }
            }
        }

        if (mine.isNotEmpty()) {
            students.forEach { s ->
                Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
                    Column(Modifier.padding(16.dp)) {
                        Text(
                            AppI18n.studentDisplayName(s.fullName, s.fullNameBn, lang),
                            style = MaterialTheme.typography.titleMedium,
                        )
                        Text(
                            "${AppI18n.trClassName(s.className, lang)}" +
                                (if (s.section.isNotBlank()) " - ${s.section}" else "") +
                                "  ·  ${AppI18n.tr("Roll", lang)} ${AppI18n.fmtNum(s.rollNo, lang)}" +
                                (s.regNo?.let { "  ·  ${AppI18n.bi("Reg", "রেজিঃ", lang)} ${AppI18n.fmtNum(it, lang)}" } ?: ""),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        HorizontalDivider(Modifier.padding(vertical = 10.dp))
                        mine.forEach { r ->
                            val seat = seatOf(seatsByDate[r.date].orEmpty(), s.studentId)
                            Row(
                                Modifier.fillMaxWidth().padding(vertical = 6.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Column(Modifier.weight(1f)) {
                                    Text(
                                        AppI18n.subjectDisplayName(r.subjectName, null, lang),
                                        style = MaterialTheme.typography.bodyMedium,
                                    )
                                    Text(
                                        "${AppI18n.fmtNum(r.date, lang)} (${AppI18n.trDay(weekdayOf(r.date), lang)})  ·  " +
                                            "${AppI18n.fmtNum(r.startTime, lang)}–${AppI18n.fmtNum(r.endTime, lang)}",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                                Text(
                                    seat?.let {
                                        "${AppI18n.fmtNum(it.first, lang)}  ·  ${AppI18n.bi("seat", "আসন", lang)} ${AppI18n.fmtNum(it.second, lang)}"
                                    } ?: "—",
                                    style = MaterialTheme.typography.bodySmall,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

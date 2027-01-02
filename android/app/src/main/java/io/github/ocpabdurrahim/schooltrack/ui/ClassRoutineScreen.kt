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
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import io.github.ocpabdurrahim.schooltrack.data.Access
import io.github.ocpabdurrahim.schooltrack.data.AdminRepository
import io.github.ocpabdurrahim.schooltrack.data.ClassRoutineDoc
import io.github.ocpabdurrahim.schooltrack.data.ClassRoutineRepository
import io.github.ocpabdurrahim.schooltrack.data.ClassRoutineSlot
import io.github.ocpabdurrahim.schooltrack.data.ClassRow
import io.github.ocpabdurrahim.schooltrack.data.DEFAULT_PERIODS
import io.github.ocpabdurrahim.schooltrack.data.ExamsRepository
import io.github.ocpabdurrahim.schooltrack.data.MemberRow
import io.github.ocpabdurrahim.schooltrack.data.RoutinePeriod
import io.github.ocpabdurrahim.schooltrack.data.SchoolSettings
import io.github.ocpabdurrahim.schooltrack.data.Subject
import io.github.ocpabdurrahim.schooltrack.data.WeekDayCode
import io.github.ocpabdurrahim.schooltrack.data.activeWeekDays
import io.github.ocpabdurrahim.schooltrack.data.findRoutineConflicts
import io.github.ocpabdurrahim.schooltrack.data.isAdmin
import io.github.ocpabdurrahim.schooltrack.data.isClassTeacherRole
import io.github.ocpabdurrahim.schooltrack.data.sortPeriods
import io.github.ocpabdurrahim.schooltrack.data.subjectsForClass
import io.github.ocpabdurrahim.schooltrack.data.visibleClassesFor
import io.github.ocpabdurrahim.schooltrack.data.teacherTimetable
import kotlinx.coroutines.launch

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ClassRoutineScreen(
    access: Access,
    initialClassId: String = "",
    onBack: () -> Unit,
    routineRepo: ClassRoutineRepository = remember { ClassRoutineRepository() },
    admin: AdminRepository = remember { AdminRepository() },
    examsRepo: ExamsRepository = remember { ExamsRepository() },
) {
    val isAdmin = access.isAdmin
    val isStaff = access is Access.Staff
    val myEmail = (access as? Access.Staff)?.email?.trim()?.lowercase().orEmpty()
    val scope = rememberCoroutineScope()

    var routine by remember { mutableStateOf(ClassRoutineDoc(DEFAULT_PERIODS, emptyList())) }
    var classes by remember { mutableStateOf<List<ClassRow>>(emptyList()) }
    var subjects by remember { mutableStateOf<List<Subject>>(emptyList()) }
    var members by remember { mutableStateOf<List<MemberRow>>(emptyList()) }
    var settings by remember { mutableStateOf<SchoolSettings?>(null) }

    var byTeacher by remember { mutableStateOf(false) }
    var classId by remember { mutableStateOf(initialClassId) }
    var teacherEmail by remember { mutableStateOf(myEmail) }
    var selectedDay by remember { mutableStateOf(WeekDayCode.SUN) }

    // Admin slot editor
    var editingPeriod by remember { mutableStateOf<RoutinePeriod?>(null) }
    var slotSubjectId by remember { mutableStateOf("") }
    var slotTeacherEmail by remember { mutableStateOf("") }
    var slotRoom by remember { mutableStateOf("") }

    // Admin bell schedule editor
    var periodsOpen by remember { mutableStateOf(false) }
    var draftPeriods by remember { mutableStateOf(DEFAULT_PERIODS) }

    var busy by remember { mutableStateOf(true) }
    var saving by remember { mutableStateOf(false) }
    var problem by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }

    LaunchedEffect(Unit) {
        try {
            val rt = routineRepo.getClassRoutine()
            val activeCls = admin.listAllClasses().filter { it.active }
            val cls = if (access.isClassTeacherRole) {
                access.visibleClassesFor(activeCls) { it.classTeacher }
            } else {
                activeCls
            }
            val subs = examsRepo.listSubjects()
            val set = runCatching { admin.getSettings() }.getOrNull()
            val mems = if (isStaff) runCatching { admin.listMembers() }.getOrDefault(emptyList()) else emptyList()

            routine = rt
            draftPeriods = rt.periods
            classes = cls
            subjects = subs
            settings = set
            members = mems
            if (classId.isBlank() || cls.none { it.classId == classId }) {
                classId = cls.firstOrNull()?.classId.orEmpty()
            }
            val openDays = activeWeekDays(set?.weekendDays ?: listOf("FRI", "SAT"))
            if (selectedDay !in openDays) selectedDay = openDays.first()
        } catch (_: Exception) {
            problem = "Could not load class routine."
        }
        busy = false
    }

    val weekDays = remember(settings) {
        activeWeekDays(settings?.weekendDays ?: listOf("FRI", "SAT"))
    }
    val periods = remember(routine.periods) { sortPeriods(routine.periods) }
    val classMap = remember(classes) { classes.associateBy { it.classId } }
    val selectedClass = classMap[classId]
    val classSubjects = remember(subjects, selectedClass) {
        val cName = selectedClass?.className.orEmpty()
        if (cName.isBlank()) subjects else subjectsForClass(subjects, cName).ifEmpty { subjects }
    }

    val selectableTeachers = remember(members, routine.slots) {
        val byEmail = linkedMapOf<String, String>()
        members.filter { it.active && (it.role == "TEACHER" || it.role == "CLASS_TEACHER" || (it.role == "ADMIN" || it.role == "HEAD_TEACHER")) }
            .sortedBy { it.name }
            .forEach { byEmail[it.email.lowercase()] = it.name }
        for (s in routine.slots) {
            val em = s.teacherEmail.trim().lowercase()
            if (em.isNotEmpty() && em !in byEmail) byEmail[em] = s.teacherName.ifBlank { em }
        }
        byEmail.entries.map { it.key to it.value }.sortedBy { it.second }
    }

    LaunchedEffect(selectableTeachers) {
        if (teacherEmail.isBlank() && selectableTeachers.isNotEmpty()) {
            teacherEmail = if (selectableTeachers.any { it.first == myEmail }) myEmail else selectableTeachers.first().first
        }
    }

    val slotConflicts = remember(editingPeriod, classId, slotSubjectId, slotTeacherEmail, slotRoom, routine.slots) {
        val ep = editingPeriod ?: return@remember emptyList()
        if (classId.isBlank() || slotSubjectId.isBlank()) return@remember emptyList()
        val subj = subjects.firstOrNull { it.subjectId == slotSubjectId }
        val tName = selectableTeachers.firstOrNull { it.first == slotTeacherEmail.lowercase() }?.second.orEmpty()
        findRoutineConflicts(
            routine.slots,
            ClassRoutineSlot(
                day = selectedDay,
                periodNo = ep.periodNo,
                classId = classId,
                subjectId = slotSubjectId,
                subjectName = subj?.subjectName ?: slotSubjectId,
                teacherEmail = slotTeacherEmail,
                teacherName = tName,
                room = slotRoom,
            ),
        ) { cid -> classMap[cid]?.displayName ?: cid }
    }

    AdminScaffold(
        title = "Class routine",
        subtitle = "Weekly period timetable by section and teacher",
        onBack = onBack,
    ) {
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(
                        selected = !byTeacher,
                        onClick = { byTeacher = false },
                        label = { Text("By section") },
                    )
                    if (isStaff) {
                        FilterChip(
                            selected = byTeacher,
                            onClick = { byTeacher = true },
                            label = { Text("By teacher") },
                        )
                    }
                    if (isAdmin) {
                        FilterChip(
                            selected = periodsOpen,
                            onClick = { draftPeriods = periods; periodsOpen = !periodsOpen },
                            label = { Text("Bell schedule") },
                        )
                    }
                }

                if (!byTeacher) {
                    Picker(
                        "Section",
                        classes.map { it.classId to it.displayName },
                        classId,
                    ) { classId = it; editingPeriod = null }
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        modifier = Modifier.padding(top = 8.dp),
                    ) {
                        weekDays.forEach { d ->
                            FilterChip(
                                selected = selectedDay == d,
                                onClick = { selectedDay = d; editingPeriod = null },
                                label = { Text(d.shortLabel) },
                            )
                        }
                    }
                } else {
                    Picker(
                        "Teacher",
                        selectableTeachers.map { (em, nm) -> em to (nm + if (em == myEmail) " (me)" else "") },
                        teacherEmail,
                    ) { teacherEmail = it }
                }

                if (note.isNotEmpty()) Text(note, color = Green, modifier = Modifier.padding(top = 8.dp))
                Problem(problem)
            }
        }

        if (isAdmin && periodsOpen) {
            Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
                Column(Modifier.padding(16.dp)) {
                    Text("Bell schedule", style = MaterialTheme.typography.titleMedium)
                    draftPeriods.forEachIndexed { idx, p ->
                        Column(Modifier.fillMaxWidth().padding(top = 8.dp)) {
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                OutlinedTextField(
                                    value = p.periodNo.toString(),
                                    onValueChange = { v ->
                                        draftPeriods = draftPeriods.mapIndexed { j, x ->
                                            if (j == idx) x.copy(periodNo = v.toIntOrNull() ?: x.periodNo) else x
                                        }
                                    },
                                    label = { Text("#") },
                                    singleLine = true,
                                    modifier = Modifier.weight(0.6f),
                                )
                                OutlinedTextField(
                                    value = p.label,
                                    onValueChange = { v ->
                                        draftPeriods = draftPeriods.mapIndexed { j, x ->
                                            if (j == idx) x.copy(label = v) else x
                                        }
                                    },
                                    label = { Text("Label") },
                                    singleLine = true,
                                    modifier = Modifier.weight(1.8f),
                                )
                            }
                            Row(
                                Modifier.fillMaxWidth().padding(top = 4.dp),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                OutlinedTextField(
                                    value = p.startTime,
                                    onValueChange = { v ->
                                        draftPeriods = draftPeriods.mapIndexed { j, x ->
                                            if (j == idx) x.copy(startTime = v) else x
                                        }
                                    },
                                    label = { Text("Start") },
                                    singleLine = true,
                                    modifier = Modifier.weight(1f),
                                )
                                OutlinedTextField(
                                    value = p.endTime,
                                    onValueChange = { v ->
                                        draftPeriods = draftPeriods.mapIndexed { j, x ->
                                            if (j == idx) x.copy(endTime = v) else x
                                        }
                                    },
                                    label = { Text("End") },
                                    singleLine = true,
                                    modifier = Modifier.weight(1f),
                                )
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Checkbox(
                                        checked = p.isBreak,
                                        onCheckedChange = { ck ->
                                            draftPeriods = draftPeriods.mapIndexed { j, x ->
                                                if (j == idx) x.copy(isBreak = ck) else x
                                            }
                                        },
                                    )
                                    Text("Break", style = MaterialTheme.typography.bodySmall)
                                }
                                TextButton(onClick = {
                                    draftPeriods = draftPeriods.filterIndexed { j, _ -> j != idx }
                                }) { Text("Remove", color = Bad) }
                            }
                        }
                        HorizontalDivider(Modifier.padding(top = 6.dp), color = Line)
                    }
                    Row(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(onClick = {
                            val nextNo = (draftPeriods.maxOfOrNull { it.periodNo } ?: 0) + 1
                            draftPeriods = draftPeriods + RoutinePeriod(nextNo, "Period $nextNo", "15:00", "15:45", false)
                        }) { Text("+ Add") }
                        Button(
                            enabled = !saving && draftPeriods.isNotEmpty(),
                            onClick = {
                                saving = true; problem = ""; note = ""
                                scope.launch {
                                    try {
                                        routine = routineRepo.savePeriods(draftPeriods)
                                        draftPeriods = routine.periods
                                        periodsOpen = false
                                        note = "Updated bell schedule."
                                    } catch (_: Exception) {
                                        problem = "Could not save bell schedule."
                                    }
                                    saving = false
                                }
                            },
                        ) { Text(if (saving) "Saving…" else "Save") }
                    }
                }
            }
        }

        if (isAdmin && !byTeacher && editingPeriod != null) {
            val ep = editingPeriod!!
            Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
                Column(Modifier.padding(16.dp)) {
                    Text(
                        "${selectedClass?.displayName.orEmpty()} · ${selectedDay.label} · ${ep.label}",
                        style = MaterialTheme.typography.titleMedium,
                    )
                    Picker(
                        "Subject",
                        listOf("" to "— pick subject —") + classSubjects.map {
                            it.subjectId to (it.subjectName + if (it.isOptional) " (4th)" else "")
                        },
                        slotSubjectId,
                    ) { slotSubjectId = it }
                    Picker(
                        "Teacher (optional)",
                        listOf("" to "— unassigned —") + selectableTeachers,
                        slotTeacherEmail,
                    ) { slotTeacherEmail = it }
                    Field("Room (optional)", slotRoom) { slotRoom = it }

                    if (slotConflicts.isNotEmpty()) {
                        Text(
                            slotConflicts.joinToString("\n"),
                            color = Bad,
                            style = MaterialTheme.typography.bodySmall,
                            modifier = Modifier.padding(top = 6.dp),
                        )
                    }

                    Row(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(
                            enabled = !saving && slotSubjectId.isNotBlank() && slotConflicts.isEmpty(),
                            onClick = {
                                saving = true; problem = ""; note = ""
                                val subj = subjects.firstOrNull { it.subjectId == slotSubjectId }
                                val tName = selectableTeachers.firstOrNull { it.first == slotTeacherEmail.lowercase() }?.second.orEmpty()
                                scope.launch {
                                    try {
                                        routine = routineRepo.setSlot(
                                            ClassRoutineSlot(
                                                day = selectedDay,
                                                periodNo = ep.periodNo,
                                                classId = classId,
                                                subjectId = slotSubjectId,
                                                subjectName = subj?.subjectName ?: slotSubjectId,
                                                teacherEmail = slotTeacherEmail,
                                                teacherName = tName,
                                                room = slotRoom.trim(),
                                            ),
                                        )
                                        editingPeriod = null
                                        note = "Saved ${ep.label} on ${selectedDay.shortLabel}."
                                    } catch (_: Exception) {
                                        problem = "Could not save this period."
                                    }
                                    saving = false
                                }
                            },
                        ) { Text(if (saving) "Saving…" else "Save") }

                        OutlinedButton(
                            enabled = !saving,
                            onClick = {
                                saving = true; problem = ""; note = ""
                                scope.launch {
                                    try {
                                        routine = routineRepo.dropSlot(selectedDay, ep.periodNo, classId)
                                        editingPeriod = null
                                        note = "Cleared ${ep.label}."
                                    } catch (_: Exception) {
                                        problem = "Could not clear period."
                                    }
                                    saving = false
                                }
                            },
                        ) { Text("Clear", color = Bad) }

                        TextButton(onClick = { editingPeriod = null }) { Text("Cancel") }
                    }
                }
            }
        }

        Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
            Column(Modifier.padding(16.dp)) {
                when {
                    busy -> Text("Loading routine…", color = Muted)
                    !byTeacher -> {
                        Text(
                            "${selectedClass?.displayName.orEmpty()} — ${selectedDay.label}",
                            style = MaterialTheme.typography.titleMedium,
                        )
                        periods.forEach { p ->
                            val slot = routine.slots.firstOrNull {
                                it.classId == classId && it.day == selectedDay && it.periodNo == p.periodNo
                            }
                            Row(
                                Modifier
                                    .fillMaxWidth()
                                    .then(
                                        if (isAdmin && !p.isBreak) {
                                            Modifier.clickable {
                                                editingPeriod = p
                                                slotSubjectId = slot?.subjectId ?: classSubjects.firstOrNull()?.subjectId.orEmpty()
                                                slotTeacherEmail = slot?.teacherEmail?.lowercase().orEmpty()
                                                slotRoom = slot?.room.orEmpty()
                                            }
                                        } else {
                                            Modifier
                                        },
                                    )
                                    .padding(vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(Modifier.weight(0.9f)) {
                                    Text(p.label, fontWeight = FontWeight.Medium)
                                    Text("${p.startTime}–${p.endTime}", style = MaterialTheme.typography.bodySmall, color = Muted)
                                }
                                Column(Modifier.weight(1.4f)) {
                                    when {
                                        p.isBreak -> Text("Break / Tiffin", color = Muted)
                                        slot != null -> {
                                            Text(slot.subjectName, fontWeight = FontWeight.SemiBold)
                                            val meta = listOfNotNull(
                                                slot.teacherName.takeIf { it.isNotBlank() },
                                                slot.room.takeIf { it.isNotBlank() },
                                            ).joinToString(" · ")
                                            if (meta.isNotEmpty()) {
                                                Text(meta, style = MaterialTheme.typography.bodySmall, color = Muted)
                                            }
                                        }
                                        else -> Text(if (isAdmin) "Tap to assign" else "—", color = Muted)
                                    }
                                }
                            }
                            HorizontalDivider(color = Line)
                        }
                    }
                    else -> {
                        val mine = teacherTimetable(routine.slots, teacherEmail)
                        val tLabel = selectableTeachers.firstOrNull { it.first == teacherEmail.lowercase() }?.second ?: teacherEmail
                        Text(
                            "$tLabel — ${mine.size} period(s) / week",
                            style = MaterialTheme.typography.titleMedium,
                        )
                        if (mine.isEmpty()) {
                            Text("No periods assigned yet.", color = Muted, modifier = Modifier.padding(top = 8.dp))
                        } else {
                            mine.forEach { s ->
                                val pInfo = periods.firstOrNull { it.periodNo == s.periodNo }
                                Row(Modifier.fillMaxWidth().padding(vertical = 8.dp)) {
                                    Column(Modifier.weight(1f)) {
                                        Text(
                                            "${s.day.shortLabel} · ${pInfo?.label ?: "Period ${s.periodNo}"} (${pInfo?.startTime.orEmpty()})",
                                            fontWeight = FontWeight.Medium,
                                        )
                                        Text(
                                            listOfNotNull(
                                                classMap[s.classId]?.displayName ?: s.classId,
                                                s.subjectName,
                                                s.room.takeIf { it.isNotBlank() },
                                            ).joinToString(" · "),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = Muted,
                                        )
                                    }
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

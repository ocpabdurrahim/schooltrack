package io.github.ocpabdurrahim.schooltrack.ui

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
import io.github.ocpabdurrahim.schooltrack.data.ClassRow
import io.github.ocpabdurrahim.schooltrack.data.Component
import io.github.ocpabdurrahim.schooltrack.data.ExamsRepository
import io.github.ocpabdurrahim.schooltrack.data.GROUPS
import io.github.ocpabdurrahim.schooltrack.data.MemberRow
import io.github.ocpabdurrahim.schooltrack.data.RELIGIONS
import io.github.ocpabdurrahim.schooltrack.data.Subject
import io.github.ocpabdurrahim.schooltrack.data.SubjectFilter
import io.github.ocpabdurrahim.schooltrack.data.filterSubjectsCatalog
import io.github.ocpabdurrahim.schooltrack.data.isAdmin
import io.github.ocpabdurrahim.schooltrack.data.isClassTeacherRole
import io.github.ocpabdurrahim.schooltrack.data.subjectSummaryCounts
import io.github.ocpabdurrahim.schooltrack.data.visibleClassesFor
import kotlinx.coroutines.launch

private val CATALOG_PART_PATTERNS: List<Pair<String, List<Component>>> = listOf(
    "One mark, no parts" to emptyList(),
    "CQ 70 + MCQ 30" to listOf(Component("CQ", 70.0, 23.0), Component("MCQ", 30.0, 10.0)),
    "CQ 50 + MCQ 25 + Practical 25" to listOf(
        Component("CQ", 50.0, 17.0),
        Component("MCQ", 25.0, 8.0),
        Component("PRACTICAL", 25.0, 8.0),
    ),
    "CQ 25 + MCQ 25 (out of 50)" to listOf(Component("CQ", 25.0, 8.0), Component("MCQ", 25.0, 8.0)),
    "Written 100" to listOf(Component("WRITTEN", 100.0, 0.0)),
)

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun SubjectsScreen(
    access: Access,
    onOpenRoutine: () -> Unit,
    onBack: () -> Unit,
    examsRepo: ExamsRepository = remember { ExamsRepository() },
    admin: AdminRepository = remember { AdminRepository() },
) {
    val isAdmin = access.isAdmin
    val isClassTeacherOnly = access.isClassTeacherRole
    val scope = rememberCoroutineScope()

    var subjects by remember { mutableStateOf<List<Subject>>(emptyList()) }
    var classes by remember { mutableStateOf<List<ClassRow>>(emptyList()) }
    var members by remember { mutableStateOf<List<MemberRow>>(emptyList()) }
    var filter by remember { mutableStateOf(SubjectFilter()) }

    var editorOpen by remember { mutableStateOf(false) }
    var editingId by remember { mutableStateOf("") }
    var subName by remember { mutableStateOf("") }
    var subCode by remember { mutableStateOf("") }
    var fullMarks by remember { mutableStateOf("100") }
    var selectedClasses by remember { mutableStateOf<Set<String>>(emptySet()) }
    var selectedGroups by remember { mutableStateOf<Set<String>>(emptySet()) }
    var selectedReligions by remember { mutableStateOf<Set<String>>(emptySet()) }
    var components by remember { mutableStateOf<List<Component>>(emptyList()) }
    var combineGroup by remember { mutableStateOf("") }
    var isOptional by remember { mutableStateOf(false) }
    var confirmDeleteId by remember { mutableStateOf("") }

    var busy by remember { mutableStateOf(true) }
    var saving by remember { mutableStateOf(false) }
    var problem by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }

    suspend fun reload() {
        busy = true
        try {
            subjects = examsRepo.listSubjects()
            val activeClasses = admin.listAllClasses().filter { it.active }
            classes = if (isClassTeacherOnly) {
                access.visibleClassesFor(activeClasses) { it.classTeacher }
            } else {
                activeClasses
            }
            members = runCatching { admin.listMembers() }.getOrDefault(emptyList())
            if (isClassTeacherOnly) {
                val allowedNames = classes.map { it.className }.distinct()
                if (filter.className !in allowedNames) {
                    filter = filter.copy(className = allowedNames.firstOrNull().orEmpty())
                }
            }
            problem = ""
        } catch (_: Exception) {
            problem = "Could not load subjects."
        }
        busy = false
    }

    LaunchedEffect(Unit) { reload() }

    val classNames = remember(classes) { classes.map { it.className }.distinct() }
    val classLabelById = remember(classes) { classes.associate { it.classId to it.displayName } }

    val teachersBySubject = remember(members, classLabelById) {
        val out = mutableMapOf<String, MutableList<String>>()
        for (m in members) {
            if (!m.active || (m.role != "TEACHER" && m.role != "CLASS_TEACHER")) continue
            val bySubj = linkedMapOf<String, MutableList<String>>()
            for (pair in m.teaches) {
                val parts = pair.split('|')
                val cid = parts.getOrNull(0).orEmpty()
                val sid = parts.getOrNull(1).orEmpty()
                if (sid.isBlank()) continue
                bySubj.getOrPut(sid) { mutableListOf() } += (classLabelById[cid] ?: cid)
            }
            for ((sid, clsList) in bySubj) {
                out.getOrPut(sid) { mutableListOf() } +=
                    if (clsList.isNotEmpty()) "${m.name} (${clsList.joinToString(", ")})" else m.name
            }
        }
        out
    }

    val filtered = remember(subjects, filter, isClassTeacherOnly, classNames) {
        val base = filterSubjectsCatalog(subjects, filter)
        if (!isClassTeacherOnly) base
        else {
            val allowed = classNames.toSet()
            base.filter { sub -> sub.classNames.any { it in allowed } }
        }
    }
    val summary = remember(filtered) { subjectSummaryCounts(filtered) }

    fun startNew() {
        editingId = ""
        subName = ""
        subCode = ""
        fullMarks = "100"
        selectedClasses = if (filter.className.isNotEmpty()) setOf(filter.className) else emptySet()
        selectedGroups = emptySet()
        selectedReligions = emptySet()
        components = emptyList()
        combineGroup = ""
        isOptional = false
        editorOpen = true
        problem = ""; note = ""
    }

    fun startEdit(s: Subject) {
        editingId = s.subjectId
        subName = s.subjectName
        subCode = s.subjectCode.orEmpty()
        fullMarks = s.fullMarks.toInt().toString()
        selectedClasses = s.classNames.toSet()
        selectedGroups = s.groupNames.toSet()
        selectedReligions = s.religions.toSet()
        components = s.components
        combineGroup = s.combineGroup.orEmpty()
        isOptional = s.isOptional
        editorOpen = true
        problem = ""; note = ""
    }

    AdminScaffold(
        title = "Subjects",
        subtitle = "Curriculum, codes, mark parts and assigned teachers",
        onBack = onBack,
    ) {
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        "${summary.total} subject(s) · ${summary.compulsory} compulsory · ${summary.optional} 4th",
                        style = MaterialTheme.typography.titleSmall,
                        modifier = Modifier.weight(1f),
                    )
                    TextButton(onClick = onOpenRoutine) { Text("Class routine") }
                }

                val classOptions = buildList {
                    if (!isClassTeacherOnly || classNames.size > 1) {
                        add("" to if (isClassTeacherOnly) "All my classes" else "All classes")
                    }
                    classNames.forEach { add(it to it) }
                }
                Picker(
                    "Class",
                    classOptions,
                    filter.className,
                ) { filter = filter.copy(className = it) }

                Picker(
                    "Group",
                    listOf("" to "All groups") + GROUPS.map { it to it },
                    filter.groupName,
                ) { filter = filter.copy(groupName = it) }

                OutlinedTextField(
                    value = filter.query,
                    onValueChange = { filter = filter.copy(query = it) },
                    label = { Text("Search subject, code, or tag") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth().padding(top = 6.dp),
                )

                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 6.dp)) {
                    FilterChip(
                        selected = filter.optionalOnly,
                        onClick = { filter = filter.copy(optionalOnly = !filter.optionalOnly) },
                        label = { Text("4th subject only") },
                    )
                    Spacer(Modifier.weight(1f))
                    if (isAdmin && !editorOpen) {
                        Button(onClick = { startNew() }) { Text("+ Add subject") }
                    }
                }

                if (note.isNotEmpty()) {
                    Text(note, color = Green, modifier = Modifier.padding(top = 8.dp))
                }
                Problem(problem)
            }
        }

        if (isAdmin && editorOpen) {
            Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
                Column(Modifier.padding(16.dp)) {
                    Text(
                        if (editingId.isBlank()) "Add subject" else "Edit $subName",
                        style = MaterialTheme.typography.titleMedium,
                    )
                    Field("Subject name", subName) { subName = it }
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        OutlinedTextField(
                            value = subCode,
                            onValueChange = { subCode = it },
                            label = { Text("Code") },
                            singleLine = true,
                            modifier = Modifier.weight(1f).padding(top = 8.dp),
                        )
                        OutlinedTextField(
                            value = fullMarks,
                            onValueChange = { fullMarks = it },
                            label = { Text("Full marks") },
                            singleLine = true,
                            modifier = Modifier.weight(1f).padding(top = 8.dp),
                        )
                    }

                    Text("Classes that sit it", style = MaterialTheme.typography.labelLarge, modifier = Modifier.padding(top = 10.dp))
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        classNames.forEach { n ->
                            FilterChip(
                                selected = n in selectedClasses,
                                onClick = {
                                    selectedClasses = if (n in selectedClasses) selectedClasses - n else selectedClasses + n
                                },
                                label = { Text(n) },
                            )
                        }
                    }

                    Text("Groups (none = whole class)", style = MaterialTheme.typography.labelLarge, modifier = Modifier.padding(top = 10.dp))
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        GROUPS.forEach { g ->
                            FilterChip(
                                selected = g in selectedGroups,
                                onClick = {
                                    selectedGroups = if (g in selectedGroups) selectedGroups - g else selectedGroups + g
                                },
                                label = { Text(g) },
                            )
                        }
                    }

                    Text("Religions (for Religion papers)", style = MaterialTheme.typography.labelLarge, modifier = Modifier.padding(top = 10.dp))
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        RELIGIONS.forEach { r ->
                            FilterChip(
                                selected = r in selectedReligions,
                                onClick = {
                                    selectedReligions = if (r in selectedReligions) selectedReligions - r else selectedReligions + r
                                },
                                label = { Text(r) },
                            )
                        }
                    }

                    val currentPatIdx = CATALOG_PART_PATTERNS.indexOfFirst { it.second == components }
                    Picker(
                        "Marked in parts",
                        CATALOG_PART_PATTERNS.mapIndexed { idx, p -> idx.toString() to p.first },
                        if (currentPatIdx >= 0) currentPatIdx.toString() else "",
                    ) { pickedIdx ->
                        pickedIdx.toIntOrNull()?.let { idx ->
                            val comps = CATALOG_PART_PATTERNS[idx].second
                            components = comps
                            if (comps.isNotEmpty()) fullMarks = comps.sumOf { it.max }.toInt().toString()
                        }
                    }

                    Field("Combined grade tag (optional, e.g. BAN)", combineGroup) { combineGroup = it }

                    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 6.dp)) {
                        Checkbox(checked = isOptional, onCheckedChange = { isOptional = it })
                        Text("Optional (4th subject)")
                    }

                    Row(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Button(
                            enabled = !saving,
                            onClick = {
                                if (subName.isBlank()) { problem = "A subject needs a name."; return@Button }
                                if (selectedClasses.isEmpty()) { problem = "Pick at least one class."; return@Button }
                                saving = true; problem = ""; note = ""
                                scope.launch {
                                    try {
                                        val groups = if (selectedGroups.size == GROUPS.size) emptyList() else selectedGroups.toList()
                                        val rels = if (selectedReligions.size == RELIGIONS.size) emptyList() else selectedReligions.toList()
                                        examsRepo.saveSubject(
                                            Subject(
                                                subjectId = editingId,
                                                subjectName = subName.trim(),
                                                subjectCode = subCode.trim().ifBlank { null },
                                                classNames = selectedClasses.toList(),
                                                fullMarks = fullMarks.toDoubleOrNull() ?: 100.0,
                                                isOptional = isOptional,
                                                sortOrder = subjects.lastOrNull()?.sortOrder?.plus(1L) ?: 1L,
                                                components = components,
                                                combineGroup = combineGroup.trim().uppercase().ifBlank { null },
                                                groupNames = groups,
                                                religions = rels,
                                            ),
                                        )
                                        note = if (editingId.isBlank()) "Added ${subName.trim()}." else "Saved ${subName.trim()}."
                                        editorOpen = false
                                        reload()
                                    } catch (_: Exception) {
                                        problem = "Could not save subject. Only an administrator may modify subjects."
                                    }
                                    saving = false
                                }
                            },
                        ) { Text(if (saving) "Saving…" else "Save subject") }

                        OutlinedButton(onClick = { editorOpen = false }) { Text("Cancel") }
                    }
                }
            }
        }

        Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
            Column(Modifier.padding(16.dp)) {
                if (busy) {
                    Text("Loading subjects…", color = Muted)
                } else if (filtered.isEmpty()) {
                    Text("No subjects match these filters.", color = Muted)
                } else {
                    filtered.forEach { s ->
                        val teachers = teachersBySubject[s.subjectId].orEmpty()
                        Column(Modifier.fillMaxWidth().padding(vertical = 8.dp)) {
                            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                                Column(Modifier.weight(1f)) {
                                    Text(
                                        s.subjectName +
                                            (s.subjectCode?.takeIf { it.isNotBlank() }?.let { " ($it)" } ?: "") +
                                            (if (s.isOptional) " · 4th" else ""),
                                        fontWeight = FontWeight.SemiBold,
                                    )
                                    val partsDesc = if (s.components.isNotEmpty()) {
                                        s.components.joinToString(" + ") { "${it.name} ${it.max.toInt()}" }
                                    } else {
                                        "${s.fullMarks.toInt()} marks"
                                    }
                                    Text(
                                        listOfNotNull(
                                            s.classNames.joinToString(", ").ifBlank { "No class" },
                                            partsDesc,
                                            s.combineGroup?.takeIf { it.isNotBlank() }?.let { "Combined: $it" },
                                            s.groupNames.takeIf { it.isNotEmpty() && it.size < GROUPS.size }?.joinToString("/"),
                                            s.religions.takeIf { it.isNotEmpty() && it.size < RELIGIONS.size }?.joinToString("/"),
                                        ).joinToString(" · "),
                                        style = MaterialTheme.typography.bodySmall,
                                        color = Muted,
                                    )
                                    if (teachers.isNotEmpty()) {
                                        Text(
                                            "Teachers: ${teachers.joinToString("; ")}",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = Green,
                                        )
                                    }
                                }
                                if (isAdmin) {
                                    TextButton(onClick = { startEdit(s) }) { Text("Edit") }
                                    if (confirmDeleteId == s.subjectId) {
                                        TextButton(
                                            enabled = !saving,
                                            onClick = {
                                                saving = true; problem = ""; note = ""
                                                scope.launch {
                                                    try {
                                                        examsRepo.deleteSubject(s.subjectId)
                                                        confirmDeleteId = ""
                                                        note = "Removed ${s.subjectName}."
                                                        reload()
                                                    } catch (_: Exception) {
                                                        problem = "Could not remove subject."
                                                    }
                                                    saving = false
                                                }
                                            },
                                        ) { Text("Confirm", color = Bad) }
                                    } else {
                                        TextButton(onClick = { confirmDeleteId = s.subjectId }) {
                                            Text("Remove", color = Bad)
                                        }
                                    }
                                }
                            }
                        }
                        HorizontalDivider(color = Line)
                    }
                }
            }
        }
    }
}

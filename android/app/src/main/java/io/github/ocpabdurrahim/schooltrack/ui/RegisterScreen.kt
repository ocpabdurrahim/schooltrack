package io.github.ocpabdurrahim.schooltrack.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Button
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.MenuAnchorType
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import io.github.ocpabdurrahim.schooltrack.data.AttendanceRepository
import io.github.ocpabdurrahim.schooltrack.data.RegisterRow
import io.github.ocpabdurrahim.schooltrack.data.Access
import io.github.ocpabdurrahim.schooltrack.data.AdminRepository
import io.github.ocpabdurrahim.schooltrack.data.AppI18n
import io.github.ocpabdurrahim.schooltrack.data.MemberRow
import io.github.ocpabdurrahim.schooltrack.data.SchoolClass
import io.github.ocpabdurrahim.schooltrack.data.Status
import io.github.ocpabdurrahim.schooltrack.data.canMarkRegister
import io.github.ocpabdurrahim.schooltrack.data.classTeacherName
import io.github.ocpabdurrahim.schooltrack.data.registersFor
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun RegisterScreen(
    email: String,
    access: Access,
    onBack: () -> Unit,
    repo: AttendanceRepository = remember { AttendanceRepository() },
    admin: AdminRepository = remember { AdminRepository() },
) {
    val scope = rememberCoroutineScope()
    val lang by AppI18n.lang.collectAsState()
    val today = remember { repo.todayInDhaka() }

    var classes by remember { mutableStateOf<List<SchoolClass>>(emptyList()) }
    var selected by remember { mutableStateOf<SchoolClass?>(null) }
    var rows by remember { mutableStateOf<List<RegisterRow>>(emptyList()) }
    var expanded by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(true) }
    var problem by remember { mutableStateOf("") }
    var confirmReset by remember { mutableStateOf(false) }
    var resetting by remember { mutableStateOf(false) }
    var resetNote by remember { mutableStateOf("") }
    val isAdmin = (access as? Access.Staff)?.let { it.role == "ADMIN" || it.role == "HEAD_TEACHER" } == true
    /** Only to put a name to the class teacher. Staff may read the roster. */
    var staff by remember { mutableStateOf<List<MemberRow>>(emptyList()) }

    LaunchedEffect(Unit) {
        try {
            classes = repo.listClasses()
            // A class teacher opens on their OWN section, not on Class 6 - A.
            selected = access.registersFor(classes) { it.classTeacher }.firstOrNull()
        } catch (_: Exception) {
            problem = "Could not read the class list."
        }
    }

    // Its own effect: a refused roster read must not stop the register
    // loading, and the only thing lost is a name.
    LaunchedEffect(Unit) {
        staff = try { admin.listMembers() } catch (_: Exception) { emptyList() }
    }

    /**
     * THE RULE IS THE CONTROL -- `marksAttendanceFor()` in firestore.rules is
     * what refuses a mark. This only spares a class teacher from being
     * offered a register they cannot take.
     */
    val myClasses = access.registersFor(classes) { it.classTeacher }
    val canMark = access.canMarkRegister(selected?.classTeacher)
    val noRegisters = access is Access.Staff && access.role == "TEACHER" && myClasses.isEmpty()

    // The chosen section can leave the list while the screen is open: an
    // admin may hand the register to somebody else, and the access record is
    // watched now rather than read once at sign-in.
    LaunchedEffect(myClasses.map { it.classId }.joinToString(",")) {
        if (myClasses.isNotEmpty() && myClasses.none { it.classId == selected?.classId }) {
            selected = myClasses.first()
        }
    }

    LaunchedEffect(selected) {
        val cls = selected ?: return@LaunchedEffect
        busy = true
        problem = ""
        confirmReset = false
        try {
            rows = repo.loadRegister(cls.classId, today)
        } catch (_: Exception) {
            problem = "Could not load the register."
        }
        busy = false
    }

    fun clearToday() {
        val cls = selected ?: return
        if (!isAdmin || resetting) return
        if (!confirmReset) {
            confirmReset = true
            resetNote = ""
            return
        }
        resetting = true
        problem = ""
        resetNote = ""
        scope.launch {
            try {
                val res = repo.resetAttendance(classId = cls.classId, fromDate = today, toDate = today)
                confirmReset = false
                resetNote = if (res.deletedMarks > 0 || res.deletedSessions > 0) {
                    "Reset ${res.deletedMarks} mark(s) for $today."
                } else {
                    "No attendance marks on $today."
                }
                rows = repo.loadRegister(cls.classId, today)
            } catch (_: Exception) {
                problem = "Could not reset attendance. Only an administrator can delete marks."
            }
            resetting = false
        }
    }

    fun setStatus(row: RegisterRow, status: Status) {
        if (!canMark) return
        // optimistic: the row flips at once, and is put back if the write fails
        val before = rows
        rows = rows.map { if (it.student.studentId == row.student.studentId) it.copy(status = status, via = "MANUAL") else it }
        scope.launch {
            try {
                repo.openSession(today, email)
                repo.mark(row.student, today, status, "MANUAL", email)
            } catch (_: Exception) {
                rows = before
                problem = "That change was refused. Your account may not mark attendance."
            }
        }
    }

    val present = rows.count { it.status == Status.P || it.status == Status.L }

    Column(Modifier.fillMaxSize().padding(16.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text("Today's register", style = MaterialTheme.typography.headlineSmall)
            androidx.compose.foundation.layout.Spacer(Modifier.weight(1f))
            TextButton(onClick = onBack) { Text("Back") }
        }
        Text(
            today + "  ·  " + present + " of " + rows.size + " present",
            style = MaterialTheme.typography.bodyMedium,
        )

        ExposedDropdownMenuBox(
            expanded = expanded,
            onExpandedChange = { expanded = !expanded },
            modifier = Modifier.fillMaxWidth().padding(top = 12.dp),
        ) {
            OutlinedTextField(
                value = selected?.displayName ?: "",
                onValueChange = {},
                readOnly = true,
                label = { Text("Section") },
                trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = expanded) },
                modifier = Modifier.menuAnchor(MenuAnchorType.PrimaryNotEditable).fillMaxWidth(),
            )
            ExposedDropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
                myClasses.forEach { c ->
                    DropdownMenuItem(
                        text = { Text(c.displayName) },
                        onClick = { selected = c; expanded = false },
                    )
                }
            }
        }

        // Whose register this is, so a stand-in knows whose work they do.
        selected?.let { c ->
            val name = classTeacherName(c.classTeacher, staff)
            Text(
                if (name.isNotEmpty()) {
                    "Class teacher: " + name
                } else {
                    "No class teacher is set for this section — " +
                        "only an administrator can mark it."
                },
                style = MaterialTheme.typography.bodySmall,
                modifier = Modifier.padding(top = 8.dp),
            )
            if (isAdmin) {
                Row(
                    Modifier.padding(top = 8.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    androidx.compose.material3.OutlinedButton(
                        enabled = !resetting,
                        onClick = { clearToday() },
                    ) {
                        Text(
                            when {
                                resetting -> "Resetting…"
                                confirmReset -> "Tap again to reset today"
                                else -> "Reset today's register"
                            },
                        )
                    }
                    if (confirmReset && !resetting) {
                        TextButton(onClick = { confirmReset = false }) { Text("Cancel") }
                    }
                }
            }
        }
        if (resetNote.isNotEmpty()) {
            Text(
                resetNote,
                color = MaterialTheme.colorScheme.primary,
                style = MaterialTheme.typography.bodyMedium,
                modifier = Modifier.padding(top = 8.dp),
            )
        }

        if (noRegisters) {
            Text(
                "You are not the class teacher of any section yet. The register is " +
                    "taken by whoever takes the section's first period, and an " +
                    "administrator sets that on Classes and sections.",
                style = MaterialTheme.typography.bodyMedium,
                modifier = Modifier.padding(top = 12.dp),
            )
        } else if (!canMark) {
            Text(
                if (access is Access.Staff && access.role == "TEACHER") {
                    "You can see this register but not change it — it is taken by " +
                        "this section's class teacher."
                } else {
                    "You can see this register but not change it — marking " +
                        "attendance is for a section's class teacher, or an administrator."
                },
                style = MaterialTheme.typography.bodyMedium,
                modifier = Modifier.padding(top = 12.dp),
            )
        }

        if (problem.isNotEmpty()) {
            Text(
                problem,
                color = MaterialTheme.colorScheme.error,
                style = MaterialTheme.typography.bodyMedium,
                modifier = Modifier.padding(top = 12.dp),
            )
        }

        if (busy) {
            Text("Loading…", modifier = Modifier.padding(top = 16.dp))
        }

        LazyColumn(Modifier.fillMaxWidth().padding(top = 12.dp)) {
            items(rows, key = { it.student.studentId }) { row ->
                Column(Modifier.fillMaxWidth().padding(vertical = 6.dp)) {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            row.student.rollNo.toString(),
                            style = MaterialTheme.typography.bodyMedium,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.padding(end = 10.dp),
                        )
                        Text(
                            AppI18n.studentDisplayName(row.student.fullName, row.student.fullNameBn, lang),
                            style = MaterialTheme.typography.bodyLarge,
                        )
                        if (row.via == "SCAN") {
                            Text(
                                "  scanned",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.primary,
                            )
                        }
                    }
                    SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth().padding(top = 4.dp)) {
                        Status.entries.forEachIndexed { index, status ->
                            SegmentedButton(
                                selected = row.status == status,
                                onClick = { setStatus(row, status) },
                                enabled = canMark,
                                shape = SegmentedButtonDefaults.itemShape(index, Status.entries.size),
                            ) { Text(status.name) }
                        }
                    }
                }
                HorizontalDivider()
            }
        }
    }
}

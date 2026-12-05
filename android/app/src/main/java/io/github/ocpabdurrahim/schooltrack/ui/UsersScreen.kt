package io.github.ocpabdurrahim.schooltrack.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.Checkbox
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.unit.dp
import io.github.ocpabdurrahim.schooltrack.data.AdminRepository
import io.github.ocpabdurrahim.schooltrack.data.GuardianRow
import io.github.ocpabdurrahim.schooltrack.data.JoinRequest
import io.github.ocpabdurrahim.schooltrack.data.JoinRequestRepository
import io.github.ocpabdurrahim.schooltrack.data.AttendanceRepository
import io.github.ocpabdurrahim.schooltrack.data.SchoolClass
import io.github.ocpabdurrahim.schooltrack.data.ExamsRepository
import io.github.ocpabdurrahim.schooltrack.data.Subject
import io.github.ocpabdurrahim.schooltrack.data.subjectsForClass
import io.github.ocpabdurrahim.schooltrack.data.teachKey
import io.github.ocpabdurrahim.schooltrack.data.teachParts
import io.github.ocpabdurrahim.schooltrack.data.MemberRow
import io.github.ocpabdurrahim.schooltrack.data.PeopleRepository
import io.github.ocpabdurrahim.schooltrack.data.ROLES
import io.github.ocpabdurrahim.schooltrack.data.StudentDetail
import io.github.ocpabdurrahim.schooltrack.data.lockoutRisk
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private val ROLE_TEXT = mapOf(
    "ADMIN" to "Administrator — everything, including permissions",
    "TEACHER" to "Teacher — attendance and student lookup",
    "ACCOUNTS" to "Accounts — fees and expenses",
    "OFFICE" to "Office — student records and documents",
)

/**
 * Who may sign in.
 *
 * Signing in grants nothing by itself: access comes from these two records,
 * and only an administrator may write them. Nothing here creates the Firebase
 * account — the person signs up themselves, with their own password, and
 * confirms their email address.
 */
@Composable
fun UsersScreen(
    onBack: () -> Unit,
    admin: AdminRepository = remember { AdminRepository() },
    people: PeopleRepository = remember { PeopleRepository() },
    requests: JoinRequestRepository = remember { JoinRequestRepository() },
    exams: ExamsRepository = remember { ExamsRepository() },
    attendance: AttendanceRepository = remember { AttendanceRepository() },
) {
    val scope = rememberCoroutineScope()
    var members by remember { mutableStateOf<List<MemberRow>>(emptyList()) }
    var guardians by remember { mutableStateOf<List<GuardianRow>>(emptyList()) }
    var m by remember { mutableStateOf(MemberRow("", "", "TEACHER", true)) }
    var g by remember { mutableStateOf(GuardianRow("", "", emptyList(), true)) }
    var children by remember { mutableStateOf<List<StudentDetail>>(emptyList()) }
    var search by remember { mutableStateOf("") }
    var found by remember { mutableStateOf<List<StudentDetail>>(emptyList()) }
    var queue by remember { mutableStateOf<List<JoinRequest>>(emptyList()) }
    var asRole by remember { mutableStateOf<Map<String, String>>(emptyMap()) }
    var classes by remember { mutableStateOf<List<SchoolClass>>(emptyList()) }
    var subjects by remember { mutableStateOf<List<Subject>>(emptyList()) }
    var pickClass by remember { mutableStateOf("") }
    var pickSubject by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(true) }
    var problem by remember { mutableStateOf("") }

    suspend fun load() {
        members = try { admin.listMembers() } catch (_: Exception) { emptyList() }
        guardians = try { admin.listGuardians() } catch (_: Exception) { emptyList() }
        queue = try { requests.list() } catch (_: Exception) { emptyList() }
        busy = false
    }

    LaunchedEffect(Unit) { load() }

    // Only an administrator reaches this screen, so both lists are readable.
    LaunchedEffect(Unit) {
        classes = try { attendance.listClasses() } catch (_: Exception) { emptyList() }
        subjects = try { exams.listSubjects() } catch (_: Exception) { emptyList() }
    }

    // the child picker searches only when asked, so typing an email costs nothing
    LaunchedEffect(search) {
        if (search.trim().length < 2) { found = emptyList(); return@LaunchedEffect }
        delay(250)
        found = try { people.findStudents(null, search).take(8) } catch (_: Exception) { emptyList() }
    }

    val refused = "That save was refused. Only an administrator may change who can sign in."

    AdminScaffold(
        "Who can sign in",
        "Access comes from these records, never from the account itself",
        onBack,
    ) {
        // ---- waiting -----------------------------------------------------
        // Somebody already given access does not belong in the queue, however
        // they got in — approved here, or typed in by hand while the request
        // sat waiting.
        val known = members.map { it.email }.toSet()
        val pending = queue.filterNot { it.email in known }
        val waiting = pending.filter { it.status == "PENDING" }
        val turnedDown = pending.filter { it.status == "DECLINED" }

        /**
         * Approving is just writing the member record — the same write the
         * form below does, with the address already typed by the person it
         * belongs to. The request is then thrown away: it has done its job.
         *
         * A teacher arrives with NO papers, so they can enter no marks until
         * an administrator gives them some.
         */
        fun approve(r: JoinRequest) {
            busy = true; problem = ""
            scope.launch {
                try {
                    admin.saveMember(
                        MemberRow(r.email, r.name, asRole[r.email] ?: "TEACHER", true),
                    )
                    requests.remove(r.email)
                    load()
                } catch (_: Exception) { problem = refused; busy = false }
            }
        }

        if (waiting.isNotEmpty()) {
            Card(Modifier.fillMaxWidth().padding(bottom = 12.dp)) {
                Column(Modifier.padding(16.dp)) {
                    Text("Waiting for approval", style = MaterialTheme.typography.titleMedium)
                    Text(
                        "They made their own account and confirmed the address shown, " +
                            "which is why it does not have to be retyped. Asking granted " +
                            "them nothing — approving is what grants access. A teacher " +
                            "starts with no papers.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 4.dp),
                    )

                    waiting.forEach { r ->
                        Column(Modifier.fillMaxWidth().padding(top = 12.dp)) {
                            Text(r.name, style = MaterialTheme.typography.bodyLarge)
                            Text(
                                r.email + (if (r.note.isNotEmpty()) "  ·  " + r.note else ""),
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            Picker(
                                "Role",
                                ROLES.map { it to (ROLE_TEXT[it] ?: it) },
                                asRole[r.email] ?: "TEACHER",
                            ) { asRole = asRole + (r.email to it) }
                            Row(
                                Modifier.fillMaxWidth().padding(top = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Button(enabled = !busy, onClick = { approve(r) }) {
                                    Text("Approve")
                                }
                                TextButton(
                                    enabled = !busy,
                                    onClick = {
                                        busy = true; problem = ""
                                        scope.launch {
                                            try {
                                                requests.decline(r.email)
                                                load()
                                            } catch (_: Exception) {
                                                problem = refused; busy = false
                                            }
                                        }
                                    },
                                ) { Text("Decline") }
                            }
                            HorizontalDivider()
                        }
                    }
                }
            }
        }

        if (turnedDown.isNotEmpty()) {
            Card(Modifier.fillMaxWidth().padding(bottom = 12.dp)) {
                Column(Modifier.padding(16.dp)) {
                    Text("Turned down", style = MaterialTheme.typography.titleMedium)
                    Text(
                        "Kept so the same person asking again is visible rather than new.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 4.dp),
                    )
                    turnedDown.forEach { r ->
                        Row(
                            Modifier.fillMaxWidth().padding(top = 10.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(Modifier.weight(1f)) {
                                Text(r.name, style = MaterialTheme.typography.bodyMedium)
                                Text(
                                    r.email,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                            TextButton(enabled = !busy, onClick = { approve(r) }) {
                                Text("Approve")
                            }
                        }
                        HorizontalDivider()
                    }
                }
            }
        }

        // ---- staff -------------------------------------------------------
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Text("Staff access", style = MaterialTheme.typography.titleMedium)

                // Shown here rather than on the dashboard because the fix is
                // on this screen: whoever reads it can act on it without
                // going anywhere.
                val risk = lockoutRisk(members)
                if (risk.atRisk) {
                    Text(
                        (if (risk.admins == 1) "Only one person can get in. "
                         else "Nobody can grant access. ") + risk.warning,
                        style = MaterialTheme.typography.bodySmall,
                        color = Bad,
                        modifier = Modifier.padding(top = 8.dp),
                    )
                }

                members.forEach { row ->
                    Row(
                        Modifier.fillMaxWidth()
                            .clickable { m = row; problem = ""; pickSubject = "" }
                            .padding(vertical = 10.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(row.name, style = MaterialTheme.typography.bodyLarge)
                            Text(
                                row.email + "  ·  " + (if (row.active) row.role else "no access"),
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        Text("edit", color = MaterialTheme.colorScheme.primary)
                    }
                    HorizontalDivider()
                }

                Field("Email", m.email) { m = m.copy(email = it) }
                Field("Name", m.name) { m = m.copy(name = it) }
                Picker("Role", ROLES.map { it to (ROLE_TEXT[it] ?: it) }, m.role) {
                    m = m.copy(role = it)
                }

                if (m.role == "TEACHER") {
                    Text(
                        "Papers this teacher may enter marks for",
                        style = MaterialTheme.typography.titleSmall,
                        modifier = Modifier.padding(top = 14.dp),
                    )
                    Text(
                        "Marks only. Attendance and student lookup come with the role. " +
                            "A teacher with no paper here can enter no marks at all — " +
                            "which is what a brand-new account should be.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )

                    if (m.teaches.isEmpty()) {
                        Text(
                            "No papers yet.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(top = 8.dp),
                        )
                    } else {
                        m.teaches.forEach { key ->
                            val (cid, sid) = teachParts(key)
                            Row(
                                Modifier.fillMaxWidth().padding(vertical = 8.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    (classes.find { it.classId == cid }?.displayName ?: cid) +
                                        "  ·  " +
                                        (subjects.find { it.subjectId == sid }?.subjectName ?: sid),
                                    style = MaterialTheme.typography.bodyMedium,
                                    modifier = Modifier.weight(1f),
                                )
                                TextButton(
                                    onClick = { m = m.copy(teaches = m.teaches - key) },
                                ) { Text("Remove") }
                            }
                            HorizontalDivider()
                        }
                    }

                    // A class is only offered the subjects it actually sits.
                    val pickedClass = classes.find { it.classId == pickClass }
                    val offerable =
                        if (pickedClass == null) emptyList()
                        else subjectsForClass(subjects, pickedClass.className)

                    Picker(
                        "Class",
                        listOf("" to "Choose…") + classes.map { it.classId to it.displayName },
                        pickClass,
                    ) { pickClass = it; pickSubject = "" }

                    Picker(
                        "Subject",
                        listOf("" to "Choose…") +
                            offerable.map { it.subjectId to it.subjectName },
                        pickSubject,
                    ) { pickSubject = it }

                    if (pickedClass != null && offerable.isEmpty()) {
                        Text(
                            "No subject is set up for that class yet — add them under " +
                                "Exams and subjects first.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }

                    Button(
                        enabled = pickClass.isNotEmpty() && pickSubject.isNotEmpty(),
                        onClick = {
                            val key = teachKey(pickClass, pickSubject)
                            if (key !in m.teaches) m = m.copy(teaches = m.teaches + key)
                            pickSubject = ""
                        },
                        modifier = Modifier.padding(top = 8.dp),
                    ) { Text("Add paper") }
                }
                Row(
                    Modifier.fillMaxWidth().padding(top = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Checkbox(checked = m.active, onCheckedChange = { m = m.copy(active = it) })
                    Text("Can sign in")
                }

                Button(
                    enabled = !busy,
                    onClick = {
                        if (!m.email.contains("@")) {
                            problem = "A member needs the email they sign in with."
                            return@Button
                        }
                        busy = true; problem = ""
                        scope.launch {
                            try {
                                admin.saveMember(m)
                                m = MemberRow("", "", "TEACHER", true)
                                load()
                            } catch (_: Exception) { problem = refused; busy = false }
                        }
                    },
                    modifier = Modifier.padding(top = 12.dp),
                ) { Text("Save staff access") }

                Text(
                    "Access is removed by unticking “can sign in”, not by deleting the " +
                        "record: their name stays readable on the attendance they marked.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 8.dp),
                )
            }
        }

        // ---- parents -----------------------------------------------------
        Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
            Column(Modifier.padding(16.dp)) {
                Text("Parent access", style = MaterialTheme.typography.titleMedium)

                guardians.forEach { row ->
                    Row(
                        Modifier.fillMaxWidth()
                            .clickable {
                                g = row
                                problem = ""
                                scope.launch {
                                    children = row.studentIds.mapNotNull {
                                        try { people.getStudent(it) } catch (_: Exception) { null }
                                    }
                                }
                            }
                            .padding(vertical = 10.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(row.name, style = MaterialTheme.typography.bodyLarge)
                            Text(
                                row.email + "  ·  " + row.studentIds.size + " linked" +
                                    (if (!row.active) "  ·  no access" else ""),
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        Text("edit", color = MaterialTheme.colorScheme.primary)
                    }
                    HorizontalDivider()
                }

                Field("Email", g.email) { g = g.copy(email = it) }
                Field("Name", g.name) { g = g.copy(name = it) }

                Text("Children", style = MaterialTheme.typography.labelMedium,
                     modifier = Modifier.padding(top = 12.dp))
                children.forEach { c ->
                    Row(
                        Modifier.fillMaxWidth().padding(vertical = 8.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(
                            c.fullName + "  ·  " + c.className + " " + c.section,
                            style = MaterialTheme.typography.bodyMedium,
                        )
                        Text(
                            "remove",
                            color = MaterialTheme.colorScheme.error,
                            modifier = Modifier.clickable {
                                g = g.copy(studentIds = g.studentIds - c.studentId)
                                children = children - c
                            },
                        )
                    }
                }

                Field("Search a student by name or roll", search) { search = it }
                found.forEach { s ->
                    Row(
                        Modifier.fillMaxWidth()
                            .clickable {
                                if (s.studentId !in g.studentIds) {
                                    g = g.copy(studentIds = g.studentIds + s.studentId)
                                    children = children + s
                                }
                                search = ""; found = emptyList()
                            }
                            .padding(vertical = 8.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(
                            s.fullName + "  ·  " + s.className + " " + s.section +
                                "  ·  roll " + s.rollNo,
                            style = MaterialTheme.typography.bodyMedium,
                        )
                        Text("add", color = MaterialTheme.colorScheme.primary)
                    }
                }

                Row(
                    Modifier.fillMaxWidth().padding(top = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Checkbox(checked = g.active, onCheckedChange = { g = g.copy(active = it) })
                    Text("Can sign in")
                }

                Button(
                    enabled = !busy,
                    onClick = {
                        if (!g.email.contains("@")) {
                            problem = "A parent needs the email they sign in with."
                            return@Button
                        }
                        if (g.studentIds.isEmpty()) {
                            problem = "Link at least one student, or the parent sees nothing."
                            return@Button
                        }
                        busy = true; problem = ""
                        scope.launch {
                            try {
                                admin.saveGuardian(g)
                                g = GuardianRow("", "", emptyList(), true)
                                children = emptyList()
                                load()
                            } catch (_: Exception) { problem = refused; busy = false }
                        }
                    },
                    modifier = Modifier.padding(top = 12.dp),
                ) { Text("Save parent access") }

                if (g.email.isNotEmpty()) {
                    TextButton(onClick = {
                        g = GuardianRow("", "", emptyList(), true)
                        children = emptyList()
                    }) { Text("cancel") }
                }

                Text(
                    "A parent sees exactly the children listed here and nothing else.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 8.dp),
                )
                Problem(problem)
            }
        }
    }
}

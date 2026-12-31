package io.github.ocpabdurrahim.schooltrack.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.AlertDialog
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
import io.github.ocpabdurrahim.schooltrack.data.ClassRow
import io.github.ocpabdurrahim.schooltrack.data.GuardianRow
import io.github.ocpabdurrahim.schooltrack.data.JoinRequest
import io.github.ocpabdurrahim.schooltrack.data.JoinRequestRepository
import io.github.ocpabdurrahim.schooltrack.data.AttendanceRepository
import io.github.ocpabdurrahim.schooltrack.data.SchoolClass
import io.github.ocpabdurrahim.schooltrack.data.ExamsRepository
import io.github.ocpabdurrahim.schooltrack.data.StaffAccounts
import io.github.ocpabdurrahim.schooltrack.data.Subject
import io.github.ocpabdurrahim.schooltrack.data.subjectsForClass
import io.github.ocpabdurrahim.schooltrack.data.teachKey
import io.github.ocpabdurrahim.schooltrack.data.teachParts
import io.github.ocpabdurrahim.schooltrack.data.AccessRepository
import io.github.ocpabdurrahim.schooltrack.data.MemberRow
import io.github.ocpabdurrahim.schooltrack.data.PeopleRepository
import io.github.ocpabdurrahim.schooltrack.data.ROLES
import io.github.ocpabdurrahim.schooltrack.data.StudentDetail
import io.github.ocpabdurrahim.schooltrack.data.canRemoveMember
import io.github.ocpabdurrahim.schooltrack.data.lockoutRisk
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private val ROLE_TEXT = mapOf(
    "ADMIN" to "Administrator — everything, including permissions",
    "CLASS_TEACHER" to "Class Teacher — attendance, papers, students & fee collection of their assigned class only",
    "TEACHER" to "Teacher — attendance and student lookup",
    "ACCOUNTS" to "Accounts — fees and expenses",
    "OFFICE" to "Office — student records and documents",
)

/**
 * Who may sign in.
 *
 * Signing in grants nothing by itself: access comes from these two records,
 * and only an administrator may write them. Nothing here creates the Firebase
 * account. The administrator MAKES the account here too and hands the
 * password over: there is no sign-up on the sign-in screen, and no
 * confirmation email to wait for.
 */
@Composable
fun UsersScreen(
    onBack: () -> Unit,
    admin: AdminRepository = remember { AdminRepository() },
    access: AccessRepository = remember { AccessRepository() },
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
    var allClasses by remember { mutableStateOf<List<ClassRow>>(emptyList()) }
    var assignClassId by remember { mutableStateOf("") }
    var subjects by remember { mutableStateOf<List<Subject>>(emptyList()) }
    var pickClass by remember { mutableStateOf("") }
    var pickSubject by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(true) }
    var problem by remember { mutableStateOf("") }
    // The new-account card keeps its own messages: `problem` is rendered far
    // down the screen, nowhere near this button.
    var newEmail by remember { mutableStateOf("") }
    var newName by remember { mutableStateOf("") }
    var newRole by remember { mutableStateOf("TEACHER") }
    var newPassword by remember { mutableStateOf("") }
    var accErr by remember { mutableStateOf("") }
    var accNote by remember { mutableStateOf("") }
    var staffErr by remember { mutableStateOf("") }
    var confirmStaff by remember { mutableStateOf<MemberRow?>(null) }
    var confirmGuardian by remember { mutableStateOf<GuardianRow?>(null) }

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
        allClasses = try { admin.listAllClasses() } catch (_: Exception) { emptyList() }
        subjects = try { exams.listSubjects() } catch (_: Exception) { emptyList() }
    }

    // the child picker searches only when asked, so typing an email costs nothing
    LaunchedEffect(search) {
        if (search.trim().length < 2) { found = emptyList(); return@LaunchedEffect }
        delay(250)
        found = try { people.findStudents(null, search).take(8) } catch (_: Exception) { emptyList() }
    }

    val refused = "That save was refused. Only an administrator may change who can sign in."

    /**
     * The sign-in account and the access record, in that order.
     *
     * An account on its own grants nothing, so failing halfway leaves someone
     * who can sign in and see no school — untidy, recoverable. The other way
     * round would leave a staff record for an address nobody can sign in as,
     * which LOOKS like access and is not.
     */
    fun createAccount() {
        val address = newEmail.trim().lowercase()
        val name = newName.trim()
        when {
            !address.contains("@") -> {
                accErr = "A staff account needs the email they will sign in with."
                return
            }
            name.isEmpty() -> {
                accErr = "Give the person a name, so the list means something."
                return
            }
            newPassword.length < 6 -> {
                accErr = "Pick a password of at least six characters."
                return
            }
        }
        busy = true; accErr = ""; accNote = ""
        scope.launch {
            try {
                StaffAccounts.create(address, newPassword)
            } catch (e: Exception) {
                accErr = StaffAccounts.problemFor(e)
                busy = false
                return@launch
            }
            try {
                admin.saveMember(MemberRow(address, name, newRole, true))
                accNote = "Account made for $address. Hand that password over — they can " +
                    "change it themselves from \"Forgot your password?\" on the sign-in screen."
                newEmail = ""; newName = ""; newPassword = ""; newRole = "TEACHER"
                load()
            } catch (_: Exception) {
                accErr = "The sign-in account was made, but the staff record was refused. " +
                    "Add that email in the staff list below to finish the job."
                busy = false
            }
        }
    }

    /** Nobody can set another person's password, so send them the link. */
    fun resetFor(email: String) {
        busy = true; accErr = ""; accNote = ""
        scope.launch {
            try {
                access.sendPasswordReset(email)
                accNote = "A link to choose a new password is on its way to $email."
            } catch (_: Exception) {
                accErr = "That reset link could not be sent to $email."
            }
            busy = false
        }
    }

    confirmStaff?.let { row ->
        AlertDialog(
            onDismissRequest = { confirmStaff = null },
            title = { Text("Remove sign-in access?") },
            text = { Text("Remove ${row.name} (${row.email}) from who can sign in? Their name stays on past records.") },
            confirmButton = {
                TextButton(onClick = {
                    confirmStaff = null
                    busy = true; staffErr = ""; problem = ""
                    scope.launch {
                        try {
                            admin.removeMember(row.email)
                            if (m.email.trim().lowercase() == row.email.lowercase()) {
                                m = MemberRow("", "", "TEACHER", true)
                            }
                            load()
                        } catch (_: Exception) {
                            staffErr = refused
                            busy = false
                        }
                    }
                }) { Text("Remove", color = Bad) }
            },
            dismissButton = {
                TextButton(onClick = { confirmStaff = null }) { Text("Cancel") }
            },
        )
    }

    confirmGuardian?.let { row ->
        AlertDialog(
            onDismissRequest = { confirmGuardian = null },
            title = { Text("Remove parent access?") },
            text = { Text("Remove ${row.name} (${row.email}) from parent access?") },
            confirmButton = {
                TextButton(onClick = {
                    confirmGuardian = null
                    busy = true; problem = ""
                    scope.launch {
                        try {
                            admin.removeGuardian(row.email)
                            if (g.email.trim().lowercase() == row.email.lowercase()) {
                                g = GuardianRow("", "", emptyList(), true)
                                children = emptyList()
                            }
                            load()
                        } catch (_: Exception) {
                            problem = refused
                            busy = false
                        }
                    }
                }) { Text("Remove", color = Bad) }
            },
            dismissButton = {
                TextButton(onClick = { confirmGuardian = null }) { Text("Cancel") }
            },
        )
    }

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

        // ---- a new staff account ------------------------------------------
        // The administrator makes it here and reads the password out. There
        // is no sign-up on the sign-in screen: a school already knows who its
        // teachers are, and every stranger's row in the queue was declined.
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Text("Add a staff member", style = MaterialTheme.typography.titleMedium)
                Text(
                    "Makes the sign-in account and the access record together",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )

                Field("Email", newEmail) { newEmail = it }
                Field("Name", newName) { newName = it }
                Picker("Role", ROLES.map { it to (ROLE_TEXT[it] ?: it) }, newRole) { newRole = it }
                // Shown, not dotted: whoever fills this in is reading it out
                // to the person it belongs to, on a screen only an
                // administrator can open.
                Field("Password to give them", newPassword) { newPassword = it }

                Button(
                    enabled = !busy,
                    onClick = { createAccount() },
                    modifier = Modifier.padding(top = 12.dp),
                ) { Text("Create the account") }

                if (accErr.isNotEmpty()) {
                    Text(
                        accErr,
                        color = Bad,
                        style = MaterialTheme.typography.bodySmall,
                        modifier = Modifier.padding(top = 10.dp),
                    )
                }
                if (accNote.isNotEmpty()) {
                    Text(
                        accNote,
                        color = MaterialTheme.colorScheme.primary,
                        style = MaterialTheme.typography.bodySmall,
                        modifier = Modifier.padding(top = 10.dp),
                    )
                }

                Text(
                    "A teacher starts with no papers and can enter no marks until given " +
                        "some below. Nobody can set a password for anybody else afterwards " +
                        "— use reset link and they choose their own.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 12.dp),
                )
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
                    val rowClasses = if (row.role == "CLASS_TEACHER") {
                        allClasses
                            .filter { it.classTeacher.trim().lowercase() == row.email.lowercase() }
                            .map { it.displayName }
                    } else {
                        emptyList()
                    }
                    val roleDisplay = if (row.active) {
                        if (rowClasses.isNotEmpty()) "${row.role} · ${rowClasses.joinToString(", ")}" else row.role
                    } else {
                        "no access"
                    }
                    Row(
                        Modifier.fillMaxWidth()
                            .clickable { m = row; assignClassId = ""; problem = ""; pickSubject = "" }
                            .padding(vertical = 10.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(row.name, style = MaterialTheme.typography.bodyLarge)
                            Text(
                                "${row.email}  ·  $roleDisplay",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        Column(horizontalAlignment = Alignment.End) {
                            Text("edit", color = MaterialTheme.colorScheme.primary)
                            Text(
                                "reset link",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.primary,
                                modifier = Modifier
                                    .padding(top = 4.dp)
                                    .clickable(enabled = !busy) { resetFor(row.email) },
                            )
                            Text(
                                "remove",
                                style = MaterialTheme.typography.bodySmall,
                                color = Bad,
                                modifier = Modifier
                                    .padding(top = 4.dp)
                                    .clickable(enabled = !busy) {
                                        staffErr = ""
                                        val (ok, reason) = canRemoveMember(
                                            members,
                                            row.email,
                                            access.currentEmail(),
                                        )
                                        if (!ok) staffErr = reason else confirmStaff = row
                                    },
                            )
                        }
                    }
                    HorizontalDivider()
                }
                if (staffErr.isNotEmpty()) {
                    Text(
                        staffErr,
                        color = Bad,
                        style = MaterialTheme.typography.bodySmall,
                        modifier = Modifier.padding(top = 8.dp),
                    )
                }

                Field("Email", m.email) { m = m.copy(email = it) }
                Field("Name", m.name) { m = m.copy(name = it) }
                Picker("Role", ROLES.map { it to (ROLE_TEXT[it] ?: it) }, m.role) {
                    m = m.copy(role = it)
                }

                if (m.role == "TEACHER" || m.role == "CLASS_TEACHER") {
                    if (m.role == "CLASS_TEACHER") {
                        val memberEmail = m.email.trim().lowercase()
                        val assigned = if (memberEmail.contains("@")) {
                            allClasses.filter { it.classTeacher.trim().lowercase() == memberEmail }
                        } else {
                            emptyList()
                        }
                        Text(
                            "Assigned class(es) as Class Teacher",
                            style = MaterialTheme.typography.titleSmall,
                            modifier = Modifier.padding(top = 14.dp),
                        )
                        Text(
                            "A Class Teacher can take attendance and add or edit students ONLY in their assigned class(es).",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        assigned.forEach { c ->
                            Row(
                                Modifier.fillMaxWidth().padding(vertical = 6.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(c.displayName, style = MaterialTheme.typography.bodyMedium)
                                TextButton(
                                    enabled = !busy,
                                    onClick = {
                                        busy = true; problem = ""
                                        scope.launch {
                                            try {
                                                admin.saveClass(c.copy(classTeacher = ""))
                                                allClasses = admin.listAllClasses()
                                            } catch (_: Exception) {
                                                problem = refused
                                            }
                                            busy = false
                                        }
                                    },
                                ) { Text("Unassign") }
                            }
                            HorizontalDivider()
                        }
                        if (memberEmail.contains("@")) {
                            Picker(
                                "Assign class",
                                listOf("" to "Choose…") + allClasses.filter { it.active }.map {
                                    it.classId to it.displayName +
                                        if (it.classTeacher.isNotBlank()) " (${it.classTeacher})" else ""
                                },
                                assignClassId,
                            ) { assignClassId = it }
                            Button(
                                enabled = !busy && assignClassId.isNotEmpty(),
                                onClick = {
                                    val target = allClasses.firstOrNull { it.classId == assignClassId } ?: return@Button
                                    busy = true; problem = ""
                                    scope.launch {
                                        try {
                                            if (m.email.contains("@")) {
                                                admin.saveMember(
                                                    m.copy(
                                                        email = memberEmail,
                                                        name = m.name.trim().ifEmpty { memberEmail },
                                                        role = "CLASS_TEACHER",
                                                    ),
                                                )
                                            }
                                            admin.saveClass(target.copy(classTeacher = memberEmail))
                                            allClasses = admin.listAllClasses()
                                            assignClassId = ""
                                            load()
                                        } catch (_: Exception) {
                                            problem = refused
                                            busy = false
                                        }
                                    }
                                },
                                modifier = Modifier.padding(top = 6.dp),
                            ) { Text("Assign class") }
                        }
                    }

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
                        val addr = m.email.trim().lowercase()
                        if (!addr.contains("@")) {
                            problem = "A member needs the email they sign in with."
                            return@Button
                        }
                        busy = true; problem = ""
                        scope.launch {
                            try {
                                admin.saveMember(m)
                                if (m.role == "CLASS_TEACHER" && assignClassId.isNotEmpty()) {
                                    val target = allClasses.firstOrNull { it.classId == assignClassId }
                                    if (target != null) {
                                        admin.saveClass(target.copy(classTeacher = addr))
                                        allClasses = admin.listAllClasses()
                                        assignClassId = ""
                                    }
                                }
                                m = MemberRow("", "", "TEACHER", true)
                                load()
                            } catch (_: Exception) { problem = refused; busy = false }
                        }
                    },
                    modifier = Modifier.padding(top = 12.dp),
                ) { Text("Save staff access") }

                Text(
                    "Untick “can sign in” to pause access temporarily, or tap remove to " +
                        "take someone off this list while keeping their name on past records.",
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
                        Column(horizontalAlignment = Alignment.End) {
                            Text("edit", color = MaterialTheme.colorScheme.primary)
                            Text(
                                "remove",
                                style = MaterialTheme.typography.bodySmall,
                                color = Bad,
                                modifier = Modifier
                                    .padding(top = 4.dp)
                                    .clickable(enabled = !busy) { confirmGuardian = row },
                            )
                        }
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

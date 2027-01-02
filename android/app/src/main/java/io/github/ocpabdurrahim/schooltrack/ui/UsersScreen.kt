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
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import io.github.ocpabdurrahim.schooltrack.data.AdminRepository
import io.github.ocpabdurrahim.schooltrack.data.AppI18n
import io.github.ocpabdurrahim.schooltrack.data.AppLang
import io.github.ocpabdurrahim.schooltrack.data.ClassRow
import io.github.ocpabdurrahim.schooltrack.data.GuardianRow
import io.github.ocpabdurrahim.schooltrack.data.JoinRequest
import io.github.ocpabdurrahim.schooltrack.data.JoinRequestRepository
import io.github.ocpabdurrahim.schooltrack.data.AttendanceRepository
import io.github.ocpabdurrahim.schooltrack.data.SchoolClass
import io.github.ocpabdurrahim.schooltrack.data.ExamsRepository
import io.github.ocpabdurrahim.schooltrack.data.StaffAccounts
import io.github.ocpabdurrahim.schooltrack.data.Subject
import io.github.ocpabdurrahim.schooltrack.data.roleLabel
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

private fun roleTextFor(role: String, lang: AppLang): String = when (role) {
    "ADMIN" -> AppI18n.bi(
        "Administrator — everything, including permissions",
        "অ্যাডমিন — অনুমতিসহ সবকিছুর সম্পূর্ণ নিয়ন্ত্রণ",
        lang,
    )
    "HEAD_TEACHER" -> AppI18n.bi(
        "Head Teacher — administrator, but cannot remove any user",
        "প্রধান শিক্ষক — অ্যাডমিন, কিন্তু কোনো ব্যবহারকারীকে সরাতে পারবেন না",
        lang,
    )
    "CLASS_TEACHER" -> AppI18n.bi(
        "Class Teacher — attendance, papers, students & fee collection of their assigned class only",
        "শ্রেণি শিক্ষক — কেবল নির্ধারিত শ্রেণির উপস্থিতি, নম্বর, শিক্ষার্থী ও ফি আদায়",
        lang,
    )
    "TEACHER" -> AppI18n.bi(
        "Teacher — attendance and student lookup",
        "শিক্ষক — উপস্থিতি ও শিক্ষার্থীর তথ্য দেখা",
        lang,
    )
    "ACCOUNTS" -> AppI18n.bi(
        "Accounts — fees and expenses",
        "হিসাবরক্ষক — ফি ও আয়-ব্যয়",
        lang,
    )
    "OFFICE" -> AppI18n.bi(
        "Office — student records and documents",
        "অফিস সহকারী — শিক্ষার্থীর তথ্য ও সনদপত্র",
        lang,
    )
    else -> role
}

private fun trAccountProblem(raw: String, lang: AppLang): String {
    if (lang == AppLang.EN) return raw
    return when {
        "already an account" in raw ->
            "এই ইমেইলে আগে থেকেই একটি অ্যাকাউন্ট রয়েছে — নিচের স্টাফ তালিকায় সরাসরি যোগ করুন।"
        "longer password" in raw ->
            "অন্তত ছয় অক্ষরের একটি পাসওয়ার্ড দিন।"
        else ->
            "অ্যাকাউন্ট তৈরি করা যায়নি। ইমেইল ও ইন্টারনেট সংযোগ পরীক্ষা করুন।"
    }
}

private fun trRemoveMemberReason(raw: String, lang: AppLang): String {
    if (lang == AppLang.EN) return raw
    return when {
        "own access" in raw ->
            "এই অ্যাকাউন্ট দিয়ে সাইন ইন থাকা অবস্থায় নিজের অ্যাক্সেস মুছতে পারবেন না।"
        "last administrator" in raw ->
            "আগে আরেকজন সক্রিয় অ্যাডমিন যোগ করুন — শেষ অ্যাডমিনকে মুছলে সবাই লক হয়ে যাবে।"
        else -> raw
    }
}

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
    // HEAD_TEACHER reaches this screen but may not remove any user.
    canRemoveUsers: Boolean = true,
    admin: AdminRepository = remember { AdminRepository() },
    access: AccessRepository = remember { AccessRepository() },
    people: PeopleRepository = remember { PeopleRepository() },
    requests: JoinRequestRepository = remember { JoinRequestRepository() },
    exams: ExamsRepository = remember { ExamsRepository() },
    attendance: AttendanceRepository = remember { AttendanceRepository() },
) {
    val lang by AppI18n.lang.collectAsState()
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

    val refused = AppI18n.bi(
        "That save was refused. Only an administrator may change who can sign in.",
        "সংরক্ষণ প্রত্যাখ্যাত হয়েছে। কে সাইন ইন করতে পারবেন তা শুধু অ্যাডমিন পরিবর্তন করতে পারেন।",
        lang,
    )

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
                accErr = AppI18n.bi(
                    "A staff account needs the email they will sign in with.",
                    "স্টাফ অ্যাকাউন্টের জন্য তাদের সাইন-ইন ইমেইল প্রয়োজন।",
                    lang,
                )
                return
            }
            name.isEmpty() -> {
                accErr = AppI18n.bi(
                    "Give the person a name, so the list means something.",
                    "তালিকায় চেনার জন্য ব্যক্তির নাম দিন।",
                    lang,
                )
                return
            }
            newPassword.length < 6 -> {
                accErr = AppI18n.bi(
                    "Pick a password of at least six characters.",
                    "অন্তত ছয় অক্ষরের একটি পাসওয়ার্ড দিন।",
                    lang,
                )
                return
            }
        }
        busy = true; accErr = ""; accNote = ""
        scope.launch {
            try {
                StaffAccounts.create(address, newPassword)
            } catch (e: Exception) {
                accErr = trAccountProblem(StaffAccounts.problemFor(e), lang)
                busy = false
                return@launch
            }
            try {
                admin.saveMember(MemberRow(address, name, newRole, true))
                accNote = AppI18n.bi(
                    "Account made for $address. Hand that password over — they can " +
                        "change it themselves from \"Forgot your password?\" on the sign-in screen.",
                    "$address-এর জন্য অ্যাকাউন্ট তৈরি হয়েছে। পাসওয়ার্ডটি তাকে দিন — " +
                        "পরে সাইন-ইন পর্দার \"পাসওয়ার্ড ভুলে গেছেন?\" থেকে তিনি নিজেই পরিবর্তন করতে পারবেন।",
                    lang,
                )
                newEmail = ""; newName = ""; newPassword = ""; newRole = "TEACHER"
                load()
            } catch (_: Exception) {
                accErr = AppI18n.bi(
                    "The sign-in account was made, but the staff record was refused. " +
                        "Add that email in the staff list below to finish the job.",
                    "সাইন-ইন অ্যাকাউন্ট তৈরি হয়েছে, কিন্তু স্টাফ তালিকা সংরক্ষণ প্রত্যাখ্যাত হয়েছে। " +
                        "কাজটি সম্পূর্ণ করতে নিচের স্টাফ তালিকায় ইমেইলটি যোগ করুন।",
                    lang,
                )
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
                accNote = AppI18n.bi(
                    "A link to choose a new password is on its way to $email.",
                    "$email ঠিকানায় নতুন পাসওয়ার্ড সেট করার লিংক পাঠানো হয়েছে।",
                    lang,
                )
            } catch (_: Exception) {
                accErr = AppI18n.bi(
                    "That reset link could not be sent to $email.",
                    "$email ঠিকানায় রিসেট লিংক পাঠানো যায়নি।",
                    lang,
                )
            }
            busy = false
        }
    }

    confirmStaff?.let { row ->
        AlertDialog(
            onDismissRequest = { confirmStaff = null },
            title = { Text(AppI18n.bi("Remove sign-in access?", "সাইন-ইন অ্যাক্সেস সরিয়ে দেবেন?", lang)) },
            text = {
                Text(
                    AppI18n.bi(
                        "Remove ${row.name} (${row.email}) from who can sign in? Their name stays on past records.",
                        "${row.name} (${row.email})-এর সাইন-ইন অ্যাক্সেস সরিয়ে দেবেন? আগের রেকর্ডে তাদের নাম থেকে যাবে।",
                        lang,
                    ),
                )
            },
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
                }) { Text(AppI18n.tr("Remove", lang), color = Bad) }
            },
            dismissButton = {
                TextButton(onClick = { confirmStaff = null }) { Text(AppI18n.tr("Cancel", lang)) }
            },
        )
    }

    confirmGuardian?.let { row ->
        AlertDialog(
            onDismissRequest = { confirmGuardian = null },
            title = { Text(AppI18n.bi("Remove parent access?", "অভিভাবকের অ্যাক্সেস সরিয়ে দেবেন?", lang)) },
            text = {
                Text(
                    AppI18n.bi(
                        "Remove ${row.name} (${row.email}) from parent access?",
                        "${row.name} (${row.email})-কে অভিভাবকের অ্যাক্সেস তালিকা থেকে সরিয়ে দেবেন?",
                        lang,
                    ),
                )
            },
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
                }) { Text(AppI18n.tr("Remove", lang), color = Bad) }
            },
            dismissButton = {
                TextButton(onClick = { confirmGuardian = null }) { Text(AppI18n.tr("Cancel", lang)) }
            },
        )
    }

    AdminScaffold(
        AppI18n.tr("Who can sign in", lang),
        AppI18n.bi(
            "Access comes from these records, never from the account itself",
            "সাইন-ইন অনুমতি এসব রেকর্ড থেকেই নির্ধারিত হয়",
            lang,
        ),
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
                    Text(
                        AppI18n.bi("Waiting for approval", "অনুমোদনের অপেক্ষায়", lang),
                        style = MaterialTheme.typography.titleMedium,
                    )
                    Text(
                        AppI18n.bi(
                            "They made their own account and confirmed the address shown, " +
                                "which is why it does not have to be retyped. Asking granted " +
                                "them nothing — approving is what grants access. A teacher " +
                                "starts with no papers.",
                            "তারা নিজেরাই অ্যাকাউন্ট তৈরি করে ইমেইল নিশ্চিত করেছেন। আবেদন করলেই " +
                                "অ্যাক্সেস মিলে না — অনুমোদন করলেই অ্যাক্সেস চালু হয়। নতুন শিক্ষকের কোনো বিষয় নির্ধারিত থাকে না।",
                            lang,
                        ),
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
                                AppI18n.bi("Role", "ভূমিকা", lang),
                                ROLES.map { it to roleTextFor(it, lang) },
                                asRole[r.email] ?: "TEACHER",
                            ) { asRole = asRole + (r.email to it) }
                            Row(
                                Modifier.fillMaxWidth().padding(top = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Button(enabled = !busy, onClick = { approve(r) }) {
                                    Text(AppI18n.bi("Approve", "অনুমোদন করুন", lang))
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
                                ) { Text(AppI18n.bi("Decline", "প্রত্যাখ্যান করুন", lang)) }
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
                    Text(
                        AppI18n.bi("Turned down", "প্রত্যাখ্যাত আবেদন", lang),
                        style = MaterialTheme.typography.titleMedium,
                    )
                    Text(
                        AppI18n.bi(
                            "Kept so the same person asking again is visible rather than new.",
                            "একই ব্যক্তি আবার আবেদন করলে চিনতে পারার জন্য রাখা হয়েছে।",
                            lang,
                        ),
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
                                Text(AppI18n.bi("Approve", "অনুমোদন করুন", lang))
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
                Text(
                    AppI18n.bi("Add a staff member", "নতুন স্টাফ অ্যাকাউন্ট তৈরি করুন", lang),
                    style = MaterialTheme.typography.titleMedium,
                )
                Text(
                    AppI18n.bi(
                        "Makes the sign-in account and the access record together",
                        "সাইন-ইন অ্যাকাউন্ট ও অ্যাক্সেস রেকর্ড একসাথে তৈরি করে",
                        lang,
                    ),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )

                Field(AppI18n.bi("Email", "ইমেইল", lang), newEmail) { newEmail = it }
                Field(AppI18n.tr("Name", lang), newName) { newName = it }
                Picker(AppI18n.bi("Role", "ভূমিকা", lang), ROLES.map { it to roleTextFor(it, lang) }, newRole) { newRole = it }
                // Shown, not dotted: whoever fills this in is reading it out
                // to the person it belongs to, on a screen only an
                // administrator can open.
                Field(AppI18n.bi("Password to give them", "দেওয়ার জন্য পাসওয়ার্ড", lang), newPassword) { newPassword = it }

                Button(
                    enabled = !busy,
                    onClick = { createAccount() },
                    modifier = Modifier.padding(top = 12.dp),
                ) { Text(AppI18n.bi("Create the account", "অ্যাকাউন্ট তৈরি করুন", lang)) }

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
                    AppI18n.bi(
                        "A teacher starts with no papers and can enter no marks until given " +
                            "some below. Nobody can set a password for anybody else afterwards " +
                            "— use reset link and they choose their own.",
                        "নতুন শিক্ষকের কোনো বিষয় নির্ধারিত থাকে না এবং নিচে নির্ধারণ না করা পর্যন্ত তিনি " +
                            "নম্বর এন্ট্রি করতে পারবেন না। পরে কেউ অন্যের পাসওয়ার্ড ঠিক করে দিতে পারেন না — রিসেট লিংক ব্যবহার করুন।",
                        lang,
                    ),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 12.dp),
                )
            }
        }

        // ---- staff -------------------------------------------------------
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Text(
                    AppI18n.bi("Staff access", "স্টাফ অ্যাক্সেস", lang),
                    style = MaterialTheme.typography.titleMedium,
                )

                // Shown here rather than on the dashboard because the fix is
                // on this screen: whoever reads it can act on it without
                // going anywhere.
                val risk = lockoutRisk(members)
                if (risk.atRisk) {
                    val riskText = if (lang == AppLang.BN) {
                        if (risk.admins == 0) {
                            "কোনো সক্রিয় অ্যাডমিন নেই। এই তালিকাসহ কে সাইন ইন করতে পারবেন তা কেউ পরিবর্তন করতে পারবেন না। এখনই একজনকে অ্যাডমিন করুন।"
                        } else {
                            "মাত্র একজন অ্যাডমিন সক্রিয় আছেন। সেই অ্যাকাউন্ট হারালে বা লক হলে কেউ বিদ্যালয়ে প্রবেশ বা অ্যাক্সেস দিতে পারবেন না। বিশ্বস্ত দ্বিতীয় একজন অ্যাডমিন (যেমন প্রধান শিক্ষক) যোগ করুন।"
                        }
                    } else {
                        (if (risk.admins == 1) "Only one person can get in. " else "Nobody can grant access. ") + risk.warning
                    }
                    Text(
                        riskText,
                        style = MaterialTheme.typography.bodySmall,
                        color = Bad,
                        modifier = Modifier.padding(top = 8.dp),
                    )
                }

                members.forEach { row ->
                    val rowClasses = if (row.role == "CLASS_TEACHER") {
                        allClasses
                            .filter { it.classTeacher.trim().lowercase() == row.email.lowercase() }
                            .map { trClassDisplay(it.className, it.section, it.displayName, lang) }
                    } else {
                        emptyList()
                    }
                    val roleDisplay = if (row.active) {
                        val rName = AppI18n.tr(roleLabel(row.role), lang)
                        if (rowClasses.isNotEmpty()) "$rName · ${rowClasses.joinToString(", ")}" else rName
                    } else {
                        AppI18n.bi("no access", "অ্যাক্সেস নেই", lang)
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
                            Text(AppI18n.bi("edit", "সম্পাদনা", lang), color = MaterialTheme.colorScheme.primary)
                            Text(
                                AppI18n.bi("reset link", "রিসেট লিংক", lang),
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.primary,
                                modifier = Modifier
                                    .padding(top = 4.dp)
                                    .clickable(enabled = !busy) { resetFor(row.email) },
                            )
                            if (canRemoveUsers) Text(
                                AppI18n.bi("remove", "মুছুন", lang),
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
                                        if (!ok) staffErr = trRemoveMemberReason(reason, lang) else confirmStaff = row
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

                Field(AppI18n.bi("Email", "ইমেইল", lang), m.email) { m = m.copy(email = it) }
                Field(AppI18n.tr("Name", lang), m.name) { m = m.copy(name = it) }
                Picker(AppI18n.bi("Role", "ভূমিকা", lang), ROLES.map { it to roleTextFor(it, lang) }, m.role) {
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
                            AppI18n.bi("Assigned class(es) as Class Teacher", "শ্রেণি শিক্ষক হিসেবে নির্ধারিত শ্রেণি", lang),
                            style = MaterialTheme.typography.titleSmall,
                            modifier = Modifier.padding(top = 14.dp),
                        )
                        Text(
                            AppI18n.bi(
                                "A Class Teacher can take attendance and add or edit students ONLY in their assigned class(es).",
                                "একজন শ্রেণি শিক্ষক কেবল তার নির্ধারিত শ্রেণিতেই উপস্থিতি নিতে ও শিক্ষার্থী যোগ/সম্পাদনা করতে পারেন।",
                                lang,
                            ),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        assigned.forEach { c ->
                            Row(
                                Modifier.fillMaxWidth().padding(vertical = 6.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    trClassDisplay(c.className, c.section, c.displayName, lang),
                                    style = MaterialTheme.typography.bodyMedium,
                                )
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
                                ) { Text(AppI18n.bi("Unassign", "দায়িত্ব সরান", lang)) }
                            }
                            HorizontalDivider()
                        }
                        if (memberEmail.contains("@")) {
                            Picker(
                                AppI18n.bi("Assign class", "শ্রেণি নির্ধারণ করুন", lang),
                                listOf("" to AppI18n.bi("Choose…", "নির্বাচন করুন…", lang)) + allClasses.filter { it.active }.map {
                                    it.classId to trClassDisplay(it.className, it.section, it.displayName, lang) +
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
                            ) { Text(AppI18n.bi("Assign class", "শ্রেণি নির্ধারণ করুন", lang)) }
                        }
                    }

                    Text(
                        AppI18n.bi("Papers this teacher may enter marks for", "নম্বর এন্ট্রির জন্য নির্ধারিত বিষয়সমূহ", lang),
                        style = MaterialTheme.typography.titleSmall,
                        modifier = Modifier.padding(top = 14.dp),
                    )
                    Text(
                        AppI18n.bi(
                            "Marks only. Attendance and student lookup come with the role. " +
                                "A teacher with no paper here can enter no marks at all — " +
                                "which is what a brand-new account should be.",
                            "শুধু নম্বর এন্ট্রির জন্য। উপস্থিতি ও শিক্ষার্থীর তথ্য দেখার অনুমতি ভূমিকা থেকেই পাওয়া যায়। " +
                                "এখানে কোনো বিষয় নির্ধারিত না থাকলে শিক্ষক কোনো নম্বর এন্ট্রি করতে পারবেন না।",
                            lang,
                        ),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )

                    if (m.teaches.isEmpty()) {
                        Text(
                            AppI18n.bi("No papers yet.", "এখনও কোনো বিষয় নির্ধারিত নেই।", lang),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(top = 8.dp),
                        )
                    } else {
                        m.teaches.forEach { key ->
                            val (cid, sid) = teachParts(key)
                            val cObj = classes.find { it.classId == cid }
                            val cLabel = cObj?.let { trClassDisplay(it.className, it.section, it.displayName, lang) } ?: cid
                            val sObj = subjects.find { it.subjectId == sid }
                            val sLabel = sObj?.let { AppI18n.subjectDisplayName(it.subjectName, it.subjectNameBn, lang) } ?: sid
                            Row(
                                Modifier.fillMaxWidth().padding(vertical = 8.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    "$cLabel  ·  $sLabel",
                                    style = MaterialTheme.typography.bodyMedium,
                                    modifier = Modifier.weight(1f),
                                )
                                TextButton(
                                    onClick = { m = m.copy(teaches = m.teaches - key) },
                                ) { Text(AppI18n.tr("Remove", lang)) }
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
                        AppI18n.tr("Class", lang),
                        listOf("" to AppI18n.bi("Choose…", "নির্বাচন করুন…", lang)) + classes.map {
                            it.classId to trClassDisplay(it.className, it.section, it.displayName, lang)
                        },
                        pickClass,
                    ) { pickClass = it; pickSubject = "" }

                    Picker(
                        AppI18n.tr("Subject", lang),
                        listOf("" to AppI18n.bi("Choose…", "নির্বাচন করুন…", lang)) +
                            offerable.map { it.subjectId to AppI18n.subjectDisplayName(it.subjectName, it.subjectNameBn, lang) },
                        pickSubject,
                    ) { pickSubject = it }

                    if (pickedClass != null && offerable.isEmpty()) {
                        Text(
                            AppI18n.bi(
                                "No subject is set up for that class yet — add them under " +
                                    "Exams and subjects first.",
                                "এই শ্রেণির জন্য এখনও কোনো বিষয় সেট করা হয়নি — আগে পরীক্ষা ও বিষয় সেটআপ থেকে যোগ করুন।",
                                lang,
                            ),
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
                    ) { Text(AppI18n.bi("Add paper", "বিষয় যোগ করুন", lang)) }
                }
                Row(
                    Modifier.fillMaxWidth().padding(top = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Checkbox(checked = m.active, onCheckedChange = { m = m.copy(active = it) })
                    Text(AppI18n.bi("Can sign in", "সাইন ইন করতে পারবেন", lang))
                }

                Button(
                    enabled = !busy,
                    onClick = {
                        val addr = m.email.trim().lowercase()
                        if (!addr.contains("@")) {
                            problem = AppI18n.bi(
                                "A member needs the email they sign in with.",
                                "সদস্যের সাইন-ইন ইমেইল দেওয়া আবশ্যক।",
                                lang,
                            )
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
                ) { Text(AppI18n.bi("Save staff access", "স্টাফ অ্যাক্সেস সংরক্ষণ করুন", lang)) }

                Text(
                    AppI18n.bi(
                        "Untick “can sign in” to pause access temporarily, or tap remove to " +
                            "take someone off this list while keeping their name on past records.",
                        "সাময়িকভাবে অ্যাক্সেস বন্ধ করতে “সাইন ইন করতে পারবেন” টিকটি তুলে দিন, অথবা " +
                            "আগের রেকর্ডে নাম রেখে তালিকা থেকে সরাতে “মুছুন” চাপুন।",
                        lang,
                    ),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 8.dp),
                )
            }
        }

        // ---- parents -----------------------------------------------------
        Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
            Column(Modifier.padding(16.dp)) {
                Text(
                    AppI18n.bi("Parent access", "অভিভাবকের অ্যাক্সেস", lang),
                    style = MaterialTheme.typography.titleMedium,
                )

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
                                row.email + "  ·  " + AppI18n.bi(
                                    "${row.studentIds.size} linked",
                                    "${AppI18n.fmtNum(row.studentIds.size, lang)} জন যুক্ত",
                                    lang,
                                ) + (if (!row.active) "  ·  " + AppI18n.bi("no access", "অ্যাক্সেস নেই", lang) else ""),
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        Column(horizontalAlignment = Alignment.End) {
                            Text(AppI18n.bi("edit", "সম্পাদনা", lang), color = MaterialTheme.colorScheme.primary)
                            if (canRemoveUsers) Text(
                                AppI18n.bi("remove", "মুছুন", lang),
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

                Field(AppI18n.bi("Email", "ইমেইল", lang), g.email) { g = g.copy(email = it) }
                Field(AppI18n.tr("Name", lang), g.name) { g = g.copy(name = it) }

                Text(
                    AppI18n.bi("Children", "সন্তান", lang),
                    style = MaterialTheme.typography.labelMedium,
                    modifier = Modifier.padding(top = 12.dp),
                )
                children.forEach { c ->
                    Row(
                        Modifier.fillMaxWidth().padding(vertical = 8.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(
                            AppI18n.studentDisplayName(c.fullName, c.fullNameBn, lang) +
                                "  ·  " + trClassDisplay(c.className, c.section, "${c.className} ${c.section}", lang),
                            style = MaterialTheme.typography.bodyMedium,
                        )
                        Text(
                            AppI18n.bi("remove", "মুছুন", lang),
                            color = MaterialTheme.colorScheme.error,
                            modifier = Modifier.clickable {
                                g = g.copy(studentIds = g.studentIds - c.studentId)
                                children = children - c
                            },
                        )
                    }
                }

                Field(
                    AppI18n.bi("Search a student by name or roll", "নাম বা রোল দিয়ে শিক্ষার্থী খুঁজুন", lang),
                    search,
                ) { search = it }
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
                            AppI18n.studentDisplayName(s.fullName, s.fullNameBn, lang) +
                                "  ·  " + trClassDisplay(s.className, s.section, "${s.className} ${s.section}", lang) +
                                "  ·  " + AppI18n.bi(
                                    "roll ${s.rollNo}",
                                    "রোল ${AppI18n.fmtNum(s.rollNo, lang)}",
                                    lang,
                                ),
                            style = MaterialTheme.typography.bodyMedium,
                        )
                        Text(AppI18n.bi("add", "যোগ", lang), color = MaterialTheme.colorScheme.primary)
                    }
                }

                Row(
                    Modifier.fillMaxWidth().padding(top = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Checkbox(checked = g.active, onCheckedChange = { g = g.copy(active = it) })
                    Text(AppI18n.bi("Can sign in", "সাইন ইন করতে পারবেন", lang))
                }

                Button(
                    enabled = !busy,
                    onClick = {
                        if (!g.email.contains("@")) {
                            problem = AppI18n.bi(
                                "A parent needs the email they sign in with.",
                                "অভিভাবকের সাইন-ইন ইমেইল দেওয়া আবশ্যক।",
                                lang,
                            )
                            return@Button
                        }
                        if (g.studentIds.isEmpty()) {
                            problem = AppI18n.bi(
                                "Link at least one student, or the parent sees nothing.",
                                "অন্তত একজন শিক্ষার্থী যুক্ত করুন, নতুবা অভিভাবক কিছু দেখতে পাবেন না।",
                                lang,
                            )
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
                ) { Text(AppI18n.bi("Save parent access", "অভিভাবকের অ্যাক্সেস সংরক্ষণ করুন", lang)) }

                if (g.email.isNotEmpty()) {
                    TextButton(onClick = {
                        g = GuardianRow("", "", emptyList(), true)
                        children = emptyList()
                    }) { Text(AppI18n.tr("Cancel", lang)) }
                }

                Text(
                    AppI18n.bi(
                        "A parent sees exactly the children listed here and nothing else.",
                        "অভিভাবক কেবল এখানে তালিকাভুক্ত সন্তানদের তথ্যই দেখতে পান, অন্য কিছু নয়।",
                        lang,
                    ),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 8.dp),
                )
                Problem(problem)
            }
        }
    }
}

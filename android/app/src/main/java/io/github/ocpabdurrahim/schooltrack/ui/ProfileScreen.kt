package io.github.ocpabdurrahim.schooltrack.ui

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.Card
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import io.github.ocpabdurrahim.schooltrack.data.Access
import io.github.ocpabdurrahim.schooltrack.data.AdminRepository
import io.github.ocpabdurrahim.schooltrack.data.AttendanceRepository
import io.github.ocpabdurrahim.schooltrack.data.ExamsRepository
import io.github.ocpabdurrahim.schooltrack.data.PhotosRepository
import io.github.ocpabdurrahim.schooltrack.data.SchoolClass
import io.github.ocpabdurrahim.schooltrack.data.StaffRow
import io.github.ocpabdurrahim.schooltrack.data.Subject
import io.github.ocpabdurrahim.schooltrack.data.decodePhoto
import io.github.ocpabdurrahim.schooltrack.data.isClassTeacherOf
import io.github.ocpabdurrahim.schooltrack.data.managedClassesFor
import io.github.ocpabdurrahim.schooltrack.data.payLine
import io.github.ocpabdurrahim.schooltrack.data.roleLabel
import io.github.ocpabdurrahim.schooltrack.data.teachParts
import io.github.ocpabdurrahim.schooltrack.data.uriToCardPhoto
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Signed-in staff member's own profile: displays their role, assigned class(es),
 * assigned mark-entry papers, editable account display name, and editable
 * staff profile & photo when linked on the Staff register.
 */
@Composable
fun ProfileScreen(
    access: Access.Staff,
    onBack: () -> Unit,
    admin: AdminRepository = remember { AdminRepository() },
    attendance: AttendanceRepository = remember { AttendanceRepository() },
    exams: ExamsRepository = remember { ExamsRepository() },
    photos: PhotosRepository = remember { PhotosRepository() },
) {
    val scope = rememberCoroutineScope()
    val context = LocalContext.current

    var classes by remember { mutableStateOf<List<SchoolClass>>(emptyList()) }
    var subjects by remember { mutableStateOf<List<Subject>>(emptyList()) }
    var displayName by remember(access.name) { mutableStateOf(access.name) }
    var nameSaving by remember { mutableStateOf(false) }
    var nameNote by remember { mutableStateOf("") }

    var staffDoc by remember { mutableStateOf<StaffRow?>(null) }
    var photo by remember { mutableStateOf<String?>(null) }
    var photoChanged by remember { mutableStateOf(false) }
    var photoBusy by remember { mutableStateOf(false) }

    var busy by remember { mutableStateOf(true) }
    var staffLoadErr by remember { mutableStateOf("") }
    var saving by remember { mutableStateOf(false) }
    var note by remember { mutableStateOf("") }
    var problem by remember { mutableStateOf("") }

    val pick = rememberLauncherForActivityResult(
        ActivityResultContracts.PickVisualMedia(),
    ) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        photoBusy = true
        problem = ""
        scope.launch {
            try {
                photo = withContext(Dispatchers.Default) { uriToCardPhoto(context, uri) }
                photoChanged = true
            } catch (e: Exception) {
                problem = e.message ?: "That photo could not be read."
            }
            photoBusy = false
        }
    }

    LaunchedEffect(access.email) {
        busy = true
        staffLoadErr = ""
        try {
            classes = runCatching { attendance.listClasses() }.getOrDefault(emptyList())
            subjects = runCatching { exams.listSubjects() }.getOrDefault(emptyList())
            val prof = try {
                admin.getMyStaffProfile(access.email)
            } catch (_: Exception) {
                staffLoadErr = "Could not read your Staff record (permission denied). Make sure the updated Firestore rules are deployed."
                null
            }
            staffDoc = prof
            if (prof != null) {
                photo = runCatching { photos.getStaff(prof.staffId) }.getOrNull()
            }
        } catch (_: Exception) {
            problem = "Could not load your profile."
        }
        busy = false
    }

    val assignedRegisters = classes.filter { access.isClassTeacherOf(it.classTeacher) }
    val managed = if (access.role == "CLASS_TEACHER") {
        access.managedClassesFor(classes) { it.classTeacher }
    } else {
        emptyList()
    }
    fun classNameOf(id: String) = classes.firstOrNull { it.classId == id }?.displayName ?: id
    fun subjectNameOf(id: String) = subjects.firstOrNull { it.subjectId == id }?.subjectName ?: id

    AdminScaffold("My profile", "${access.email} · ${roleLabel(access.role)}", onBack) {
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Text("Account & access", style = MaterialTheme.typography.titleMedium)
                Field("Display name", displayName) { displayName = it }
                Row(
                    Modifier.fillMaxWidth().padding(top = 8.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Button(
                        enabled = !nameSaving && !busy && displayName.isNotBlank(),
                        onClick = {
                            nameSaving = true; nameNote = ""; problem = ""
                            scope.launch {
                                try {
                                    admin.saveMyMemberName(access.email, displayName)
                                    nameNote = "Display name updated."
                                } catch (_: Exception) {
                                    problem = "Could not update your display name."
                                }
                                nameSaving = false
                            }
                        },
                    ) { Text(if (nameSaving) "Saving…" else "Update display name") }
                }
                if (nameNote.isNotEmpty()) {
                    Text(nameNote, color = Green, modifier = Modifier.padding(top = 6.dp))
                }

                if (access.role == "TEACHER" || access.role == "CLASS_TEACHER") {
                    HorizontalDivider(Modifier.padding(vertical = 12.dp))
                    Text(
                        "Assigned class(es): " +
                            (assignedRegisters.takeIf { it.isNotEmpty() }
                                ?.joinToString(", ") { it.displayName } ?: "None yet"),
                        style = MaterialTheme.typography.bodyMedium,
                    )
                    if (access.role == "CLASS_TEACHER" && managed.isNotEmpty()) {
                        Text(
                            "As Class Teacher you can take attendance and add or edit students in: " +
                                managed.joinToString(", ") { it.displayName },
                            style = MaterialTheme.typography.bodySmall,
                            color = Muted,
                            modifier = Modifier.padding(top = 4.dp),
                        )
                    }
                    Text(
                        "Assigned papers: " +
                            (access.teaches.takeIf { it.isNotEmpty() }
                                ?.joinToString(", ") { k ->
                                    val (cid, sid) = teachParts(k)
                                    "${classNameOf(cid)} (${subjectNameOf(sid)})"
                                } ?: "None assigned"),
                        style = MaterialTheme.typography.bodyMedium,
                        modifier = Modifier.padding(top = 6.dp),
                    )
                }
            }
        }

        Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
            Column(Modifier.padding(16.dp)) {
                Text("Staff record & personal details", style = MaterialTheme.typography.titleMedium)
                val prof = staffDoc
                when {
                    busy -> Text("Loading staff details…", modifier = Modifier.padding(top = 8.dp))
                    staffLoadErr.isNotEmpty() -> Problem(staffLoadErr)
                    prof == null -> Text(
                        "Your sign-in email (${access.email}) is not linked to an entry on the Staff register yet. " +
                            "Ask an administrator to add this email to your Staff record so you can edit full personal details and photo.",
                        style = MaterialTheme.typography.bodySmall,
                        color = Muted,
                        modifier = Modifier.padding(top = 8.dp),
                    )
                    else -> {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.padding(top = 10.dp),
                        ) {
                            Box(
                                Modifier
                                    .size(width = 72.dp, height = 90.dp)
                                    .clip(RoundedCornerShape(8.dp))
                                    .border(
                                        1.dp,
                                        MaterialTheme.colorScheme.outlineVariant,
                                        RoundedCornerShape(8.dp),
                                    ),
                                contentAlignment = Alignment.Center,
                            ) {
                                val shown = remember(photo) { photo?.let { decodePhoto(it) } }
                                when {
                                    shown != null -> Image(
                                        bitmap = shown.asImageBitmap(),
                                        contentDescription = "Staff photo",
                                        contentScale = ContentScale.Crop,
                                        modifier = Modifier.fillMaxSize(),
                                    )
                                    photoBusy -> Text("…", style = MaterialTheme.typography.bodySmall)
                                    else -> Text("no photo", style = MaterialTheme.typography.bodySmall, color = Muted)
                                }
                            }
                            Column(Modifier.padding(start = 12.dp)) {
                                TextButton(
                                    enabled = !photoBusy,
                                    onClick = {
                                        pick.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                                    },
                                ) { Text(if (photo == null) "Choose photo" else "Change photo") }
                                if (photo != null) {
                                    TextButton(onClick = { photo = null; photoChanged = true }) {
                                        Text("Remove")
                                    }
                                }
                            }
                        }

                        val serviceBits = listOfNotNull(
                            prof.designation?.let { "Designation: $it" },
                            prof.indexNo?.let { "Index: $it" },
                            prof.pdsId?.let { "PDS: $it" },
                            prof.joinDate?.let { "Joined: $it" },
                            payLine(prof.payGrade, prof.payScale, prof.joinScale, prof.increments)
                                .takeIf { it.isNotEmpty() }?.let { "Pay scale: $it" },
                        )
                        if (serviceBits.isNotEmpty()) {
                            Text(
                                serviceBits.joinToString("\n"),
                                style = MaterialTheme.typography.bodySmall,
                                color = Muted,
                                modifier = Modifier.padding(top = 8.dp),
                            )
                        }

                        Field("Full name", prof.fullName) { staffDoc = prof.copy(fullName = it) }
                        Field("Name in Bangla", prof.fullNameBn.orEmpty()) { staffDoc = prof.copy(fullNameBn = it) }
                        Field("Subject taught", prof.subjectName.orEmpty()) { staffDoc = prof.copy(subjectName = it) }
                        Field("Mobile", prof.mobileNo.orEmpty()) { staffDoc = prof.copy(mobileNo = it) }
                        Field("Date of birth (YYYY-MM-DD)", prof.dob.orEmpty()) { staffDoc = prof.copy(dob = it) }
                        Picker(
                            "Gender",
                            listOf("" to "—", "M" to "Male", "F" to "Female"),
                            prof.gender.orEmpty(),
                        ) { staffDoc = prof.copy(gender = it) }
                        Field("Blood group", prof.bloodGroup.orEmpty()) { staffDoc = prof.copy(bloodGroup = it) }
                        Field("Home district", prof.homeDistrict.orEmpty()) { staffDoc = prof.copy(homeDistrict = it) }
                        Field("Address", prof.address.orEmpty()) { staffDoc = prof.copy(address = it) }
                        Field("NID number", prof.nid.orEmpty()) { staffDoc = prof.copy(nid = it) }
                        Field("Bank account", prof.bankAccount.orEmpty()) { staffDoc = prof.copy(bankAccount = it) }

                        Button(
                            enabled = !saving && prof.fullName.isNotBlank(),
                            onClick = {
                                saving = true; note = ""; problem = ""
                                scope.launch {
                                    try {
                                        admin.saveMyStaffProfile(prof)
                                        if (photoChanged) {
                                            val jpeg = photo
                                            if (jpeg != null) photos.saveStaff(prof.staffId, jpeg, access.email)
                                            else photos.removeStaff(prof.staffId)
                                            photoChanged = false
                                        }
                                        note = "Profile updated."
                                    } catch (_: Exception) {
                                        problem = "Could not save your profile changes."
                                    }
                                    saving = false
                                }
                            },
                            modifier = Modifier.padding(top = 12.dp),
                        ) { Text(if (saving) "Saving…" else "Save profile") }
                    }
                }
                if (note.isNotEmpty()) {
                    Text(note, color = Green, modifier = Modifier.padding(top = 8.dp))
                }
                Problem(problem)

                UpdateCard()
            }
        }
    }
}

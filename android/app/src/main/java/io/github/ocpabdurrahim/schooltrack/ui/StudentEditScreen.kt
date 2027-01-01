package io.github.ocpabdurrahim.schooltrack.ui

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.border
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
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import io.github.ocpabdurrahim.schooltrack.data.Access
import io.github.ocpabdurrahim.schooltrack.data.AdminRepository
import io.github.ocpabdurrahim.schooltrack.data.AppI18n
import io.github.ocpabdurrahim.schooltrack.data.ClassRow
import io.github.ocpabdurrahim.schooltrack.data.OfflineSync
import io.github.ocpabdurrahim.schooltrack.data.PeopleRepository
import io.github.ocpabdurrahim.schooltrack.data.PhotosRepository
import io.github.ocpabdurrahim.schooltrack.data.StudentDetail
import io.github.ocpabdurrahim.schooltrack.data.canEditStudentInClass
import io.github.ocpabdurrahim.schooltrack.data.decodePhoto
import io.github.ocpabdurrahim.schooltrack.data.isClassTeacherRole
import io.github.ocpabdurrahim.schooltrack.data.managedClassesFor
import io.github.ocpabdurrahim.schooltrack.data.groupOptions
import io.github.ocpabdurrahim.schooltrack.data.normalGroup
import io.github.ocpabdurrahim.schooltrack.data.explainPrivilege
import io.github.ocpabdurrahim.schooltrack.data.normalPrivilege
import io.github.ocpabdurrahim.schooltrack.data.normalReligion
import io.github.ocpabdurrahim.schooltrack.data.ExamsRepository
import io.github.ocpabdurrahim.schooltrack.data.Subject
import io.github.ocpabdurrahim.schooltrack.data.STUDENT_STATUSES
import io.github.ocpabdurrahim.schooltrack.data.legacyStatusFor
import io.github.ocpabdurrahim.schooltrack.data.normalStudentStatus
import io.github.ocpabdurrahim.schooltrack.data.normalizeSessionYear
import io.github.ocpabdurrahim.schooltrack.data.privilegeOptions
import io.github.ocpabdurrahim.schooltrack.data.religionOptions
import io.github.ocpabdurrahim.schooltrack.data.uriToCardPhoto
import io.github.ocpabdurrahim.schooltrack.data.validateRollInSection
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private fun blank() = StudentDetail(
    studentId = "", fullName = "", rollNo = 0, regNo = null, classId = "",
    className = "", section = "", groupName = null, religion = null,
    privilege = "Regular", optionalSubjectId = null, gender = null,
    dob = null,
    fatherName = null, motherName = null, bloodGroup = null, mobileNo = null,
    status = "A",
)

/**
 * Add or edit one student. An empty [studentId] means a new record, and the
 * student number is then handed out by the counter when it is saved — never
 * guessed here, because that number becomes the QR code on the ID card.
 */
@Composable
fun StudentEditScreen(
    studentId: String,
    onSaved: (String) -> Unit,
    onBack: () -> Unit,
    email: String = "",
    access: Access? = null,
    admin: AdminRepository = remember { AdminRepository() },
    people: PeopleRepository = remember { PeopleRepository() },
    photos: PhotosRepository = remember { PhotosRepository() },
) {
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    var form by remember { mutableStateOf(blank()) }
    var classes by remember { mutableStateOf<List<ClassRow>>(emptyList()) }
    var subjects by remember { mutableStateOf<List<Subject>>(emptyList()) }
    var sectionStudents by remember { mutableStateOf<List<StudentDetail>>(emptyList()) }
    var activeSession by remember {
        mutableStateOf(java.util.Calendar.getInstance().get(java.util.Calendar.YEAR).toString())
    }
    var rollTouched by remember { mutableStateOf(false) }
    val exams = remember { ExamsRepository() }
    var busy by remember { mutableStateOf(true) }
    var problem by remember { mutableStateOf("") }
    var savedNote by remember { mutableStateOf("") }

    // The photo is held here until the record is saved, so backing out of a
    // half-finished form leaves nothing behind -- and so a NEW student gets
    // their picture filed under the number the save hands back.
    var photo by remember { mutableStateOf<String?>(null) }
    var photoChanged by remember { mutableStateOf(false) }
    var photoBusy by remember { mutableStateOf(false) }

    val pick = rememberLauncherForActivityResult(
        ActivityResultContracts.PickVisualMedia(),
    ) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        photoBusy = true
        problem = ""
        scope.launch {
            try {
                // off the main thread: decoding a 12-megapixel photo there
                // drops frames on a cheap handset
                photo = withContext(Dispatchers.Default) { uriToCardPhoto(context, uri) }
                photoChanged = true
            } catch (e: Exception) {
                problem = e.message ?: "That photo could not be read."
            }
            photoBusy = false
        }
    }

    val isClassTeacherOnly = access?.isClassTeacherRole == true

    LaunchedEffect(studentId) {
        try {
            classes = admin.listAllClasses()
            subjects = runCatching { exams.listSubjects() }.getOrDefault(emptyList())
            val settings = runCatching { admin.getSettings() }.getOrNull()
            val resolvedSession = normalizeSessionYear(
                settings?.sessionLabel,
                java.util.Calendar.getInstance().get(java.util.Calendar.YEAR).toString(),
            )
            activeSession = resolvedSession
            if (studentId.isNotEmpty()) {
                photo = runCatching { photos.get(studentId) }.getOrNull()
                val s = people.getStudent(studentId)
                if (s == null) {
                    problem = "No student with that number."
                } else {
                    if (isClassTeacherOnly) {
                        val ct = classes.firstOrNull { it.classId == s.classId }?.classTeacher
                        if (access?.canEditStudentInClass(s.classId, ct) != true) {
                            problem = "As a Class Teacher you may add or edit students only in your assigned class."
                        }
                    }
                    form = s.copy(
                        fullNameBn = s.fullNameBn?.trim()?.takeIf { it.isNotEmpty() }
                            ?: AppI18n.transliterateNameToBn(s.fullName).ifBlank { null },
                        groupName = normalGroup(s.groupName).ifEmpty { null },
                        religion = normalReligion(s.religion).ifEmpty { null },
                        privilege = normalPrivilege(s.privilege),
                        optionalSubjectId = s.optionalSubjectId,
                    )
                    rollTouched = false
                }
            } else {
                val allowed = if (isClassTeacherOnly && access != null) {
                    access.managedClassesFor(classes) { it.classTeacher }.filter { it.active }
                } else {
                    classes.filter { it.active }
                }
                if (allowed.isNotEmpty()) {
                    form = form.copy(classId = allowed.first().classId, session = resolvedSession)
                } else {
                    form = form.copy(session = resolvedSession)
                    if (isClassTeacherOnly) {
                        problem = "No class is assigned to you yet. Ask an administrator to assign your class."
                    }
                }
            }
        } catch (_: Exception) {
            problem = "Could not load this screen."
        }
        busy = false
    }

    LaunchedEffect(form.classId) {
        sectionStudents = if (form.classId.isBlank()) {
            emptyList()
        } else {
            runCatching { people.findStudents(form.classId, "") }.getOrDefault(emptyList())
        }
    }

    val liveRollError = remember(form.status, form.rollNo, rollTouched, sectionStudents, studentId) {
        when {
            form.status == "I" -> ""
            form.rollNo == 0L && !rollTouched -> ""
            else -> validateRollInSection(form.rollNo, sectionStudents, studentId)
        }
    }

    AdminScaffold(
        title = if (studentId.isEmpty()) "New student" else "Edit student",
        subtitle = if (studentId.isEmpty()) {
            "The student number is given automatically and becomes the QR code"
        } else {
            "Card code SMS-STU-$studentId"
        },
        onBack = onBack,
    ) {
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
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
                                contentDescription = "Student photo",
                                contentScale = ContentScale.Crop,
                                modifier = Modifier.fillMaxSize(),
                            )
                            photoBusy -> Text("…", style = MaterialTheme.typography.bodySmall)
                            else -> Text(
                                "no photo",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }

                    Column(Modifier.padding(start = 12.dp)) {
                        TextButton(
                            enabled = !photoBusy,
                            onClick = {
                                pick.launch(
                                    PickVisualMediaRequest(
                                        ActivityResultContracts.PickVisualMedia.ImageOnly,
                                    ),
                                )
                            },
                        ) { Text(if (photo == null) "Choose photo" else "Change photo") }

                        if (photo != null) {
                            TextButton(onClick = { photo = null; photoChanged = true }) {
                                Text("Remove")
                            }
                        }
                    }
                }
                Text(
                    "The photo goes on the ID card, and is shrunk to card size as it is " +
                        "picked. It is kept apart from the record itself, so the student " +
                        "list does not drag it along.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(bottom = 8.dp),
                )

                Field("Full name", form.fullName) { form = form.copy(fullName = it) }
                Field("Full name (Bangla / বাংলা)", form.fullNameBn.orEmpty()) {
                    form = form.copy(fullNameBn = it)
                }
                if (form.fullNameBn.isNullOrBlank() && form.fullName.isNotBlank()) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            "Auto Bangla: ${AppI18n.transliterateNameToBn(form.fullName)}",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.weight(1f),
                        )
                        TextButton(
                            onClick = {
                                form = form.copy(fullNameBn = AppI18n.transliterateNameToBn(form.fullName))
                            },
                        ) {
                            Text("Fill")
                        }
                    }
                }
                // Shown empty rather than "0" on a new record: a prefilled zero
                // has to be deleted before every single student is typed in.
                Field(
                    "Roll",
                    if (form.rollNo == 0L) "" else form.rollNo.toString(),
                    numeric = true,
                ) {
                    rollTouched = true
                    form = form.copy(rollNo = it.toLongOrNull() ?: 0L)
                }
                if (liveRollError.isNotEmpty()) {
                    Text(
                        liveRollError,
                        color = MaterialTheme.colorScheme.error,
                        style = MaterialTheme.typography.bodySmall,
                        modifier = Modifier.padding(top = 4.dp),
                    )
                }

                val shownSections = if (isClassTeacherOnly && access != null) {
                    access.managedClassesFor(classes) { it.classTeacher }
                        .filter { it.active || it.classId == form.classId }
                } else {
                    classes.filter { it.active || it.classId == form.classId }
                }
                if (!isClassTeacherOnly || studentId.isEmpty()) {
                    Picker(
                        "Section",
                        shownSections.map { it.classId to it.displayName + if (!it.active) " (retired)" else "" },
                        form.classId,
                    ) { form = form.copy(classId = it) }
                } else {
                    OutlinedTextField(
                        value = classes.firstOrNull { it.classId == form.classId }?.displayName ?: form.classId,
                        onValueChange = {},
                        readOnly = true,
                        label = { Text("Section") },
                        modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
                    )
                }

                Field("Session (e.g. $activeSession)", form.session.orEmpty()) {
                    form = form.copy(session = it)
                }
                Field("Registration no.", form.regNo.orEmpty()) { form = form.copy(regNo = it) }
                Picker(
                    "Group",
                    listOf("" to "— none —") +
                        groupOptions(form.groupName).map { it to it },
                    form.groupName.orEmpty(),
                ) { form = form.copy(groupName = it) }

                Picker(
                    "Religion",
                    listOf("" to "— none —") +
                        religionOptions(form.religion).map { it to it },
                    form.religion.orEmpty(),
                ) { form = form.copy(religion = it) }
                Text(
                    "The religion decides which religion paper this student sits. " +
                        "“Other” means neither. Left blank, the student is expected to " +
                        "sit both and their result stays unfinished.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )

                // The optional papers this class offers. Left blank, the
                // student sits EVERY optional their stream offers, which is how
                // a Science student came to show both Higher Maths and
                // Agriculture.
                val myClass = classes.firstOrNull { it.classId == form.classId }
                val optionals = subjects.filter {
                    it.isOptional && (myClass == null || myClass.className in it.classNames)
                }
                Picker(
                    "Optional (4th) subject",
                    listOf("" to "— not recorded —") +
                        optionals.map { it.subjectId to it.subjectName },
                    form.optionalSubjectId.orEmpty(),
                ) { form = form.copy(optionalSubjectId = it.ifBlank { null }) }

                Picker(
                    "Privilege",
                    privilegeOptions(form.privilege).map { it to it },
                    normalPrivilege(form.privilege),
                ) { form = form.copy(privilege = it) }
                Text(
                    normalPrivilege(form.privilege) + ": " +
                        explainPrivilege(form.privilege) + ". A privilege changes the " +
                        "tuition this student is charged from now on, every month -- it " +
                        "is not a discount on one receipt, and it never touches the " +
                        "session, exam or other fees. Receipts already written are left " +
                        "exactly as they were.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )

                Picker(
                    "Gender",
                    listOf("" to "—", "M" to "Male", "F" to "Female"),
                    form.gender.orEmpty(),
                ) { form = form.copy(gender = it) }

                Field("Date of birth (YYYY-MM-DD)", form.dob.orEmpty()) { form = form.copy(dob = it) }
                Field("Blood group", form.bloodGroup.orEmpty()) { form = form.copy(bloodGroup = it) }
                Field("Father's name", form.fatherName.orEmpty()) { form = form.copy(fatherName = it) }
                Field("Mother's name", form.motherName.orEmpty()) { form = form.copy(motherName = it) }
                Field("Guardian's mobile", form.mobileNo.orEmpty()) { form = form.copy(mobileNo = it) }

                Picker(
                    "Status",
                    STUDENT_STATUSES.map { it to it },
                    normalStudentStatus(form.status, form.studentStatus),
                ) {
                    form = form.copy(
                        studentStatus = it,
                        status = legacyStatusFor(it),
                    )
                }

                Text(
                    "Running students count in fees; Irregular stay on the roll without fees; " +
                        "Pending archives undecided students off active registers and fees while keeping past records; " +
                        "Left on TC marks the student as left.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 12.dp),
                )

                val selectedTeacher = classes.firstOrNull { it.classId == form.classId }?.classTeacher
                val allowedToSave = !isClassTeacherOnly || (
                    access?.canEditStudentInClass(form.classId, selectedTeacher) == true
                    )

                fun submit(addAnother: Boolean) {
                    val trimmedName = form.fullName.trim()
                    if (trimmedName.isEmpty()) {
                        problem = "A student needs a name."
                        return
                    }
                    if (form.classId.isBlank()) {
                        problem = "Pick a section. If there are none, add one first."
                        return
                    }
                    if (!allowedToSave) {
                        problem = "You may add or edit students only in your assigned class."
                        return
                    }
                    busy = true; problem = ""; savedNote = ""
                    scope.launch {
                        try {
                            val liveSection = people.findStudents(form.classId, "")
                            sectionStudents = liveSection
                            if (form.status != "I") {
                                val rollIssue = validateRollInSection(form.rollNo, liveSection, studentId)
                                if (rollIssue.isNotEmpty()) {
                                    rollTouched = true
                                    problem = rollIssue
                                    busy = false
                                    return@launch
                                }
                            }

                            val id = admin.saveStudent(form, classes)

                            // After the record, never before: a new
                            // student has no number to file a photo under
                            // until the save has handed one back.
                            if (photoChanged) {
                                val jpeg = photo
                                if (id.startsWith("OFFLINE-")) {
                                    if (jpeg != null) {
                                        OfflineSync.attachPendingStudentPhoto(id, jpeg, email)
                                    }
                                } else if (jpeg != null) {
                                    photos.save(id, jpeg, email)
                                } else {
                                    photos.remove(id)
                                }
                            }

                            if (addAnother && studentId.isEmpty()) {
                                if (form.status != "I") {
                                    sectionStudents = liveSection.filterNot { it.studentId == id } +
                                        form.copy(studentId = id)
                                }
                                val rollText = if (form.rollNo > 0) " (Roll ${form.rollNo})" else ""
                                val idNote = if (id.startsWith("OFFLINE-")) {
                                    "Saved offline (syncs when online)."
                                } else {
                                    "Student #$id."
                                }
                                savedNote = "Saved $trimmedName$rollText — $idNote Ready for next student."
                                form = blank().copy(
                                    classId = form.classId,
                                    session = form.session?.ifBlank { activeSession } ?: activeSession,
                                )
                                rollTouched = false
                                photo = null
                                photoChanged = false
                                busy = false
                            } else {
                                onSaved(id)
                            }
                        } catch (_: Exception) {
                            problem = REFUSED
                            busy = false
                        }
                    }
                }

                if (savedNote.isNotEmpty()) {
                    Text(
                        savedNote,
                        color = MaterialTheme.colorScheme.primary,
                        style = MaterialTheme.typography.bodyMedium,
                        modifier = Modifier.padding(top = 12.dp),
                    )
                }

                Button(
                    enabled = !busy && allowedToSave && liveRollError.isEmpty(),
                    onClick = { submit(addAnother = false) },
                    modifier = Modifier.padding(top = 12.dp),
                ) { Text(if (busy) "Saving…" else "Save student") }

                if (studentId.isEmpty()) {
                    androidx.compose.material3.OutlinedButton(
                        enabled = !busy && allowedToSave && liveRollError.isEmpty(),
                        onClick = { submit(addAnother = true) },
                        modifier = Modifier.padding(top = 8.dp),
                    ) { Text(if (busy) "Saving…" else "Save & add another") }
                }

                TextButton(onClick = onBack) { Text("cancel") }
                Problem(problem)
            }
        }
    }
}

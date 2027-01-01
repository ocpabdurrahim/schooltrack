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
import androidx.compose.runtime.collectAsState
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
import io.github.ocpabdurrahim.schooltrack.data.AppLang
import io.github.ocpabdurrahim.schooltrack.data.ClassRow
import io.github.ocpabdurrahim.schooltrack.data.OfflineSync
import io.github.ocpabdurrahim.schooltrack.data.PeopleRepository
import io.github.ocpabdurrahim.schooltrack.data.PhotosRepository
import io.github.ocpabdurrahim.schooltrack.data.StudentDetail
import io.github.ocpabdurrahim.schooltrack.data.canEditStudentInClass
import io.github.ocpabdurrahim.schooltrack.data.classLabelFor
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
    val lang by AppI18n.lang.collectAsState()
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
                problem = e.message ?: AppI18n.bi("That photo could not be read.", "ছবিটি পড়া যায়নি।", lang)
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
                    problem = AppI18n.bi("No student with that number.", "এই নম্বরের কোনো শিক্ষার্থী নেই।", lang)
                } else {
                    if (isClassTeacherOnly) {
                        val ct = classes.firstOrNull { it.classId == s.classId }?.classTeacher
                        if (access?.canEditStudentInClass(s.classId, ct) != true) {
                            problem = AppI18n.bi(
                                "As a Class Teacher you may add or edit students only in your assigned class.",
                                "শ্রেণি শিক্ষক হিসেবে আপনি শুধু আপনার নির্ধারিত শ্রেণির শিক্ষার্থী যোগ বা সম্পাদনা করতে পারবেন।",
                                lang,
                            )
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
                        problem = AppI18n.bi(
                            "No class is assigned to you yet. Ask an administrator to assign your class.",
                            "আপনাকে এখনও কোনো শ্রেণি নির্ধারণ করা হয়নি। অ্যাডমিনকে বলুন শ্রেণি নির্ধারণ করতে।",
                            lang,
                        )
                    }
                }
            }
        } catch (_: Exception) {
            problem = AppI18n.bi("Could not load this screen.", "এই স্ক্রিনটি লোড করা যায়নি।", lang)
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
        title = if (studentId.isEmpty()) AppI18n.bi("New student", "নতুন শিক্ষার্থী", lang) else AppI18n.bi("Edit student", "শিক্ষার্থী সম্পাদনা", lang),
        subtitle = if (studentId.isEmpty()) {
            AppI18n.bi(
                "The student number is given automatically and becomes the QR code",
                "শিক্ষার্থী নম্বর স্বয়ংক্রিয়ভাবে দেওয়া হয় এবং এটিই কিউআর কোড হয়",
                lang,
            )
        } else {
            AppI18n.bi("Card code SMS-STU-$studentId", "কার্ড কোড SMS-STU-$studentId", lang)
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
                                contentDescription = AppI18n.bi("Student photo", "শিক্ষার্থীর ছবি", lang),
                                contentScale = ContentScale.Crop,
                                modifier = Modifier.fillMaxSize(),
                            )
                            photoBusy -> Text("…", style = MaterialTheme.typography.bodySmall)
                            else -> Text(
                                AppI18n.bi("no photo", "ছবি নেই", lang),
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
                        ) {
                            Text(
                                if (photo == null) AppI18n.bi("Choose photo", "ছবি বাছাই করুন", lang)
                                else AppI18n.bi("Change photo", "ছবি পরিবর্তন", lang),
                            )
                        }

                        if (photo != null) {
                            TextButton(onClick = { photo = null; photoChanged = true }) {
                                Text(AppI18n.tr("Remove", lang))
                            }
                        }
                    }
                }
                Text(
                    AppI18n.bi(
                        "The photo goes on the ID card, and is shrunk to card size as it is " +
                            "picked. It is kept apart from the record itself, so the student " +
                            "list does not drag it along.",
                        "এই ছবিটি আইডি কার্ডে ব্যবহৃত হয় এবং বাছাই করার সাথে সাথে কার্ডের মাপে ছোট করা হয়। এটি মূল তথ্যের থেকে আলাদা রাখা হয় যাতে তালিকা ধীর না হয়।",
                        lang,
                    ),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(bottom = 8.dp),
                )

                Field(AppI18n.bi("Full name", "পূর্ণ নাম (ইংরেজি)", lang), form.fullName) {
                    form = form.copy(fullName = it)
                }
                Field(AppI18n.bi("Full name (Bangla / বাংলা)", "পূর্ণ নাম (বাংলা)", lang), form.fullNameBn.orEmpty()) {
                    form = form.copy(fullNameBn = it)
                }
                if (form.fullNameBn.isNullOrBlank() && form.fullName.isNotBlank()) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            AppI18n.bi(
                                "Auto Bangla: ${AppI18n.transliterateNameToBn(form.fullName)}",
                                "স্বয়ংক্রিয় বাংলা: ${AppI18n.transliterateNameToBn(form.fullName)}",
                                lang,
                            ),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.weight(1f),
                        )
                        TextButton(
                            onClick = {
                                form = form.copy(fullNameBn = AppI18n.transliterateNameToBn(form.fullName))
                            },
                        ) {
                            Text(AppI18n.bi("Fill", "পূরণ করুন", lang))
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
                        shownSections.map {
                            it.classId to classLabelFor(it.displayName, lang) +
                                if (!it.active) AppI18n.bi(" (retired)", " (নিষ্ক্রিয়)", lang) else ""
                        },
                        form.classId,
                    ) { form = form.copy(classId = it) }
                } else {
                    OutlinedTextField(
                        value = classes.firstOrNull { it.classId == form.classId }?.displayName?.let {
                            classLabelFor(it, lang)
                        } ?: form.classId,
                        onValueChange = {},
                        readOnly = true,
                        label = { Text(AppI18n.tr("Section", lang)) },
                        modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
                    )
                }

                Field(
                    AppI18n.bi(
                        "Session (e.g. $activeSession)",
                        "শিক্ষাবর্ষ (যেমন ${AppI18n.fmtNum(activeSession, lang)})",
                        lang,
                    ),
                    form.session.orEmpty(),
                ) {
                    form = form.copy(session = it)
                }
                Field(AppI18n.bi("Registration no.", "রেজিস্ট্রেশন নম্বর", lang), form.regNo.orEmpty()) {
                    form = form.copy(regNo = it)
                }
                Picker(
                    "Group",
                    listOf("" to AppI18n.bi("— none —", "— নেই —", lang)) +
                        groupOptions(form.groupName).map { it to AppI18n.tr(it, lang) },
                    form.groupName.orEmpty(),
                ) { form = form.copy(groupName = it) }

                Picker(
                    "Religion",
                    listOf("" to AppI18n.bi("— none —", "— নেই —", lang)) +
                        religionOptions(form.religion).map { it to AppI18n.tr(it, lang) },
                    form.religion.orEmpty(),
                ) { form = form.copy(religion = it) }
                Text(
                    AppI18n.bi(
                        "The religion decides which religion paper this student sits. " +
                            "“Other” means neither. Left blank, the student is expected to " +
                            "sit both and their result stays unfinished.",
                        "ধর্ম অনুযায়ী শিক্ষার্থী কোন ধর্ম বিষয়ে পরীক্ষা দেবে তা নির্ধারিত হয়। 'অন্যান্য' মানে কোনোটিই নয়। খালি রাখলে ফলাফল অসম্পূর্ণ থাকতে পারে।",
                        lang,
                    ),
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
                    AppI18n.bi("Optional (4th) subject", "ঐচ্ছিক (৪র্থ) বিষয়", lang),
                    listOf("" to AppI18n.bi("— not recorded —", "— নির্ধারিত নয় —", lang)) +
                        optionals.map { it.subjectId to AppI18n.subjectDisplayName(it.subjectName, it.subjectNameBn, lang) },
                    form.optionalSubjectId.orEmpty(),
                ) { form = form.copy(optionalSubjectId = it.ifBlank { null }) }

                Picker(
                    AppI18n.bi("Privilege", "বেতন সুবিধা", lang),
                    privilegeOptions(form.privilege).map { it to AppI18n.tr(it, lang) },
                    normalPrivilege(form.privilege),
                ) { form = form.copy(privilege = it) }
                val normPriv = normalPrivilege(form.privilege)
                val privExplainBn = when (normPriv) {
                    "Regular" -> "কোনো ছাড় নেই — পূর্ণ হার"
                    "Scholarship" -> "বৃত্তিপ্রাপ্ত — সম্পূর্ণ বেতন মওকুফ"
                    "Donor family" -> "দাতা পরিবার — সম্পূর্ণ বেতন মওকুফ"
                    "Half fee" -> "অর্ধবেতন — ৫০% বেতন মওকুফ"
                    else -> explainPrivilege(form.privilege)
                }
                Text(
                    AppI18n.bi(
                        normPriv + ": " +
                            explainPrivilege(form.privilege) + ". A privilege changes the " +
                            "tuition this student is charged from now on, every month -- it " +
                            "is not a discount on one receipt, and it never touches the " +
                            "session, exam or other fees. Receipts already written are left " +
                            "exactly as they were.",
                        "${AppI18n.tr(normPriv, lang)}: $privExplainBn। এই সুবিধা এখন থেকে প্রতি মাসের টিউশন ফিতে প্রযোজ্য হবে — এটি এককালীন ছাড় নয়, এবং সেশন বা পরীক্ষার ফি পরিবর্তন করে না। আগের রসিদগুলো অপরিবর্তিত থাকবে।",
                        lang,
                    ),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )

                Picker(
                    "Gender",
                    listOf(
                        "" to "—",
                        "M" to AppI18n.bi("Male", "ছাত্র (পুরুষ)", lang),
                        "F" to AppI18n.bi("Female", "ছাত্রী (নারী)", lang),
                    ),
                    form.gender.orEmpty(),
                ) { form = form.copy(gender = it) }

                Field(AppI18n.bi("Date of birth (YYYY-MM-DD)", "জন্ম তারিখ (YYYY-MM-DD)", lang), form.dob.orEmpty()) {
                    form = form.copy(dob = it)
                }
                Field(AppI18n.bi("Blood group", "রক্তের গ্রুপ", lang), form.bloodGroup.orEmpty()) {
                    form = form.copy(bloodGroup = it)
                }
                Field(AppI18n.bi("Father's name", "পিতার নাম", lang), form.fatherName.orEmpty()) {
                    form = form.copy(fatherName = it)
                }
                Field(AppI18n.bi("Mother's name", "মাতার নাম", lang), form.motherName.orEmpty()) {
                    form = form.copy(motherName = it)
                }
                Field(AppI18n.bi("Guardian's mobile", "অভিভাবকের মোবাইল", lang), form.mobileNo.orEmpty()) {
                    form = form.copy(mobileNo = it)
                }

                Picker(
                    "Status",
                    STUDENT_STATUSES.map { it to AppI18n.tr(it, lang) },
                    normalStudentStatus(form.status, form.studentStatus),
                ) {
                    form = form.copy(
                        studentStatus = it,
                        status = legacyStatusFor(it),
                    )
                }

                Text(
                    AppI18n.bi(
                        "Running students count in fees; Irregular stay on the roll without fees; " +
                            "Pending archives undecided students off active registers and fees while keeping past records; " +
                            "Left on TC marks the student as left.",
                        "নিয়মিত শিক্ষার্থীদের ফি হিসাব করা হয়; অনিয়মিত শিক্ষার্থীরা ফি ছাড়াই তালিকায় থাকেন; অপেক্ষমাণ শিক্ষার্থীরা সক্রিয় তালিকা ও ফি থেকে আর্কাইভ থাকেন; টিসি নিয়ে চলে গেছে মানে শিক্ষার্থী বিদ্যালয় ত্যাগ করেছেন।",
                        lang,
                    ),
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
                        problem = AppI18n.bi("A student needs a name.", "শিক্ষার্থীর নাম প্রয়োজন।", lang)
                        return
                    }
                    if (form.classId.isBlank()) {
                        problem = AppI18n.bi(
                            "Pick a section. If there are none, add one first.",
                            "একটি শাখা নির্বাচন করুন। না থাকলে আগে একটি শাখা যোগ করুন।",
                            lang,
                        )
                        return
                    }
                    if (!allowedToSave) {
                        problem = AppI18n.bi(
                            "You may add or edit students only in your assigned class.",
                            "আপনি শুধু আপনার নির্ধারিত শ্রেণির শিক্ষার্থী যোগ বা সম্পাদনা করতে পারবেন।",
                            lang,
                        )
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
                                val rollText = if (form.rollNo > 0) {
                                    AppI18n.bi(" (Roll ${form.rollNo})", " (রোল ${AppI18n.fmtNum(form.rollNo, lang)})", lang)
                                } else {
                                    ""
                                }
                                val idNote = if (id.startsWith("OFFLINE-")) {
                                    AppI18n.bi("Saved offline (syncs when online).", "অফলাইনে সংরক্ষিত (অনলাইন হলে সিঙ্ক হবে)।", lang)
                                } else {
                                    AppI18n.bi("Student #$id.", "শিক্ষার্থী #${AppI18n.fmtNum(id, lang)}।", lang)
                                }
                                savedNote = AppI18n.bi(
                                    "Saved $trimmedName$rollText — $idNote Ready for next student.",
                                    "$trimmedName$rollText সংরক্ষিত হয়েছে — $idNote পরবর্তী শিক্ষার্থীর জন্য প্রস্তুত।",
                                    lang,
                                )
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
                            problem = AppI18n.bi(
                                REFUSED,
                                "সংরক্ষণ প্রত্যাখ্যাত হয়েছে। আপনার অ্যাকাউন্টে এটি পরিবর্তনের অনুমতি নেই।",
                                lang,
                            )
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
                ) {
                    Text(
                        if (busy) AppI18n.tr("Saving…", lang)
                        else AppI18n.bi("Save student", "শিক্ষার্থী সংরক্ষণ করুন", lang),
                    )
                }

                if (studentId.isEmpty()) {
                    androidx.compose.material3.OutlinedButton(
                        enabled = !busy && allowedToSave && liveRollError.isEmpty(),
                        onClick = { submit(addAnother = true) },
                        modifier = Modifier.padding(top = 8.dp),
                    ) {
                        Text(
                            if (busy) AppI18n.tr("Saving…", lang)
                            else AppI18n.bi("Save & add another", "সংরক্ষণ ও নতুন যোগ", lang),
                        )
                    }
                }

                TextButton(onClick = onBack) { Text(AppI18n.tr("Cancel", lang)) }
                Problem(problem)
            }
        }
    }
}

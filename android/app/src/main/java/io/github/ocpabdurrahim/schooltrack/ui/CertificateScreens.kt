package io.github.ocpabdurrahim.schooltrack.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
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
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.ocpabdurrahim.schooltrack.data.AdminRepository
import io.github.ocpabdurrahim.schooltrack.data.AppI18n
import io.github.ocpabdurrahim.schooltrack.data.AppLang
import io.github.ocpabdurrahim.schooltrack.data.CONDUCTS
import io.github.ocpabdurrahim.schooltrack.data.DocumentType
import io.github.ocpabdurrahim.schooltrack.data.DocumentsRepository
import io.github.ocpabdurrahim.schooltrack.data.FeesRepository
import io.github.ocpabdurrahim.schooltrack.data.IssuedDocument
import io.github.ocpabdurrahim.schooltrack.data.PeopleRepository
import io.github.ocpabdurrahim.schooltrack.data.PhotosRepository
import io.github.ocpabdurrahim.schooltrack.data.SchoolSettings
import io.github.ocpabdurrahim.schooltrack.data.StudentDetail
import io.github.ocpabdurrahim.schooltrack.data.cardCode
import io.github.ocpabdurrahim.schooltrack.data.classLabelFor
import io.github.ocpabdurrahim.schooltrack.data.conductLabelFor
import io.github.ocpabdurrahim.schooltrack.data.decodePhoto
import io.github.ocpabdurrahim.schooltrack.data.formatClassLabel
import io.github.ocpabdurrahim.schooltrack.data.qrBitmap
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

// ===========================================================================
// issue a certificate, and the register

@Composable
fun CertificatesScreen(
    email: String,
    onOpen: (String) -> Unit,
    onBack: () -> Unit,
    docs: DocumentsRepository = remember { DocumentsRepository() },
    people: PeopleRepository = remember { PeopleRepository() },
    fees: FeesRepository = remember { FeesRepository() },
) {
    val scope = rememberCoroutineScope()
    val lang by AppI18n.lang.collectAsState()
    var search by remember { mutableStateOf("") }
    var found by remember { mutableStateOf<List<StudentDetail>>(emptyList()) }
    var student by remember { mutableStateOf<StudentDetail?>(null) }

    var type by remember { mutableStateOf(DocumentType.TESTIMONIAL) }
    var issueDate by remember { mutableStateOf(fees.todayDate()) }
    var dateOfLeaving by remember { mutableStateOf("") }
    var reason by remember { mutableStateOf("") }
    var conduct by remember { mutableStateOf(CONDUCTS.first()) }
    var remarks by remember { mutableStateOf("") }

    var register by remember { mutableStateOf<List<IssuedDocument>>(emptyList()) }
    var busy by remember { mutableStateOf(true) }
    var problem by remember { mutableStateOf("") }

    suspend fun load() {
        register = try {
            docs.list()
        } catch (_: Exception) {
            problem = "Could not read the register. Only the head and the office may."
            emptyList()
        }
        busy = false
    }

    LaunchedEffect(Unit) { load() }

    LaunchedEffect(search) {
        if (search.trim().length < 2) { found = emptyList(); return@LaunchedEffect }
        delay(250)
        // students who have LEFT are included: a transfer certificate is
        // usually asked for after they have gone
        found = try {
            people.findStudents(null, search, includeLeft = true).take(8)
        } catch (_: Exception) {
            emptyList()
        }
    }

    AdminScaffold(
        AppI18n.tr("Certificates", lang),
        student?.let {
            formatClassLabel(AppI18n.trClassName(it.className, lang), it.section)
                .let { cls -> "${AppI18n.studentDisplayName(it.fullName, it.fullNameBn, lang)} · $cls" }
        } ?: AppI18n.bi("Find the student first", "প্রথমে শিক্ষার্থী খুঁজুন", lang),
        onBack,
    ) {
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Field(
                    AppI18n.bi("Name, roll or student number", "নাম, রোল বা শিক্ষার্থী আইডি", lang),
                    search,
                ) { search = it }
                found.forEach { s ->
                    Row(
                        Modifier.fillMaxWidth()
                            .clickable { student = s; search = ""; found = emptyList() }
                            .padding(vertical = 10.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(
                            AppI18n.studentDisplayName(s.fullName, s.fullNameBn, lang) +
                                "  ·  " + formatClassLabel(AppI18n.trClassName(s.className, lang), s.section) +
                                if (s.status != "A") AppI18n.bi("  ·  left", "  ·  ত্যাগ করেছে", lang) else "",
                            style = MaterialTheme.typography.bodyMedium,
                        )
                        Text(
                            AppI18n.bi("choose", "নির্বাচন", lang),
                            color = MaterialTheme.colorScheme.primary,
                        )
                    }
                    HorizontalDivider()
                }
                Problem(problem)
            }
        }

        if (student != null) {
            Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
                Column(Modifier.padding(16.dp)) {
                    Text(
                        AppI18n.bi("Issue", "সনদ ইস্যু করুন", lang),
                        style = MaterialTheme.typography.titleMedium,
                    )
                    Picker(
                        AppI18n.bi("Certificate", "সনদের ধরন", lang),
                        DocumentType.entries.map { it.name to it.labelFor(lang) },
                        type.name,
                    ) { type = DocumentType.valueOf(it) }
                    Field(
                        AppI18n.bi("Issue date (YYYY-MM-DD)", "ইস্যুর তারিখ (YYYY-MM-DD)", lang),
                        issueDate,
                    ) { issueDate = it }

                    if (type == DocumentType.TRANSFER) {
                        Field(
                            AppI18n.bi("Date of leaving (YYYY-MM-DD)", "বিদ্যালয় ত্যাগের তারিখ (YYYY-MM-DD)", lang),
                            dateOfLeaving,
                        ) { dateOfLeaving = it }
                        Field(AppI18n.bi("Reason", "কারণ", lang), reason) { reason = it }
                    } else {
                        Picker(
                            AppI18n.bi("Conduct", "আচার-আচরণ", lang),
                            CONDUCTS.map { it to conductLabelFor(it, lang) },
                            conduct,
                        ) { conduct = it }
                    }
                    Field(AppI18n.bi("Remarks", "মন্তব্য", lang), remarks) { remarks = it }

                    Button(
                        enabled = !busy,
                        onClick = {
                            val s = student ?: return@Button
                            if (type == DocumentType.TRANSFER && dateOfLeaving.isBlank()) {
                                problem = "A transfer certificate needs the date the student left."
                                return@Button
                            }
                            busy = true; problem = ""
                            scope.launch {
                                try {
                                    onOpen(
                                        docs.issue(
                                            type = type,
                                            student = s,
                                            issueDate = issueDate,
                                            issuedBy = email,
                                            dateOfLeaving = dateOfLeaving.ifBlank { null }
                                                .takeIf { type == DocumentType.TRANSFER },
                                            reason = reason.ifBlank { null }
                                                .takeIf { type == DocumentType.TRANSFER },
                                            conduct = conduct.takeIf { type != DocumentType.TRANSFER },
                                            remarks = remarks.ifBlank { null },
                                        ),
                                    )
                                } catch (_: Exception) {
                                    problem = "That was refused. Only the head or the office " +
                                        "may issue a certificate."
                                    busy = false
                                }
                            }
                        },
                        modifier = Modifier.padding(top = 12.dp),
                    ) {
                        Text(
                            AppI18n.bi(
                                "Issue " + type.label.lowercase(),
                                "${type.labelFor(AppLang.BN)} ইস্যু করুন",
                                lang,
                            ),
                        )
                    }

                    Text(
                        AppI18n.bi(
                            "The certificate is recorded with a serial number before it is " +
                                "printed, and the student's class and parents' names are copied " +
                                "onto it as they are today.",
                            "প্রিন্টের আগে সনদটি ক্রমিক নম্বরসহ রেজিস্টারে সংরক্ষণ করা হয় এবং শিক্ষার্থীর আজকের শ্রেণি ও অভিভাবকের নাম এতে যুক্ত থাকে।",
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
                Text(
                    if (busy) {
                        AppI18n.bi("Working…", "কাজ চলছে…", lang)
                    } else {
                        AppI18n.bi(
                            "Register · " + register.size + " issued",
                            "রেজিস্টার · " + AppI18n.fmtNum(register.size, lang) + "টি ইস্যুকৃত",
                            lang,
                        )
                    },
                    style = MaterialTheme.typography.titleMedium,
                )
                if (!busy && register.isEmpty()) {
                    Text(AppI18n.bi("Nothing has been issued yet.", "এখনও কোনো সনদ ইস্যু করা হয়নি।", lang))
                }
                register.forEach { d ->
                    Row(
                        Modifier.fillMaxWidth().clickable { onOpen(d.serialNo) }
                            .padding(vertical = 10.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(d.serialNo, style = MaterialTheme.typography.bodyLarge)
                            Text(
                                AppI18n.studentDisplayName(d.studentName, d.studentNameBn, lang) +
                                    "  ·  " + d.type.labelFor(lang) + "  ·  " + AppI18n.fmtNum(d.issueDate, lang),
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        Text(
                            AppI18n.bi("open", "খুলুন", lang),
                            color = MaterialTheme.colorScheme.primary,
                        )
                    }
                    HorizontalDivider()
                }
            }
        }
    }
}

// ===========================================================================
// one issued certificate

@Composable
fun CertificateScreen(
    serialNo: String,
    onBack: () -> Unit,
    docs: DocumentsRepository = remember { DocumentsRepository() },
    admin: AdminRepository = remember { AdminRepository() },
    people: PeopleRepository = remember { PeopleRepository() },
) {
    val lang by AppI18n.lang.collectAsState()
    var d by remember { mutableStateOf<IssuedDocument?>(null) }
    var fallbackBnName by remember { mutableStateOf<String?>(null) }
    var settings by remember { mutableStateOf<io.github.ocpabdurrahim.schooltrack.data.SchoolSettings?>(null) }
    var schoolName by remember { mutableStateOf("") }
    var problem by remember { mutableStateOf("") }
    val printHtml = rememberHtmlPrinter()

    LaunchedEffect(serialNo) {
        admin.getSettings()?.let {
            settings = it
            schoolName = it.instituteName
        }
        d = try {
            val loaded = docs.get(serialNo) ?: run { problem = "No certificate $serialNo."; null }
            if (loaded != null && loaded.studentNameBn.isNullOrBlank() && loaded.studentId.isNotBlank()) {
                fallbackBnName = runCatching { people.getStudent(loaded.studentId)?.fullNameBn }.getOrNull()
            }
            loaded
        } catch (_: Exception) {
            problem = "Could not read that certificate."
            null
        }
    }

    AdminScaffold(d?.type?.labelFor(lang) ?: AppI18n.bi("Certificate", "সনদপত্র", lang), serialNo, onBack) {
        Problem(problem)
        d?.let { doc ->
            Card(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(16.dp)) {
                    val displaySchoolName = AppI18n.schoolNameFor(
                        settings?.instituteName ?: schoolName,
                        settings?.instituteNameBn,
                        lang,
                    )
                    if (displaySchoolName.isNotEmpty()) {
                        Text(displaySchoolName, style = MaterialTheme.typography.titleLarge)
                    }
                    Text(
                        if (lang == AppLang.BN) doc.type.labelFor(lang) else doc.type.label.uppercase(),
                        style = MaterialTheme.typography.labelLarge,
                    )
                    HorizontalDivider(Modifier.padding(vertical = 10.dp))

                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(AppI18n.bi("Serial", "ক্রমিক নং", lang), color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text(doc.serialNo, fontWeight = FontWeight.Bold)
                    }
                    Row(
                        Modifier.fillMaxWidth().padding(top = 4.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(AppI18n.bi("Date", "তারিখ", lang), color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text(AppI18n.fmtNum(doc.issueDate, lang))
                    }

                    HorizontalDivider(Modifier.padding(vertical = 10.dp))

                    val displayName = AppI18n.studentDisplayName(
                        doc.studentName,
                        doc.studentNameBn ?: fallbackBnName,
                        lang,
                    )
                    val displayFather = doc.fatherName?.takeIf { it.isNotBlank() }
                        ?.let { AppI18n.studentDisplayName(it, null, lang) } ?: "—"
                    val displayMother = doc.motherName?.takeIf { it.isNotBlank() }
                        ?.let { AppI18n.studentDisplayName(it, null, lang) } ?: "—"
                    val displayClass = classLabelFor(doc.classLabel, lang)
                    val displayRoll = AppI18n.fmtNum(doc.rollNo, lang)
                    val displayConduct = conductLabelFor(doc.conduct, lang)

                    Text(
                        when (doc.type) {
                            DocumentType.TRANSFER ->
                                if (lang == AppLang.BN) {
                                    "এই মর্মে প্রত্যয়ন করা যাচ্ছে যে, $displayName, পিতা: $displayFather, মাতা: $displayMother, অত্র প্রতিষ্ঠানের $displayClass-এর একজন শিক্ষার্থী ছিল, যার রোল নং $displayRoll। সে গত ${AppI18n.fmtNum(doc.dateOfLeaving ?: "—", lang)} তারিখে" +
                                        (doc.reason?.takeIf { it.isNotBlank() }?.let { " ($it কারণে)" } ?: "") +
                                        " অত্র প্রতিষ্ঠান ত্যাগ করেছে। প্রতিষ্ঠানের সকল পাওনা পরিশোধ করা হয়েছে।"
                                } else {
                                    "This is to certify that " + doc.studentName + ", son/daughter of " +
                                        (doc.fatherName ?: "—") + " and " + (doc.motherName ?: "—") +
                                        ", was a student of this institution in " + doc.classLabel +
                                        ", roll " + doc.rollNo + ". He/She left this institution on " +
                                        (doc.dateOfLeaving ?: "—") +
                                        (doc.reason?.let { " on account of $it" } ?: "") +
                                        ". All dues to the institution have been paid."
                                }
                            DocumentType.TESTIMONIAL ->
                                if (lang == AppLang.BN) {
                                    "এই মর্মে প্রত্যয়ন করা যাচ্ছে যে, $displayName, পিতা: $displayFather, মাতা: $displayMother, অত্র প্রতিষ্ঠানের $displayClass-এর একজন শিক্ষার্থী ছিল, যার রোল নং $displayRoll" +
                                        (doc.dob?.takeIf { it.isNotBlank() }?.let { ", জন্ম তারিখ: ${AppI18n.fmtNum(it, lang)}" } ?: "") +
                                        "। বিদ্যালয়ের নথিপত্র অনুযায়ী তার আচার-আচরণ $displayConduct ছিল। আমি তার জীবনের সার্বিক মঙ্গল ও উত্তরোত্তর সাফল্য কামনা করছি।"
                                } else {
                                    "This is to certify that " + doc.studentName + ", son/daughter of " +
                                        (doc.fatherName ?: "—") + " and " + (doc.motherName ?: "—") +
                                        ", was a student of this institution in " + doc.classLabel +
                                        ", roll " + doc.rollNo + ". According to the records of this " +
                                        "institution, conduct was " + (doc.conduct ?: "—") + "."
                                }
                            DocumentType.CHARACTER ->
                                if (lang == AppLang.BN) {
                                    "এই মর্মে প্রত্যয়ন করা যাচ্ছে যে, $displayName, পিতা: $displayFather, অত্র প্রতিষ্ঠানের $displayClass-এর একজন শিক্ষার্থী। তার নৈতিক চরিত্র $displayConduct। আমার জানামতে সে প্রতিষ্ঠানের শৃঙ্খলা পরিপন্থী কোনো কর্মকাণ্ডে জড়িত ছিল না।"
                                } else {
                                    "This is to certify that " + doc.studentName + ", a student of " +
                                        doc.classLabel + " of this institution, bears a " +
                                        (doc.conduct?.lowercase() ?: "good") + " moral character."
                                }
                        },
                        style = MaterialTheme.typography.bodyLarge,
                        modifier = Modifier.padding(top = 4.dp),
                    )

                    if (!doc.remarks.isNullOrBlank()) {
                        Text(
                            if (lang == AppLang.BN) "মন্তব্য: ${doc.remarks}" else doc.remarks!!,
                            style = MaterialTheme.typography.bodyMedium,
                            modifier = Modifier.padding(top = 10.dp),
                        )
                    }

                    Text(
                        AppI18n.bi("Head Teacher", "প্রধান শিক্ষক", lang),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 28.dp),
                    )
                    PrintPdfButton(
                        label = AppI18n.bi("Print / Save PDF", "প্রিন্ট / পিডিএফ সংরক্ষণ", lang),
                        modifier = Modifier.padding(top = 14.dp),
                    ) {
                        val effectiveDoc = if (doc.studentNameBn.isNullOrBlank() && !fallbackBnName.isNullOrBlank()) {
                            doc.copy(studentNameBn = fallbackBnName)
                        } else {
                            doc
                        }
                        printHtml(
                            "Certificate - ${doc.serialNo}",
                            io.github.ocpabdurrahim.schooltrack.data.certificatePrintHtml(settings, effectiveDoc, lang),
                            false,
                        )
                    }
                }
            }
        }
    }
}

// ===========================================================================
// one student's ID card, for checking a card that will not scan

@Composable
fun IdCardScreen(
    studentId: String,
    onBack: () -> Unit,
    people: PeopleRepository = remember { PeopleRepository() },
    admin: AdminRepository = remember { AdminRepository() },
    photos: PhotosRepository = remember { PhotosRepository() },
) {
    var student by remember { mutableStateOf<StudentDetail?>(null) }
    var school by remember { mutableStateOf<SchoolSettings?>(null) }
    var face by remember { mutableStateOf<String?>(null) }
    var problem by remember { mutableStateOf("") }

    LaunchedEffect(studentId) {
        school = admin.getSettings()
        face = runCatching { photos.get(studentId) }.getOrNull()
        student = try {
            people.getStudent(studentId)
        } catch (_: Exception) {
            problem = "Could not read that student."
            null
        }
    }

    val code = cardCode(studentId)
    val bitmap = remember(code) { runCatching { qrBitmap(code, 512) }.getOrNull() }

    AdminScaffold("ID card", student?.fullName ?: studentId, onBack) {
        Problem(problem)
        student?.let { s ->
            Column(
                Modifier.fillMaxWidth(),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                IdCardFront(s, school, face)
                IdCardBack(s, school, code, bitmap?.asImageBitmap())
            }

            Text(
                "This is the card the web app prints, at the size it prints it: 54 x 86 mm, " +
                    "the size a lanyard holder takes. The photo box is filled in before " +
                    "lamination. Hold a card that will not scan beside the code above to see " +
                    "whether the card or the scanner is at fault.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(top = 16.dp),
            )
        }
    }
}

// ---------------------------------------------------------------------------
// The card itself.
//
// The twin of the printed card in web/src/pages/IdCards.tsx, down to the
// proportions: CR80 PORTRAIT, 54 x 86 mm. The colours are written out rather
// than taken from the theme because this is a picture of a physical object --
// it must look the same in dark mode as the card in the child's hand does.

private val CARD_INK = Color(0xFF10261E)
private val CARD_ACCENT = Color(0xFF0F6B4A)
private val CARD_ACCENT_2 = Color(0xFF15855C)
private val CARD_SOFT = Color(0xFFEEF5F1)
private val CARD_HAIR = Color(0xFFC3D5CC)
private val CARD_FAINT = Color(0xFF9FB3AA)
private val CARD_NOTE = Color(0xFF405249)

/** 54 x 86 mm. Width over height, which is what aspectRatio wants. */
private const val CARD_RATIO = 54f / 86f

@Composable
private fun CardFace(content: @Composable ColumnScope.() -> Unit) {
    Column(
        Modifier
            .width(260.dp)
            .aspectRatio(CARD_RATIO)
            .clip(RoundedCornerShape(14.dp))
            .background(Color.White)
            .border(1.dp, CARD_HAIR, RoundedCornerShape(14.dp)),
        content = content,
    )
}

@Composable
private fun CardRow(label: String, value: String) {
    Row(
        Modifier.fillMaxWidth().padding(vertical = 2.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(label, fontSize = 9.sp, color = CARD_FAINT)
        Text(value, fontSize = 9.sp, fontWeight = FontWeight.SemiBold, color = CARD_INK)
    }
}

@Composable
private fun IdCardFront(s: StudentDetail, school: SchoolSettings?, face: String?) {
    val lang by AppI18n.lang.collectAsState()
    CardFace {
        Column(
            Modifier
                .fillMaxWidth()
                .background(Brush.linearGradient(listOf(CARD_ACCENT, CARD_ACCENT_2)))
                .padding(horizontal = 8.dp, vertical = 9.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(
                AppI18n.schoolNameFor(school?.instituteName, school?.instituteNameBn, lang).ifBlank { "School" },
                color = Color.White, fontWeight = FontWeight.Bold,
                fontSize = 13.sp, lineHeight = 15.sp, textAlign = TextAlign.Center,
            )
            Text(
                listOfNotNull(
                    school?.eiin?.let { "EIIN $it" } ?: "STUDENT IDENTITY CARD",
                    school?.sessionLabel,
                ).joinToString("  ·  ").uppercase(),
                color = Color.White.copy(alpha = 0.92f),
                fontSize = 7.sp, letterSpacing = 0.8.sp,
                textAlign = TextAlign.Center,
                modifier = Modifier.padding(top = 2.dp),
            )
        }

        Column(
            Modifier.weight(1f).fillMaxWidth().padding(horizontal = 14.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            Box(
                Modifier
                    .size(width = 76.dp, height = 90.dp)
                    .clip(RoundedCornerShape(5.dp))
                    .border(1.dp, CARD_HAIR, RoundedCornerShape(5.dp)),
                contentAlignment = Alignment.Center,
            ) {
                val shown = remember(face) { face?.let { decodePhoto(it) } }
                if (shown != null) {
                    Image(
                        bitmap = shown.asImageBitmap(),
                        contentDescription = null,
                        // cropped to fill the box rather than squashed into it
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize(),
                    )
                } else {
                    Text("PHOTO", fontSize = 8.sp, letterSpacing = 1.6.sp, color = CARD_FAINT)
                }
            }

            Text(
                s.fullName,
                fontSize = 15.sp, fontWeight = FontWeight.Bold, color = CARD_INK,
                lineHeight = 17.sp, textAlign = TextAlign.Center,
                modifier = Modifier.padding(top = 9.dp),
            )
            Text(
                s.className + " - " + s.section,
                color = Color.White, fontSize = 9.sp, fontWeight = FontWeight.SemiBold,
                modifier = Modifier
                    .padding(top = 5.dp)
                    .clip(RoundedCornerShape(50))
                    .background(CARD_ACCENT)
                    .padding(horizontal = 9.dp, vertical = 2.dp),
            )

            Column(Modifier.fillMaxWidth().padding(top = 9.dp)) {
                HorizontalDivider(color = CARD_HAIR)
                CardRow("Roll", s.rollNo.toString())
                s.regNo?.takeIf { it.isNotBlank() }?.let { CardRow("Reg", it) }
                s.groupName?.takeIf { it.isNotBlank() }?.let { CardRow("Group", it) }
                s.dob?.takeIf { it.isNotBlank() }?.let { CardRow("Date of birth", it) }
                s.bloodGroup?.takeIf { it.isNotBlank() }?.let { CardRow("Blood", it) }
            }
        }

        Text(
            cardCode(s.studentId),
            modifier = Modifier.fillMaxWidth().background(CARD_SOFT).padding(vertical = 6.dp),
            textAlign = TextAlign.Center, fontSize = 9.sp, letterSpacing = 1.4.sp,
            fontFamily = FontFamily.Monospace, color = CARD_INK,
        )
    }
}

@Composable
private fun IdCardBack(
    s: StudentDetail,
    school: SchoolSettings?,
    code: String,
    qr: ImageBitmap?,
) {
    val lang by AppI18n.lang.collectAsState()
    CardFace {
        Text(
            AppI18n.schoolNameFor(school?.instituteName, school?.instituteNameBn, lang).ifBlank { "School" },
            modifier = Modifier.fillMaxWidth().background(CARD_SOFT).padding(vertical = 7.dp),
            textAlign = TextAlign.Center, fontSize = 9.sp,
            fontWeight = FontWeight.SemiBold, color = CARD_INK,
        )

        Column(
            Modifier.weight(1f).fillMaxWidth().padding(horizontal = 14.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            qr?.let {
                Image(bitmap = it, contentDescription = code, modifier = Modifier.size(124.dp))
            }
            Text(
                code,
                fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp,
                fontFamily = FontFamily.Monospace, color = CARD_INK,
                modifier = Modifier.padding(top = 6.dp),
            )
            Text(
                buildString {
                    append("Scan at the gate to mark attendance.")
                    s.fatherName?.takeIf { it.isNotBlank() }?.let { append("\nFather: " + it) }
                    s.mobileNo?.takeIf { it.isNotBlank() }?.let { append("\nMobile: " + it) }
                    school?.address?.takeIf { it.isNotBlank() }?.let { append("\n" + it) }
                    append("\nIf found, please return it to the school office.")
                },
                fontSize = 8.sp, lineHeight = 12.sp, color = CARD_NOTE,
                textAlign = TextAlign.Center,
                modifier = Modifier.padding(top = 7.dp),
            )
        }

        Column(
            Modifier.fillMaxWidth().padding(bottom = 13.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            HorizontalDivider(Modifier.width(96.dp), color = CARD_INK)
            Text(
                school?.headTeacher ?: "Head teacher",
                fontSize = 8.sp, color = CARD_FAINT,
                modifier = Modifier.padding(top = 3.dp),
            )
        }
    }
}

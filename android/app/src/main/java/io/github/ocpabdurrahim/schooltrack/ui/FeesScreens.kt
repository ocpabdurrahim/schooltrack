package io.github.ocpabdurrahim.schooltrack.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.Checkbox
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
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
import io.github.ocpabdurrahim.schooltrack.data.Access
import io.github.ocpabdurrahim.schooltrack.data.AdminRepository
import io.github.ocpabdurrahim.schooltrack.data.AppI18n
import io.github.ocpabdurrahim.schooltrack.data.AppLang
import io.github.ocpabdurrahim.schooltrack.data.AttendanceReportsRepository
import io.github.ocpabdurrahim.schooltrack.data.AttendanceRepository
import io.github.ocpabdurrahim.schooltrack.data.ClassRow
import io.github.ocpabdurrahim.schooltrack.data.Dues
import io.github.ocpabdurrahim.schooltrack.data.ExamsRepository
import io.github.ocpabdurrahim.schooltrack.data.FeeHead
import io.github.ocpabdurrahim.schooltrack.data.FeesRepository
import io.github.ocpabdurrahim.schooltrack.data.Frequency
import io.github.ocpabdurrahim.schooltrack.data.Payment
import io.github.ocpabdurrahim.schooltrack.data.PeopleRepository
import io.github.ocpabdurrahim.schooltrack.data.SchoolClass
import io.github.ocpabdurrahim.schooltrack.data.SchoolSettings
import io.github.ocpabdurrahim.schooltrack.data.StructureRow
import io.github.ocpabdurrahim.schooltrack.data.StudentDetail
import io.github.ocpabdurrahim.schooltrack.data.breakdown
import io.github.ocpabdurrahim.schooltrack.data.challan3PartPrintHtml
import io.github.ocpabdurrahim.schooltrack.data.feeClassesFor
import io.github.ocpabdurrahim.schooltrack.data.isClassTeacherRole
import io.github.ocpabdurrahim.schooltrack.data.loadArchiveCohort
import io.github.ocpabdurrahim.schooltrack.data.money
import io.github.ocpabdurrahim.schooltrack.data.normalPrivilege
import io.github.ocpabdurrahim.schooltrack.data.normalizeSessionYear
import io.github.ocpabdurrahim.schooltrack.data.previousSessionAmounts
import io.github.ocpabdurrahim.schooltrack.data.previousSessionYear
import io.github.ocpabdurrahim.schooltrack.data.ratesToCopy
import io.github.ocpabdurrahim.schooltrack.data.receiptPrintHtml
import io.github.ocpabdurrahim.schooltrack.data.structureId
import io.github.ocpabdurrahim.schooltrack.data.takaInWords
import kotlin.math.round
import kotlinx.coroutines.launch

private val FREQUENCY = listOf(
    Frequency.MONTHLY to "Every month",
    Frequency.ONE_TIME to "Once a session",
    Frequency.EXAM to "Per exam",
    Frequency.PER_ABSENCE to "Per absence day",
)

private fun frequencyText(f: Frequency, lang: AppLang): String = when (f) {
    Frequency.MONTHLY -> AppI18n.bi("Every month", "প্রতি মাস", lang)
    Frequency.ONE_TIME -> AppI18n.bi("Once a session", "শিক্ষাবর্ষে একবার", lang)
    Frequency.EXAM -> AppI18n.bi("Per exam", "প্রতি পরীক্ষা", lang)
    Frequency.PER_ABSENCE -> AppI18n.bi("Per absence day", "প্রতি অনুপস্থিতি দিন", lang)
}

private fun trClassLabelFees(label: String, lang: AppLang): String {
    if (lang == AppLang.EN) return label
    val parts = label.split(" - ", limit = 2)
    return if (parts.size == 2) "${AppI18n.trClassName(parts[0], lang)} - ${parts[1]}" else AppI18n.trClassName(label, lang)
}

private val PERIOD_PREFIX_BN_FEES = mapOf(
    "JAN" to "জানু", "FEB" to "ফেব্রু", "MAR" to "মার্চ", "APR" to "এপ্রিল",
    "MAY" to "মে", "JUN" to "জুন", "JUL" to "জুলাই", "AUG" to "আগস্ট",
    "SEP" to "সেপ্টে", "OCT" to "অক্টো", "NOV" to "নভে", "DEC" to "ডিসে",
    "SESSION" to "সেশন", "EXTRA" to "অতিরিক্ত", "ABSENCE" to "অনুপস্থিতি", "ABS" to "অনু.",
)

private fun trPeriodFees(period: String, lang: AppLang): String {
    if (lang == AppLang.EN) return period
    val dashIdx = period.indexOf('-')
    if (dashIdx > 0) {
        val prefix = period.substring(0, dashIdx).uppercase()
        val rest = period.substring(dashIdx + 1)
        val bnPrefix = PERIOD_PREFIX_BN_FEES[prefix]
        if (bnPrefix != null) return "$bnPrefix-${AppI18n.toBanglaDigits(rest)}"
    }
    return AppI18n.toBanglaDigits(period)
}

// ===========================================================================
// what each class is charged

@Composable
fun FeeSetupScreen(
    onBack: () -> Unit,
    fees: FeesRepository = remember { FeesRepository() },
    admin: AdminRepository = remember { AdminRepository() },
) {
    val scope = rememberCoroutineScope()
    val lang by AppI18n.lang.collectAsState()
    var heads by remember { mutableStateOf<List<FeeHead>>(emptyList()) }
    var structure by remember { mutableStateOf<List<StructureRow>>(emptyList()) }
    var classNames by remember { mutableStateOf<List<String>>(emptyList()) }

    var form by remember {
        mutableStateOf(FeeHead("", "", "", Frequency.MONTHLY, true, 0))
    }
    var className by remember { mutableStateOf("") }
    var year by remember { mutableStateOf(fees.currentYear()) }
    var sameAsPrevious by remember { mutableStateOf(false) }
    var amounts by remember { mutableStateOf<Map<String, String>>(emptyMap()) }
    var busy by remember { mutableStateOf(true) }
    var note by remember { mutableStateOf("") }
    var problem by remember { mutableStateOf("") }

    suspend fun load(initial: Boolean = false) {
        try {
            heads = fees.listFeeHeads()
            structure = fees.listStructure()
            val classes: List<ClassRow> = admin.listAllClasses().filter { it.active }
            classNames = classes.map { it.className }.distinct()
            if (className.isEmpty()) className = classNames.firstOrNull().orEmpty()
            if (initial) {
                val activeYear = runCatching {
                    normalizeSessionYear(admin.getSettings()?.sessionLabel, fees.currentYear())
                }.getOrDefault(fees.currentYear())
                if (activeYear.isNotEmpty()) year = activeYear
            }
        } catch (_: Exception) {
            problem = AppI18n.bi("Could not read the fee setup.", "ফি সেটআপ পড়া যায়নি।", lang)
        }
        busy = false
    }

    LaunchedEffect(Unit) { load(initial = true) }

    val prevYear = remember(structure, year) { previousSessionYear(structure, year) }
    val copyableAll = remember(structure, prevYear, year) { ratesToCopy(structure, prevYear, year) }

    // the rate card for the chosen class and session, as editable text
    LaunchedEffect(heads, structure, className, year, prevYear) {
        val existing = heads.associate { h ->
            val row = structure.firstOrNull { it.id == structureId(h.feeHeadId, className, year) }
            h.feeHeadId to (row?.amount?.let { money(it).replace(",", "") } ?: "")
        }
        val anyInTarget = heads.any { h ->
            structure.any { it.id == structureId(h.feeHeadId, className, year) }
        }
        amounts = if (sameAsPrevious && prevYear.isNotEmpty() && prevYear != year.trim() && !anyInTarget) {
            previousSessionAmounts(heads, structure, className, prevYear)
        } else {
            existing
        }
    }

    AdminScaffold(
        AppI18n.bi("Fee setup", "ফি সেটআপ", lang),
        AppI18n.bi("What each class is charged, and how often", "প্রতি শ্রেণির নির্ধারিত ফি ও মেয়াদ", lang),
        onBack,
    ) {
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Text(AppI18n.bi("Fee heads", "ফি খাতসমূহ", lang), style = MaterialTheme.typography.titleMedium)
                heads.forEach { h ->
                    Row(
                        Modifier.fillMaxWidth().clickable { form = h; problem = "" }
                            .padding(vertical = 10.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(AppI18n.trFeeHead(h.headName, lang), style = MaterialTheme.typography.bodyLarge)
                            Text(
                                h.headCode + "  ·  " + frequencyText(h.frequency, lang) +
                                    if (!h.active) AppI18n.bi("  ·  off", "  ·  নিষ্ক্রিয়", lang) else "",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        Text(AppI18n.bi("edit", "সম্পাদনা", lang), color = MaterialTheme.colorScheme.primary)
                    }
                    HorizontalDivider()
                }

                Field(AppI18n.bi("Code", "কোড", lang), form.headCode) { form = form.copy(headCode = it) }
                Field(AppI18n.bi("Name", "নাম", lang), form.headName) { form = form.copy(headName = it) }
                Picker(
                    AppI18n.bi("Charged", "আদায়ের ধরন", lang),
                    FREQUENCY.map { it.first.name to frequencyText(it.first, lang) },
                    form.frequency.name,
                ) {
                    form = form.copy(frequency = Frequency.valueOf(it))
                }
                Field(AppI18n.bi("Order", "ক্রম", lang), form.sortOrder.toString(), numeric = true) {
                    form = form.copy(sortOrder = it.toLongOrNull() ?: 0L)
                }
                Row(
                    Modifier.fillMaxWidth().padding(top = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Checkbox(checked = form.active, onCheckedChange = { form = form.copy(active = it) })
                    Text(AppI18n.bi("In use", "সক্রিয়", lang))
                }

                Button(
                    enabled = !busy,
                    onClick = {
                        if (form.headCode.isBlank() || form.headName.isBlank()) {
                            problem = AppI18n.bi(
                                "A fee head needs a short code and a name.",
                                "একটি ফি খাতের জন্য সংক্ষিপ্ত কোড ও নাম প্রয়োজন।",
                                lang,
                            )
                            return@Button
                        }
                        busy = true; problem = ""
                        scope.launch {
                            try {
                                fees.saveFeeHead(form)
                                form = FeeHead("", "", "", Frequency.MONTHLY, true, 0)
                                load()
                            } catch (_: Exception) {
                                problem = AppI18n.bi(
                                    REFUSED,
                                    "সংরক্ষণ প্রত্যাখ্যাত হয়েছে। আপনার অ্যাকাউন্ট থেকে এটি পরিবর্তন করা যাবে না।",
                                    lang,
                                )
                                busy = false
                            }
                        }
                    },
                    modifier = Modifier.padding(top = 12.dp),
                ) {
                    Text(
                        if (form.feeHeadId.isEmpty()) {
                            AppI18n.bi("Add fee head", "নতুন খাত যোগ করুন", lang)
                        } else {
                            AppI18n.bi("Save fee head", "খাত সংরক্ষণ করুন", lang)
                        },
                    )
                }
                Problem(problem)
            }
        }

        Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
            Column(Modifier.padding(16.dp)) {
                Text(AppI18n.bi("Rates", "নির্ধারিত হার", lang), style = MaterialTheme.typography.titleMedium)
                Picker(
                    AppI18n.bi("Class", "শ্রেণি", lang),
                    classNames.map { it to AppI18n.trClassName(it, lang) },
                    className,
                ) { className = it }
                Field(AppI18n.bi("Session", "শিক্ষাবর্ষ", lang), year) { year = it }
                if (prevYear.isNotEmpty() && prevYear != year.trim()) {
                    Row(
                        Modifier.fillMaxWidth().padding(top = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Checkbox(
                            checked = sameAsPrevious,
                            enabled = !busy && className.isNotEmpty(),
                            onCheckedChange = { checked ->
                                sameAsPrevious = checked
                                problem = ""
                                note = ""
                                if (checked) {
                                    val copied = previousSessionAmounts(heads, structure, className, prevYear)
                                    val filled = heads.count { it.active && !copied[it.feeHeadId].isNullOrEmpty() }
                                    amounts = copied
                                    note = if (filled > 0) {
                                        AppI18n.bi(
                                            "Filled $filled field(s) from $prevYear for $className. Adjust if needed and tap Save rates.",
                                            "${AppI18n.trClassName(className, lang)}-এর জন্য ${AppI18n.fmtNum(prevYear, lang)} থেকে ${AppI18n.fmtNum(filled, lang)}টি ঘর পূরণ করা হয়েছে। প্রয়োজনে পরিবর্তন করে 'হার সংরক্ষণ করুন' চাপুন।",
                                            lang,
                                        )
                                    } else {
                                        AppI18n.bi(
                                            "No saved rates found for $className in $prevYear.",
                                            "${AppI18n.fmtNum(prevYear, lang)} শিক্ষাবর্ষে ${AppI18n.trClassName(className, lang)}-এর কোনো সংরক্ষিত হার পাওয়া যায়নি।",
                                            lang,
                                        )
                                    }
                                } else {
                                    amounts = heads.associate { h ->
                                        val row = structure.firstOrNull { it.id == structureId(h.feeHeadId, className, year) }
                                        h.feeHeadId to (row?.amount?.let { money(it).replace(",", "") } ?: "")
                                    }
                                }
                            },
                        )
                        Text(
                            AppI18n.bi(
                                "Same as Previous session ($prevYear)",
                                "পূর্ববর্তী শিক্ষাবর্ষের মতোই (${AppI18n.fmtNum(prevYear, lang)})",
                                lang,
                            ),
                        )
                    }
                    if (copyableAll.isNotEmpty()) {
                        OutlinedButton(
                            enabled = !busy,
                            onClick = {
                                busy = true; problem = ""; note = ""
                                scope.launch {
                                    try {
                                        for (r in copyableAll) {
                                            fees.saveStructure(r.feeHeadId, r.className, year.trim(), r.amount)
                                        }
                                        load()
                                        note = AppI18n.bi(
                                            "Copied ${copyableAll.size} rate(s) across classes from $prevYear to $year.",
                                            "${AppI18n.fmtNum(prevYear, lang)} থেকে ${AppI18n.fmtNum(year, lang)}-এ সকল শ্রেণির ${AppI18n.fmtNum(copyableAll.size, lang)}টি হার কপি হয়েছে।",
                                            lang,
                                        )
                                    } catch (_: Exception) {
                                        problem = AppI18n.bi(
                                            REFUSED,
                                            "সংরক্ষণ প্রত্যাখ্যাত হয়েছে। আপনার অ্যাকাউন্ট থেকে এটি পরিবর্তন করা যাবে না।",
                                            lang,
                                        )
                                        busy = false
                                    }
                                }
                            },
                            modifier = Modifier.padding(top = 6.dp),
                        ) {
                            Text(
                                AppI18n.bi(
                                    "Copy all classes from $prevYear (${copyableAll.size})",
                                    "${AppI18n.fmtNum(prevYear, lang)} থেকে সকল শ্রেণি কপি করুন (${AppI18n.fmtNum(copyableAll.size, lang)})",
                                    lang,
                                ),
                            )
                        }
                    }
                }
                Text(
                    AppI18n.bi(
                        "A rate is per class, not per section: Class 6 A and Class 6 B are " +
                            "charged the same. Leave a box empty and that head is not charged " +
                            "to this class.",
                        "হার শ্রেণি অনুযায়ী নির্ধারিত, শাখা অনুযায়ী নয়: ৬ষ্ঠ শ্রেণির ক ও খ শাখার হার একই। কোনো ঘর খালি রাখলে ওই শ্রেণির জন্য সে খাত প্রযোজ্য হবে না।",
                        lang,
                    ),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 8.dp),
                )

                heads.filter { it.active }.forEach { h ->
                    Field(
                        AppI18n.trFeeHead(h.headName, lang) + " · " + frequencyText(h.frequency, lang),
                        amounts[h.feeHeadId].orEmpty(),
                        numeric = true,
                    ) { amounts = amounts + (h.feeHeadId to it) }
                }

                Button(
                    enabled = !busy && className.isNotEmpty(),
                    onClick = {
                        busy = true; problem = ""; note = ""
                        scope.launch {
                            try {
                                var saved = 0
                                for (h in heads) {
                                    val raw = amounts[h.feeHeadId].orEmpty().trim()
                                    val amount = raw.toDoubleOrNull() ?: continue
                                    if (amount < 0) continue
                                    fees.saveStructure(h.feeHeadId, className, year, amount)
                                    saved++
                                }
                                load()
                                note = AppI18n.bi(
                                    "$saved rate(s) saved for $className, $year.",
                                    "${AppI18n.trClassName(className, lang)}, ${AppI18n.fmtNum(year, lang)}-এর জন্য ${AppI18n.fmtNum(saved, lang)}টি হার সংরক্ষিত হয়েছে।",
                                    lang,
                                )
                            } catch (_: Exception) {
                                problem = AppI18n.bi(
                                    REFUSED,
                                    "সংরক্ষণ প্রত্যাখ্যাত হয়েছে। আপনার অ্যাকাউন্ট থেকে এটি পরিবর্তন করা যাবে না।",
                                    lang,
                                )
                                busy = false
                            }
                        }
                    },
                    modifier = Modifier.padding(top = 12.dp),
                ) { Text(AppI18n.bi("Save rates", "হার সংরক্ষণ করুন", lang)) }

                if (note.isNotEmpty()) {
                    Text(note, color = MaterialTheme.colorScheme.primary,
                         modifier = Modifier.padding(top = 8.dp))
                }
            }
        }
    }
}

// ===========================================================================
// one receipt

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ReceiptScreen(
    receiptNo: String,
    onBack: () -> Unit,
    access: Access? = null,
    onCollectAnother: (() -> Unit)? = null,
    fees: FeesRepository = remember { FeesRepository() },
    admin: AdminRepository = remember { AdminRepository() },
    people: PeopleRepository = remember { PeopleRepository() },
) {
    val scope = rememberCoroutineScope()
    val lang by AppI18n.lang.collectAsState()
    var p by remember { mutableStateOf<Payment?>(null) }
    var settings by remember { mutableStateOf<SchoolSettings?>(null) }
    var student by remember { mutableStateOf<StudentDetail?>(null) }
    var schoolName by remember { mutableStateOf("") }
    var problem by remember { mutableStateOf("") }

    var showPayBox by remember { mutableStateOf(false) }
    var payMethod by remember { mutableStateOf("Cash") }
    var payDate by remember { mutableStateOf(fees.todayDate()) }
    var payRemarks by remember { mutableStateOf("") }
    var busyAction by remember { mutableStateOf(false) }

    var confirmDelete by remember { mutableStateOf(false) }
    val printHtml = rememberHtmlPrinter()

    LaunchedEffect(receiptNo) {
        settings = runCatching { admin.getSettings() }.getOrNull()
        schoolName = settings?.instituteName.orEmpty()
        try {
            val got = fees.getPayment(receiptNo)
            if (got == null) {
                p = null
                problem = AppI18n.bi("No receipt $receiptNo.", "রসিদ ${AppI18n.fmtNum(receiptNo, lang)} পাওয়া যায়নি।", lang)
            } else {
                p = got
                payMethod = got.method.ifBlank { "Cash" }
                payRemarks = got.remarks.orEmpty()
                student = runCatching { people.getStudent(got.studentId) }.getOrNull()
            }
        } catch (_: Exception) {
            problem = AppI18n.bi("Could not read that receipt.", "রসিদটি পড়া যায়নি।", lang)
        }
    }

    val staff = access as? Access.Staff
    val canDeleteReceipt: (Boolean) -> Boolean = { isUnpaid ->
        staff == null || (staff.role == "ADMIN" || staff.role == "HEAD_TEACHER") || staff.role == "ACCOUNTS" ||
            (isUnpaid && staff.role == "CLASS_TEACHER")
    }

    AdminScaffold(
        AppI18n.bi("Fee Receipt & 3-Part Challan", "ফি রসিদ ও ৩-অংশের চালান", lang),
        AppI18n.fmtNum(receiptNo, lang),
        onBack,
    ) {
        if (receiptNo.startsWith("OFFLINE-")) {
            Text(
                AppI18n.bi(
                    "Saved offline — official receipt number will be assigned automatically when online.",
                    "অফলাইনে সংরক্ষিত — অনলাইন হলে স্বয়ংক্রিয়ভাবে অফিসিয়াল রসিদ নম্বর যুক্ত হবে।",
                    lang,
                ),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.primary,
                modifier = Modifier.padding(bottom = 8.dp),
            )
        }
        Problem(problem)
        p?.let { r ->
            val unpaid = r.isUnpaid()
            val billedTotal = r.billedTotal()
            val totalGross = round(r.lines.sumOf { it.grossAmount } * 100.0) / 100.0
            val totalDiscount = round(
                r.lines.sumOf { if (unpaid) it.pendingDiscount else it.discountAmount } * 100.0,
            ) / 100.0
            val displayTotal = if (unpaid) billedTotal else r.totalAmount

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
                        if (unpaid) AppI18n.bi("UNPAID CHALLAN", "অপরিশোধিত চালান", lang)
                        else AppI18n.bi("PAID MONEY RECEIPT", "পরিশোধিত অর্থের রসিদ", lang),
                        style = MaterialTheme.typography.labelLarge,
                        color = if (unpaid) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary,
                    )

                    FlowRow(
                        Modifier.fillMaxWidth().padding(top = 12.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        if (unpaid) {
                            Button(
                                onClick = { confirmDelete = false; showPayBox = !showPayBox; problem = "" },
                                enabled = !busyAction,
                            ) {
                                Text(AppI18n.bi("Collect / Mark Paid", "আদায় / পরিশোধিত চিহ্নিত করুন", lang))
                            }
                        }
                        PrintPdfButton(
                            label = AppI18n.bi("3-Part Challan PDF", "৩-অংশের চালান পিডিএফ", lang),
                            enabled = !busyAction,
                        ) {
                            printHtml(
                                AppI18n.bi("Challan - ${r.receiptNo}", "চালান - ${AppI18n.fmtNum(r.receiptNo, lang)}", lang),
                                challan3PartPrintHtml(settings, r, student),
                                true,
                            )
                        }
                        PrintPdfButton(
                            label = AppI18n.bi("Detailed Receipt PDF", "বিস্তারিত রসিদ পিডিএফ", lang),
                            enabled = !busyAction,
                        ) {
                            printHtml(
                                AppI18n.bi("Receipt - ${r.receiptNo}", "রসিদ - ${AppI18n.fmtNum(r.receiptNo, lang)}", lang),
                                receiptPrintHtml(settings, r),
                                false,
                            )
                        }
                        if (onCollectAnother != null) {
                            OutlinedButton(onClick = onCollectAnother, enabled = !busyAction) {
                                Text(AppI18n.bi("Collect Another", "আরেকটি আদায় করুন", lang))
                            }
                        }
                        if (canDeleteReceipt(unpaid)) {
                            OutlinedButton(
                                onClick = { showPayBox = false; confirmDelete = !confirmDelete; problem = "" },
                                enabled = !busyAction,
                                colors = ButtonDefaults.outlinedButtonColors(
                                    contentColor = MaterialTheme.colorScheme.error,
                                ),
                            ) {
                                Text(
                                    if (unpaid) AppI18n.bi("Delete Unpaid Receipt", "অপরিশোধিত রসিদ মুছুন", lang)
                                    else AppI18n.bi("Delete", "মুছুন", lang),
                                )
                            }
                        }
                    }

                    if (showPayBox && unpaid) {
                        Column(Modifier.fillMaxWidth().padding(top = 12.dp)) {
                            HorizontalDivider(Modifier.padding(bottom = 10.dp))
                            Text(
                                AppI18n.bi(
                                    "Collect Payment for ${r.receiptNo} (Net Payable: ৳${money(billedTotal)})",
                                    "${AppI18n.fmtNum(r.receiptNo, lang)}-এর পেমেন্ট আদায় (নিট প্রদেয়: ৳${AppI18n.fmtNum(money(billedTotal), lang)})",
                                    lang,
                                ),
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.Bold,
                                color = MaterialTheme.colorScheme.primary,
                            )
                            Picker(
                                AppI18n.bi("Payment Method", "পেমেন্ট মাধ্যম", lang),
                                listOf("Cash", "bKash", "Nagad", "Bank", "Card").map { it to AppI18n.tr(it, lang) },
                                payMethod,
                            ) { payMethod = it }
                            Field(AppI18n.bi("Payment Date (YYYY-MM-DD)", "পরিশোধের তারিখ (YYYY-MM-DD)", lang), payDate) { payDate = it }
                            Field(AppI18n.bi("Remarks / Transaction Ref (Optional)", "মন্তব্য / ট্রানজেকশন রেফারেন্স (ঐচ্ছিক)", lang), payRemarks) { payRemarks = it }
                            Row(
                                Modifier.fillMaxWidth().padding(top = 10.dp),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                OutlinedButton(
                                    onClick = { showPayBox = false },
                                    enabled = !busyAction,
                                ) { Text(AppI18n.bi("Cancel", "বাতিল", lang)) }
                                Button(
                                    onClick = {
                                        busyAction = true
                                        problem = ""
                                        scope.launch {
                                            try {
                                                val updated = fees.markReceiptPaid(
                                                    receiptNo = r.receiptNo,
                                                    method = payMethod,
                                                    paymentDate = payDate,
                                                    remarks = payRemarks,
                                                    paidBy = staff?.email.orEmpty(),
                                                )
                                                p = updated
                                                showPayBox = false
                                            } catch (_: Exception) {
                                                problem = AppI18n.bi(
                                                    "Could not mark receipt as paid. Check your permissions.",
                                                    "রসিদটি পরিশোধিত হিসেবে চিহ্নিত করা যায়নি। আপনার অনুমতি যাচাই করুন।",
                                                    lang,
                                                )
                                            } finally {
                                                busyAction = false
                                            }
                                        }
                                    },
                                    enabled = !busyAction,
                                    modifier = Modifier.weight(1f),
                                ) {
                                    Text(
                                        if (busyAction) AppI18n.bi("Saving…", "সংরক্ষণ হচ্ছে…", lang)
                                        else AppI18n.bi(
                                            "Confirm Paid (৳${money(billedTotal)})",
                                            "পরিশোধ নিশ্চিত করুন (৳${AppI18n.fmtNum(money(billedTotal), lang)})",
                                            lang,
                                        ),
                                    )
                                }
                            }
                        }
                    }

                    if (confirmDelete) {
                        Row(
                            Modifier.fillMaxWidth().padding(top = 12.dp),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Button(
                                onClick = {
                                    busyAction = true
                                    problem = ""
                                    scope.launch {
                                        try {
                                            fees.deletePayment(r.receiptNo)
                                            onBack()
                                        } catch (_: Exception) {
                                            problem = AppI18n.bi("Could not delete receipt.", "রসিদটি মোছা যায়নি।", lang)
                                            busyAction = false
                                            confirmDelete = false
                                        }
                                    }
                                },
                                enabled = !busyAction,
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = MaterialTheme.colorScheme.error,
                                ),
                            ) {
                                Text(
                                    if (busyAction) AppI18n.bi("Deleting…", "মুছে ফেলা হচ্ছে…", lang)
                                    else AppI18n.bi("Confirm Delete", "মোছা নিশ্চিত করুন", lang),
                                )
                            }
                            TextButton(
                                onClick = { confirmDelete = false },
                                enabled = !busyAction,
                            ) {
                                Text(AppI18n.bi("Cancel", "বাতিল", lang))
                            }
                        }
                    }

                    HorizontalDivider(Modifier.padding(vertical = 10.dp))
                    KeyValue(AppI18n.bi("Receipt no.", "রসিদ নং", lang), AppI18n.fmtNum(r.receiptNo, lang))
                    KeyValue(
                        AppI18n.bi("Status", "অবস্থা", lang),
                        if (unpaid) AppI18n.bi("UNPAID CHALLAN", "অপরিশোধিত চালান", lang)
                        else AppI18n.bi("PAID", "পরিশোধিত", lang),
                    )
                    KeyValue(AppI18n.bi("Date", "তারিখ", lang), AppI18n.fmtNum(r.paymentDate, lang))
                    KeyValue(
                        AppI18n.bi("Student", "শিক্ষার্থী", lang),
                        AppI18n.studentDisplayName(r.studentName, student?.fullNameBn, lang),
                    )
                    KeyValue(
                        AppI18n.bi("Class", "শ্রেণি", lang),
                        trClassLabelFees(r.classLabel, lang) + " · " + AppI18n.bi("Roll ", "রোল ", lang) + AppI18n.fmtNum(r.rollNo, lang),
                    )
                    student?.regNo?.takeIf { it.isNotBlank() }?.let {
                        KeyValue(AppI18n.bi("Reg no.", "রেজি নং", lang), AppI18n.fmtNum(it, lang))
                    }
                    student?.let {
                        KeyValue(
                            AppI18n.bi("Category", "ধরন", lang),
                            AppI18n.tr(normalPrivilege(it.privilege), lang),
                        )
                    }
                    HorizontalDivider(Modifier.padding(vertical = 10.dp))

                    r.lines.forEach { l ->
                        val disc = if (unpaid) l.pendingDiscount else l.discountAmount
                        val amt = if (unpaid) (l.billedAmount ?: l.amountPaid) else l.amountPaid
                        Row(
                            Modifier.fillMaxWidth().padding(vertical = 6.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Column(Modifier.weight(1f)) {
                                Text(AppI18n.trFeeHead(l.headName, lang), style = MaterialTheme.typography.bodyMedium)
                                Text(
                                    trPeriodFees(l.periodLabel, lang) +
                                        if (disc > 0) {
                                            AppI18n.bi("  ·  less ৳", "  ·  ছাড় ৳", lang) + AppI18n.fmtNum(money(disc), lang)
                                        } else {
                                            ""
                                        },
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                            Text("৳" + AppI18n.fmtNum(money(amt), lang), style = MaterialTheme.typography.bodyMedium)
                        }
                        HorizontalDivider()
                    }

                    KeyValue(AppI18n.bi("Total Gross", "মোট বিল", lang), "৳" + AppI18n.fmtNum(money(totalGross), lang))
                    if (totalDiscount > 0) {
                        KeyValue(AppI18n.bi("Discount Allowed", "প্রদত্ত ছাড়", lang), "-৳" + AppI18n.fmtNum(money(totalDiscount), lang))
                    }
                    Row(
                        Modifier.fillMaxWidth().padding(top = 8.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(
                            if (unpaid) AppI18n.bi("Net Payable / Due", "নিট প্রদেয় / বকেয়া", lang)
                            else AppI18n.bi("Total Paid", "মোট পরিশোধিত", lang),
                            fontWeight = FontWeight.Bold,
                        )
                        Text(
                            "৳" + AppI18n.fmtNum(money(displayTotal), lang),
                            fontWeight = FontWeight.Bold,
                            color = if (unpaid) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary,
                        )
                    }
                    Text(
                        (if (unpaid) AppI18n.bi("In Words (Payable): ", "কথায় (প্রদেয়): ", lang)
                        else AppI18n.bi("In Words: ", "কথায়: ", lang)) + takaInWords(displayTotal),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 4.dp),
                    )

                    KeyValue(AppI18n.bi("Method", "মাধ্যম", lang), AppI18n.tr(r.method, lang))
                    if (!r.remarks.isNullOrBlank()) KeyValue(AppI18n.bi("Remarks", "মন্তব্য", lang), r.remarks!!)
                    KeyValue(AppI18n.bi("Received by", "আদায়কারী", lang), r.createdBy)

                    Text(
                        if (unpaid) {
                            AppI18n.bi(
                                "This challan is currently UNPAID and does not reduce dues until marked Paid.",
                                "এই চালানটি বর্তমানে অপরিশোধিত; পরিশোধিত হিসেবে চিহ্নিত না হওয়া পর্যন্ত বকেয়া কমবে না।",
                                lang,
                            )
                        } else {
                            AppI18n.bi(
                                "Paid receipts remain locked against edits to preserve audit integrity.",
                                "হিসাবের স্বচ্ছতা বজায় রাখতে পরিশোধিত রসিদ পরিবর্তনের সুযোগ বন্ধ রাখা হয়েছে।",
                                lang,
                            )
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 12.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun KeyValue(k: String, v: String) {
    Row(
        Modifier.fillMaxWidth().padding(vertical = 4.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(k, style = MaterialTheme.typography.bodyMedium,
             color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(v, style = MaterialTheme.typography.bodyMedium)
    }
}

// ===========================================================================
// what came in

@Composable
fun ReceiptsScreen(
    onOpen: (String) -> Unit,
    onBack: () -> Unit,
    access: Access? = null,
    archiveSession: String? = null,
    headerContent: (@Composable () -> Unit)? = null,
    fees: FeesRepository = remember { FeesRepository() },
    attendance: AttendanceRepository = remember { AttendanceRepository() },
) {
    val scope = rememberCoroutineScope()
    val lang by AppI18n.lang.collectAsState()
    var from by remember(archiveSession) { mutableStateOf(archiveSession?.let { "$it-01-01" } ?: fees.todayDate()) }
    var to by remember(archiveSession) { mutableStateOf(archiveSession?.let { "$it-12-31" } ?: fees.todayDate()) }
    var rows by remember { mutableStateOf<List<Payment>>(emptyList()) }
    var busy by remember { mutableStateOf(true) }
    var problem by remember { mutableStateOf("") }
    var confirmReceiptNo by remember { mutableStateOf<String?>(null) }
    var deletingNo by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(from, to, access, archiveSession) {
        busy = true
        try {
            val loaded = fees.paymentsBetween(from, to)
            val all = if (archiveSession != null) {
                loaded.filter { p ->
                    if (p.lines.isNotEmpty()) p.lines.any { it.sessionYear == archiveSession }
                    else p.paymentDate.startsWith(archiveSession)
                }
            } else {
                loaded
            }
            rows = if (access?.isClassTeacherRole == true) {
                val allowedLabels = access.feeClassesFor(attendance.listClasses()) { it.classTeacher }
                    .map { it.displayName }
                    .toSet()
                val staffEmail = (access as? Access.Staff)?.email?.trim()?.lowercase().orEmpty()
                all.filter { p ->
                    p.classLabel in allowedLabels ||
                        (staffEmail.isNotEmpty() && p.createdBy.trim().lowercase() == staffEmail)
                }
            } else {
                all
            }
            problem = ""
        } catch (_: Exception) {
            problem = AppI18n.bi("Could not read the receipts.", "রসিদগুলো পড়া যায়নি।", lang)
        }
        busy = false
    }

    val (total, byHead, byMethod) = breakdown(rows)

    AdminScaffold(
        AppI18n.bi("Receipts", "রসিদসমূহ", lang),
        listOfNotNull(
            archiveSession?.let { AppI18n.bi("Session $it", "শিক্ষাবর্ষ ${AppI18n.fmtNum(it, lang)}", lang) },
            if (from == to) {
                AppI18n.bi("Collection on $from", "${AppI18n.fmtNum(from, lang)} তারিখের আদায়", lang)
            } else {
                AppI18n.bi(
                    "Collection from $from to $to",
                    "${AppI18n.fmtNum(from, lang)} থেকে ${AppI18n.fmtNum(to, lang)} পর্যন্ত আদায়",
                    lang,
                )
            },
        ).joinToString(" · "),
        onBack,
    ) {
        headerContent?.invoke()
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Field(AppI18n.bi("From (YYYY-MM-DD)", "শুরু (YYYY-MM-DD)", lang), from) { from = it }
                Field(AppI18n.bi("To (YYYY-MM-DD)", "শেষ (YYYY-MM-DD)", lang), to) { to = it }
                Problem(problem)
            }
        }

        Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
            Column(Modifier.padding(16.dp)) {
                Text(
                    if (busy) AppI18n.bi("Working…", "কাজ চলছে…", lang)
                    else AppI18n.bi("${rows.size} receipt(s)", "${AppI18n.fmtNum(rows.size, lang)}টি রসিদ", lang),
                    style = MaterialTheme.typography.titleMedium,
                )
                Text(
                    AppI18n.fmtNum(money(total), lang),
                    style = MaterialTheme.typography.headlineMedium,
                    fontWeight = FontWeight.Bold,
                )
                byMethod.forEach { (m, amount) ->
                    Row(
                        Modifier.fillMaxWidth().padding(top = 6.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(AppI18n.tr(m, lang), style = MaterialTheme.typography.bodyMedium)
                        Text(AppI18n.fmtNum(money(amount), lang), style = MaterialTheme.typography.bodyMedium)
                    }
                }
                if (byHead.isNotEmpty()) {
                    HorizontalDivider(Modifier.padding(vertical = 10.dp))
                    Text(AppI18n.bi("By fee head", "ফি খাত অনুযায়ী", lang), style = MaterialTheme.typography.labelMedium)
                    byHead.forEach { (name, amount) ->
                        Row(
                            Modifier.fillMaxWidth().padding(top = 6.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(AppI18n.trFeeHead(name, lang), style = MaterialTheme.typography.bodyMedium)
                            Text(AppI18n.fmtNum(money(amount), lang), style = MaterialTheme.typography.bodyMedium)
                        }
                    }
                }
            }
        }

        Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
            Column(Modifier.padding(16.dp)) {
                if (!busy && rows.isEmpty()) {
                    Text(AppI18n.bi("Nothing was collected in this period.", "এই সময়কালে কোনো ফি আদায় হয়নি।", lang))
                }
                rows.forEach { p ->
                    val unpaid = p.isUnpaid()
                    val confirming = confirmReceiptNo == p.receiptNo
                    val deleting = deletingNo == p.receiptNo
                    Row(
                        Modifier.fillMaxWidth().clickable { onOpen(p.receiptNo) }
                            .padding(vertical = 10.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(
                                if (unpaid) {
                                    AppI18n.bi(
                                        "${p.receiptNo} · UNPAID",
                                        "${AppI18n.fmtNum(p.receiptNo, lang)} · অপরিশোধিত",
                                        lang,
                                    )
                                } else {
                                    AppI18n.fmtNum(p.receiptNo, lang)
                                },
                                style = MaterialTheme.typography.bodyLarge,
                                color = if (unpaid) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface,
                            )
                            Text(
                                AppI18n.studentDisplayName(p.studentName, null, lang) +
                                    "  ·  " + trClassLabelFees(p.classLabel, lang) +
                                    "  ·  " + AppI18n.tr(p.method, lang),
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                if (unpaid) {
                                    AppI18n.bi(
                                        "${money(p.billedTotal())} due",
                                        "${AppI18n.fmtNum(money(p.billedTotal()), lang)} বকেয়া",
                                        lang,
                                    )
                                } else {
                                    AppI18n.fmtNum(money(p.totalAmount), lang)
                                },
                                fontWeight = FontWeight.Bold,
                                color = if (unpaid) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface,
                            )
                            if (unpaid && !confirming) {
                                TextButton(
                                    onClick = { onOpen(p.receiptNo) },
                                    enabled = deletingNo == null,
                                ) {
                                    Text(AppI18n.bi("Collect", "আদায়", lang))
                                }
                                TextButton(
                                    onClick = { confirmReceiptNo = p.receiptNo; problem = "" },
                                    enabled = deletingNo == null,
                                ) {
                                    Text(AppI18n.bi("Delete", "মুছুন", lang), color = MaterialTheme.colorScheme.error)
                                }
                            } else if (unpaid) {
                                TextButton(
                                    onClick = {
                                        deletingNo = p.receiptNo
                                        problem = ""
                                        scope.launch {
                                            try {
                                                fees.deletePayment(p.receiptNo)
                                                rows = rows.filterNot { it.receiptNo == p.receiptNo }
                                                confirmReceiptNo = null
                                            } catch (_: Exception) {
                                                problem = AppI18n.bi(
                                                    "Could not delete unpaid receipt ${p.receiptNo}.",
                                                    "অপরিশোধিত রসিদ ${AppI18n.fmtNum(p.receiptNo, lang)} মোছা যায়নি।",
                                                    lang,
                                                )
                                            } finally {
                                                deletingNo = null
                                            }
                                        }
                                    },
                                    enabled = !deleting,
                                ) {
                                    Text(
                                        if (deleting) AppI18n.bi("Deleting…", "মুছে ফেলা হচ্ছে…", lang)
                                        else AppI18n.bi("Confirm", "নিশ্চিত করুন", lang),
                                        color = MaterialTheme.colorScheme.error,
                                    )
                                }
                                TextButton(
                                    onClick = { confirmReceiptNo = null },
                                    enabled = !deleting,
                                ) {
                                    Text(AppI18n.bi("Cancel", "বাতিল", lang))
                                }
                            }
                        }
                    }
                    HorizontalDivider()
                }
            }
        }
    }
}

// ===========================================================================
// what is still owed

@Composable
fun DuesScreen(
    onBack: () -> Unit,
    access: Access? = null,
    archiveSession: String? = null,
    headerContent: (@Composable () -> Unit)? = null,
    fees: FeesRepository = remember { FeesRepository() },
    people: PeopleRepository = remember { PeopleRepository() },
    attendance: AttendanceRepository = remember { AttendanceRepository() },
    admin: AdminRepository = remember { AdminRepository() },
    exams: ExamsRepository = remember { ExamsRepository() },
    reports: AttendanceReportsRepository = remember { AttendanceReportsRepository() },
) {
    val lang by AppI18n.lang.collectAsState()
    var classes by remember { mutableStateOf<List<SchoolClass>>(emptyList()) }
    var classId by remember { mutableStateOf("") }
    var year by remember(archiveSession) { mutableStateOf(archiveSession ?: fees.currentYear()) }
    var archiveCohort by remember { mutableStateOf<List<StudentDetail>?>(null) }
    var ready by remember { mutableStateOf(false) }
    var rows by remember { mutableStateOf<List<Dues>>(emptyList()) }
    var onlyOwing by remember { mutableStateOf(true) }
    var busy by remember { mutableStateOf(false) }
    var problem by remember { mutableStateOf("") }

    LaunchedEffect(access, archiveSession) {
        ready = false
        val activeYear = archiveSession ?: runCatching {
            normalizeSessionYear(admin.getSettings()?.sessionLabel, fees.currentYear())
        }.getOrDefault(fees.currentYear())
        year = activeYear
        val all = try { attendance.listClasses() } catch (_: Exception) { emptyList() }
        classes = if (access != null) access.feeClassesFor(all) { it.classTeacher } else all
        if (classId.isEmpty() || classes.none { it.classId == classId }) {
            classId = classes.firstOrNull()?.classId.orEmpty()
        }
        archiveCohort = if (archiveSession != null) {
            runCatching {
                loadArchiveCohort(
                    sessionYear = archiveSession,
                    includePayments = true,
                    peopleRepo = people,
                    examsRepo = exams,
                    attReportsRepo = reports,
                    feesRepo = fees,
                    admin = admin,
                )
            }.getOrNull()
        } else {
            null
        }
        if (access?.isClassTeacherRole == true && classes.isEmpty()) {
            problem = AppI18n.bi(
                "No class has been assigned to you yet. Ask the head to assign you in Classes.",
                "আপনার জন্য এখনো কোনো শ্রেণি নির্ধারিত হয়নি। প্রধান শিক্ষককে শ্রেণি নির্ধারণ করতে বলুন।",
                lang,
            )
        }
        ready = true
    }

    LaunchedEffect(ready, classId, year, archiveSession, archiveCohort) {
        if (!ready || classId.isEmpty()) return@LaunchedEffect
        if (archiveSession != null && archiveCohort == null) return@LaunchedEffect
        busy = true
        try {
            val students = if (archiveSession != null && archiveCohort != null) {
                archiveCohort!!.filter { it.classId == classId }
            } else {
                people.findStudents(classId, "")
            }
            rows = fees.duesFor(students, year)
            problem = ""
        } catch (_: Exception) {
            problem = AppI18n.bi("Could not work out the dues.", "বকেয়া হিসাব করা যায়নি।", lang)
        }
        busy = false
    }

    val shown = (if (onlyOwing) rows.filter { it.due > 0 } else rows)
        .sortedWith(compareByDescending<Dues> { it.due }.thenBy { it.student.rollNo })
    val owed = rows.sumOf { it.due }
    val collected = rows.sumOf { it.paid }

    AdminScaffold(
        AppI18n.bi("Dues", "বকেয়া", lang),
        listOfNotNull(
            archiveSession?.let { AppI18n.bi("Session $it", "শিক্ষাবর্ষ ${AppI18n.fmtNum(it, lang)}", lang) },
            AppI18n.bi("What is still owed for the session", "এই শিক্ষাবর্ষের বকেয়া হিসাব", lang),
        ).joinToString(" · "),
        onBack,
    ) {
        headerContent?.invoke()
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Picker(
                    AppI18n.bi("Section", "শাখা", lang),
                    classes.map { it.classId to trClassLabelFees(it.displayName, lang) },
                    classId,
                ) { classId = it }
                if (archiveSession == null) {
                    Field(AppI18n.bi("Session", "শিক্ষাবর্ষ", lang), year) { year = it }
                } else {
                    Text(
                        AppI18n.bi("Session $archiveSession", "শিক্ষাবর্ষ ${AppI18n.fmtNum(archiveSession, lang)}", lang),
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 8.dp),
                    )
                }
                Row(
                    Modifier.fillMaxWidth().padding(top = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Checkbox(checked = onlyOwing, onCheckedChange = { onlyOwing = it })
                    Text(AppI18n.bi("Only those who owe", "শুধু যাদের বকেয়া আছে", lang))
                }
                Problem(problem)
            }
        }

        Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
            Column(Modifier.padding(16.dp)) {
                Row(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column {
                        Text(AppI18n.fmtNum(money(owed), lang), style = MaterialTheme.typography.headlineSmall)
                        Text(
                            AppI18n.bi("outstanding", "বকেয়া", lang),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    Column(horizontalAlignment = Alignment.End) {
                        Text(AppI18n.fmtNum(money(collected), lang), style = MaterialTheme.typography.headlineSmall)
                        Text(
                            AppI18n.bi("collected", "আদায়", lang),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }
        }

        Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
            Column(Modifier.padding(16.dp)) {
                if (busy) Text(AppI18n.bi("Working…", "কাজ চলছে…", lang))
                if (!busy && shown.isEmpty()) {
                    Text(
                        if (onlyOwing) {
                            AppI18n.bi("Nobody in this section owes anything.", "এই শাখায় কারো কোনো বকেয়া নেই।", lang)
                        } else {
                            AppI18n.bi("No students here.", "এখানে কোনো শিক্ষার্থী নেই।", lang)
                        },
                    )
                }
                shown.forEach { r ->
                    Row(
                        Modifier.fillMaxWidth().padding(vertical = 8.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(
                                AppI18n.fmtNum(r.student.rollNo, lang) + "  " +
                                    AppI18n.studentDisplayName(r.student.fullName, r.student.fullNameBn, lang),
                                style = MaterialTheme.typography.bodyLarge,
                            )
                            Text(
                                AppI18n.bi(
                                    "paid ${money(r.paid)} of ${money(r.expected)}",
                                    "${AppI18n.fmtNum(money(r.expected), lang)}-এর মধ্যে ${AppI18n.fmtNum(money(r.paid), lang)} পরিশোধিত",
                                    lang,
                                ) + if (r.discount > 0) {
                                    AppI18n.bi(
                                        "  ·  ${money(r.discount)} allowed",
                                        "  ·  ${AppI18n.fmtNum(money(r.discount), lang)} ছাড়",
                                        lang,
                                    )
                                } else {
                                    ""
                                },
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        Text(
                            if (r.due > 0) AppI18n.fmtNum(money(r.due), lang) else AppI18n.bi("clear", "পরিশোধিত", lang),
                            fontWeight = FontWeight.Bold,
                            color = if (r.due > 0) MaterialTheme.colorScheme.error
                            else MaterialTheme.colorScheme.primary,
                        )
                    }
                    HorizontalDivider()
                }

                Text(
                    AppI18n.bi(
                        "Monthly fees are counted up to this month only, so nobody is shown owing " +
                            "for months that have not happened. Exam fees follow the exams set up " +
                            "for this session.",
                        "মাসিক ফি শুধু চলতি মাস পর্যন্ত গণনা করা হয়েছে, তাই ভবিষ্যতের মাসের বকেয়া দেখানো হয়নি। পরীক্ষার ফি এই শিক্ষাবর্ষে নির্ধারিত পরীক্ষা অনুযায়ী হিসাব করা হয়েছে।",
                        lang,
                    ),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 10.dp),
                )
            }
        }
    }
}

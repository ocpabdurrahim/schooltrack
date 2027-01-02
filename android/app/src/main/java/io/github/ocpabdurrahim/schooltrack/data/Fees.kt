package io.github.ocpabdurrahim.schooltrack.data

import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.Query
import com.google.firebase.firestore.SetOptions
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/**
 * Fees: what is charged, what was collected, what is still owed. The Kotlin
 * twin of the web app's data/fees.ts — the two must agree, because a parent
 * will be told the same figure by either.
 *
 * Three things the rules enforce and this file must respect:
 *
 *   1. A RECEIPT NUMBER COMES FROM A COUNTER, IN A TRANSACTION. Never from a
 *      document count: two phones collecting at the same moment would read the
 *      same count and issue the same receipt number.
 *   2. A RECEIPT IS NEVER EDITED OR DELETED. A mistake is corrected by another
 *      entry, the way a paper ledger does it.
 *   3. EVERY LINE IS A SNAPSHOT of the rate when it was collected.
 */

enum class Frequency { MONTHLY, ONE_TIME, EXAM, PER_ABSENCE }

data class FeeHead(
    val feeHeadId: String,
    val headCode: String,
    val headName: String,
    val frequency: Frequency,
    val active: Boolean,
    val sortOrder: Long,
    val terms: Long? = null,
)

data class StructureRow(
    val id: String,
    val feeHeadId: String,
    val className: String,
    val sessionYear: String,
    val amount: Double,
)

data class PaymentLine(
    val feeHeadId: String,
    val headName: String,
    val sessionYear: String,
    val periodLabel: String,
    val grossAmount: Double,
    val discountAmount: Double,
    val amountPaid: Double,
    val billedAmount: Double? = null,
    val pendingDiscount: Double = 0.0,
)

data class Payment(
    val receiptNo: String,
    val studentId: String,
    val studentName: String,
    val classLabel: String,
    val rollNo: Long,
    val paymentDate: String,
    val totalAmount: Double,
    val method: String,
    val remarks: String?,
    val lines: List<PaymentLine>,
    val createdBy: String,
    val status: String = "PAID",
) {
    fun isUnpaid(): Boolean = status.equals("UNPAID", ignoreCase = true)

    fun billedTotal(): Double {
        if (!isUnpaid()) return totalAmount
        val raw = lines.sumOf { it.billedAmount ?: it.amountPaid }
        return kotlin.math.round(raw * 100.0) / 100.0
    }
}

data class Collectable(
    val head: FeeHead,
    val periodLabel: String,
    /**
     * What THIS student is charged for this period: the card rate, less
     * whatever their privilege waives. The receipt line snapshots this.
     */
    val grossAmount: Double,
    /**
     * Taken off the card rate by the student's privilege, for the screen to
     * show. It is NOT a discount: it never reaches a receipt as one, because
     * a waiver counted twice is a waiver that leaves nothing owing.
     */
    val waived: Double,
    val paid: Double,        // money already taken
    val discount: Double,    // discount already allowed
    val unitRate: Double? = null,
    /** Session the charge belongs to; lets one collection span two years. */
    val sessionYear: String = "",
) {
    /**
     * A DISCOUNT SETTLES ITS SHARE: 500 billed, 100 allowed and 400 taken
     * leaves nothing owing. Counting the discount as unpaid left every
     * discounted month showing a residue for ever.
     */
    val outstanding: Double get() = (grossAmount - paid - discount).coerceAtLeast(0.0)
    val settled: Boolean get() = outstanding <= 0.0
}

// ---------------------------------------------------------------------------
// one student's fees, head by head -- what a parent is shown

data class FeeLine(
    val feeHeadId: String,
    val headName: String,
    val frequency: Frequency?,   // null = the head is gone from the rate card
    /** Per period for THIS student: the class rate less any privilege waiver.
     *  null = no rate is set for the class. */
    val rate: Double?,
    val periods: Int,
    val charged: Double,
    /** Taken off the class rate across those periods by the privilege. */
    val waived: Double,
    val paid: Double,
    val discount: Double,
    val balance: Double,
)

data class FeeStatement(
    val sessionYear: String,
    val lines: List<FeeLine>,
) {
    val charged: Double get() = lines.sumOf { it.charged }

    /** What the privilege took off the bill this session, over every line. */
    val waived: Double get() = lines.sumOf { it.waived }
    val paid: Double get() = lines.sumOf { it.paid }
    val discount: Double get() = lines.sumOf { it.discount }
    val outstanding: Double get() = lines.sumOf { it.balance }
}

/**
 * What this student owes and has paid, head by head — the twin of
 * feeStatement() in web/src/data/fees.ts, with the same test cases.
 *
 * Three rules carried from the dues screen, because a parent and the office
 * must never be shown different arithmetic:
 *
 *   1. A MONTHLY fee is counted up to the month the school has reached, never
 *      to the end of the year. Nobody owes December in August.
 *   2. A ONE-TIME fee is counted once.
 *   3. AN EXAM FEE IS NEVER PREDICTED. Its rate is shown, because a parent is
 *      entitled to know it, but nothing is charged until the exam happens.
 *
 * A head that has payments but no rate for this class still gets a line, so
 * every taka a parent has handed over is accounted for somewhere; its balance
 * is 0, because money paid against nothing owed is not a debt.
 *
 * Outstanding is the sum of the line balances, not charged minus paid: paying
 * two months of tuition in advance does not settle an unpaid admission fee.
 */
fun feeStatement(
    heads: List<FeeHead>,
    structure: List<StructureRow>,
    receipts: List<Payment>,
    className: String,
    sessionYear: String,
    monthsCounted: Int,
    /** The student's standing arrangement. Required, not defaulted: a caller
     *  that forgets it would bill a free place the full rate. */
    privilege: String?,
    examCount: Int = 0,
): FeeStatement {
    data class Money(var headName: String, var paid: Double, var discount: Double)

    val paidByHead = linkedMapOf<String, Money>()
    for (p in receipts) {
        if (p.status == "UNPAID") continue
        for (l in p.lines) {
            if (l.sessionYear != sessionYear) continue
            val at = paidByHead.getOrPut(l.feeHeadId) { Money(l.headName, 0.0, 0.0) }
            at.paid += l.amountPaid
            at.discount += l.discountAmount
        }
    }

    val lines = mutableListOf<FeeLine>()

    for (head in heads.filter { it.active }) {
        val row = structure.firstOrNull {
            it.feeHeadId == head.feeHeadId &&
                it.className == className &&
                it.sessionYear == sessionYear
        }
        val money = paidByHead.remove(head.feeHeadId)
        if (row?.amount == null && money == null) continue

        val cardRate = row?.amount
        val rate = if (cardRate == null) null else netRate(head.feeHeadId, cardRate, privilege)
        val periods = when {
            rate == null -> 0
            head.frequency == Frequency.MONTHLY -> monthsCounted
            head.frequency == Frequency.ONE_TIME -> 1
            else -> examCount
        }
        val charged = (rate ?: 0.0) * periods
        val waived = if (cardRate == null) 0.0 else (cardRate - (rate ?: 0.0)) * periods
        val paid = money?.paid ?: 0.0
        val discount = money?.discount ?: 0.0

        lines += FeeLine(
            feeHeadId = head.feeHeadId,
            headName = head.headName,
            frequency = head.frequency,
            rate = rate,
            periods = periods,
            charged = charged,
            waived = waived,
            paid = paid,
            discount = discount,
            balance = (charged - paid - discount).coerceAtLeast(0.0),
        )
    }

    // whatever was paid against a head that is no longer on the card
    for ((feeHeadId, money) in paidByHead) {
        lines += FeeLine(
            feeHeadId = feeHeadId,
            headName = money.headName.ifBlank { feeHeadId },
            frequency = null,
            rate = null,
            periods = 0,
            charged = 0.0,
            waived = 0.0,
            paid = money.paid,
            discount = money.discount,
            balance = 0.0,
        )
    }

    return FeeStatement(sessionYear, lines)
}

data class Dues(
    val student: StudentDetail,
    val expected: Double,
    val paid: Double,
    val discount: Double,
    val due: Double,
)

val MONTHS = listOf(
    "JAN", "FEB", "MAR", "APR", "MAY", "JUN",
    "JUL", "AUG", "SEP", "OCT", "NOV", "DEC",
)

fun monthPeriod(monthIndex: Int, year: String) = MONTHS[monthIndex] + "-" + year
fun sessionPeriod(year: String) = "SESSION-$year"
fun absencePeriod(date: String) = "ABS-$date"
fun absenceImportPeriod(year: String) = "ABSENCE-$year"

/** First 0-based month index billed in [sessionYear] for [admissionDate] (inclusive). */
fun monthlyStartIndex(sessionYear: String, admissionDate: String?): Int {
    val clean = admissionDate.orEmpty().trim()
    if (!Regex("^\\d{4}-\\d{2}-\\d{2}$").matches(clean)) return 0
    val admYear = clean.take(4)
    if (admYear < sessionYear) return 0
    if (admYear > sessionYear) return 12
    val mIdx = (clean.substring(5, 7).toIntOrNull() ?: 1) - 1
    return mIdx.coerceIn(0, 11)
}

fun isTuitionHead(head: FeeHead): Boolean =
    head.feeHeadId == TUITION_HEAD || head.headCode.trim().uppercase() == TUITION_HEAD

fun isHeadChargedToStudent(head: FeeHead, student: StudentDetail): Boolean {
    val isAdm = head.feeHeadId == "ADMISSION" || head.headCode.trim().uppercase() == "ADMISSION"
    return !(isAdm && student.newAdmission == false)
}

fun resolveExamTerms(head: FeeHead, defaultTerms: Int = 2): Int {
    if (head.frequency != Frequency.EXAM) return 0
    val t = head.terms?.toInt() ?: return defaultTerms
    return if (t >= 0) t else defaultTerms
}

/**
 * True unless the student's explicit session year or admission year is strictly
 * after [sessionYear] (e.g. a 2027-session student queried against 2026 dues).
 */
fun isStudentEnrolledInSession(student: StudentDetail, sessionYear: String): Boolean {
    val targetNum = sessionYear.trim().toIntOrNull() ?: return true
    if (targetNum <= 0) return true
    val exp = student.session?.trim().orEmpty()
    if (Regex("^\\d{4}$").matches(exp) && exp.toInt() > targetNum) return false
    val admY = student.admissionDate?.trim()?.take(4).orEmpty()
    if (Regex("^\\d{4}$").matches(admY) && admY.toInt() > targetNum) return false
    return true
}

/** Money for display: no decimals when it is a whole number, which it nearly
 *  always is here — "600" reads better than "600.00" on a receipt. */
fun money(n: Double): String =
    if (n == n.toLong().toDouble()) String.format(Locale.UK, "%,d", n.toLong())
    else String.format(Locale.UK, "%,.2f", n)

class FeesRepository(
    private val db: FirebaseFirestore = Schools.db,
) {
    private fun school() = db.collection("schools").document(Schools.id)
    private fun stamp(d: Map<String, Any?>) =
        d.filterValues { it != null } + ("updatedAt" to FieldValue.serverTimestamp())

    private fun today(): String =
        SimpleDateFormat("yyyy-MM-dd", Locale.UK).apply {
            timeZone = TimeZone.getTimeZone("Asia/Dhaka")
        }.format(Date())

    fun currentYear(): String = today().substring(0, 4)
    fun currentMonthIndex(): Int = today().substring(5, 7).toInt() - 1
    fun todayDate(): String = today()

    // -----------------------------------------------------------------------
    // what is charged

    suspend fun listFeeHeads(): List<FeeHead> =
        school().collection("feeHeads").orderBy("sortOrder").get().await().documents.map {
            FeeHead(
                feeHeadId = it.id,
                headCode = it.getString("headCode").orEmpty(),
                headName = it.getString("headName").orEmpty(),
                frequency = runCatching {
                    Frequency.valueOf(it.getString("frequency").orEmpty())
                }.getOrDefault(Frequency.MONTHLY),
                active = it.getBoolean("active") ?: true,
                sortOrder = it.getLong("sortOrder") ?: 0,
                terms = it.getLong("terms"),
            )
        }

    suspend fun saveFeeHead(h: FeeHead) {
        val id = h.feeHeadId.ifBlank { feeHeadIdFor(h.headCode) }
        school().collection("feeHeads").document(id).set(
            stamp(
                mapOf(
                    "headCode" to h.headCode.trim().uppercase(),
                    "headName" to h.headName.trim(),
                    "frequency" to h.frequency.name,
                    "active" to h.active,
                    "sortOrder" to h.sortOrder,
                ),
            ),
            SetOptions.merge(),
        ).awaitWrite()
    }

    suspend fun listStructure(): List<StructureRow> =
        school().collection("feeStructure").get().await().documents.map {
            StructureRow(
                id = it.id,
                feeHeadId = it.getString("feeHeadId").orEmpty(),
                className = it.getString("className").orEmpty(),
                sessionYear = it.getString("sessionYear").orEmpty(),
                amount = it.getDouble("amount") ?: 0.0,
            )
        }

    suspend fun saveStructure(feeHeadId: String, className: String, year: String, amount: Double) {
        school().collection("feeStructure").document(structureId(feeHeadId, className, year)).set(
            stamp(
                mapOf(
                    "feeHeadId" to feeHeadId,
                    "className" to className,
                    "sessionYear" to year,
                    "amount" to amount,
                ),
            ),
            SetOptions.merge(),
        ).awaitWrite()
    }

    // -----------------------------------------------------------------------
    // collecting

    /**
     * What has already been settled for one student, per head+period — money
     * taken and discount allowed kept apart, because only one is income.
     */
    suspend fun settledByPeriod(studentId: String): Map<String, Pair<Double, Double>> {
        val docs = school().collection("payments")
            .whereEqualTo("studentId", studentId)
            .get().await().documents

        val sums = mutableMapOf<String, Pair<Double, Double>>()
        for (d in docs) {
            if (d.getString("status") == "UNPAID" && OfflineSync.pendingMarkPaidFor(d.id) == null) continue
            for (line in readLines(d.get("lines"))) {
                val key = line.feeHeadId + "|" + line.periodLabel
                val cur = sums[key] ?: (0.0 to 0.0)
                val paidAmt = line.billedAmount ?: line.amountPaid
                val discAmt = if (line.billedAmount != null || line.pendingDiscount > 0.0) {
                    line.pendingDiscount
                } else {
                    line.discountAmount
                }
                sums[key] = if (d.getString("status") == "UNPAID") {
                    (cur.first + paidAmt) to (cur.second + discAmt)
                } else {
                    (cur.first + line.amountPaid) to (cur.second + line.discountAmount)
                }
            }
        }
        for (offline in OfflineSync.offlinePaymentsForStudent(studentId)) {
            if (offline.isUnpaid()) continue
            for (line in offline.lines) {
                val key = line.feeHeadId + "|" + line.periodLabel
                val cur = sums[key] ?: (0.0 to 0.0)
                sums[key] = (cur.first + line.amountPaid) to (cur.second + line.discountAmount)
            }
        }
        return sums
    }

    private fun sessionExams(exams: List<Exam>, sessionYear: String): List<Exam> =
        exams
            .filter { it.examYear == sessionYear }
            .sortedWith(compareBy<Exam> { it.sortOrder }.thenBy { it.examId })

    private fun billableMonthIndices(sessionYear: String, admissionDate: String? = null): IntRange {
        val last = if (sessionYear == currentYear()) currentMonthIndex() else 11
        val start = monthlyStartIndex(sessionYear, admissionDate)
        return if (last < start) IntRange.EMPTY else start..last
    }

    private fun examPeriodLabels(head: FeeHead, exams: List<Exam>, sessionYear: String): List<String> {
        val inSession = sessionExams(exams, sessionYear)
        val labelOf: (Exam) -> String = { ex ->
            ex.periodLabel.ifBlank { periodLabelFor(ex.examName, ex.examYear) }
        }
        val target = resolveExamTerms(head)
        if (target == 0) return inSession.map(labelOf)
        if (target == 2) {
            val isTest = Regex("test|mock|model", RegexOption.IGNORE_CASE)
            val halfRx = Regex("half|mid|1st|first", RegexOption.IGNORE_CASE)
            val annualRx = Regex("annual|final", RegexOption.IGNORE_CASE)
            val halfEx = inSession.firstOrNull { halfRx.containsMatchIn(it.examName) }
                ?: inSession.firstOrNull { !isTest.containsMatchIn(it.examName) }
                ?: inSession.firstOrNull()
            val annualEx = inSession.firstOrNull { it != halfEx && annualRx.containsMatchIn(it.examName) }
                ?: inSession.firstOrNull { it != halfEx && !isTest.containsMatchIn(it.examName) }
                ?: inSession.firstOrNull { it != halfEx }
            return listOf(
                halfEx?.let(labelOf) ?: "HALF_YEARLY_EXAM-$sessionYear",
                annualEx?.let(labelOf) ?: "ANNUAL_EXAM-$sessionYear",
            )
        }
        if (target == 1) {
            return listOf(inSession.firstOrNull()?.let(labelOf) ?: "TERM_1-$sessionYear")
        }
        val out = inSession.take(target).map(labelOf).toMutableList()
        while (out.size < target) out += "TERM_${out.size + 1}-$sessionYear"
        return out
    }

    suspend fun absentDatesForStudent(studentId: String, sessionYear: String): List<String> {
        if (sessionYear.isBlank()) return emptyList()
        val docs = school().collection("attendanceMarks")
            .whereEqualTo("studentId", studentId)
            .whereGreaterThanOrEqualTo("date", "$sessionYear-01-01")
            .whereLessThanOrEqualTo("date", "$sessionYear-12-31")
            .orderBy("date", Query.Direction.DESCENDING)
            .get().await().documents
        return docs.mapNotNull { d ->
            if (d.getString("status") == "A") d.getString("date")?.takeIf { it.isNotBlank() } else null
        }.distinct().sorted()
    }

    /**
     * What this student could be asked to pay this session, minus what has
     * already been collected. Twin of collectablesFor() in web/src/data/fees.ts.
     */
    suspend fun collectablesFor(student: StudentDetail, sessionYear: String): List<Collectable> {
        val heads = listFeeHeads().filter { it.active }
        val structure = listStructure()
        val settled = settledByPeriod(student.studentId)
        val exams = ExamsRepository(db).listExams()
        val settings = runCatching { AdminRepository(db).getSettings() }.getOrNull()
        val effPrivilege = effectivePrivilege(student.privilege, student.gender, sessionYear, settings)

        val hasPerAbsence = heads.any { h ->
            h.frequency == Frequency.PER_ABSENCE && structure.any { r ->
                r.feeHeadId == h.feeHeadId && r.className == student.className &&
                    r.sessionYear == sessionYear && r.amount > 0.0
            }
        }
        val absentDates = if (hasPerAbsence) absentDatesForStudent(student.studentId, sessionYear) else emptyList()

        val eligible = isFeeEligibleStudent(student.status, student.studentStatus) &&
            isStudentEnrolledInSession(student, sessionYear)
        val fullMonthIndices = billableMonthIndices(sessionYear)
        val tuitionMonthIndices = billableMonthIndices(sessionYear, student.admissionDate)
        val out = mutableListOf<Collectable>()

        fun add(head: FeeHead, period: String, cardRate: Double, units: Int = 1) {
            val effectiveRate = if (eligible) cardRate else 0.0
            val waivedPerUnit = waiverOn(head.feeHeadId, effectiveRate, effPrivilege)
            val chargePerUnit = (effectiveRate - waivedPerUnit).coerceAtLeast(0.0)
            val charge = kotlin.math.round(chargePerUnit * units * 100.0) / 100.0
            val waived = kotlin.math.round(waivedPerUnit * units * 100.0) / 100.0
            val (paid, discount) = settled[head.feeHeadId + "|" + period] ?: (0.0 to 0.0)
            if (charge <= 0.0 && paid == 0.0 && discount == 0.0) return
            out += Collectable(
                head = head,
                periodLabel = period,
                grossAmount = charge,
                waived = waived,
                paid = paid,
                discount = discount,
                unitRate = if (units != 1) chargePerUnit else null,
                sessionYear = sessionYear,
            )
        }

        for (head in heads) {
            val rate = structure.firstOrNull {
                it.feeHeadId == head.feeHeadId &&
                    it.className == student.className &&
                    it.sessionYear == sessionYear
            } ?: continue
            if (rate.amount <= 0.0) continue

            when (head.frequency) {
                Frequency.MONTHLY -> {
                    val indices = if (isTuitionHead(head)) tuitionMonthIndices else fullMonthIndices
                    val billedMonths = mutableSetOf<String>()
                    for (m in indices) {
                        val pl = monthPeriod(m, sessionYear)
                        billedMonths += pl
                        add(head, pl, rate.amount)
                    }
                    for ((k, taken) in settled) {
                        if (!k.startsWith(head.feeHeadId + "|")) continue
                        val pl = k.substring(head.feeHeadId.length + 1)
                        if (!pl.endsWith("-$sessionYear") || pl in billedMonths) continue
                        val (paid, discount) = taken
                        if (paid == 0.0 && discount == 0.0) continue
                        out += Collectable(head, pl, 0.0, 0.0, paid, discount, sessionYear = sessionYear)
                    }
                }
                Frequency.ONE_TIME -> {
                    val pl = sessionPeriod(sessionYear)
                    if (isHeadChargedToStudent(head, student)) {
                        add(head, pl, rate.amount)
                    } else {
                        val (paid, discount) = settled[head.feeHeadId + "|" + pl] ?: (0.0 to 0.0)
                        if (paid > 0.0 || discount > 0.0) {
                            out += Collectable(head, pl, 0.0, 0.0, paid, discount, sessionYear = sessionYear)
                        }
                    }
                }
                Frequency.EXAM -> {
                    for (pl in examPeriodLabels(head, exams, sessionYear)) {
                        add(head, pl, rate.amount)
                    }
                }
                Frequency.PER_ABSENCE -> {
                    val usedPeriods = mutableSetOf<String>()
                    val importedDays = (student.importedAbsentDays[sessionYear] ?: 0).coerceAtLeast(0)
                    val importPeriod = absenceImportPeriod(sessionYear)
                    val (impPaid, impDisc) = settled[head.feeHeadId + "|" + importPeriod] ?: (0.0 to 0.0)
                    if (importedDays > 0 || impPaid > 0.0 || impDisc > 0.0) {
                        usedPeriods += importPeriod
                        add(head, importPeriod, rate.amount, importedDays)
                    }
                    for (dt in absentDates) {
                        val pl = absencePeriod(dt)
                        usedPeriods += pl
                        add(head, pl, rate.amount)
                    }
                    for ((k, taken) in settled) {
                        if (!k.startsWith(head.feeHeadId + "|")) continue
                        val pl = k.substring(head.feeHeadId.length + 1)
                        val (paid, discount) = taken
                        if (pl in usedPeriods || (paid == 0.0 && discount == 0.0)) continue
                        out += Collectable(head, pl, 0.0, 0.0, paid, discount, sessionYear = sessionYear)
                    }
                }
            }
        }
        return out
    }

    /**
     * Takes the money or issues an UNPAID 3-Part Challan.
     * Receipt numbers come from a counter inside one Firestore transaction.
     */
    suspend fun collectPayment(
        student: StudentDetail,
        lines: List<PaymentLine>,
        method: String,
        paymentDate: String,
        remarks: String?,
        createdBy: String,
        status: String = "PAID",
    ): String {
        require(lines.isNotEmpty()) { "nothing to collect" }
        val cleanStatus = if (status == "UNPAID") "UNPAID" else "PAID"
        if (!OfflineSync.currentlyOnline()) {
            return OfflineSync.enqueueCollectPayment(
                student = student,
                lines = lines,
                method = method,
                paymentDate = paymentDate,
                remarks = remarks,
                createdBy = createdBy,
                status = cleanStatus,
            )
        }
        return try {
            collectPaymentOnServer(
                student = student,
                lines = lines,
                method = method,
                paymentDate = paymentDate,
                remarks = remarks,
                createdBy = createdBy,
                status = cleanStatus,
            )
        } catch (e: Exception) {
            if (OfflineSync.isNetworkError(e)) {
                OfflineSync.enqueueCollectPayment(
                    student = student,
                    lines = lines,
                    method = method,
                    paymentDate = paymentDate,
                    remarks = remarks,
                    createdBy = createdBy,
                    status = cleanStatus,
                )
            } else {
                throw e
            }
        }
    }

    internal suspend fun collectPaymentOnServer(
        student: StudentDetail,
        lines: List<PaymentLine>,
        method: String,
        paymentDate: String,
        remarks: String?,
        createdBy: String,
        status: String = "PAID",
    ): String {
        require(lines.isNotEmpty()) { "nothing to collect" }
        val cleanStatus = if (status == "UNPAID") "UNPAID" else "PAID"
        val billed = kotlin.math.round(lines.sumOf { it.amountPaid } * 100.0) / 100.0
        val counterRef = school().collection("counters").document("receipts")

        val storedLines = if (cleanStatus == "UNPAID") {
            lines.map { l ->
                mapOf(
                    "feeHeadId" to l.feeHeadId,
                    "headName" to l.headName,
                    "sessionYear" to l.sessionYear,
                    "periodLabel" to l.periodLabel,
                    "grossAmount" to l.grossAmount,
                    "discountAmount" to 0.0,
                    "amountPaid" to 0.0,
                    "billedAmount" to l.amountPaid,
                    "pendingDiscount" to l.discountAmount,
                )
            }
        } else {
            lines.map { l ->
                mapOf(
                    "feeHeadId" to l.feeHeadId,
                    "headName" to l.headName,
                    "sessionYear" to l.sessionYear,
                    "periodLabel" to l.periodLabel,
                    "grossAmount" to l.grossAmount,
                    "discountAmount" to l.discountAmount,
                    "amountPaid" to l.amountPaid,
                )
            }
        }

        return db.runTransaction { tx ->
            val snap = tx.get(counterRef)
            val next = if (snap.exists()) (snap.getLong("next") ?: 1L) else 1L
            val receiptNo = "RCPT-" + String.format(Locale.UK, "%06d", next)

            val docData = mutableMapOf<String, Any?>(
                "receiptNo" to receiptNo,
                "studentId" to student.studentId,
                "studentName" to student.fullName,
                "classLabel" to formatClassLabel(student.className, student.section),
                "rollNo" to student.rollNo,
                "paymentDate" to paymentDate,
                "totalAmount" to (if (cleanStatus == "UNPAID") 0.0 else billed),
                "method" to method,
                "remarks" to remarks?.trim().orEmpty().ifBlank { null },
                "lines" to storedLines,
                "status" to cleanStatus,
                // denormalised so dues can be answered with one query
                "sessionYears" to lines.map { it.sessionYear }.distinct(),
                "createdBy" to createdBy,
                "createdAt" to FieldValue.serverTimestamp(),
            )
            if (cleanStatus == "UNPAID") docData["billedTotal"] = billed

            tx.set(school().collection("payments").document(receiptNo), docData)
            tx.set(counterRef, mapOf("next" to next + 1), SetOptions.merge())
            receiptNo
        }.await()
    }

    private fun applySettledPayment(
        cur: Payment,
        method: String,
        paymentDate: String,
        remarks: String?,
    ): Payment {
        val settledLines = cur.lines.map { l ->
            val disc = if (l.billedAmount != null || l.pendingDiscount > 0.0) {
                l.pendingDiscount
            } else {
                l.discountAmount
            }
            val paid = l.billedAmount ?: l.amountPaid
            PaymentLine(
                feeHeadId = l.feeHeadId,
                headName = l.headName,
                sessionYear = l.sessionYear,
                periodLabel = l.periodLabel,
                grossAmount = l.grossAmount,
                discountAmount = disc,
                amountPaid = paid,
            )
        }
        val totalAmount = kotlin.math.round(settledLines.sumOf { it.amountPaid } * 100.0) / 100.0
        val cleanRemarks = remarks?.trim()?.takeIf { it.isNotEmpty() }
            ?: cur.remarks?.takeIf { it.isNotBlank() }
        return cur.copy(
            status = "PAID",
            totalAmount = totalAmount,
            method = method,
            paymentDate = paymentDate,
            remarks = cleanRemarks,
            lines = settledLines,
        )
    }

    /**
     * Collects / marks an UNPAID challan as PAID in a single transaction.
     * Twin of markReceiptPaid() in web/src/data/fees.ts and matches firestore.rules.
     */
    suspend fun markReceiptPaid(
        receiptNo: String,
        method: String,
        paymentDate: String,
        remarks: String?,
        paidBy: String,
    ): Payment {
        if (receiptNo.startsWith("OFFLINE-")) {
            return OfflineSync.markOfflineChallanPaid(
                tempReceiptId = receiptNo,
                method = method,
                paymentDate = paymentDate,
                remarks = remarks,
                paidBy = paidBy,
            ) ?: throw IllegalStateException("Receipt not found")
        }
        if (!OfflineSync.currentlyOnline()) {
            val cached = getPayment(receiptNo) ?: throw IllegalStateException("Receipt not found")
            if (!cached.isUnpaid()) throw IllegalStateException("Receipt is already paid")
            OfflineSync.enqueueMarkReceiptPaid(receiptNo, method, paymentDate, remarks, paidBy)
            return applySettledPayment(cached, method, paymentDate, remarks)
        }
        return try {
            markReceiptPaidOnServer(receiptNo, method, paymentDate, remarks, paidBy)
        } catch (e: Exception) {
            if (OfflineSync.isNetworkError(e)) {
                val cached = getPayment(receiptNo) ?: throw e
                if (!cached.isUnpaid()) throw IllegalStateException("Receipt is already paid")
                OfflineSync.enqueueMarkReceiptPaid(receiptNo, method, paymentDate, remarks, paidBy)
                applySettledPayment(cached, method, paymentDate, remarks)
            } else {
                throw e
            }
        }
    }

    internal suspend fun markReceiptPaidOnServer(
        receiptNo: String,
        method: String,
        paymentDate: String,
        remarks: String?,
        paidBy: String,
    ): Payment {
        val ref = school().collection("payments").document(receiptNo)
        return db.runTransaction { tx ->
            val snap = tx.get(ref)
            if (!snap.exists()) throw IllegalStateException("Receipt not found")
            val cur = toPayment(snap)
            if (!cur.isUnpaid()) throw IllegalStateException("Receipt is already paid")

            val settled = applySettledPayment(cur, method, paymentDate, remarks)

            tx.update(
                ref,
                mapOf(
                    "status" to "PAID",
                    "totalAmount" to settled.totalAmount,
                    "method" to settled.method,
                    "paymentDate" to settled.paymentDate,
                    "remarks" to settled.remarks,
                    "lines" to settled.lines.map { l ->
                        mapOf(
                            "feeHeadId" to l.feeHeadId,
                            "headName" to l.headName,
                            "sessionYear" to l.sessionYear,
                            "periodLabel" to l.periodLabel,
                            "grossAmount" to l.grossAmount,
                            "discountAmount" to l.discountAmount,
                            "amountPaid" to l.amountPaid,
                        )
                    },
                    "paidAt" to FieldValue.serverTimestamp(),
                    "paidBy" to paidBy,
                ),
            )

            settled
        }.await()
    }

    // -----------------------------------------------------------------------
    // reading back

    @Suppress("UNCHECKED_CAST")
    private fun readLines(raw: Any?): List<PaymentLine> =
        (raw as? List<Map<String, Any?>>).orEmpty().map { m ->
            PaymentLine(
                feeHeadId = m["feeHeadId"] as? String ?: "",
                headName = m["headName"] as? String ?: "",
                sessionYear = m["sessionYear"] as? String ?: "",
                periodLabel = m["periodLabel"] as? String ?: "",
                grossAmount = (m["grossAmount"] as? Number)?.toDouble() ?: 0.0,
                discountAmount = (m["discountAmount"] as? Number)?.toDouble() ?: 0.0,
                amountPaid = (m["amountPaid"] as? Number)?.toDouble() ?: 0.0,
                billedAmount = (m["billedAmount"] as? Number)?.toDouble(),
                pendingDiscount = (m["pendingDiscount"] as? Number)?.toDouble() ?: 0.0,
            )
        }

    private fun toPayment(d: com.google.firebase.firestore.DocumentSnapshot) = Payment(
        receiptNo = d.getString("receiptNo") ?: d.id,
        studentId = d.getString("studentId").orEmpty(),
        studentName = d.getString("studentName").orEmpty(),
        classLabel = d.getString("classLabel").orEmpty(),
        rollNo = d.getLong("rollNo") ?: 0,
        paymentDate = d.getString("paymentDate").orEmpty(),
        totalAmount = d.getDouble("totalAmount") ?: 0.0,
        method = d.getString("method").orEmpty(),
        remarks = d.getString("remarks"),
        lines = readLines(d.get("lines")),
        createdBy = d.getString("createdBy").orEmpty(),
        status = d.getString("status") ?: "PAID",
    )

    suspend fun getPayment(receiptNo: String): Payment? {
        if (receiptNo.startsWith("OFFLINE-")) {
            return OfflineSync.getOfflinePaymentPreview(receiptNo)
        }
        val d = school().collection("payments").document(receiptNo).get().await()
        if (!d.exists()) return null
        val payment = toPayment(d)
        val pendingPaid = OfflineSync.pendingMarkPaidFor(receiptNo)
        return if (pendingPaid != null && payment.isUnpaid()) {
            applySettledPayment(payment, pendingPaid.method, pendingPaid.paymentDate, pendingPaid.remarks)
        } else {
            payment
        }
    }

    suspend fun deletePayment(receiptNo: String) {
        if (receiptNo.startsWith("OFFLINE-")) {
            OfflineSync.removeOp(receiptNo)
            return
        }
        school().collection("payments").document(receiptNo).delete().awaitWrite()
    }

    suspend fun paymentsBetween(from: String, to: String): List<Payment> =
        school().collection("payments")
            .whereGreaterThanOrEqualTo("paymentDate", from)
            .whereLessThanOrEqualTo("paymentDate", to)
            .orderBy("paymentDate", Query.Direction.DESCENDING)
            .get().await().documents.map(::toPayment)

    suspend fun listAllPayments(): List<Payment> =
        school().collection("payments").get().await().documents.map(::toPayment)

    /** The months of the session counted so far: all twelve for a past year. */
    fun monthsCountedFor(sessionYear: String): Int =
        (if (sessionYear == currentYear()) currentMonthIndex() else 11) + 1

    /** The rate card and the receipts a fees report is built from. Returns null
     *  when the role may read none of it — a teacher — so the screen can say so
     *  rather than showing a report full of zeroes. */
    suspend fun feeReport(
        student: StudentDetail,
        sessionYear: String,
    ): Pair<FeeStatement, List<Payment>>? = try {
        val heads = listFeeHeads()
        val structure = listStructure()
        val receipts = paymentsForStudent(student.studentId)
        val examCount = sessionExams(ExamsRepository(db).listExams(), sessionYear).size
        val settings = runCatching { AdminRepository(db).getSettings() }.getOrNull()
        val effPrivilege = effectivePrivilege(student.privilege, student.gender, sessionYear, settings)
        feeStatement(
            heads, structure, receipts, student.className, sessionYear,
            monthsCountedFor(sessionYear), effPrivilege, examCount,
        ) to receipts
    } catch (_: Exception) {
        null
    }

    suspend fun paymentsForStudent(studentId: String): List<Payment> {
        val server = school().collection("payments")
            .whereEqualTo("studentId", studentId)
            .get().await().documents.map(::toPayment)
            .map { p ->
                val pendingPaid = OfflineSync.pendingMarkPaidFor(p.receiptNo)
                if (pendingPaid != null && p.isUnpaid()) {
                    applySettledPayment(p, pendingPaid.method, pendingPaid.paymentDate, pendingPaid.remarks)
                } else {
                    p
                }
            }
        val offline = OfflineSync.offlinePaymentsForStudent(studentId)
        return (offline + server).sortedByDescending { it.paymentDate }
    }

    /**
     * Dues for a whole section in three queries, not three per student: the
     * rate card and the session's receipts are fetched once and matched up in
     * memory. Same expectation rule as [collectablesFor], so the two screens
     * can never disagree about what a parent owes.
     */
    suspend fun duesFor(students: List<StudentDetail>, sessionYear: String): List<Dues> {
        val heads = listFeeHeads().filter { it.active }
        val structure = listStructure()
        val exams = sessionExams(ExamsRepository(db).listExams(), sessionYear)
        val settings = runCatching { AdminRepository(db).getSettings() }.getOrNull()
        val payments = school().collection("payments")
            .whereArrayContains("sessionYears", sessionYear)
            .get().await().documents.map(::toPayment)

        val perStudent = mutableMapOf<String, Pair<Double, Double>>()
        for (p in payments) {
            if (p.status == "UNPAID") continue
            for (l in p.lines) {
                if (l.sessionYear != sessionYear) continue
                val cur = perStudent[p.studentId] ?: (0.0 to 0.0)
                perStudent[p.studentId] = (cur.first + l.amountPaid) to (cur.second + l.discountAmount)
            }
        }

        val months = (if (sessionYear == currentYear()) currentMonthIndex() else 11) + 1
        val examCount = exams.size

        return students.map { student ->
            val (paid, discount) = perStudent[student.studentId] ?: (0.0 to 0.0)
            if (!isStudentEnrolledInSession(student, sessionYear) ||
                !isFeeEligibleStudent(student.status, student.studentStatus)
            ) {
                return@map Dues(student, 0.0, paid, discount, 0.0)
            }
            var expected = 0.0
            for (head in heads) {
                val row = structure.firstOrNull {
                    it.feeHeadId == head.feeHeadId &&
                        it.className == student.className &&
                        it.sessionYear == sessionYear
                } ?: continue
                // The student's OWN rate: a privilege is a standing change to
                // what they are charged, not an allowance on a receipt.
                val effPrivilege = effectivePrivilege(student.privilege, student.gender, sessionYear, settings)
                val rate = netRate(head.feeHeadId, row.amount, effPrivilege)
                when (head.frequency) {
                    Frequency.MONTHLY -> expected += rate * months
                    Frequency.ONE_TIME -> expected += rate
                    Frequency.EXAM -> expected += rate * examCount
                    Frequency.PER_ABSENCE -> Unit
                }
            }
            // A discount is not a debt: it reduces what is owed, exactly as on
            // the collect screen, so the two can never disagree.
            Dues(student, expected, paid, discount, (expected - paid - discount).coerceAtLeast(0.0))
        }
    }
}

/** The id is the head code — TUITION, EXAM — so a receipt line stays readable
 *  years later without another lookup. */
fun feeHeadIdFor(code: String): String =
    code.trim().uppercase().replace(Regex("[^A-Z0-9]+"), "_").trim('_')

fun structureId(feeHeadId: String, className: String, sessionYear: String): String =
    (feeHeadId + "_" + className + "_" + sessionYear).replace(Regex("\\s+"), "-")

/**
 * Finds the previous 4-digit session year to copy rate-card figures from:
 * prefers the most recent session strictly before [targetYear] that already has
 * rate-card entries, falling back to `targetYear - 1`.
 */
fun previousSessionYear(structure: List<StructureRow>, targetYear: String): String {
    val clean = targetYear.trim()
    val targetNum = if (Regex("^\\d{4}$").matches(clean)) clean.toInt() else null
    val available = structure.map { it.sessionYear.trim() }
        .filter { Regex("^\\d{4}$").matches(it) }
        .distinct()
        .sortedByDescending { it.toInt() }
    if (targetNum != null) {
        return available.firstOrNull { it.toInt() < targetNum } ?: (targetNum - 1).toString()
    }
    return available.firstOrNull().orEmpty()
}

/**
 * Builds editable rate-input strings for [heads] in `(className, sourceYear)`,
 * falling back to empty strings when no rate existed in [sourceYear].
 */
fun previousSessionAmounts(
    heads: List<FeeHead>,
    structure: List<StructureRow>,
    className: String,
    sourceYear: String,
): Map<String, String> = heads.associate { h ->
    val row = structure.firstOrNull { it.id == structureId(h.feeHeadId, className, sourceYear) }
    h.feeHeadId to (row?.amount?.let { money(it).replace(",", "") } ?: "")
}

/** One period's takings, broken down by fee head and by method. */
fun breakdown(payments: List<Payment>): Triple<Double, List<Pair<String, Double>>, List<Pair<String, Double>>> {
    val byHead = linkedMapOf<String, Pair<String, Double>>()
    val byMethod = linkedMapOf<String, Double>()
    var total = 0.0

    for (p in payments) {
        if (p.status == "UNPAID") continue
        total += p.totalAmount
        byMethod[p.method] = (byMethod[p.method] ?: 0.0) + p.totalAmount
        for (l in p.lines) {
            val cur = byHead[l.feeHeadId] ?: (l.headName to 0.0)
            byHead[l.feeHeadId] = cur.first to (cur.second + l.amountPaid)
        }
    }

    return Triple(
        total,
        byHead.values.sortedByDescending { it.second },
        byMethod.entries.map { it.key to it.value },
    )
}

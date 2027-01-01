package io.github.ocpabdurrahim.schooltrack.data

import kotlin.math.roundToLong

/**
 * Year-scoped archive helpers — the Kotlin twin of web/src/data/archive.ts.
 * Reconstructs students, receipts, and totals strictly for one academic session.
 */
data class SessionReceiptSummary(
    val receiptNo: String,
    val studentId: String,
    val studentName: String,
    val classLabel: String,
    val rollNo: Long,
    val paymentDate: String,
    val method: String,
    val status: String,
    val sessionPaid: Double,
    val sessionDiscount: Double,
    val sessionBilled: Double,
    val lineSummary: String,
)

data class ArchiveFeeSummary(
    val receiptCount: Int,
    val collected: Double,
    val discount: Double,
    val unpaidBilled: Double,
    val byHead: List<Pair<String, Double>>,
    val byStudentPaid: Map<String, Double>,
)

fun availableSessionYears(
    sessionLabel: String? = null,
    exams: List<Exam> = emptyList(),
    structure: List<StructureRow> = emptyList(),
    payments: List<Payment> = emptyList(),
    students: List<StudentDetail> = emptyList(),
    currentYear: String,
): List<String> {
    val years = mutableSetOf<String>()
    fun add(raw: String?) {
        val s = raw.orEmpty().trim()
        if (Regex("^\\d{4}$").matches(s)) years += s
    }
    add(normalizeSessionYear(sessionLabel, ""))
    add(currentYear)
    exams.forEach { add(it.examYear) }
    structure.forEach { add(it.sessionYear) }
    payments.forEach { p -> p.lines.forEach { add(it.sessionYear) } }
    students.forEach { add(it.session) }
    return years.sortedByDescending { it.toInt() }
}

fun defaultArchiveSession(years: List<String>, currentSessionYear: String): String {
    val sorted = years.sortedByDescending { it.toIntOrNull() ?: 0 }
    val curNum = currentSessionYear.toIntOrNull()
    if (curNum != null && curNum > 0) {
        val prev = sorted.firstOrNull { (it.toIntOrNull() ?: 0) < curNum }
        if (prev != null) return prev
    }
    return currentSessionYear.ifBlank { sorted.firstOrNull().orEmpty() }
}

/** Previous academic sessions strictly before [currentSessionYear], newest first. */
fun previousSessionYears(years: List<String>, currentSessionYear: String): List<String> {
    val curNorm = normalizeSessionYear(currentSessionYear, "")
        .ifBlank { Regex("\\b(\\d{4})\\b").find(currentSessionYear)?.groupValues?.get(1) ?: currentSessionYear }
        .trim()
    val curNum = curNorm.toIntOrNull()
    val prev = years.filter { y ->
        val n = y.toIntOrNull()
        if (n != null && curNum != null) n < curNum else y != curNorm
    }
    return prev.ifEmpty { years }.sortedByDescending { it.toIntOrNull() ?: 0 }
}

private fun matchClassLabel(label: String, classes: List<ClassRow>): ClassRow? {
    val clean = label.trim().lowercase()
    if (clean.isEmpty()) return null
    return classes.firstOrNull { c ->
        c.displayName.trim().lowercase() == clean ||
            "${c.className} - ${c.section}".trim().lowercase() == clean ||
            "${c.className} ${c.section}".trim().lowercase() == clean
    }
}

fun archiveStudentsForSession(
    sessionYear: String,
    isCurrentSession: Boolean,
    allStudents: List<StudentDetail>,
    classes: List<ClassRow>,
    sessionMarks: List<ResultRow> = emptyList(),
    sessionPayments: List<Payment> = emptyList(),
    attendanceClassByStudent: Map<String, String> = emptyMap(),
): List<StudentDetail> {
    val byId = allStudents.associateBy { it.studentId }
    val classById = classes.associateBy { it.classId }
    // Ignore unmarked blank placeholder docs (marks == null && !absent)
    val marksByStudent = sessionMarks
        .filter { it.marks != null || it.absent }
        .groupBy { it.studentId }

    val paymentByStudent = linkedMapOf<String, Payment>()
    for (p in sessionPayments) {
        if (p.lines.none { it.sessionYear == sessionYear }) continue
        paymentByStudent.putIfAbsent(p.studentId, p)
    }

    val targetYearNum = sessionYear.toIntOrNull()
    val yearRegex = Regex("^\\d{4}$")
    val included = linkedSetOf<String>().apply {
        addAll(marksByStudent.keys)
        addAll(attendanceClassByStudent.keys)
        addAll(paymentByStudent.keys)
        if (isCurrentSession) {
            for (s in allStudents) {
                if (s.status != "A") continue
                val exp = s.session.orEmpty().trim()
                if (yearRegex.matches(exp) && exp != sessionYear) continue
                val admY = s.admissionDate.orEmpty().trim().take(4)
                val admNum = admY.toIntOrNull()
                if (admY.length == 4 && admNum != null && targetYearNum != null && admNum > targetYearNum) continue
                add(s.studentId)
            }
        }
        allStudents.filter { it.session?.trim() == sessionYear }.forEach { add(it.studentId) }
    }

    val result = mutableListOf<StudentDetail>()
    for (studentId in included) {
        val base = byId[studentId] ?: continue
        val studentMarks = marksByStudent[studentId].orEmpty()
        val hasScoredMark = studentMarks.any { it.marks != null }
        val exp = base.session.orEmpty().trim()
        val expNum = if (yearRegex.matches(exp)) exp.toIntOrNull() else null
        val admY = base.admissionDate.orEmpty().trim().take(4)
        val admNum = if (admY.length == 4) admY.toIntOrNull() else null
        if (expNum != null && targetYearNum != null && expNum > targetYearNum && !hasScoredMark) {
            continue
        }
        if (admNum != null && targetYearNum != null && admNum > targetYearNum && !hasScoredMark) {
            continue
        }
        val sat = if (studentMarks.isNotEmpty()) satAs(studentMarks) else null
        val attClassId = attendanceClassByStudent[studentId]
        val pay = paymentByStudent[studentId]
        val payClass = pay?.let { matchClassLabel(it.classLabel, classes) }

        var classId = base.classId
        var className = base.className
        var section = base.section
        var rollNo = base.rollNo

        when {
            sat != null -> {
                val cls = classById[sat.classId]
                classId = sat.classId
                if (cls != null) {
                    className = cls.className
                    section = cls.section
                }
                rollNo = sat.rollNo
            }
            attClassId != null -> {
                val cls = classById[attClassId]
                if (cls != null) {
                    classId = cls.classId
                    className = cls.className
                    section = cls.section
                }
                if (pay != null && pay.rollNo > 0) rollNo = pay.rollNo
            }
            pay != null -> {
                if (payClass != null) {
                    classId = payClass.classId
                    className = payClass.className
                    section = payClass.section
                }
                if (pay.rollNo > 0) rollNo = pay.rollNo
            }
        }

        result += base.copy(
            classId = classId,
            className = className,
            section = section,
            rollNo = rollNo,
            session = sessionYear,
        )
    }

    fun orderOf(cid: String) = classById[cid]?.sortOrder ?: Long.MAX_VALUE
    return result.sortedWith(
        compareBy<StudentDetail> { orderOf(it.classId) }
            .thenBy { it.className }
            .thenBy { it.section }
            .thenBy { it.rollNo }
            .thenBy { it.fullName },
    )
}

fun sessionReceiptsForYear(
    payments: List<Payment>,
    sessionYear: String,
): List<SessionReceiptSummary> {
    val out = mutableListOf<SessionReceiptSummary>()
    for (p in payments) {
        val lines = p.lines.filter { it.sessionYear == sessionYear }
        if (lines.isEmpty()) continue
        val unpaid = p.status == "UNPAID"
        var paid = 0.0
        var discount = 0.0
        var billed = 0.0
        for (l in lines) {
            if (unpaid) {
                billed += l.grossAmount
                discount += l.discountAmount
            } else {
                paid += l.amountPaid
                discount += l.discountAmount
                billed += l.amountPaid + l.discountAmount
            }
        }
        out += SessionReceiptSummary(
            receiptNo = p.receiptNo,
            studentId = p.studentId,
            studentName = p.studentName,
            classLabel = p.classLabel,
            rollNo = p.rollNo,
            paymentDate = p.paymentDate,
            method = p.method,
            status = if (unpaid) "UNPAID" else "PAID",
            sessionPaid = (paid * 100.0).roundToLong() / 100.0,
            sessionDiscount = (discount * 100.0).roundToLong() / 100.0,
            sessionBilled = (billed * 100.0).roundToLong() / 100.0,
            lineSummary = lines.joinToString(", ") { it.periodLabel.ifBlank { it.headName } },
        )
    }
    return out.sortedWith(
        compareByDescending<SessionReceiptSummary> { it.paymentDate }
            .thenByDescending { it.receiptNo },
    )
}

fun archiveFeeSummary(
    payments: List<Payment>,
    sessionYear: String,
    allowedStudentIds: Set<String>? = null,
): ArchiveFeeSummary {
    var receipts = 0
    var collected = 0.0
    var discount = 0.0
    var unpaid = 0.0
    val byHead = linkedMapOf<String, Double>()
    val byStudent = linkedMapOf<String, Double>()

    for (p in payments) {
        if (allowedStudentIds != null && p.studentId !in allowedStudentIds) continue
        val lines = p.lines.filter { it.sessionYear == sessionYear }
        if (lines.isEmpty()) continue
        receipts += 1
        if (p.status == "UNPAID") {
            unpaid += lines.sumOf { it.grossAmount }
            continue
        }
        var stuPaid = 0.0
        for (l in lines) {
            collected += l.amountPaid
            discount += l.discountAmount
            stuPaid += l.amountPaid
            byHead[l.headName] = (byHead[l.headName] ?: 0.0) + l.amountPaid
        }
        byStudent[p.studentId] = (byStudent[p.studentId] ?: 0.0) + stuPaid
    }

    return ArchiveFeeSummary(
        receiptCount = receipts,
        collected = (collected * 100.0).roundToLong() / 100.0,
        discount = (discount * 100.0).roundToLong() / 100.0,
        unpaidBilled = (unpaid * 100.0).roundToLong() / 100.0,
        byHead = byHead.entries.sortedByDescending { it.value }.map { it.key to it.value },
        byStudentPaid = byStudent,
    )
}

/** Loads and reconstructs the student cohort for [sessionYear]. */
suspend fun loadArchiveCohort(
    sessionYear: String,
    includePayments: Boolean,
    admin: AdminRepository = AdminRepository(),
    examsRepo: ExamsRepository = ExamsRepository(),
    feesRepo: FeesRepository = FeesRepository(),
    peopleRepo: PeopleRepository = PeopleRepository(),
    attReportsRepo: AttendanceReportsRepository = AttendanceReportsRepository(),
    classesInput: List<ClassRow>? = null,
): List<StudentDetail> {
    if (sessionYear.isBlank()) return emptyList()
    val classes = classesInput ?: admin.listAllClasses()
    val allExams = runCatching { examsRepo.listExams() }.getOrDefault(emptyList())
    val allStudents = peopleRepo.findStudents(null, "", includeLeft = true)
    val payments = if (includePayments) {
        runCatching { feesRepo.listAllPayments() }.getOrDefault(emptyList())
    } else {
        emptyList()
    }
    val sessionExams = allExams.filter { it.examYear.trim() == sessionYear }
    val marks = sessionExams.flatMap { e ->
        runCatching { examsRepo.marksForExam(e.examId) }.getOrDefault(emptyList())
    }
    val attByStudent = linkedMapOf<String, String>()
    for (c in classes) {
        val list = runCatching {
            attReportsRepo.marksBetween(c.classId, "$sessionYear-01-01", "$sessionYear-12-31")
        }.getOrDefault(emptyList())
        for (m in list) {
            attByStudent.putIfAbsent(m.studentId, c.classId)
        }
    }
    return archiveStudentsForSession(
        sessionYear = sessionYear,
        isCurrentSession = false,
        allStudents = allStudents,
        classes = classes,
        sessionMarks = marks,
        sessionPayments = payments.filter { p -> p.lines.any { it.sessionYear == sessionYear } },
        attendanceClassByStudent = attByStudent,
    )
}

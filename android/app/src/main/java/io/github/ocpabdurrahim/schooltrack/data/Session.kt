package io.github.ocpabdurrahim.schooltrack.data

/**
 * Year-end rollover helpers: planning the next academic session without
 * altering or deleting historical records.
 *
 * This file has a twin: web/src/data/session.ts. Any change to year parsing,
 * class promotion ordering, fee copying, exam defaults, or historical cohort
 * reconstruction belongs in BOTH places with matching tests.
 */

data class PlannedExam(
    val examName: String,
    val examYear: String,
    val sortOrder: Int,
    val isFinal: Boolean,
)

data class PlannedRate(
    val feeHeadId: String,
    val className: String,
    val sessionYear: String,
    val amount: Double,
)

private val SINGLE_YEAR = Regex("^(\\d{4})$")
private val SPAN_YEAR = Regex("^(\\d{4})\\s*-\\s*(\\d{4})$")

fun nextSessionYear(current: String, fallbackYear: String = ""): String {
    val s = current.trim()
    if (s.isEmpty()) return fallbackYear
    SINGLE_YEAR.matchEntire(s)?.let { m ->
        return (m.groupValues[1].toInt() + 1).toString()
    }
    SPAN_YEAR.matchEntire(s)?.let { m ->
        return "${m.groupValues[1].toInt() + 1}-${m.groupValues[2].toInt() + 1}"
    }
    return fallbackYear
}

fun normalizeSessionYear(sessionLabel: String?, fallback: String): String {
    val s = sessionLabel?.trim().orEmpty()
    SINGLE_YEAR.matchEntire(s)?.let { return it.groupValues[1] }
    SPAN_YEAR.matchEntire(s)?.let { return it.groupValues[1] }
    return fallback
}

fun examsForActiveSession(
    exams: List<Exam>,
    sessionLabel: String?,
    fallbackYear: String,
): List<Exam> {
    val active = normalizeSessionYear(sessionLabel, fallbackYear)
    if (active.isEmpty()) return exams
    return exams.filter { e ->
        val ey = normalizeSessionYear(e.examYear, e.examYear.trim())
        ey == active
    }
}

fun sessionPickYears(currentYear: String, sessionLabel: String? = null): List<String> {
    val cur = currentYear.toIntOrNull()
    val base = if (cur != null && cur > 0) {
        listOf((cur - 1).toString(), cur.toString(), (cur + 1).toString())
    } else {
        listOf(currentYear)
    }
    val fromSetting = normalizeSessionYear(sessionLabel, "")
    val out = linkedSetOf<String>()
    out.addAll(base)
    if (fromSetting.isNotEmpty()) out.add(fromSetting)
    return out.sorted()
}

fun topDownPromotionOrder(classes: List<ClassRow>): List<ClassRow> =
    classes.sortedWith(
        compareByDescending<ClassRow> { classNumberOf(it.className) ?: -1 }
            .thenBy { it.className }
            .thenBy { it.section },
    )

fun ratesToCopy(
    existing: List<StructureRow>,
    fromYear: String,
    toYear: String,
): List<PlannedRate> {
    val src = fromYear.trim()
    val dst = toYear.trim()
    if (src.isEmpty() || dst.isEmpty() || src == dst) return emptyList()

    val alreadySet = existing
        .filter { it.sessionYear == dst }
        .map { it.feeHeadId to it.className }
        .toSet()

    return existing
        .filter { it.sessionYear == src && (it.feeHeadId to it.className) !in alreadySet }
        .map {
            PlannedRate(
                feeHeadId = it.feeHeadId,
                className = it.className,
                sessionYear = dst,
                amount = it.amount,
            )
        }
}

fun defaultSessionExams(targetYear: String, existing: List<Exam>): List<PlannedExam> {
    val year = targetYear.trim()
    if (year.isEmpty()) return emptyList()

    val inYear = existing.filter { it.examYear.trim() == year }
    val hasHalf = inYear.any { it.examName.contains("half", ignoreCase = true) }
    val hasAnnual = inYear.any {
        it.isFinal ||
            it.examName.contains("annual", ignoreCase = true) ||
            it.examName.contains("final", ignoreCase = true)
    }

    val out = mutableListOf<PlannedExam>()
    if (!hasHalf) {
        out += PlannedExam(
            examName = "Half Yearly $year",
            examYear = year,
            sortOrder = 1,
            isFinal = false,
        )
    }
    if (!hasAnnual) {
        out += PlannedExam(
            examName = "Annual $year",
            examYear = year,
            sortOrder = 2,
            isFinal = true,
        )
    }
    return out
}

fun historicalCohort(
    roster: List<StudentDetail>,
    marks: List<ResultRow>,
    fetched: Map<String, StudentDetail>,
    classId: String,
    className: String,
    section: String,
): List<StudentDetail> {
    if (marks.isEmpty()) return roster

    val byMark = marks.groupBy { it.studentId }
    val rosterById = roster.associateBy { it.studentId }
    var stillHere = 0
    var movedOut = 0
    val result = mutableListOf<StudentDetail>()
    val seen = mutableSetOf<String>()

    for ((studentId, studentMarks) in byMark) {
        val inRoster = rosterById[studentId]
        if (inRoster != null) stillHere += 1 else movedOut += 1

        val student = inRoster ?: fetched[studentId] ?: continue
        val sat = satAs(studentMarks)
        result += student.copy(
            classId = classId,
            className = className,
            section = section,
            rollNo = sat?.rollNo ?: student.rollNo,
        )
        seen += studentId
    }

    if (movedOut <= stillHere) {
        for (s in roster) {
            if (s.studentId !in seen) result += s
        }
    }

    return result.sortedWith(compareBy<StudentDetail> { it.rollNo }.thenBy { it.fullName })
}

/**
 * Returns a copy of [student] carrying the historical class and roll number
 * where [marks] were sat (matched against [classes]), leaving [student]
 * unchanged when the marks record no sitting class.
 */
fun studentAsSat(
    student: StudentDetail,
    marks: List<ResultRow>,
    classes: List<ClassRow>,
): StudentDetail {
    val sat = satAs(marks) ?: return student
    val cls = classes.firstOrNull { it.classId == sat.classId }
        ?: return student.copy(classId = sat.classId, rollNo = sat.rollNo)
    return student.copy(
        classId = cls.classId,
        className = cls.className,
        section = cls.section,
        rollNo = sat.rollNo,
    )
}

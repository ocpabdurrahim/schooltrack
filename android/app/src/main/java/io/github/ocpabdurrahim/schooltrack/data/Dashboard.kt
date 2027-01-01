package io.github.ocpabdurrahim.schooltrack.data

import com.google.firebase.firestore.AggregateSource
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.Query
import java.time.LocalDate
import java.time.format.TextStyle
import java.util.Locale
import kotlin.math.roundToInt

/**
 * The figures behind the dashboard — the Kotlin twin of web/src/data/dashboard.ts,
 * with the same test cases on both sides.
 *
 * EVERY FIGURE IS BEST EFFORT AND INDEPENDENT, the rule schoolStats already
 * follows. A teacher may not read a payment and a guardian may not read the
 * settings; one refusal must never blank the rest of the screen, and must never
 * be shown as "you have no access". Each call catches its own denial and
 * returns null, and the dashboard leaves that panel out.
 *
 * A zero is a claim — "nothing was collected today" — and making that claim
 * because the read was refused is worse than showing nothing at all.
 */

// ---------------------------------------------------------------------------
// dates (pure)

/** The n days ending with [today], oldest first. LocalDate carries no zone, so
 *  unlike a Date it cannot be shifted by the handset's clock. */
fun lastDays(today: String, n: Int): List<String> {
    val end = LocalDate.parse(today)
    return (n - 1 downTo 0).map { end.minusDays(it.toLong()).toString() }
}

/** "Monday, 16 November 2026" — for the one place a date is read, not sorted. */
fun longDate(date: String): String {
    val d = LocalDate.parse(date)
    val day = d.dayOfWeek.getDisplayName(TextStyle.FULL, Locale.UK)
    val month = d.month.getDisplayName(TextStyle.FULL, Locale.UK)
    return "$day, ${d.dayOfMonth} $month ${d.year}"
}

/** "November 2026". */
fun longMonth(month: String): String {
    val d = LocalDate.parse("$month-01")
    return "${d.month.getDisplayName(TextStyle.FULL, Locale.UK)} ${d.year}"
}

// ---------------------------------------------------------------------------
// attendance over the last few days

data class TrendDay(
    val date: String,
    val kind: DayKind,
    val marked: Int,
    val present: Int,
) {
    val percent: Int? get() = percentOf(present, marked)
}

/**
 * Present out of MARKED, never out of enrolled.
 *
 * A section nobody has marked yet would otherwise drag the figure down and read
 * as truancy. Nothing marked means no percentage at all, not zero.
 */
fun percentOf(present: Int, marked: Int): Int? =
    if (marked <= 0) null else (present * 100.0 / marked).roundToInt()

data class TrendSummary(
    val taken: Int,            // working days with at least one mark
    val working: Int,          // working days in the window
    val missed: List<String>,  // working days with nothing marked
    val average: Int?,         // present of marked across the whole window
)

/**
 * The window's figure is total present over total marked — NOT the mean of the
 * daily percentages. Averaging percentages lets a day where one child was
 * marked count as much as a day where four hundred were, which is how a
 * dashboard ends up flattering a school that stopped taking attendance.
 */
fun trendSummary(days: List<TrendDay>): TrendSummary {
    val working = days.filter { it.kind == DayKind.WORKING }
    val taken = working.filter { it.marked > 0 }
    return TrendSummary(
        taken = taken.size,
        working = working.size,
        missed = working.filter { it.marked == 0 }.map { it.date },
        average = percentOf(taken.sumOf { it.present }, taken.sumOf { it.marked }),
    )
}

// ---------------------------------------------------------------------------
// student breakdown (classwise, genderwise, and groupwise for classes 9-10)

data class GenderCounts(
    val total: Int = 0,
    val boys: Int = 0,
    val girls: Int = 0,
    val other: Int = 0,
)

data class GroupBreakdown(
    val groupName: String,
    val counts: GenderCounts,
)

data class ClassBreakdown(
    val className: String,
    val counts: GenderCounts,
    val hasGroups: Boolean,
    val groups: List<GroupBreakdown>,
)

data class StudentBreakdown(
    val overall: GenderCounts,
    val classes: List<ClassBreakdown>,
)

data class BreakdownStudent(
    val className: String? = null,
    val gender: String? = null,
    val groupName: String? = null,
    val status: String? = "A",
)

private fun GenderCounts.plusGender(rawGender: String?): GenderCounts {
    val sex = normalSex(rawGender)
    return GenderCounts(
        total = total + 1,
        boys = boys + if (sex == "M") 1 else 0,
        girls = girls + if (sex == "F") 1 else 0,
        other = other + if (sex != "M" && sex != "F") 1 else 0,
    )
}

private fun groupSortRank(name: String): Int {
    val idx = GROUPS.indexOf(name)
    return when {
        idx >= 0 -> idx
        name == "Unassigned" -> 999
        else -> 100
    }
}

/**
 * Computes active-student totals by class, gender, and (for grades 9 and 10)
 * academic group. The twin of buildStudentBreakdown() in web/src/data/dashboard.ts.
 */
fun buildStudentBreakdown(students: List<BreakdownStudent>): StudentBreakdown {
    var overall = GenderCounts()
    val classCounts = LinkedHashMap<String, GenderCounts>()
    val groupCounts = LinkedHashMap<String, MutableMap<String, GenderCounts>>()

    for (s in students) {
        if (s.status == "I") continue
        val className = s.className.orEmpty().trim().ifEmpty { "Unassigned" }
        overall = overall.plusGender(s.gender)
        classCounts[className] = (classCounts[className] ?: GenderCounts()).plusGender(s.gender)

        val level = classGradeLevel(className)
        if (level != null && level >= 9) {
            val grp = normalGroup(s.groupName).ifEmpty { "Unassigned" }
            val byGroup = groupCounts.getOrPut(className) { LinkedHashMap() }
            byGroup[grp] = (byGroup[grp] ?: GenderCounts()).plusGender(s.gender)
        }
    }

    val classes = classCounts.entries
        .sortedWith(compareBy<Map.Entry<String, GenderCounts>> { classGradeLevel(it.key) ?: 999 }.thenBy { it.key })
        .map { (className, counts) ->
            val hasGroups = (classGradeLevel(className) ?: 0) >= 9
            val groups = if (hasGroups) {
                groupCounts[className].orEmpty().entries
                    .sortedWith(compareBy<Map.Entry<String, GenderCounts>> { groupSortRank(it.key) }.thenBy { it.key })
                    .map { (grp, gc) -> GroupBreakdown(grp, gc) }
            } else {
                emptyList()
            }
            ClassBreakdown(
                className = className,
                counts = counts,
                hasGroups = hasGroups,
                groups = groups,
            )
        }

    return StudentBreakdown(overall = overall, classes = classes)
}

// ---------------------------------------------------------------------------
// money this month

data class MoneySnapshot(
    val month: String,
    val collectedToday: Double,
    val collectedMonth: Double,
    val spentMonth: Double?,     // null = this role may not read expenses
    val receipts: Int,           // receipts written this month
    val latest: List<Payment>,   // newest first, at most five
) {
    val net: Double? get() = spentMonth?.let { collectedMonth - it }
}

class DashboardRepository(
    private val db: FirebaseFirestore = Schools.db,
    private val admin: AdminRepository = AdminRepository(),
    private val attendance: AttendanceRepository = AttendanceRepository(),
    private val reports: AttendanceReportsRepository = AttendanceReportsRepository(),
    private val fees: FeesRepository = FeesRepository(),
    private val expenses: ExpensesRepository = ExpensesRepository(),
) {
    private fun school() = db.collection("schools").document(Schools.id)

    /** The school's own day, not the handset's. Dhaka, as everywhere else here. */
    fun today(): String = attendance.todayInDhaka()

    private suspend fun count(q: Query): Int = q.count().get(AggregateSource.SERVER).await().count.toInt()

    suspend fun studentBreakdown(): StudentBreakdown? = try {
        val snap = school().collection("students").whereEqualTo("status", "A").get().await()
        val rows = snap.documents.map { d ->
            BreakdownStudent(
                className = d.getString("className"),
                gender = d.getString("gender"),
                groupName = d.getString("groupName"),
                status = d.getString("status") ?: "A",
            )
        }
        buildStudentBreakdown(rows)
    } catch (_: Exception) {
        null
    }

    suspend fun attendanceTrend(days: Int = 7): List<TrendDay>? {
        val today = attendance.todayInDhaka()
        val dates = lastDays(today, days)
        val marks = school().collection("attendanceMarks")

        // Both of these are allowed to fail: without them the bars are still
        // right, they just lose the weekend and holiday shading.
        val settings = admin.getSettings()
        val cutoff = effectiveAttendanceStartDate(today, settings)
        val weekendDays = settings?.weekendDays?.takeIf { it.isNotEmpty() }
            ?: listOf("FRI", "SAT")
        val holidays = try {
            holidayMap(reports.listHolidays(dates.first(), today))
        } catch (_: Exception) {
            emptyMap()
        }

        return try {
            dates.map { date ->
                val kind = kindOf(date, weekendDays, holidays)
                if (date < cutoff) {
                    TrendDay(date = date, kind = kind, marked = 0, present = 0)
                } else {
                    TrendDay(
                        date = date,
                        kind = kind,
                        marked = count(marks.whereEqualTo("date", date)),
                        present = count(
                            marks.whereEqualTo("date", date).whereIn("status", listOf("P", "L")),
                        ),
                    )
                }
            }
        } catch (_: Exception) {
            null   // a role that cannot read marks gets no chart, not an error
        }
    }

    /**
     * One read of the month's payments answers today, the month and the latest
     * receipts, so the panel costs two queries rather than five.
     *
     * Income is what was COLLECTED, never what was charged — a dues figure is a
     * hope, and standing it beside real spending makes a school look solvent on
     * money nobody has handed over.
     */
    suspend fun moneySnapshot(): MoneySnapshot? {
        val today = attendance.todayInDhaka()
        val month = today.substring(0, 7)
        val (from, to) = monthRange(month)

        val payments = try {
            fees.paymentsBetween(from, to)
        } catch (_: Exception) {
            return null   // a teacher cannot read a payment: no money panel
        }

        val spent = try {
            expenses.between(from, to).sumOf { it.amount }
        } catch (_: Exception) {
            null
        }

        return MoneySnapshot(
            month = month,
            collectedToday = payments.filter { it.paymentDate == today }.sumOf { it.totalAmount },
            collectedMonth = payments.sumOf { it.totalAmount },
            spentMonth = spent,
            receipts = payments.size,
            latest = payments
                .sortedWith(compareByDescending<Payment> { it.paymentDate }.thenByDescending { it.receiptNo })
                .take(5),
        )
    }
}

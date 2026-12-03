package io.github.ocpabdurrahim.schooltrack.data

/**
 * Merit order: who is first, and why.
 *
 * GPA alone cannot order a section. Eighty-three students over seven grades
 * means a dozen share 4.00, and "equal first" twelve times over is not a merit
 * list -- a school has to pin a notice on a wall with one name per line and be
 * able to answer a parent who asks why their child is below another.
 *
 * So the order is a CHAIN, and every rung of it is a rule the school already
 * uses:
 *
 *   1. GPA, highest first
 *   2. FEWER SUBJECTS FAILED first      only ever separates failures, since
 *                                       every passing student has failed none
 *   3. total marks, highest first
 *   4. the first paper of the school's order, highest first
 *                                       Bangla 1st Paper here -- see
 *                                       SubjectOrder.kt, whose first slot it
 *                                       is, matched across its spellings and
 *                                       its board code rather than by name
 *   5. the roll, lowest first
 *
 * Rung 5 ends it: a roll is unique within a section, so no two students can
 * stay level and every position is a single name. That is deliberate. The old
 * rule shared a position between equal GPAs and skipped the next (1, 2, 2, 4),
 * which is correct arithmetic and useless on a noticeboard.
 *
 * Rung 2 is the school's own rule for failures and it comes BEFORE marks on
 * purpose: a student who failed one paper is ahead of one who failed three,
 * whatever the two of them scored in total.
 *
 * EVERY STUDENT IS RANKED, finished or not. A missing compulsory mark counts
 * as a zero for the ordering, so the student fails, lands among the failures,
 * and is separated from them by rung 2 -- which is how one waiting on a single
 * paper comes out above one who sat everything and failed three of them. The
 * school asked for this: a list that appears only once the last mark is keyed
 * in is a list nobody can use during the week it takes to key them.
 *
 * THE ZERO LIVES IN THE KEY, NOT IN THE RESULT. sheetFor builds the key from a
 * second tabulation over marks with the blanks filled in (missingAsZero in
 * Grading.kt); the real tabulation is untouched, so the result sheet and the
 * report card still say "marks not all in" and still withhold the GPA. Telling
 * a parent their child failed is a different claim from placing them on a
 * working list, and it would be a false one.
 *
 * The cost is that a position MOVES as the remaining marks arrive. That is the
 * trade the school accepted in asking for a position today, and the reason
 * every screen that prints one also prints whether the marks are all in.
 *
 * The twin of web/src/data/merit.ts.
 */

/** Everything the order needs, and nothing else -- so it can be tested flat. */
data class MeritKey(
    /**
     * The GPA the marks AS THEY STAND give: zero for anyone with a compulsory
     * mark still missing, since a blank counts as a zero here and one zero in
     * a compulsory subject is an F. Null only where there is no compulsory
     * subject to grade at all, which is a class set up wrong rather than a
     * student -- it sorts below every real figure rather than above them.
     */
    val gpa: Double? = null,
    /** Compulsory subjects graded F, a missing mark counting as one of them. */
    val failed: Int = 0,
    /** The total so far, a missing mark counted as zero. */
    val total: Double? = null,
    /** The first paper of the school's order. Zero when it is not entered. */
    val firstPaper: Double? = null,
    /** The roll as the section numbers it. Unique, so it decides any tie. */
    val rollNo: Long = 0,
)

/** A missing figure sorts below any real one, never above. */
private fun num(n: Double?): Double = if (n == null || n.isNaN()) -1.0 else n

/**
 * Negative when [a] comes first. The chain, in order.
 *
 * Deliberately total: feed it the same two keys twice and it answers the same
 * way, so a list sorted with it is the same list on the phone, in the browser
 * and on the sheet that was printed last week.
 */
fun compareMerit(a: MeritKey, b: MeritKey): Int {
    if (num(a.gpa) != num(b.gpa)) return num(b.gpa).compareTo(num(a.gpa))
    if (a.failed != b.failed) return a.failed.compareTo(b.failed)
    if (num(a.total) != num(b.total)) return num(b.total).compareTo(num(a.total))
    if (num(a.firstPaper) != num(b.firstPaper)) {
        return num(b.firstPaper).compareTo(num(a.firstPaper))
    }
    return a.rollNo.compareTo(b.rollNo)
}

/** For sortedWith, so a list orders the same way the positions are worked out. */
val MERIT: Comparator<MeritKey> = Comparator { a, b -> compareMerit(a, b) }

/**
 * The position of each key, in the order they were handed in.
 *
 * EVERY key gets a number. A student whose maths mark has not been entered is
 * ranked on the marks that have, the blank counting as a zero, so the list is
 * complete from the first subject keyed in -- see the top of this file for what
 * that costs and why the school wanted it anyway.
 *
 * Two keys that compare equal share a position and the next one skips, which
 * the chain makes unreachable through rung 5 -- it is kept because a rule that
 * depends on rolls being unique should say so by handling them not being.
 */
fun meritPositions(keys: List<MeritKey>): List<Int> {
    val order = keys.withIndex().sortedWith { x, y -> compareMerit(x.value, y.value) }

    val out = MutableList(keys.size) { 0 }
    var position = 0
    order.forEachIndexed { i, k ->
        if (i == 0 || compareMerit(order[i - 1].value, k.value) != 0) position = i + 1
        out[k.index] = position
    }
    return out
}

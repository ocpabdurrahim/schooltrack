package io.github.ocpabdurrahim.schooltrack.data

import java.util.Locale

/**
 * Pay scales, pay grades and the annual increment ladder.
 *
 * A teacher on the government scale is not paid a number somebody typed. They
 * are paid a POSITION ON A LADDER: a grade gives a scale, the scale gives a
 * starting basic and a ceiling, and each year of service moves them one rung
 * up. "16,000 scale, 9 increments" is the whole description of a salary, and
 * the basic -- 24,870 -- follows from it.
 *
 * THE RUNG IS 5% OF THE CURRENT BASIC, ROUNDED UP TO THE NEXT MULTIPLE OF TEN.
 *
 * That rule is not a guess. It is the one rule that reproduces this school's
 * own payroll: a teacher recorded as 16,000 scale with 9 increments has a
 * basic of 24,870, and this rule gives exactly 24,870 at the ninth rung.
 * Rounding to the NEAREST ten gives 24,820 and rounding DOWN gives 24,800 --
 * both wrong. The same ladder also lands exactly on 38,640 at the eighteenth
 * rung, which is the published ceiling of that scale.
 *
 * WHY THERE IS NO TABLE OF GRADES HERE. The 2015 scale is being replaced --
 * the ninth national pay scale is phasing in from July 2026 -- so a table
 * baked in here would quietly be wrong about this school's own staff within
 * the year, and wrong in the worst possible place: a field that looks
 * authoritative because the app filled it in. The GRADE is recorded as the
 * number people say ("Grade 10") and the SCALE as the figures the office has
 * in front of them. The ladder below needs neither table nor pay commission.
 *
 * All arithmetic here is integer arithmetic. 5% of a salary is a fifth of a
 * twentieth, and `basic * 0.05` in floating point is the kind of thing that
 * pays somebody ten taka less than the person at the next desk.
 *
 * Pure, so the phone and the web can be read side by side and seen to agree.
 * The TypeScript twin is web/src/data/staffscale.ts and the SAME cases are
 * tested on both.
 */

/** A scale: where it starts and where it stops. */
data class Scale(val start: Int, val ceiling: Int)

/** The lowest and highest grade on the national scale. */
const val GRADE_MIN = 1
const val GRADE_MAX = 20

/**
 * The basic one annual increment above this one.
 *
 * Integer throughout: 21 * basic / 200 is the basic plus five per cent in
 * tens, and `+ 199` before the division is how you round a whole number up
 * without ever touching a fraction.
 */
fun nextRung(basic: Int): Int {
    if (basic <= 0) return 0
    return ((21L * basic + 199) / 200 * 10).toInt()
}

/**
 * The basic after this many years of increments.
 *
 * The ceiling is a stop, not a suggestion: at the top of a grade the
 * increments cease.
 */
fun basicAfter(start: Int, increments: Int, ceiling: Int = 0): Int {
    var basic = start
    if (basic <= 0 || increments <= 0) return maxOf(0, basic)

    repeat(increments) {
        if (ceiling > 0 && basic >= ceiling) return ceiling
        val next = nextRung(basic)
        if (next <= basic) return basic          // cannot happen, but never loop for ever
        basic = if (ceiling > 0) minOf(next, ceiling) else next
    }
    return basic
}

/** Every rung from the start of a scale to its ceiling, the start included. */
fun ladder(start: Int, ceiling: Int): List<Int> {
    var basic = start
    if (basic <= 0) return emptyList()
    if (ceiling <= basic) return listOf(basic)

    val rungs = mutableListOf(basic)
    // A scale has twenty-odd rungs; the bound is only here so that a ceiling
    // typed with an extra zero cannot spin.
    while (basic < ceiling && rungs.size < 100) {
        val next = nextRung(basic)
        if (next <= basic) break
        basic = minOf(next, ceiling)
        rungs.add(basic)
    }
    return rungs
}

/**
 * How many increments separate a starting basic from a current one.
 *
 * Returns null when the figure is not on the ladder at all -- and that null is
 * worth something: it means the two numbers disagree, which is exactly how a
 * typo in a salary gets noticed.
 */
fun incrementsTo(start: Int, basic: Int, ceiling: Int = 0): Int? {
    if (start <= 0 || basic <= 0) return null
    if (basic == start) return 0
    if (basic < start) return null

    var here = start
    for (n in 1..100) {
        val next = nextRung(here)
        if (next <= here) return null
        here = if (ceiling > 0) minOf(next, ceiling) else next
        if (here == basic) return n
        if (here > basic) return null
        if (ceiling > 0 && here >= ceiling) return null
    }
    return null
}

/**
 * A scale as somebody wrote it down.
 *
 * "16000-38640", "16,000 - 38,640", "16000 - 38640" with an en dash (which is
 * what a word processor turns a hyphen into) and a bare "16000" all parse.
 */
fun parseScale(text: String?): Scale? {
    val cleaned = (text ?: "").replace(Regex("[,\\s\u09F3]"), "")
    if (cleaned.isEmpty()) return null

    val parts = cleaned.split(Regex("[-\u2013\u2014/]+|[tT][oO]")).filter { it.isNotEmpty() }
    if (parts.isEmpty()) return null

    val start = parts[0].toIntOrNull() ?: return null
    if (start <= 0) return null
    if (parts.size == 1) return Scale(start, 0)

    val ceiling = parts[1].toIntOrNull() ?: return Scale(start, 0)
    if (ceiling <= 0) return Scale(start, 0)
    if (ceiling < start) return null          // "38640-16000" is a mistake, not a scale
    return Scale(start, ceiling)
}

/**
 * A scale in the one form it is stored in.
 *
 * "16,000 - 38,640" with an en dash and "16000-38640" are the same scale, and
 * a record that keeps whichever was typed makes "everybody on the 16,000
 * scale" a question no comparison can answer -- which matters, because staff
 * on one scale share a salary structure.
 *
 * Text that is not a scale at all is kept EXACTLY as typed, so a note somebody
 * wrote in the box is not eaten by a save.
 */
fun canonicalScale(text: String?): String {
    val parsed = parseScale(text) ?: return (text ?: "").trim()
    return if (parsed.ceiling > parsed.start) "${parsed.start}-${parsed.ceiling}"
    else parsed.start.toString()
}

/** Thousands separated, the way a salary is read aloud. */
fun taka(n: Int): String = String.format(Locale.US, "%,d", n)

/** A scale back into words: "16,000 - 38,640", or just "16,000". */
fun formatScale(s: Scale?): String {
    if (s == null || s.start <= 0) return ""
    return if (s.ceiling > s.start) "${taka(s.start)} - ${taka(s.ceiling)}" else taka(s.start)
}

/**
 * An index number, tidied.
 *
 * The MPO index is quoted with a letter in front of it ("N9000001") and gets
 * typed with stray spaces and in lower case. Folded to upper case with the
 * spaces taken out, so the same index typed twice is the same string twice.
 */
fun cleanIndexNo(text: String?): String =
    (text ?: "").replace(Regex("\\s+"), "").uppercase()

/**
 * A pay grade, or null.
 *
 * Grades run 1 to 20 and nothing else is a grade. "Grade 10" and "10" both
 * give 10, because somebody will type the word.
 */
fun parseGrade(text: String?): Int? {
    val digits = (text ?: "").replace(Regex("[^0-9]"), "")
    if (digits.isEmpty()) return null
    val n = digits.toIntOrNull() ?: return null
    return if (n in GRADE_MIN..GRADE_MAX) n else null
}

/**
 * The scale that counts.
 *
 * A record may carry two: the scale somebody joined on and the scale they are
 * on now. The CURRENT one wins, and the joining one stands in when there is no
 * other -- which is the common case, since most staff never move scale and the
 * office fills in only one box.
 *
 * This exists as a function, rather than as `payScale ?: joinScale` written
 * out at each place that needs it, because it was written out at each place
 * once: the form fell back to the joining scale and the staff list did not, so
 * the same record said "basic 24,870" while being typed and showed no basic at
 * all once saved. One rule, one place, both clients.
 */
fun effectiveScale(payScale: String?, joinScale: String?): Scale? =
    parseScale(payScale) ?: parseScale(joinScale)

/**
 * What a staff record says about somebody's pay, in one line.
 *
 * Shown on the staff list, so a wrong scale is visible without opening the
 * record: "Grade 10 - 16,000 scale - 9 increments - basic 24,870".
 */
fun payLine(payGrade: String?, payScale: String?, joinScale: String?, increments: Int): String {
    val bits = mutableListOf<String>()

    parseGrade(payGrade)?.let { bits.add("Grade $it") }

    val scale = effectiveScale(payScale, joinScale)
    if (scale != null) bits.add("${taka(scale.start)} scale")

    if (increments > 0) {
        bits.add("$increments increment${if (increments == 1) "" else "s"}")
    }

    if (scale != null) {
        val basic = basicAfter(scale.start, increments, scale.ceiling)
        if (basic > 0) bits.add("basic ${taka(basic)}")
    }

    return bits.joinToString("  \u00b7  ")
}

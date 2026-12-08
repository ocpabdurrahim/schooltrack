package io.github.ocpabdurrahim.schooltrack.data

import java.util.Locale
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Grades, GPA and the fail rules — the Bangladeshi school scale.
 *
 * This file has a twin: web/src/data/grading.ts. They must agree exactly,
 * because a student will be shown a GPA by whichever app is to hand, and the
 * same test cases are written against both. Change one, change the other.
 *
 * Nothing here is stored. Grades and GPA are COMPUTED from the marks every
 * time, so correcting a mark corrects everything that follows from it.
 */

data class Grade(val letter: String, val point: Double)

private data class Band(val from: Int, val letter: String, val point: Double)

private val SCALE = listOf(
    Band(80, "A+", 5.0),
    Band(70, "A", 4.0),
    Band(60, "A-", 3.5),
    Band(50, "B", 3.0),
    Band(40, "C", 2.0),
    Band(33, "D", 1.0),
    Band(0, "F", 0.0),
)

const val PASS_MARK_PERCENT = 33
const val MAX_GPA = 5.0

/** A subject's grade from its marks. Absent is F, not "no grade". */
fun gradeFor(marks: Double?, fullMarks: Double = 100.0, absent: Boolean = false): Grade {
    if (absent) return Grade("F", 0.0)
    if (marks == null || marks.isNaN()) return Grade("-", 0.0)
    val percent = if (fullMarks > 0) marks / fullMarks * 100 else 0.0
    val band = SCALE.firstOrNull { percent >= it.from } ?: SCALE.last()
    return Grade(band.letter, band.point)
}

// ---------------------------------------------------------------------------
// components
//
// A paper is marked in parts — CQ, MCQ, PRACTICAL — and each part carries its
// OWN pass mark, not just a share of the subject's. 60 in CQ and 8 in MCQ is
// 68 out of 100 and still a fail, because the MCQ pass is 10. That rule is the
// whole reason components exist here rather than being added up in the UI and
// forgotten.

data class Component(
    val name: String,
    val max: Double,
    val pass: Double,
    /**
     * Which paper this part came from, set only when papers are merged into
     * one graded unit (combineUnits below). The name carries the paper in
     * front of it there -- "Bangla 1st Paper MCQ" -- so a sheet that wants to
     * print "MCQ" on its own, or to show where one paper's parts end and the
     * next begins, needs to be told the prefix rather than guess at it.
     * Never stored.
     */
    val paper: String? = null,
)

data class SubjectMark(
    val subjectId: String,
    val subjectName: String,
    val fullMarks: Double = 100.0,
    val marks: Double? = null,       // null = not entered yet
    val absent: Boolean = false,
    val isOptional: Boolean = false, // the "4th subject"
    val components: List<Component> = emptyList(),
    val parts: Map<String, Double?> = emptyMap(),
    val combineGroup: String? = null,
    /**
     * Which streams and religions sit this paper, carried through from the
     * subject so that a GRADED UNIT can still be told apart on a sheet. By the
     * time Bangla first and second paper are one unit there is no subject left
     * to look the answer up in.
     */
    val groupNames: List<String> = emptyList(),
    val religions: List<String> = emptyList(),
)

/** True once at least one component of this subject has a mark on it. */
private fun SubjectMark.partlyEntered(): Boolean =
    components.isNotEmpty() && components.any { parts[it.name] != null }

/**
 * The subject's total.
 *
 * From the parts when the paper is marked in parts, and from [SubjectMark.marks]
 * when it is not — which is also what keeps results entered before components
 * existed reading correctly. One part still blank makes the total null: a
 * missing mark is not a zero, so the sheet says "not entered" rather than
 * failing a student whose practical has not been marked yet.
 */
fun subjectTotal(m: SubjectMark): Double? {
    if (!m.partlyEntered()) return m.marks
    var total = 0.0
    for (c in m.components) {
        val v = m.parts[c.name] ?: return null
        if (v.isNaN()) return null
        total += v
    }
    return total
}

/**
 * What has been entered so far, when the subject is not finished.
 *
 * A subject with a missing part has no total — that is the rule the grading
 * rests on. But "no total" and "nothing entered" are different things, and a
 * sheet that prints the same dash for both tells a teacher who has just keyed
 * in English First Paper that their work went nowhere. English First and
 * Second are ONE subject out of 200: until the second paper is in, the
 * subject has no mark, and this is how the sheet can still show that half of
 * it has arrived.
 *
 * Null when the subject is finished (there is a real total to print) or when
 * nothing has been entered at all.
 */
fun enteredSoFar(m: SubjectMark): Double? {
    if (m.components.isEmpty() || subjectTotal(m) != null) return null
    var any = false
    var total = 0.0
    for (c in m.components) {
        val v = m.parts[c.name] ?: continue
        if (v.isNaN()) continue
        any = true
        total += v
    }
    return if (any) total else null
}

/** The components that fall below their own pass mark, by name. */
fun failedComponents(m: SubjectMark): List<String> {
    if (!m.partlyEntered()) return emptyList()
    return partGroups(m).filter { it.mark != null && it.mark < it.pass }.map { it.label }
}

/** The part a subject is JUDGED on: label, the marks added, the pass marks added. */
data class PartGroup(
    val label: String,
    val mark: Double?,   // null = some paper's share is not entered yet
    val pass: Double,
    val max: Double,
)

/**
 * The parts a subject is JUDGED on, which is not always the parts it is shown
 * with.
 *
 * For an ordinary paper the two are the same. For papers graded as one unit --
 * Bangla, English -- the like parts are ADDED and so are their pass marks: the
 * unit's CQ is both papers' CQ out of 140, passed at 23 + 23 = 46. A student
 * with 46 and 18 has 64 and has passed it, though one paper alone is under 23.
 * That is the school's rule, and it is the only one that can be stated
 * sensibly: what fails is the unit's CQ, not one paper's.
 *
 * A group whose mark is null has a paper still unmarked. It cannot pass or
 * fail on half the evidence, so it does neither.
 */
fun partGroups(m: SubjectMark): List<PartGroup> {
    val order = mutableListOf<String>()
    val by = LinkedHashMap<String, PartGroup>()
    for (c in m.components) {
        val label = partLabel(c.name, c.paper)
        if (label !in by) {
            by[label] = PartGroup(label, 0.0, 0.0, 0.0)
            order += label
        }
        val g = by.getValue(label)
        val v = m.parts[c.name]
        val got = v != null && !v.isNaN()
        by[label] = g.copy(
            pass = g.pass + c.pass,
            max = g.max + c.max,
            mark = if (g.mark == null || !got) null else g.mark + v!!,
        )
    }
    return order.map { by.getValue(it) }
}

data class SubjectGrade(
    val letter: String,
    val point: Double,
    val total: Double? = null,
    val failedParts: List<String> = emptyList(),
)

/**
 * One subject's grade, with the component rule applied.
 *
 * Order matters: absent first, then "nothing entered yet", then the component
 * pass marks, and only then the percentage. A paper that fails a component is
 * F however high the total, which is the rule the APEX tabulation uses and the
 * one a printed marksheet has to agree with.
 */
fun gradeForSubject(m: SubjectMark): SubjectGrade {
    if (m.absent) return SubjectGrade("F", 0.0)
    val total = subjectTotal(m) ?: return SubjectGrade("-", 0.0)
    val failedParts = failedComponents(m)
    if (failedParts.isNotEmpty()) return SubjectGrade("F", 0.0, total, failedParts)
    val g = gradeFor(total, m.fullMarks)
    return SubjectGrade(g.letter, g.point, total)
}

// ---------------------------------------------------------------------------
// combined papers
//
// Bangla first and second paper are ONE grade out of 200, and so are the two
// English papers. Grading them separately gives a different GPA for the same
// marks — two 3.5s where the school's own sheet shows a single 4.0 — so the
// papers are merged into a unit before anything is graded.

/** "Bengali First Paper" + "Bengali Second Paper" -> "Bengali". */
fun unitName(names: List<String>, fallback: String): String {
    if (names.isEmpty()) return fallback
    var prefix = names[0]
    for (n in names.drop(1)) {
        var i = 0
        while (i < prefix.length && i < n.length && prefix[i] == n[i]) i++
        prefix = prefix.substring(0, i)
    }
    val trimmed = prefix.trimEnd { it !in 'A'..'Z' && it !in 'a'..'z' }.trim()
    return if (trimmed.length >= 3) trimmed else fallback
}

/**
 * Papers sharing a combine group become one unit, in the place of the first
 * of them — so Bangla stays where Bangla was on the sheet rather than being
 * pushed to the bottom.
 *
 * Each component keeps its paper's name in front of it ("Bengali First Paper
 * MCQ"), because "MCQ" alone would collide between the two papers and a
 * student told they failed "MCQ" would not know which one.
 */
fun combineUnits(marks: List<SubjectMark>): List<SubjectMark> {
    val groups = LinkedHashMap<String, MutableList<SubjectMark>>()
    for (m in marks) {
        val g = m.combineGroup?.trim().orEmpty()
        if (g.isEmpty()) continue
        groups.getOrPut(g) { mutableListOf() }.add(m)
    }

    val done = mutableSetOf<String>()
    val out = mutableListOf<SubjectMark>()
    for (m in marks) {
        val g = m.combineGroup?.trim().orEmpty()
        if (g.isEmpty() || (groups[g]?.size ?: 0) < 2) {
            out.add(m)
            continue
        }
        if (!done.add(g)) continue
        out.add(mergeUnit(g, groups[g] ?: emptyList()))
    }
    return out
}

private fun mergeUnit(group: String, papers: List<SubjectMark>): SubjectMark {
    val components = mutableListOf<Component>()
    val parts = LinkedHashMap<String, Double?>()
    for (p in papers) {
        for (c in p.components) {
            val key = p.subjectName + " " + c.name
            components.add(c.copy(name = key, paper = p.subjectName))
            parts[key] = p.parts[c.name]
        }
    }

    val totals = papers.map { subjectTotal(it) }
    val merged = if (totals.any { it == null }) null else totals.sumOf { it ?: 0.0 }

    return SubjectMark(
        subjectId = "UNIT_$group",
        subjectName = unitName(papers.map { it.subjectName }, group),
        // Papers graded together are the same subject, so they stand or fall
        // on the same stream: the first paper's answer is the unit's.
        groupNames = papers.firstOrNull()?.groupNames.orEmpty(),
        religions = papers.firstOrNull()?.religions.orEmpty(),
        fullMarks = papers.sumOf { it.fullMarks },
        marks = merged,
        absent = papers.any { it.absent },
        isOptional = papers.any { it.isOptional },
        components = components,
        parts = parts,
        combineGroup = group,
    )
}

// ---------------------------------------------------------------------------
// the tabulation

data class GradedSubject(val mark: SubjectMark, val grade: SubjectGrade)

data class Tabulation(
    val gpa: Double?,            // null while any compulsory mark is missing
    val letter: String,
    val failed: List<String>,    // names of the compulsory subjects failed
    val incomplete: Boolean,
    val subjects: List<GradedSubject>,
)

/**
 * One student's result for one exam.
 *
 *   1. ONE F IN A COMPULSORY SUBJECT FAILS THE EXAM — GPA 0.00, grade F,
 *      however good the rest are.
 *   2. THE OPTIONAL (4th) SUBJECT ONLY EVER HELPS: points above 2.00 are
 *      added, it is never in the divisor, and failing it fails nothing.
 *   3. A MISSING MARK IS NOT A ZERO — the GPA stays null and the sheet says
 *      so, rather than publishing a figure that will change later.
 *   4. A FAILED COMPONENT FAILS THE SUBJECT, whatever the total comes to.
 */
fun tabulate(marks: List<SubjectMark>): Tabulation {
    val subjects = combineUnits(marks).map { GradedSubject(it, gradeForSubject(it)) }
    val compulsory = subjects.filter { !it.mark.isOptional }
    val optional = subjects.filter { it.mark.isOptional }

    val incomplete = compulsory.any { it.grade.total == null && !it.mark.absent }
    val failed = compulsory.filter { it.grade.letter == "F" }.map { it.mark.subjectName }

    if (incomplete) return Tabulation(null, "-", failed, true, subjects)
    if (compulsory.isEmpty()) return Tabulation(null, "-", failed, true, subjects)
    if (failed.isNotEmpty()) return Tabulation(0.0, "F", failed, false, subjects)

    val total = compulsory.sumOf { it.grade.point }
    val bonus = optional.sumOf { max(0.0, it.grade.point - 2.0) }
    val gpa = min(MAX_GPA, (total + bonus) / compulsory.size)
    val rounded = (gpa * 100).roundToInt() / 100.0

    return Tabulation(rounded, letterForGpa(rounded), emptyList(), false, subjects)
}

/**
 * The same marks with every blank COMPULSORY mark filled in as a zero.
 *
 * FOR RANKING ONLY. [tabulate] over this answers "where would this student
 * stand if the exam ended now", which is what a merit list needs before the
 * last subject is keyed in. [tabulate] over the untouched marks answers "what
 * is this student's result", which is still nothing until the mark arrives.
 * Never print a figure taken from this as a result: Merit.kt says why, and
 * sheetFor keeps the two tabulations side by side so neither can be mistaken
 * for the other.
 *
 * Absent is left alone. It is already a zero WITH A REASON, and overwriting it
 * would throw the reason away to reach the same number.
 *
 * The optional subject is left alone too: it never blocks a result, and
 * zeroing an unmarked 4th subject would invent a paper the student may simply
 * not have taken. It only ever helps, and nothing is helped by a zero.
 *
 * A paper marked in parts gets every missing PART zeroed, not merely its
 * total, because the parts are where its grade comes from -- and a part under
 * its own pass mark fails the subject, which a zero certainly is.
 *
 * The twin of missingAsZero in web/src/data/grading.ts.
 */
fun missingAsZero(marks: List<SubjectMark>): List<SubjectMark> = marks.map { m ->
    when {
        m.isOptional || m.absent || subjectTotal(m) != null -> m
        m.components.isEmpty() -> m.copy(marks = 0.0)
        else -> {
            val parts = m.parts.toMutableMap()
            for (c in m.components) {
                val v = parts[c.name]
                if (v == null || v.isNaN()) parts[c.name] = 0.0
            }
            m.copy(marks = m.marks ?: 0.0, parts = parts)
        }
    }
}

/**
 * What a result adds up to, and what it is out of.
 *
 * ONE rule for every sheet, because the alternative was shipped and found: the
 * GPA treats a result as finished once every COMPULSORY subject is marked —
 * a student takes one 4th subject, not every optional one the class offers —
 * while the total demanded all of them and printed a dash. A sheet showed
 * "GPA 4.33" beside "Total —", which reads as a bug in the arithmetic.
 *
 * So the total is withheld on exactly the same test as the GPA, and an
 * optional subject with no mark is left out of BOTH sides: counting its full
 * marks against a student who never sat it would read as a zero.
 */
fun marksTotal(subjects: List<SubjectMark>): Pair<Double?, Double> {
    val counted = subjects.filter { !it.isOptional || it.marks != null || it.absent }
    val missing = counted.any { !it.isOptional && it.marks == null && !it.absent }
    val obtained = if (missing) {
        null
    } else {
        counted.sumOf { if (it.absent) 0.0 else it.marks ?: 0.0 }
    }
    return obtained to counted.sumOf { it.fullMarks }
}

/** The overall letter, from the GPA rather than from any one subject. */
fun letterForGpa(gpa: Double): String = when {
    gpa >= 5.0 -> "A+"
    gpa >= 4.0 -> "A"
    gpa >= 3.5 -> "A-"
    gpa >= 3.0 -> "B"
    gpa >= 2.0 -> "C"
    gpa >= 1.0 -> "D"
    else -> "F"
}

fun gpaText(gpa: Double?): String =
    if (gpa == null) "—" else String.format(Locale.UK, "%.2f", gpa)

// ---------------------------------------------------------------------------
// one paper, counted
//
// The twin of tallyPaper() in web/src/data/grading.ts. Same counts, same
// decisions, so the phone and the website never tell a teacher two different
// stories about the same class.

data class PaperTally(
    val onRoll: Int = 0,        // students who sit this paper at all
    val appeared: Int = 0,      // a usable total, and not marked absent
    val absent: Int = 0,        // marked absent
    val waiting: Int = 0,       // nothing entered yet, or only part of it
    val passed: Int = 0,        // of those who appeared
    val failed: Int = 0,        // of those who appeared
    val highest: Double? = null,
    val average: Double? = null,
)

/**
 * Count one paper: who has been marked, and how they did.
 *
 * ABSENT IS COUNTED APART FROM FAILED. gradeForSubject() grades an absent
 * student F and the marksheet goes on saying so — a child who did not sit has
 * not passed. But a teacher reading "4 failed" wants to know how many scripts
 * fell short, not how many were never written. Two numbers, both shown.
 *
 * WAITING IS NOT A FAIL EITHER, or a half-entered paper would show a
 * frightening fail count that melts away as the rest is keyed in.
 */
fun tallyPaper(marks: List<SubjectMark>): PaperTally {
    var appeared = 0
    var absent = 0
    var waiting = 0
    var passed = 0
    var failed = 0
    var highest: Double? = null
    var sum = 0.0

    for (m in marks) {
        if (m.absent) { absent++; continue }
        val grade = gradeForSubject(m)
        val total = grade.total
        // "-" is gradeForSubject's word for "no total yet", which covers the
        // untouched student and the one whose MCQ is in but whose CQ is not.
        if (total == null || grade.letter == "-") { waiting++; continue }

        appeared++
        if (grade.letter == "F") failed++ else passed++
        sum += total
        if (highest == null || total > highest) highest = total
    }

    return PaperTally(
        onRoll = marks.size,
        appeared = appeared, absent = absent, waiting = waiting,
        passed = passed, failed = failed,
        highest = highest,
        average = if (appeared > 0) sum / appeared else null,
    )
}

/** The pass rate of those who appeared, 0-100, or null before anyone has. */
fun passRate(t: PaperTally): Double? =
    if (t.appeared > 0) t.passed.toDouble() / t.appeared * 100 else null

/**
 * The tally as one line of text.
 *
 * The website lays these out as a row of pills; a phone is too narrow for
 * that, so they run on in one sentence. The WORDS are deliberately identical,
 * because a teacher who uses both should not have to translate between them.
 *
 * Pure, so the wording is pinned by a test rather than by reading the screen.
 */
fun tallyLine(t: PaperTally): String {
    val bits = mutableListOf(
        "${t.appeared} appeared",
        "${t.passed} passed",
        "${t.failed} failed",
    )
    if (t.absent > 0) bits += "${t.absent} absent"
    if (t.waiting > 0) bits += "${t.waiting} still to mark"
    passRate(t)?.let { bits += String.format(Locale.UK, "%.0f%% pass rate", it) }
    // Whole where it is whole: "93 highest", never "93.0 highest".
    t.highest?.let {
        val whole = it == Math.floor(it) && !it.isInfinite()
        bits += (if (whole) it.toLong().toString() else it.toString()) + " highest"
    }
    t.average?.let { bits += String.format(Locale.UK, "%.1f average", it) }
    return bits.joinToString("  ·  ")
}

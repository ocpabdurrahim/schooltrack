package io.github.ocpabdurrahim.schooltrack.data

/**
 * What counts as a match when somebody types in the student search box.
 *
 * The box accepts three different things at once -- a name, a roll number, a
 * registration number -- so the rule for each has to be chosen deliberately,
 * and the choice is this:
 *
 *   a NAME is matched LOOSELY, anywhere in the name, because that is how
 *   people look for a name: half of one, the bit they can remember, the
 *   spelling they think it is.
 *
 *   every IDENTIFIER -- roll, registration number, student id -- is matched
 *   EXACTLY, because an identifier is a thing you have in front of you and
 *   copy out in full, and because a loose identifier swamps everything else.
 *
 * That second rule is here because of a real bug. The registration number used
 * to be matched loosely, like the name. One section's registration numbers are
 * a dense consecutive block of six-digit numbers, so typing a single digit --
 * meaning a roll -- matched almost every child in the section, because every
 * one of those numbers contains that digit somewhere. The section next to it
 * had no registration numbers at all, so the same search looked perfect there,
 * which is exactly how it was reported: works in one class but not the other.
 * A loose match on a dense numeric identifier is not a search, it is a way of
 * returning the whole class.
 *
 * Pure, so the phone and the web can be read side by side and seen to agree.
 * The TypeScript twin is web/src/data/studentsearch.ts and the SAME cases are
 * tested on both.
 */

/** A student, as far as searching is concerned. */
interface SearchableStudent {
    val studentId: String
    val fullName: String
    val rollNo: Any?
    val regNo: String?
}

/** What was typed, ready to compare: trimmed and folded. */
fun searchNeedle(text: String): String = text.trim().lowercase()

/** An identifier matches only when it is the whole thing, folded and trimmed. */
private fun sameId(value: Any?, needle: String): Boolean {
    val v = value?.toString()?.trim()?.lowercase() ?: return false
    return v.isNotEmpty() && v == needle
}

/**
 * Does this student match what was typed?
 *
 * An empty box matches everybody -- the list is then just the section.
 */
fun matchesStudent(
    studentId: String,
    fullName: String?,
    rollNo: Any?,
    regNo: String?,
    needle: String,
): Boolean {
    if (needle.isEmpty()) return true

    // the name, loosely
    if ((fullName ?: "").lowercase().contains(needle)) return true

    // the identifiers, exactly
    return sameId(rollNo, needle) ||
        sameId(studentId, needle) ||
        sameId(regNo, needle)
}

/** The same question, for anything that knows how to describe itself. */
fun SearchableStudent.matches(needle: String): Boolean =
    matchesStudent(studentId, fullName, rollNo, regNo, needle)

package io.github.ocpabdurrahim.schooltrack.data

/**
 * What counts as a match when somebody types in the student search box or
 * narrows the list by group, sex, religion, 4th subject, fee privilege or
 * blood group.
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

/** Sentinel filter value matching students whose field is empty / not recorded. */
const val UNSET_FILTER = "__NONE__"

/** A student, as far as searching and filtering are concerned. */
interface SearchableStudent {
    val studentId: String
    val fullName: String
    val fullNameBn: String? get() = null
    val rollNo: Any?
    val regNo: String?
    val groupName: String? get() = null
    val gender: String? get() = null
    val religion: String? get() = null
    val optionalSubjectId: String? get() = null
    val privilege: String? get() = null
    val bloodGroup: String? get() = null
    val session: String? get() = null
}

data class StudentFilters(
    val text: String = "",
    val session: String = "",
    val group: String = "",
    val gender: String = "",
    val religion: String = "",
    val optionalSubjectId: String = "",
    val privilege: String = "",
    val bloodGroup: String = "",
)

data class FilterChoices(
    val values: List<String>,
    val hasUnset: Boolean,
) {
    /** True when picking a value in this filter can narrow the list at all. */
    fun hasChoices(): Boolean = values.size + (if (hasUnset) 1 else 0) > 1
}

data class StudentFilterOptions(
    val sessions: FilterChoices,
    val groups: FilterChoices,
    val genders: FilterChoices,
    val religions: FilterChoices,
    val optionals: FilterChoices,
    val privileges: FilterChoices,
    val bloodGroups: FilterChoices,
)

/** What was typed, ready to compare: trimmed and folded. */
fun searchNeedle(text: String): String = text.trim().lowercase()

/** An identifier matches only when it is the whole thing, folded and trimmed. */
private fun sameId(value: Any?, needle: String): Boolean {
    val v = value?.toString()?.trim()?.lowercase() ?: return false
    return v.isNotEmpty() && v == needle
}

/** Sex folded to "M" or "F" when recognised, or trimmed otherwise. */
fun normalSex(raw: String?): String {
    val v = raw.orEmpty().trim()
    if (v.isEmpty()) return ""
    return when (v.lowercase().filter { it in 'a'..'z' }) {
        "m", "male", "boy", "b" -> "M"
        "f", "female", "girl", "g" -> "F"
        else -> v
    }
}

fun sexLabel(code: String): String = when (code) {
    "M" -> "Male"
    "F" -> "Female"
    else -> code
}

private fun normSession(raw: String?): String = raw.orEmpty().trim()

private fun normOptional(raw: String?): String = raw.orEmpty().trim()

private fun normBlood(raw: String?): String =
    raw.orEmpty().trim().uppercase().replace(Regex("\\s+"), "")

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
    fullNameBn: String? = null,
): Boolean {
    if (needle.isEmpty()) return true

    // the name, loosely (English, stored Bangla, or auto-transliterated Bangla)
    if ((fullName ?: "").lowercase().contains(needle)) return true
    if ((fullNameBn ?: "").lowercase().contains(needle)) return true
    if (needle.any { it in '\u0980'..'\u09FF' }) {
        if (AppI18n.transliterateNameToBn(fullName).lowercase().contains(needle)) return true
    }

    // the identifiers, exactly
    return sameId(rollNo, needle) ||
        sameId(studentId, needle) ||
        sameId(regNo, needle)
}

/** The same question, for anything that knows how to describe itself. */
fun SearchableStudent.matches(needle: String): Boolean =
    matchesStudent(studentId, fullName, rollNo, regNo, needle, fullNameBn)

private fun matchesChoice(actual: String, wanted: String): Boolean {
    if (wanted.isEmpty()) return true
    if (wanted == UNSET_FILTER) return actual.isEmpty()
    return actual == wanted
}

/** Does this student satisfy every text and attribute filter? */
fun SearchableStudent.matchesFilters(f: StudentFilters): Boolean {
    if (!matchesChoice(normSession(session), f.session)) return false
    if (!matchesChoice(normalGroup(groupName), f.group)) return false
    if (!matchesChoice(normalSex(gender), f.gender)) return false
    if (!matchesChoice(normalReligion(religion), f.religion)) return false
    if (!matchesChoice(normOptional(optionalSubjectId), f.optionalSubjectId)) return false
    if (f.privilege.isNotEmpty() && normalPrivilege(privilege) != f.privilege) return false
    if (!matchesChoice(normBlood(bloodGroup), f.bloodGroup)) return false
    return matches(searchNeedle(f.text))
}

fun <T : SearchableStudent> filterStudents(
    students: List<T>,
    filters: StudentFilters,
): List<T> = students.filter { it.matchesFilters(filters) }

/** Count of active attribute filters (excluding the free-text box). */
fun activeFilterCount(f: StudentFilters): Int =
    listOf(f.session, f.group, f.gender, f.religion, f.optionalSubjectId, f.privilege, f.bloodGroup)
        .count { it.isNotEmpty() }

private fun collectChoices(
    students: List<SearchableStudent>,
    allowUnset: Boolean = true,
    read: (SearchableStudent) -> String,
): FilterChoices {
    val seen = linkedSetOf<String>()
    var hasUnset = false
    for (s in students) {
        val v = read(s)
        if (v.isEmpty()) {
            if (allowUnset) hasUnset = true
        } else {
            seen.add(v)
        }
    }
    return FilterChoices(seen.sorted(), hasUnset)
}

/**
 * Distinct values present in the loaded list for each filter.
 *
 * Built from the students already fetched rather than hard-coded so a school
 * or class sees only the options that actually exist there (including "Not set"
 * whenever some students lack that field, so missing records are easy to spot).
 */
fun filterOptionsFor(students: List<SearchableStudent>): StudentFilterOptions =
    StudentFilterOptions(
        sessions = collectChoices(students) { normSession(it.session) },
        groups = collectChoices(students) { normalGroup(it.groupName) },
        genders = collectChoices(students) { normalSex(it.gender) },
        religions = collectChoices(students) { normalReligion(it.religion) },
        optionals = collectChoices(students) { normOptional(it.optionalSubjectId) },
        // Blank privilege means Regular everywhere in the app, so there is no separate unset bucket.
        privileges = collectChoices(students, allowUnset = false) { normalPrivilege(it.privilege) },
        bloodGroups = collectChoices(students) { normBlood(it.bloodGroup) },
    )

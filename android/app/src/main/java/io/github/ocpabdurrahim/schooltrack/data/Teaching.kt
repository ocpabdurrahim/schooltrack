package io.github.ocpabdurrahim.schooltrack.data

/**
 * Who may enter which paper's marks. Mirrors the web app's data/teaching.ts
 * and, through it, `teachesPaper()` in firestore.rules.
 *
 * A teacher is given papers, not the whole exam: "Class 9 - A, English 1st
 * Paper". The assignment lives on the member document as a flat list of
 * `classId|subjectId` keys, which is what lets the Firestore rule check it
 * without a second document read — the rule already fetches that document to
 * learn the role, and a list of strings is something rules can test with `in`.
 *
 * Everything here is pure, so the screen and the rule can be read side by
 * side and seen to say the same thing. THE RULE IS THE CONTROL; the screen
 * only spares a teacher from being offered a paper that would be refused.
 */

/** The key a single paper is remembered by. */
fun teachKey(classId: String, subjectId: String): String = "$classId|$subjectId"

/**
 * Back to its parts, for showing an assignment in words.
 *
 * Splits on the FIRST bar, matching the web. A subject id containing a bar
 * would otherwise come back shortened, and the key would stop round-tripping.
 */
fun teachParts(key: String): Pair<String, String> {
    val cut = key.indexOf('|')
    return if (cut < 0) key to "" else key.substring(0, cut) to key.substring(cut + 1)
}

/** Is this paper one of theirs? */
fun teachesPaper(teaches: List<String>?, classId: String, subjectId: String): Boolean {
    if (classId.isEmpty() || subjectId.isEmpty()) return false
    return teaches.orEmpty().contains(teachKey(classId, subjectId))
}

/**
 * May this person save marks for this paper?
 *
 * An ADMIN may save any paper's. A TEACHER may save only the papers they
 * were given — and a teacher given nothing may save nothing, which is the
 * safe way round: a new account should start with no reach rather than all
 * of it. No other role may save marks at all, which is what the rules have
 * always said.
 */
fun Access.canEnterMarks(classId: String, subjectId: String): Boolean {
    val staff = this as? Access.Staff ?: return false
    if ((staff.role == "ADMIN" || staff.role == "HEAD_TEACHER")) return true
    if (staff.role != "TEACHER" && staff.role != "CLASS_TEACHER") return false
    return teachesPaper(staff.teaches, classId, subjectId)
}

/** Has this person any paper at all? A teacher with none can enter no marks. */
val Access.hasPapers: Boolean
    get() = when {
        this !is Access.Staff -> false
        (role == "ADMIN" || role == "HEAD_TEACHER") -> true
        role == "TEACHER" || role == "CLASS_TEACHER" -> teaches.isNotEmpty()
        else -> false
    }

/** The classes worth offering this person, out of the ones that exist. */
fun <T> Access.classesFor(classes: List<T>, classIdOf: (T) -> String): List<T> {
    val staff = this as? Access.Staff ?: return emptyList()
    if (staff.role != "TEACHER" && staff.role != "CLASS_TEACHER") return classes
    val mine = staff.teaches.map { teachParts(it).first }.toSet()
    return classes.filter { classIdOf(it) in mine }
}

/** The subjects worth offering this person for one class. */
fun <T> Access.subjectsFor(
    classId: String,
    subjects: List<T>,
    subjectIdOf: (T) -> String,
): List<T> {
    val staff = this as? Access.Staff ?: return emptyList()
    if (staff.role != "TEACHER" && staff.role != "CLASS_TEACHER") return subjects
    return subjects.filter { teachesPaper(staff.teaches, classId, subjectIdOf(it)) }
}

package io.github.ocpabdurrahim.schooltrack.data

/**
 * Who may take which section's register. Mirrors the web app's
 * data/classteacher.ts and, through it, `marksAttendanceFor()` in
 * firestore.rules.
 *
 * A section has one CLASS TEACHER: the teacher who takes its first period,
 * and so the person who takes its attendance. The name lives on the class
 * document as a single lowercase email, which only an administrator may
 * write -- a teacher cannot make themselves anybody's class teacher.
 *
 * Everything here is pure, so the screen and the rule can be read side by
 * side and seen to say the same thing. THE RULE IS THE CONTROL; the screen
 * only spares a teacher from being offered a register that would be refused.
 */

/** A class, as far as this question is concerned. */
interface TaughtClass {
    val classId: String
    val classTeacher: String
}

/** Addresses are compared folded: an admin may have typed Rahim@School.bd. */
private fun same(a: String?, b: String?): Boolean {
    val l = a?.trim()?.lowercase() ?: ""
    val r = b?.trim()?.lowercase() ?: ""
    return l.isNotEmpty() && l == r
}

fun isTeachingRole(role: String): Boolean = role == "TEACHER" || role == "CLASS_TEACHER"

/** Is this person the named class teacher of this section? */
fun Access.isClassTeacherOf(classTeacher: String?): Boolean {
    val staff = this as? Access.Staff ?: return false
    return isTeachingRole(staff.role) && same(staff.email, classTeacher)
}

/**
 * May this person mark this section's attendance?
 *
 * An ADMIN may mark any section's. A class teacher is away sometimes and the
 * register still has to be taken that morning, so there has to be somebody
 * who can always take it.
 *
 * A TEACHER may mark only the sections they are class teacher of -- and a
 * teacher who is nobody's class teacher may mark nothing, the safe way round.
 * No other role may mark attendance at all, which is what the rules have
 * always said.
 */
fun Access.canMarkRegister(classTeacher: String?): Boolean {
    val staff = this as? Access.Staff ?: return false
    if ((staff.role == "ADMIN" || staff.role == "HEAD_TEACHER")) return true
    if (!isTeachingRole(staff.role)) return false
    return isClassTeacherOf(classTeacher)
}

/** The sections worth offering this person a register for. */
fun <T> Access.registersFor(classes: List<T>, classTeacherOf: (T) -> String?): List<T> {
    val staff = this as? Access.Staff ?: return emptyList()
    if ((staff.role == "ADMIN" || staff.role == "HEAD_TEACHER")) return classes
    if (!isTeachingRole(staff.role)) return emptyList()
    return classes.filter { isClassTeacherOf(classTeacherOf(it)) }
}

/**
 * Sections whose students this person may add or edit.
 * ADMIN and OFFICE manage all sections; CLASS_TEACHER manages only the
 * sections where `classTeacher` matches their email.
 */
fun <T> Access.managedClassesFor(classes: List<T>, classTeacherOf: (T) -> String?): List<T> {
    val staff = this as? Access.Staff ?: return emptyList()
    if ((staff.role == "ADMIN" || staff.role == "HEAD_TEACHER") || staff.role == "OFFICE") return classes
    if (staff.role == "CLASS_TEACHER") return classes.filter { same(staff.email, classTeacherOf(it)) }
    return emptyList()
}

fun <T> Access.feeClassesFor(classes: List<T>, classTeacherOf: (T) -> String?): List<T> {
    val staff = this as? Access.Staff ?: return emptyList()
    if ((staff.role == "ADMIN" || staff.role == "HEAD_TEACHER") || staff.role == "ACCOUNTS") return classes
    if (staff.role == "CLASS_TEACHER") return classes.filter { same(staff.email, classTeacherOf(it)) }
    return emptyList()
}

/**
 * Classes visible in general, attendance report, results, routine, and archive
 * views: a CLASS_TEACHER sees strictly their assigned class(es), never all classes.
 */
fun <T> Access.visibleClassesFor(classes: List<T>, classTeacherOf: (T) -> String?): List<T> {
    val staff = this as? Access.Staff ?: return emptyList()
    if (staff.role == "CLASS_TEACHER") return classes.filter { same(staff.email, classTeacherOf(it)) }
    return classes
}

/** True when a student's stamped session matches [activeSession] (or has no 4-digit year tag). */
fun studentMatchesSession(studentSession: String?, activeSession: String): Boolean {
    val target = activeSession.trim()
    if (target.isEmpty()) return true
    val exp = studentSession?.trim().orEmpty()
    if (Regex("^\\d{4}$").matches(exp) && exp != target) return false
    return true
}

/** Whether this person may add or edit a student in a section with [classTeacher]. */
fun Access.canEditStudentInClass(classId: String?, classTeacher: String?): Boolean {
    val staff = this as? Access.Staff ?: return false
    if ((staff.role == "ADMIN" || staff.role == "HEAD_TEACHER") || staff.role == "OFFICE") return true
    if (staff.role != "CLASS_TEACHER" || classId.isNullOrBlank()) return false
    return same(staff.email, classTeacher)
}

/**
 * Has this person any register at all? A teacher with none can mark nothing,
 * and the screen says so rather than showing empty dropdowns.
 */
fun <T> Access.hasRegisters(classes: List<T>, classTeacherOf: (T) -> String?): Boolean =
    registersFor(classes, classTeacherOf).isNotEmpty()

/**
 * The class teacher's name for showing, looked up in the staff list.
 *
 * Empty when nobody is named, or when the named person is no longer on the
 * list: a section whose class teacher has been removed should read as unset
 * rather than print a stranger's address at the top of the register.
 */
fun classTeacherName(
    classTeacher: String?,
    staff: List<MemberRow>,
): String {
    val addr = classTeacher?.trim()?.lowercase() ?: ""
    if (addr.isEmpty()) return ""
    val m = staff.firstOrNull { it.email.trim().lowercase() == addr } ?: return ""
    if (!m.active) return ""
    return m.name.trim().ifEmpty { addr }
}

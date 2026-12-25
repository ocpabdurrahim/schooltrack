package io.github.ocpabdurrahim.schooltrack.data

/**
 * A student's enrollment status: Running, Irregular, Pending, or Left on TC.
 *
 * The twin of web/src/data/studentstatus.ts.
 */
val STUDENT_STATUSES = listOf("Running", "Irregular", "Pending", "Left on TC")

private val STATUS_ALIASES = mapOf(
    "running" to "Running",
    "active" to "Running",
    "studying" to "Running",
    "a" to "Running",
    "irregular" to "Irregular",
    "irreg" to "Irregular",
    "pending" to "Pending",
    "hold" to "Pending",
    "onhold" to "Pending",
    "undecided" to "Pending",
    "archived" to "Pending",
    "archive" to "Pending",
    "leftontc" to "Left on TC",
    "lefttc" to "Left on TC",
    "left" to "Left on TC",
    "tc" to "Left on TC",
    "tcissued" to "Left on TC",
    "transfer" to "Left on TC",
    "transferred" to "Left on TC",
    "inactive" to "Left on TC",
    "i" to "Left on TC",
)

fun parseStudentStatus(raw: String?): String {
    val key = raw.orEmpty().trim().lowercase().replace(Regex("[^a-z]"), "")
    return if (key.isEmpty()) "" else STATUS_ALIASES[key].orEmpty()
}

fun normalStudentStatus(status: String?, studentStatus: String?): String {
    val explicit = parseStudentStatus(studentStatus)
    if (explicit.isNotEmpty()) return explicit
    return if (status == "I") "Left on TC" else "Running"
}

fun legacyStatusFor(studentStatus: String): String =
    if (studentStatus == "Left on TC" || studentStatus == "Pending") "I" else "A"

fun isFeeEligibleStudent(status: String?, studentStatus: String?): Boolean =
    status != "I" && normalStudentStatus(status, studentStatus) == "Running"

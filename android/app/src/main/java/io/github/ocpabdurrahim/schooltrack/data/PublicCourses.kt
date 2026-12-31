package io.github.ocpabdurrahim.schooltrack.data

import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore

/**
 * Courses, their batches, and the people asking to join one.
 *
 * The web twin is web/src/data/publiccourses.ts, and the limits in both are
 * mirrors of firebase/firestore.rules, which is the copy that counts.
 *
 * ONE DELIBERATE DIFFERENCE FROM THE TWIN: there is no askToJoin() here. The
 * web file has one because the web has a public page with a form on it; this
 * app is the staff's, has no public page, and a request written from a
 * signed-in staff account would be a member of staff filing themselves as a
 * stranger. The office READS the queue here and works it; the queue is filled
 * from the website.
 *
 * Duration and fee are TEXT, not numbers, for the reason given in the twin: a
 * coaching centre says "4 months" and "ramadan batch", and nothing here sorts
 * or sums them.
 */

/** SUN..SAT, the same vocabulary the register and the holiday list use. */
val DAY_CODES = WEEKDAY_CODES

/** "SUN" -> "Sun", for a schedule line. */
fun dayShort(code: String): String =
    code.take(1) + code.drop(1).lowercase()

/**
 * Days as a schedule reads them: "Sun, Tue, Thu", but "Sun to Thu" when they
 * run without a gap. A five-day batch written out in full is five commas the
 * reader has to parse into "most of the week".
 */
fun daysInWords(days: List<String>): String {
    val idx = DAY_CODES.indices.filter { DAY_CODES[it] in days }
    if (idx.isEmpty()) return ""
    if (idx.size == 1) return dayShort(DAY_CODES[idx[0]])
    val run = idx.withIndex().all { (i, v) -> i == 0 || v == idx[i - 1] + 1 }
    if (run && idx.size > 2) {
        return "${dayShort(DAY_CODES[idx.first()])} to ${dayShort(DAY_CODES[idx.last()])}"
    }
    return idx.joinToString(", ") { dayShort(DAY_CODES[it]) }
}

data class Course(
    val courseId: String = "",
    val title: String = "",
    val titleBn: String = "",
    val level: String = "",
    val duration: String = "",
    val summary: String = "",
    val topics: List<String> = emptyList(),
    val fee: String = "",
    val order: Long = 0,
    /** A closed course still shows -- it just cannot be signed up for. */
    val open: Boolean = true,
)

data class Batch(
    val batchId: String = "",
    val courseId: String = "",
    val name: String = "",
    val days: List<String> = emptyList(),
    val time: String = "",
    /** YYYY-MM-DD, or blank when it runs rolling. */
    val startDate: String = "",
    /** 0 means the school did not say. */
    val seats: Long = 0,
    val order: Long = 0,
    val open: Boolean = true,
)

enum class SignupStatus { NEW, CONTACTED, ENROLLED, DECLINED }

data class Signup(
    val signupId: String = "",
    val name: String = "",
    val phone: String = "",
    val email: String = "",
    val courseId: String = "",
    val batchId: String = "",
    val grade: String = "",
    val note: String = "",
    val status: SignupStatus = SignupStatus.NEW,
)

const val COURSE_TITLE_MAX = 90
const val SIGNUP_NAME_MAX = 80
const val SIGNUP_NOTE_MAX = 300
const val TOPICS_MAX = 40

/**
 * A Bangladeshi mobile number: eleven digits, 01, then an operator digit 3-9.
 *
 * Narrow on purpose, and narrow in the RULES too. The pattern does two jobs:
 * it tells somebody they mistyped, and it bounds the space of document ids an
 * open endpoint can create. Widening it is a decision to take in both places,
 * knowingly.
 */
val PHONE_RE = Regex("^01[3-9][0-9]{8}$")

/** 01712-345678, +8801712345678, 8801712345678 -> 01712345678. */
fun normalisePhone(raw: String): String {
    val digits = raw.filter { it.isDigit() }
    if (digits.startsWith("880")) return "0" + digits.drop(3)
    if (digits.length == 10 && digits.startsWith("1")) return "0$digits"
    return digits
}

/**
 * The address of a request: the number and the course, joined.
 *
 * Derived, not random, and the rules check the derivation -- that is what
 * makes one request per course per number a fact rather than a hope.
 */
fun signupId(phone: String, courseId: String): String =
    "${normalisePhone(phone)}_$courseId"

class PublicCoursesRepository(
    private val db: FirebaseFirestore = Schools.db,
) {
    private fun school() = db.collection("schools").document(Schools.id)

    /**
     * NOT AdminRepository's stamp(). That one drops empty strings, which is
     * right for a document whose optional fields may simply be absent and
     * WRONG here: the rules check `summary is string` and `fee is string`, so
     * a course saved with no summary would have the field stripped on the way
     * out and be refused by the database with nothing on screen to explain
     * it. Every key this writes is a key the rules expect to find.
     */
    private fun stamp(data: Map<String, Any?>) =
        data + ("updatedAt" to FieldValue.serverTimestamp())

    // -----------------------------------------------------------------------
    // courses

    suspend fun listCourses(): List<Course> {
        val snap = school().collection("publicCourses").get().await()
        @Suppress("UNCHECKED_CAST")
        return snap.documents.map { d ->
            Course(
                courseId = d.id,
                title = d.getString("title").orEmpty(),
                titleBn = d.getString("titleBn").orEmpty(),
                level = d.getString("level").orEmpty(),
                duration = d.getString("duration").orEmpty(),
                summary = d.getString("summary").orEmpty(),
                topics = (d.get("topics") as? List<String>).orEmpty(),
                fee = d.getString("fee").orEmpty(),
                order = d.getLong("order") ?: 0,
                open = d.getBoolean("open") ?: true,
            )
        }.sortedWith(compareBy({ it.order }, { it.title }))
    }

    suspend fun saveCourse(c: Course): String {
        val id = c.courseId.ifEmpty { school().collection("publicCourses").document().id }
        school().collection("publicCourses").document(id).set(
            stamp(
                mapOf(
                    "title" to c.title.trim(),
                    "titleBn" to c.titleBn.trim(),
                    "level" to c.level.trim(),
                    "duration" to c.duration.trim(),
                    "summary" to c.summary.trim(),
                    "topics" to c.topics.map { it.trim() }.filter { it.isNotEmpty() }.take(TOPICS_MAX),
                    "fee" to c.fee.trim(),
                    "order" to maxOf(0L, c.order),
                    "open" to c.open,
                ),
            ),
        ).awaitWrite()
        return id
    }

    suspend fun deleteCourse(courseId: String) {
        school().collection("publicCourses").document(courseId).delete().awaitWrite()
    }

    // -----------------------------------------------------------------------
    // batches

    suspend fun listBatches(): List<Batch> {
        val snap = school().collection("publicBatches").get().await()
        @Suppress("UNCHECKED_CAST")
        return snap.documents.map { d ->
            Batch(
                batchId = d.id,
                courseId = d.getString("courseId").orEmpty(),
                name = d.getString("name").orEmpty(),
                days = (d.get("days") as? List<String>).orEmpty(),
                time = d.getString("time").orEmpty(),
                startDate = d.getString("startDate").orEmpty(),
                seats = d.getLong("seats") ?: 0,
                order = d.getLong("order") ?: 0,
                open = d.getBoolean("open") ?: true,
            )
        }.sortedWith(compareBy({ it.order }, { it.name }))
    }

    suspend fun saveBatch(b: Batch): String {
        val id = b.batchId.ifEmpty { school().collection("publicBatches").document().id }
        school().collection("publicBatches").document(id).set(
            stamp(
                mapOf(
                    "courseId" to b.courseId,
                    "name" to b.name.trim(),
                    // Stored in week order however they were ticked, so the
                    // page never has to sort them to print them.
                    "days" to DAY_CODES.filter { it in b.days },
                    "time" to b.time.trim(),
                    "startDate" to b.startDate,
                    "seats" to maxOf(0L, b.seats),
                    "order" to maxOf(0L, b.order),
                    "open" to b.open,
                ),
            ),
        ).awaitWrite()
        return id
    }

    suspend fun deleteBatch(batchId: String) {
        school().collection("publicBatches").document(batchId).delete().awaitWrite()
    }

    // -----------------------------------------------------------------------
    // the queue

    /** The office's list. ADMIN and OFFICE only -- the rules see to that. */
    suspend fun listSignups(): List<Signup> {
        val snap = school().collection("courseSignups").get().await()
        return snap.documents.map { d ->
            Signup(
                signupId = d.id,
                name = d.getString("name").orEmpty(),
                phone = d.getString("phone").orEmpty(),
                email = d.getString("email").orEmpty(),
                courseId = d.getString("courseId").orEmpty(),
                batchId = d.getString("batchId").orEmpty(),
                grade = d.getString("grade").orEmpty(),
                note = d.getString("note").orEmpty(),
                status = runCatching {
                    SignupStatus.valueOf(d.getString("status").orEmpty())
                }.getOrDefault(SignupStatus.NEW),
            )
        }.sortedWith(compareBy({ it.status.ordinal }, { it.name }))
    }

    suspend fun setSignupStatus(id: String, status: SignupStatus) {
        school().collection("courseSignups").document(id)
            .set(stamp(mapOf("status" to status.name)), com.google.firebase.firestore.SetOptions.merge())
            .awaitWrite()
    }

    /**
     * Throw a request away. ADMIN only, by the rules.
     *
     * It is also the only way to let somebody send a second one: the address
     * is their number and the course, and a create on an address that already
     * exists is refused.
     */
    suspend fun deleteSignup(id: String) {
        school().collection("courseSignups").document(id).delete().awaitWrite()
    }
}

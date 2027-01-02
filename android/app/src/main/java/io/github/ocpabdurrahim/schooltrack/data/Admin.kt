package io.github.ocpabdurrahim.schooltrack.data

import com.google.firebase.Timestamp
import com.google.firebase.firestore.AggregateSource
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.SetOptions

/**
 * Everything that WRITES people and reference data, mirroring the web app's
 * data/admin.ts.
 *
 * Every write must carry updatedAt == request.time, which is what the rules'
 * `stamped()` checks. Hence [stamp] below: forget it and the rules reject the
 * write, which is the point — a client that forgets fails loudly rather than
 * writing a record nobody can date.
 *
 * Nothing here deletes. A student leaves (status I), a member loses access
 * (active false), a section is retired (active false).
 */

data class SchoolSettings(
    val instituteName: String = "My School",
    val instituteNameBn: String? = null,
    val sessionLabel: String? = null,
    val address: String? = null,
    val addressBn: String? = null,
    val eiin: String? = null,
    val headTeacher: String? = null,
    val weekendDays: List<String> = listOf("FRI", "SAT"),
    val attendanceAutoResetJan1: Boolean = true,
    val attendanceStartDate: String? = null,
    val femaleScholarshipEnabled: Boolean = false,
    val femaleScholarshipFrom: String? = null,
)

data class ClassRow(
    override val classId: String,
    val className: String,
    val section: String,
    val displayName: String,
    val sortOrder: Long,
    val active: Boolean,
    /** Who takes this section's first period, and so its register: one
     *  lowercase address, read by the Firestore rule off this same document.
     *  Empty means nobody is named, and then only an administrator can take
     *  the register. See ClassTeacher.kt. */
    override val classTeacher: String = "",
) : TaughtClass

/**
 * A member of staff, as the register holds them.
 *
 * The twin of StaffRow in web/src/data/admin.ts, field for field, and the
 * shape follows the APEX staff table this school already keeps so that one
 * record reads the same in both systems.
 *
 * Three of these are worth a word.
 *
 *   [email] IS OPTIONAL AND GRANTS NOTHING. Being in the staff register is
 *   not having a login. Access comes only from members/{email}, written on
 *   the Users screen; an email here is an address to reach somebody on, which
 *   is why it may be left empty for the caretaker who has none.
 *
 *   [subjectName] IS DESCRIPTIVE, NOT A PERMISSION. It says what somebody
 *   teaches, for the staff list and a routine. What a teacher may actually
 *   enter MARKS for is the `teaches` list on their member document, keyed by
 *   email and checked by the Firestore rule -- see Teaching.kt. Writing
 *   "English" here does not let anybody near an English mark sheet.
 *
 *   [payGrade], [joinScale], [payScale] and [increments] are a POSITION ON A
 *   LADDER rather than loose numbers: the scale gives a starting basic, the
 *   increments climb it, and StaffScale.kt turns the three into a basic.
 */
data class StaffRow(
    val staffId: String,
    val fullName: String,
    val designation: String? = null,
    val mobileNo: String? = null,
    val staffStatus: String = "ACTIVE",
    val joinDate: String? = null,

    // who they are on paper
    /** The MPO index number, as quoted: "N9000001". */
    val indexNo: String? = null,
    val pdsId: String? = null,
    /** The name in Bangla, for a letter or a certificate. */
    val fullNameBn: String? = null,

    // the job
    val staffType: String? = null,
    /** What they teach, in words. NOT what they may enter marks for. */
    val subjectName: String? = null,

    // pay, as a position on a scale -- see StaffScale.kt
    /** The national pay grade, 1 to 20, as the number people say. */
    val payGrade: String? = null,
    /** The scale they joined on, e.g. "16000-38640". */
    val joinScale: String? = null,
    /** The scale they are on now, if they have moved. */
    val payScale: String? = null,
    /** How many annual increments have been given. */
    val increments: Int = 0,

    // how to reach them
    /** Optional, and it grants no access at all. See the note above. */
    val email: String? = null,
    val address: String? = null,
    val homeDistrict: String? = null,

    // personal
    val dob: String? = null,
    val gender: String? = null,
    val bloodGroup: String? = null,
    val nid: String? = null,
    /** For paying a salary into. Visible to ADMIN, ACCOUNTS and OFFICE only. */
    val bankAccount: String? = null,
)

data class MemberRow(
    val email: String,
    val name: String,
    val role: String,
    val active: Boolean,
    /** A TEACHER's papers, each "classId|subjectId". See Teaching.kt. */
    val teaches: List<String> = emptyList(),
)

data class GuardianRow(
    val email: String,
    val name: String,
    val studentIds: List<String>,
    val active: Boolean,
)

val ROLES = listOf("ADMIN", "HEAD_TEACHER", "CLASS_TEACHER", "TEACHER", "ACCOUNTS", "OFFICE")

val STAFF_STATUS = listOf("ACTIVE", "ON_LEAVE", "LEFT")
val STAFF_TYPES = listOf("TEACHING", "NON_TEACHING")

class AdminRepository(
    private val db: FirebaseFirestore = Schools.db,
) {
    private fun school() = db.collection("schools").document(Schools.id)

    /** The rules require updatedAt == request.time on every write. */
    private fun stamp(data: Map<String, Any?>) =
        data.filterValues { it != null && it != "" } + ("updatedAt" to FieldValue.serverTimestamp())

    // -----------------------------------------------------------------------
    // settings

    suspend fun getSettings(): SchoolSettings? {
        val d = try {
            school().collection("settings").document("school").get().await()
        } catch (_: Exception) {
            return null   // a guardian may not read settings; the caller copes
        }
        if (!d.exists()) return null

        @Suppress("UNCHECKED_CAST")
        return SchoolSettings(
            instituteName = d.getString("instituteName") ?: "My School",
            instituteNameBn = d.getString("instituteNameBn"),
            sessionLabel = d.getString("sessionLabel"),
            address = d.getString("address"),
            addressBn = d.getString("addressBn"),
            eiin = d.getString("eiin"),
            headTeacher = d.getString("headTeacher"),
            weekendDays = (d.get("weekendDays") as? List<String>) ?: listOf("FRI", "SAT"),
            attendanceAutoResetJan1 = d.getBoolean("attendanceAutoResetJan1") ?: true,
            attendanceStartDate = d.getString("attendanceStartDate"),
            femaleScholarshipEnabled = d.getBoolean("femaleScholarshipEnabled") ?: false,
            femaleScholarshipFrom = d.getString("femaleScholarshipFrom"),
        )
    }

    suspend fun saveSettings(s: SchoolSettings) {
        val cleanStart = s.attendanceStartDate?.trim()
            ?.takeIf { Regex("^\\d{4}-\\d{2}-\\d{2}$").matches(it) }
        val cleanSchFrom = s.femaleScholarshipFrom?.trim()
            ?.takeIf { Regex("^\\d{4}$").matches(it) }
        school().collection("settings").document("school").set(
            stamp(
                mapOf(
                    "instituteName" to s.instituteName.trim(),
                    "instituteNameBn" to s.instituteNameBn?.trim()?.ifBlank { null },
                    "sessionLabel" to s.sessionLabel,
                    "address" to s.address,
                    "addressBn" to s.addressBn?.trim()?.ifBlank { null },
                    "eiin" to s.eiin,
                    "headTeacher" to s.headTeacher,
                    "weekendDays" to s.weekendDays,
                    "attendanceAutoResetJan1" to s.attendanceAutoResetJan1,
                    "attendanceStartDate" to (cleanStart ?: FieldValue.delete()),
                    "femaleScholarshipEnabled" to s.femaleScholarshipEnabled,
                    "femaleScholarshipFrom" to (cleanSchFrom ?: FieldValue.delete()),
                ),
            ),
            SetOptions.merge(),
        ).awaitWrite()
    }

    // -----------------------------------------------------------------------
    // ids
    //
    // In a transaction, because the rules let a counter move only forwards and
    // only by one: two people adding a student at the same moment must not
    // land on the same number.

    private suspend fun nextNumber(counter: String): String {
        val ref = school().collection("counters").document(counter)
        return db.runTransaction { tx ->
            val snap = tx.get(ref)
            val next = if (snap.exists()) (snap.getLong("next") ?: 1L) else 1L
            tx.set(ref, mapOf("next" to next + 1), SetOptions.merge())
            next.toString()
        }.await()
    }

    // -----------------------------------------------------------------------
    // classes

    /**
     * Carries out a promotion plan.
     *
     * One batch: forty children change class and roll number together, or none
     * of them do. A promotion half-written would be far worse than one not
     * written at all — a class where some rolls are next year's and some are
     * last year's is not something a teacher could unpick.
     *
     * Only the students actually moving are touched. Somebody staying down is
     * left exactly as they are rather than written back unchanged, so their
     * record keeps the date it last really changed.
     */
    suspend fun carryOutPromotion(
        moves: List<Move>,
        classes: List<ClassRow>,
        targetSession: String? = null,
    ): Pair<Int, Int> {
        val batch = db.batch()
        val nextSession = targetSession?.trim().orEmpty()
        var promoted = 0
        var archived = 0

        for (m in moves) {
            val ref = school().collection("students").document(m.studentId)
            when {
                m.what == What.ARCHIVED -> {
                    // 'I' is the status every listing already filters on, so an
                    // archived student drops out of registers, mark entry and
                    // fee collection without anything else having to know
                    // about leaving.
                    val fields = if (m.archiveStatus == "Pending") {
                        mapOf("status" to "I", "studentStatus" to "Pending")
                    } else {
                        mapOf("status" to "I")
                    }
                    batch.set(ref, stamp(fields), SetOptions.merge())
                    archived += 1
                }
                m.what == What.UP && m.toClassId != null && m.toRoll != null -> {
                    val into = classes.firstOrNull { it.classId == m.toClassId } ?: continue
                    val fields = buildMap<String, Any> {
                        put("classId", into.classId)
                        put("className", into.className)
                        put("section", into.section)
                        put("rollNo", m.toRoll.toLong())
                        put("newAdmission", false)
                        if (nextSession.isNotEmpty()) put("session", nextSession)
                    }
                    batch.set(ref, stamp(fields), SetOptions.merge())
                    promoted += 1
                }
                m.what == What.APPENDED && m.toRoll != null -> {
                    val fields = buildMap<String, Any> {
                        put("rollNo", m.toRoll.toLong())
                        put("newAdmission", false)
                        if (nextSession.isNotEmpty()) put("session", nextSession)
                    }
                    batch.set(ref, stamp(fields), SetOptions.merge())
                }
            }
        }

        batch.commit().awaitWrite()
        return promoted to archived
    }

    suspend fun resolvePendingStudents(
        moves: List<PendingMove>,
        classes: List<ClassRow>,
        targetSession: String? = null,
    ): Pair<Int, Int> {
        val activeMoves = moves.filter {
            it.action != PendingDecision.KEEP && !it.toClassId.isNullOrBlank() && it.toRoll != null
        }
        if (activeMoves.isEmpty()) return 0 to 0

        val batch = db.batch()
        val nextSession = targetSession?.trim().orEmpty()
        var promoted = 0
        var restored = 0

        for (m in activeMoves) {
            val into = classes.firstOrNull { it.classId == m.toClassId } ?: continue
            val roll = m.toRoll ?: continue
            val fields = buildMap<String, Any> {
                put("classId", into.classId)
                put("className", into.className)
                put("section", into.section)
                put("rollNo", roll.toLong())
                put("status", "A")
                put("studentStatus", "Running")
                put("newAdmission", false)
                if (nextSession.isNotEmpty()) put("session", nextSession)
            }
            batch.set(
                school().collection("students").document(m.studentId),
                stamp(fields),
                SetOptions.merge(),
            )
            if (m.action == PendingDecision.PROMOTE) promoted += 1 else restored += 1
        }

        batch.commit().awaitWrite()
        return promoted to restored
    }

    /**
     * Moves or demotes one student into a chosen class and roll number
     * mid-year, marking them as continuing (`newAdmission = false`) without
     * altering past exam marks or fee receipts.
     */
    suspend fun moveStudentClass(studentId: String, into: ClassRow, rollNo: Int) {
        school().collection("students").document(studentId).set(
            stamp(
                mapOf(
                    "classId" to into.classId,
                    "className" to into.className,
                    "section" to into.section,
                    "rollNo" to rollNo.toLong(),
                    "newAdmission" to false,
                ),
            ),
            SetOptions.merge(),
        ).awaitWrite()
    }

    suspend fun listAllClasses(): List<ClassRow> =
        school().collection("classes").orderBy("sortOrder").get().await().documents.map {
            ClassRow(
                classId = it.id,
                className = it.getString("className").orEmpty(),
                section = it.getString("section").orEmpty(),
                displayName = it.getString("displayName") ?: it.id,
                sortOrder = it.getLong("sortOrder") ?: 0,
                active = it.getBoolean("active") ?: true,
                classTeacher = it.getString("classTeacher").orEmpty(),
            )
        }

    suspend fun saveClass(c: ClassRow) {
        val cleanClass = c.className.trim()
        val cleanSection = c.section.trim()
        val displayName = c.displayName.ifBlank { formatClassLabel(cleanClass, cleanSection) }
        school().collection("classes").document(c.classId).set(
            stamp(
                mapOf(
                    "className" to cleanClass,
                    "displayName" to displayName,
                    "sortOrder" to c.sortOrder,
                    "active" to c.active,
                ),
            ) + mapOf(
                "section" to cleanSection,
                // Appended AFTER stamp(), which drops empty strings: clearing
                // the class teacher has to reach Firestore as "", or merge()
                // would leave the old name in place and the register would
                // stay with somebody who no longer takes it. Folded, because
                // the rule compares it with the signed-in address.
                "classTeacher" to c.classTeacher.trim().lowercase(),
            ),
            SetOptions.merge(),
        ).awaitWrite()

        val stale = school().collection("students").whereEqualTo("classId", c.classId).get().await()
            .documents.filter { d ->
                (d.getString("className") ?: "") != cleanClass ||
                    (d.getString("section") ?: "") != cleanSection
            }
        for (chunk in stale.chunked(400)) {
            val batch = db.batch()
            for (d in chunk) {
                batch.set(
                    d.reference,
                    mapOf(
                        "className" to cleanClass,
                        "section" to cleanSection,
                        "updatedAt" to FieldValue.serverTimestamp(),
                    ),
                    SetOptions.merge(),
                )
            }
            batch.commit().awaitWrite()
        }
    }

    /**
     * What still points at a class, so the screen can say why it will not go.
     *
     * Counted rather than fetched: a section of eighty would otherwise be read
     * in full to answer a yes-or-no question. Students include those who have
     * LEFT — their record still carries the classId and their results still
     * have to be readable years later.
     */
    suspend fun classUse(classId: String): ClassUse {
        suspend fun of(name: String): Int =
            school().collection(name).whereEqualTo("classId", classId)
                .count().get(AggregateSource.SERVER).await().count.toInt()

        // The routine lives on the EXAM document as an array, so it is read
        // rather than counted. There is one per exam and a school has a
        // handful.
        val routine = school().collection("exams").get().await().documents.sumOf { d ->
            @Suppress("UNCHECKED_CAST")
            val entries = (d.get("routine") as? List<Map<String, Any?>>).orEmpty()
            entries.count { it["classId"] == classId }
        }

        return ClassUse(
            students = of("students"),
            results = of("results"),
            attendance = of("attendanceMarks"),
            routine = routine,
        )
    }

    /**
     * Removes a class outright.
     *
     * The caller establishes that nothing points at it — canRemoveClass() —
     * and the rules permit the delete to an ADMIN. Nothing cascades on
     * purpose: a delete that took records with it is how a mis-click empties
     * a school.
     */
    suspend fun removeClass(classId: String) {
        school().collection("classes").document(classId).delete().awaitWrite()
    }

    // -----------------------------------------------------------------------
    // emptying the school — see Reset.kt for what is cleared and why

    /** How many documents each collection holds, counted rather than fetched. */
    suspend fun countCollections(names: List<String>): Map<String, Int> =
        names.associateWith { n ->
            try {
                school().collection(n).count().get(AggregateSource.SERVER).await().count.toInt()
            } catch (_: Exception) {
                // A collection this account may not read counts as unknown
                // rather than failing the whole screen. An ADMIN reads all.
                0
            }
        }

    /**
     * Opens the fifteen-minute window in which the rules allow deletes.
     *
     * Arming is a deliberate, recorded write — that is the point of it.
     * Outside the window nothing here can be deleted that could not be
     * deleted before the reset feature existed.
     */
    suspend fun armReset(by: String) {
        school().collection("settings").document("reset").set(
            mapOf(
                "armed" to true,
                "armedAt" to FieldValue.serverTimestamp(),
                "armedBy" to by,
                "updatedAt" to FieldValue.serverTimestamp(),
            ),
        ).await()
    }

    /** Shuts the window again, which the reset does as soon as it is finished. */
    suspend fun disarmReset() {
        school().collection("settings").document("reset").set(
            mapOf(
                "armed" to false,
                "armedAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp(),
            ),
        ).await()
    }

    /**
     * Firestore values as JSON, tagged so the types JSON cannot hold survive.
     *
     * THE SAME SHAPE tools/reset-values.mjs writes and the web downloads, so a
     * backup taken on the phone can be put back with
     * `node reset-school.mjs --restore=<file>`. A timestamp written straight
     * to JSON comes back as an ordinary map, and a restore would look perfect
     * while every "last changed" was quietly wrong.
     */
    private fun toJson(value: Any?): Any? = when (value) {
        is Timestamp -> mapOf(
            "__type" to "timestamp",
            "iso" to java.time.Instant.ofEpochSecond(value.seconds, value.nanoseconds.toLong())
                .toString(),
            "nanos" to value.nanoseconds,
        )
        is List<*> -> value.map { toJson(it) }
        is Map<*, *> -> value.entries.associate { (k, v) -> k.toString() to toJson(v) }
        else -> value
    }

    /**
     * The whole school as JSON, before anything is deleted.
     *
     * EVERY collection, not only the ones going: a backup that restores a
     * school to a state it was never in is not a backup.
     */
    suspend fun backupEverything(
        names: List<String>,
        projectId: String,
        // Optional, and the same shape clearCollections already takes:
        // thirty-six collections is long enough that a silent button looks
        // like a hung one.
        onProgress: ((String, Int) -> Unit)? = null,
    ): Map<String, Any?> {
        val collections = names.associateWith { name ->
            school().collection(name).get().await().documents.map { d ->
                mapOf("id" to d.id, "data" to toJson(d.data ?: emptyMap<String, Any?>()))
            }.also { onProgress?.invoke(name, it.size) }
        }
        return mapOf(
            "school" to Schools.id,
            "projectId" to projectId,
            "takenAt" to java.time.Instant.now().toString(),
            "collections" to collections,
        )
    }

    /**
     * Deletes every document in the named collections, in batches.
     *
     * Nothing cascades and nothing is clever: it reads what is there and
     * removes it. `onProgress` is called per collection so a reset of four
     * hundred documents does not look like a frozen screen.
     */
    suspend fun clearCollections(names: List<String>, onProgress: (String, Int) -> Unit) {
        for (name in names) {
            var removed = 0
            while (true) {
                val snap = school().collection(name).limit(400).get().await()
                if (snap.isEmpty) break
                val batch = db.batch()
                snap.documents.forEach { batch.delete(it.reference) }
                batch.commit().await()
                removed += snap.size()
            }
            onProgress(name, removed)
        }
    }

    // -----------------------------------------------------------------------
    // students

    /**
     * className and section are written onto the student as well as classId:
     * deliberate duplication, because every list and the ID card show the class
     * beside the name.
     */
    suspend fun saveStudent(s: StudentDetail, classes: List<ClassRow>): String {
        if (s.studentId.isBlank() && !OfflineSync.currentlyOnline()) {
            return OfflineSync.enqueueCreateStudent(s, classes)
        }
        return try {
            saveStudentOnServer(s, classes)
        } catch (e: Exception) {
            if (s.studentId.isBlank() && OfflineSync.isNetworkError(e)) {
                OfflineSync.enqueueCreateStudent(s, classes)
            } else {
                throw e
            }
        }
    }

    internal suspend fun saveStudentOnServer(s: StudentDetail, classes: List<ClassRow>): String {
        val cls = classes.firstOrNull { it.classId == s.classId }
        val studentId = s.studentId.ifBlank { nextNumber("students") }
        val resolvedStatus = normalStudentStatus(s.status, s.studentStatus)

        school().collection("students").document(studentId).set(
            stamp(
                mapOf(
                    "fullName" to s.fullName.trim(),
                    "fullNameBn" to (
                        if (s.studentId.isNotEmpty() && s.fullNameBn.isNullOrBlank()) {
                            com.google.firebase.firestore.FieldValue.delete()
                        } else {
                            s.fullNameBn?.trim()?.ifBlank { null }
                        }
                        ),
                    "rollNo" to s.rollNo,
                    "regNo" to s.regNo,
                    "classId" to s.classId,
                    "className" to (cls?.className ?: s.className),
                    "groupName" to s.groupName,
                    "religion" to s.religion,
                    "privilege" to normalPrivilege(s.privilege),
                    "optionalSubjectId" to s.optionalSubjectId,
                    "gender" to s.gender,
                    "dob" to s.dob,
                    "fatherName" to s.fatherName,
                    "motherName" to s.motherName,
                    "bloodGroup" to s.bloodGroup,
                    "mobileNo" to s.mobileNo,
                    "session" to (
                        if (s.studentId.isNotEmpty() && s.session.isNullOrBlank()) FieldValue.delete()
                        else s.session?.trim().orEmpty()
                        ),
                    "studentStatus" to resolvedStatus,
                    "status" to legacyStatusFor(resolvedStatus),
                ),
            ) + mapOf("section" to (cls?.section ?: s.section).trim()),
            SetOptions.merge(),
        ).awaitWrite()

        return studentId
    }

    /**
     * Updates only a student's Bangla name (`fullNameBn`), leaving all other
     * fields untouched. A blank value removes the field so auto-transliteration
     * applies again.
     */
    suspend fun saveStudentBanglaName(studentId: String, fullNameBn: String) {
        val clean = fullNameBn.trim()
        val value: Any = if (clean.isEmpty()) FieldValue.delete() else clean
        school().collection("students").document(studentId).set(
            stamp(mapOf("fullNameBn" to value)),
            SetOptions.merge(),
        ).awaitWrite()
    }

    // -----------------------------------------------------------------------
    // staff

    suspend fun listStaff(): List<StaffRow> =
        school().collection("staff").orderBy("fullName").get().await().documents.map {
            StaffRow(
                staffId = it.id,
                fullName = it.getString("fullName").orEmpty(),
                designation = it.getString("designation"),
                mobileNo = it.getString("mobileNo"),
                staffStatus = it.getString("staffStatus") ?: "ACTIVE",
                joinDate = it.getString("joinDate"),
                indexNo = it.getString("indexNo"),
                pdsId = it.getString("pdsId"),
                fullNameBn = it.getString("fullNameBn"),
                staffType = it.getString("staffType"),
                subjectName = it.getString("subjectName"),
                payGrade = it.getString("payGrade"),
                joinScale = it.getString("joinScale"),
                payScale = it.getString("payScale"),
                increments = it.getLong("increments")?.toInt() ?: 0,
                email = it.getString("email"),
                address = it.getString("address"),
                homeDistrict = it.getString("homeDistrict"),
                dob = it.getString("dob"),
                gender = it.getString("gender"),
                bloodGroup = it.getString("bloodGroup"),
                nid = it.getString("nid"),
                bankAccount = it.getString("bankAccount"),
            )
        }

    /**
     * Writes a staff record.
     *
     * BLANKING A FIELD CLEARS IT. [stamp] drops empty strings so that a merge
     * cannot erase a good value with nothing -- right for a half-filled
     * import, wrong for a form somebody is correcting. With twenty fields on
     * the record, "I took out the wrong index number and it came back" is a
     * bug the office would hit in the first week. So an empty box here is an
     * instruction: FieldValue.delete() takes the field off the document,
     * rather than writing a null and leaving the record full of them.
     *
     * The web twin does the same, in the same words.
     */
    suspend fun saveStaff(s: StaffRow): String {
        val staffId = s.staffId.ifBlank { nextNumber("staff") }

        /** A blank box clears the field. */
        fun orClear(v: String?): Any =
            if (v.isNullOrBlank()) FieldValue.delete() else v.trim()

        school().collection("staff").document(staffId).set(
            stamp(
                mapOf(
                    "fullName" to s.fullName.trim(),
                    "staffStatus" to s.staffStatus,

                    "designation" to orClear(s.designation),
                    "mobileNo" to orClear(s.mobileNo),
                    "joinDate" to orClear(s.joinDate),

                    "indexNo" to orClear(cleanIndexNo(s.indexNo)),
                    "pdsId" to orClear(s.pdsId),
                    "fullNameBn" to orClear(s.fullNameBn),

                    "staffType" to orClear(s.staffType),
                    "subjectName" to orClear(s.subjectName),

                    "payGrade" to orClear(s.payGrade),
                    "joinScale" to orClear(canonicalScale(s.joinScale)),
                    "payScale" to orClear(canonicalScale(s.payScale)),
                    "increments" to if (s.increments > 0) s.increments else FieldValue.delete(),

                    "email" to orClear(s.email?.trim()?.lowercase()),
                    "address" to orClear(s.address),
                    "homeDistrict" to orClear(s.homeDistrict),

                    "dob" to orClear(s.dob),
                    "gender" to orClear(s.gender),
                    "bloodGroup" to orClear(s.bloodGroup),
                    "nid" to orClear(s.nid),
                    "bankAccount" to orClear(s.bankAccount),
                ),
            ),
            SetOptions.merge(),
        ).awaitWrite()
        return staffId
    }

    suspend fun getMyStaffProfile(email: String): StaffRow? {
        val addr = email.trim().lowercase()
        if (addr.isEmpty()) return null
        val doc = school().collection("staff")
            .whereEqualTo("email", addr)
            .limit(1)
            .get().await().documents.firstOrNull() ?: return null
        return StaffRow(
            staffId = doc.id,
            fullName = doc.getString("fullName").orEmpty(),
            designation = doc.getString("designation"),
            mobileNo = doc.getString("mobileNo"),
            staffStatus = doc.getString("staffStatus") ?: "ACTIVE",
            joinDate = doc.getString("joinDate"),
            indexNo = doc.getString("indexNo"),
            pdsId = doc.getString("pdsId"),
            fullNameBn = doc.getString("fullNameBn"),
            staffType = doc.getString("staffType"),
            subjectName = doc.getString("subjectName"),
            payGrade = doc.getString("payGrade"),
            joinScale = doc.getString("joinScale"),
            payScale = doc.getString("payScale"),
            increments = doc.getLong("increments")?.toInt() ?: 0,
            email = doc.getString("email"),
            address = doc.getString("address"),
            homeDistrict = doc.getString("homeDistrict"),
            dob = doc.getString("dob"),
            gender = doc.getString("gender"),
            bloodGroup = doc.getString("bloodGroup"),
            nid = doc.getString("nid"),
            bankAccount = doc.getString("bankAccount"),
        )
    }

    suspend fun saveMyStaffProfile(s: StaffRow) {
        fun orClear(v: String?): Any =
            if (v.isNullOrBlank()) FieldValue.delete() else v.trim()
        school().collection("staff").document(s.staffId).set(
            stamp(
                mapOf(
                    "fullName" to s.fullName.trim(),
                    "fullNameBn" to orClear(s.fullNameBn),
                    "mobileNo" to orClear(s.mobileNo),
                    "address" to orClear(s.address),
                    "homeDistrict" to orClear(s.homeDistrict),
                    "dob" to orClear(s.dob),
                    "gender" to orClear(s.gender),
                    "bloodGroup" to orClear(s.bloodGroup),
                    "nid" to orClear(s.nid),
                    "bankAccount" to orClear(s.bankAccount),
                    "subjectName" to orClear(s.subjectName),
                ),
            ),
            SetOptions.merge(),
        ).awaitWrite()
    }

    suspend fun saveMyMemberName(email: String, name: String) {
        val addr = email.trim().lowercase()
        school().collection("members").document(addr).set(
            stamp(mapOf("name" to name.trim())),
            SetOptions.merge(),
        ).awaitWrite()
    }

    // -----------------------------------------------------------------------
    // who may sign in

    suspend fun listMembers(): List<MemberRow> =
        school().collection("members").orderBy("name").get().await().documents
            .filter { it.getBoolean("deleted") != true }
            .map {
                @Suppress("UNCHECKED_CAST")
                MemberRow(
                    email = it.id,
                    name = it.getString("name") ?: it.id,
                    role = it.getString("role").orEmpty(),
                    active = it.getBoolean("active") ?: false,
                    teaches = (it.get("teaches") as? List<String>).orEmpty(),
                )
            }

    suspend fun saveMember(m: MemberRow) {
        val email = m.email.trim().lowercase()
        school().collection("members").document(email).set(
            stamp(
                mapOf(
                    "email" to email,
                    "name" to m.name.trim(),
                    "role" to m.role,
                    "active" to m.active,
                    "deleted" to false,
                ),
            ) + (
                // Written explicitly, and emptied when the role is not
                // TEACHER: merge() would otherwise leave a demoted
                // administrator's old papers lying on the record. An empty
                // list must survive `stamp`, which drops empty strings but
                // not empty lists.
                "teaches" to if (m.role == "TEACHER" || m.role == "CLASS_TEACHER") m.teaches else emptyList()
            ),
            SetOptions.merge(),
        ).awaitWrite()
    }

    /**
     * Removes a staff member from sign-in access while keeping their name on
     * past attendance/audit history (`deleted = true`, `active = false`).
     */
    suspend fun removeMember(email: String) {
        val addr = email.trim().lowercase()
        school().collection("members").document(addr).set(
            stamp(
                mapOf(
                    "email" to addr,
                    "active" to false,
                    "deleted" to true,
                ),
            ) + ("teaches" to emptyList<String>()),
            SetOptions.merge(),
        ).awaitWrite()
    }

    suspend fun listGuardians(): List<GuardianRow> =
        school().collection("guardians").orderBy("name").get().await().documents
            .filter { it.getBoolean("deleted") != true }
            .map {
                @Suppress("UNCHECKED_CAST")
                GuardianRow(
                    email = it.id,
                    name = it.getString("name") ?: it.id,
                    studentIds = (it.get("studentIds") as? List<String>).orEmpty(),
                    active = it.getBoolean("active") ?: false,
                )
            }

    suspend fun saveGuardian(g: GuardianRow) {
        val email = g.email.trim().lowercase()
        school().collection("guardians").document(email).set(
            stamp(
                mapOf(
                    "email" to email,
                    "name" to g.name.trim(),
                    "studentIds" to g.studentIds,
                    "active" to g.active,
                    "deleted" to false,
                ),
            ),
            SetOptions.merge(),
        ).awaitWrite()
    }

    /** Removes a parent/guardian from sign-in access (`active = false`, `deleted = true`). */
    suspend fun removeGuardian(email: String) {
        val addr = email.trim().lowercase()
        school().collection("guardians").document(addr).set(
            stamp(
                mapOf(
                    "email" to addr,
                    "active" to false,
                    "deleted" to true,
                ),
            ) + ("studentIds" to emptyList<String>()),
            SetOptions.merge(),
        ).awaitWrite()
    }
}

/** class ids are readable rather than numeric: class-6-a, class-10-science. */
fun classIdFor(className: String, section: String): String =
    (className + "-" + section).lowercase().trim()
        .replace(Regex("[^a-z0-9]+"), "-")
        .trim('-')

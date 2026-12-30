package io.github.ocpabdurrahim.schooltrack.data

import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import kotlinx.coroutines.tasks.await

/**
 * Weekly Class Routine — the Kotlin twin of web/src/data/classroutine.ts.
 * Stored on schools/{s}/settings/classRoutine.
 */

enum class WeekDayCode(val label: String, val shortLabel: String) {
    SUN("Sunday", "Sun"),
    MON("Monday", "Mon"),
    TUE("Tuesday", "Tue"),
    WED("Wednesday", "Wed"),
    THU("Thursday", "Thu"),
    FRI("Friday", "Fri"),
    SAT("Saturday", "Sat"),
}

data class RoutinePeriod(
    val periodNo: Int,
    val label: String,
    val startTime: String,
    val endTime: String,
    val isBreak: Boolean = false,
)

data class ClassRoutineSlot(
    val day: WeekDayCode,
    val periodNo: Int,
    val classId: String,
    val subjectId: String,
    val subjectName: String,
    val teacherEmail: String = "",
    val teacherName: String = "",
    val room: String = "",
)

data class ClassRoutineDoc(
    val periods: List<RoutinePeriod> = DEFAULT_PERIODS,
    val slots: List<ClassRoutineSlot> = emptyList(),
)

val DEFAULT_PERIODS = listOf(
    RoutinePeriod(1, "1st Period", "10:00", "10:45", false),
    RoutinePeriod(2, "2nd Period", "10:45", "11:30", false),
    RoutinePeriod(3, "3rd Period", "11:30", "12:15", false),
    RoutinePeriod(4, "4th Period", "12:15", "13:00", false),
    RoutinePeriod(5, "Tiffin Break", "13:00", "13:30", true),
    RoutinePeriod(6, "5th Period", "13:30", "14:15", false),
    RoutinePeriod(7, "6th Period", "14:15", "15:00", false),
)

fun activeWeekDays(weekendDays: List<String> = listOf("FRI", "SAT")): List<WeekDayCode> {
    val off = weekendDays.map { it.trim().uppercase() }.toSet()
    val open = WeekDayCode.entries.filter { it.name !in off }
    return open.ifEmpty {
        listOf(WeekDayCode.SUN, WeekDayCode.MON, WeekDayCode.TUE, WeekDayCode.WED, WeekDayCode.THU)
    }
}

fun sortPeriods(periods: List<RoutinePeriod>): List<RoutinePeriod> =
    periods.sortedWith(compareBy<RoutinePeriod> { it.periodNo }.thenBy { it.startTime })

fun sortClassRoutineSlots(slots: List<ClassRoutineSlot>): List<ClassRoutineSlot> =
    slots.sortedWith(
        compareBy<ClassRoutineSlot> { it.day.ordinal }
            .thenBy { it.periodNo }
            .thenBy { it.classId },
    )

fun withClassSlot(routine: ClassRoutineDoc, slot: ClassRoutineSlot): ClassRoutineDoc {
    val norm = slot.copy(
        teacherEmail = slot.teacherEmail.trim().lowercase(),
        teacherName = slot.teacherName.trim(),
        room = slot.room.trim(),
    )
    return ClassRoutineDoc(
        periods = sortPeriods(routine.periods),
        slots = sortClassRoutineSlots(
            routine.slots.filterNot {
                it.day == norm.day && it.periodNo == norm.periodNo && it.classId == norm.classId
            } + norm,
        ),
    )
}

fun withoutClassSlot(
    routine: ClassRoutineDoc,
    day: WeekDayCode,
    periodNo: Int,
    classId: String,
): ClassRoutineDoc = ClassRoutineDoc(
    periods = sortPeriods(routine.periods),
    slots = sortClassRoutineSlots(
        routine.slots.filterNot { it.day == day && it.periodNo == periodNo && it.classId == classId },
    ),
)

fun findRoutineConflicts(
    slots: List<ClassRoutineSlot>,
    candidate: ClassRoutineSlot,
    classLabelFor: (String) -> String = { it },
): List<String> {
    val conflicts = mutableListOf<String>()
    val candTeacher = candidate.teacherEmail.trim().lowercase()
    val candRoom = candidate.room.trim().lowercase()

    for (s in slots) {
        if (s.day != candidate.day || s.periodNo != candidate.periodNo) continue
        if (s.classId == candidate.classId) continue

        val existingTeacher = s.teacherEmail.trim().lowercase()
        if (candTeacher.isNotEmpty() && existingTeacher == candTeacher) {
            val display = candidate.teacherName.trim().ifEmpty {
                s.teacherName.trim().ifEmpty { candTeacher }
            }
            conflicts += "$display is already assigned to ${classLabelFor(s.classId)} on ${candidate.day.label} (Period ${candidate.periodNo})."
        }

        val existingRoom = s.room.trim().lowercase()
        if (candRoom.isNotEmpty() && existingRoom == candRoom) {
            conflicts += "Room ${candidate.room.trim()} is already used by ${classLabelFor(s.classId)} on ${candidate.day.label} (Period ${candidate.periodNo})."
        }
    }
    return conflicts
}

fun teacherTimetable(slots: List<ClassRoutineSlot>, teacherEmail: String): List<ClassRoutineSlot> {
    val target = teacherEmail.trim().lowercase()
    if (target.isEmpty()) return emptyList()
    return sortClassRoutineSlots(slots.filter { it.teacherEmail.trim().lowercase() == target })
}

class ClassRoutineRepository(private val db: FirebaseFirestore = Schools.db) {
    private fun docRef() = db.collection("schools").document(Schools.id)
        .collection("settings").document("classRoutine")

    @Suppress("UNCHECKED_CAST")
    private fun parseDoc(raw: Map<String, Any?>?): ClassRoutineDoc {
        if (raw == null) return ClassRoutineDoc(DEFAULT_PERIODS, emptyList())
        val rawPeriods = (raw["periods"] as? List<Map<String, Any?>>).orEmpty()
        val periods = if (rawPeriods.isEmpty()) {
            DEFAULT_PERIODS
        } else {
            sortPeriods(
                rawPeriods.mapNotNull { m ->
                    val no = (m["periodNo"] as? Number)?.toInt() ?: return@mapNotNull null
                    RoutinePeriod(
                        periodNo = no,
                        label = m["label"] as? String ?: "Period $no",
                        startTime = m["startTime"] as? String ?: "",
                        endTime = m["endTime"] as? String ?: "",
                        isBreak = m["isBreak"] as? Boolean ?: false,
                    )
                },
            )
        }
        val rawSlots = (raw["slots"] as? List<Map<String, Any?>>).orEmpty()
        val slots = sortClassRoutineSlots(
            rawSlots.mapNotNull { m ->
                val dayName = m["day"] as? String ?: return@mapNotNull null
                val day = runCatching { WeekDayCode.valueOf(dayName.uppercase()) }.getOrNull()
                    ?: return@mapNotNull null
                val periodNo = (m["periodNo"] as? Number)?.toInt() ?: return@mapNotNull null
                ClassRoutineSlot(
                    day = day,
                    periodNo = periodNo,
                    classId = m["classId"] as? String ?: return@mapNotNull null,
                    subjectId = m["subjectId"] as? String ?: return@mapNotNull null,
                    subjectName = m["subjectName"] as? String ?: "",
                    teacherEmail = m["teacherEmail"] as? String ?: "",
                    teacherName = m["teacherName"] as? String ?: "",
                    room = m["room"] as? String ?: "",
                )
            },
        )
        return ClassRoutineDoc(periods, slots)
    }

    private fun serialize(doc: ClassRoutineDoc): Map<String, Any> = mapOf(
        "periods" to doc.periods.map { p ->
            mapOf(
                "periodNo" to p.periodNo,
                "label" to p.label,
                "startTime" to p.startTime,
                "endTime" to p.endTime,
                "isBreak" to p.isBreak,
            )
        },
        "slots" to doc.slots.map { s ->
            mapOf(
                "day" to s.day.name,
                "periodNo" to s.periodNo,
                "classId" to s.classId,
                "subjectId" to s.subjectId,
                "subjectName" to s.subjectName,
                "teacherEmail" to s.teacherEmail,
                "teacherName" to s.teacherName,
                "room" to s.room,
            )
        },
        "updatedAt" to FieldValue.serverTimestamp(),
    )

    suspend fun getClassRoutine(): ClassRoutineDoc {
        val snap = docRef().get().await()
        return if (snap.exists()) parseDoc(snap.data) else ClassRoutineDoc(DEFAULT_PERIODS, emptyList())
    }

    suspend fun savePeriods(periods: List<RoutinePeriod>): ClassRoutineDoc {
        val sorted = sortPeriods(periods)
        val validNos = sorted.filterNot { it.isBreak }.map { it.periodNo }.toSet()
        return db.runTransaction { tx ->
            val snap = tx.get(docRef())
            val cur = if (snap.exists()) parseDoc(snap.data) else ClassRoutineDoc(DEFAULT_PERIODS, emptyList())
            val next = ClassRoutineDoc(sorted, cur.slots.filter { it.periodNo in validNos })
            tx.set(docRef(), serialize(next))
            next
        }.await()
    }

    suspend fun setSlot(slot: ClassRoutineSlot): ClassRoutineDoc =
        db.runTransaction { tx ->
            val snap = tx.get(docRef())
            val cur = if (snap.exists()) parseDoc(snap.data) else ClassRoutineDoc(DEFAULT_PERIODS, emptyList())
            val next = withClassSlot(cur, slot)
            tx.set(docRef(), serialize(next))
            next
        }.await()

    suspend fun dropSlot(day: WeekDayCode, periodNo: Int, classId: String): ClassRoutineDoc =
        db.runTransaction { tx ->
            val snap = tx.get(docRef())
            val cur = if (snap.exists()) parseDoc(snap.data) else ClassRoutineDoc(DEFAULT_PERIODS, emptyList())
            val next = withoutClassSlot(cur, day, periodNo, classId)
            tx.set(docRef(), serialize(next))
            next
        }.await()
}

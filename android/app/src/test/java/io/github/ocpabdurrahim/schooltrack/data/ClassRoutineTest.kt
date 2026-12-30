package io.github.ocpabdurrahim.schooltrack.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ClassRoutineTest {
    private fun slot(
        day: WeekDayCode = WeekDayCode.SUN,
        periodNo: Int = 1,
        classId: String = "c6a",
        subjectId: String = "BAN1",
        subjectName: String = "Bangla 1st Paper",
        teacherEmail: String = "akram@school.org",
        teacherName: String = "Akram Hossain",
        room: String = "101",
    ) = ClassRoutineSlot(day, periodNo, classId, subjectId, subjectName, teacherEmail, teacherName, room)

    @Test
    fun `activeWeekDays excludes weekend days`() {
        assertEquals(
            listOf(WeekDayCode.SUN, WeekDayCode.MON, WeekDayCode.TUE, WeekDayCode.WED, WeekDayCode.THU),
            activeWeekDays(listOf("FRI", "SAT")),
        )
        assertEquals(
            listOf(WeekDayCode.MON, WeekDayCode.TUE, WeekDayCode.WED, WeekDayCode.THU, WeekDayCode.FRI, WeekDayCode.SAT),
            activeWeekDays(listOf("SUN")),
        )
    }

    @Test
    fun `withClassSlot replaces slot in same cell and withoutClassSlot removes it`() {
        var doc = ClassRoutineDoc(DEFAULT_PERIODS, emptyList())
        doc = withClassSlot(doc, slot())
        doc = withClassSlot(doc, slot(subjectId = "ENG1", subjectName = "English 1st Paper"))
        assertEquals(1, doc.slots.size)
        assertEquals("ENG1", doc.slots[0].subjectId)

        doc = withoutClassSlot(doc, WeekDayCode.SUN, 1, "c6a")
        assertTrue(doc.slots.isEmpty())
    }

    @Test
    fun `findRoutineConflicts catches teacher and room clashes across sections`() {
        val existing = listOf(slot(day = WeekDayCode.MON, periodNo = 2, classId = "c7a", room = "201"))
        val clashes = findRoutineConflicts(
            existing,
            slot(day = WeekDayCode.MON, periodNo = 2, classId = "c8a", teacherEmail = "AKRAM@school.org", room = "201"),
        ) { if (it == "c7a") "Class 7 - A" else it }
        assertEquals(2, clashes.size)
        assertTrue(clashes[0].contains("Class 7 - A"))
        assertTrue(clashes[1].contains("Room 201"))

        assertTrue(findRoutineConflicts(existing, slot(day = WeekDayCode.MON, periodNo = 2, classId = "c7a", room = "201")).isEmpty())
    }

    @Test
    fun `teacherTimetable orders classes across days and periods`() {
        val slots = listOf(
            slot(day = WeekDayCode.TUE, periodNo = 3, classId = "c8a", teacherEmail = "other@school.org"),
            slot(day = WeekDayCode.TUE, periodNo = 2, classId = "c7a", teacherEmail = "akram@school.org"),
            slot(day = WeekDayCode.SUN, periodNo = 1, classId = "c6a", teacherEmail = "Akram@school.org"),
        )
        assertEquals(
            listOf("SUN:1:c6a", "TUE:2:c7a"),
            teacherTimetable(slots, "akram@school.org").map { "${it.day.name}:${it.periodNo}:${it.classId}" },
        )
    }
}

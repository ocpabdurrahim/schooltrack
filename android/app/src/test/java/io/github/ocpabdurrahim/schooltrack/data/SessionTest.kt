package io.github.ocpabdurrahim.schooltrack.data

import org.junit.Assert.assertEquals
import org.junit.Test

/** The SAME cases exist in web/src/data/session.test.ts. */
class SessionTest {

    private fun student(
        id: String,
        rollNo: Long,
        classId: String = "c9a",
        className: String = "Class 9",
        status: String = "A",
    ) = StudentDetail(
        studentId = id,
        fullName = "Student $id",
        rollNo = rollNo,
        regNo = null,
        classId = classId,
        className = className,
        section = "A",
        groupName = null,
        religion = null,
        gender = null,
        dob = null,
        fatherName = null,
        motherName = null,
        bloodGroup = null,
        mobileNo = null,
        status = status,
    )

    private fun mark(studentId: String, classId: String, rollNo: Long) = ResultRow(
        examId = "e2026",
        studentId = studentId,
        subjectId = "BANGLA",
        subjectName = "Bangla",
        marks = 80.0,
        absent = false,
        classId = classId,
        rollNo = rollNo,
        fullMarks = 100.0,
        isOptional = false,
    )

    @Test
    fun `increments single and hyphenated sessions cleanly`() {
        assertEquals("2027", nextSessionYear("2026"))
        assertEquals("2027-2028", nextSessionYear(" 2026 - 2027 "))
        assertEquals("2027", nextSessionYear("", "2027"))
        assertEquals("2027", nextSessionYear("Spring", "2027"))
    }

    @Test
    fun `extracts a 4-digit year from session labels and offers next year in pickers`() {
        assertEquals("2027", normalizeSessionYear("2027", "2026"))
        assertEquals("2027", normalizeSessionYear("2027-2028", "2026"))
        assertEquals("2026", normalizeSessionYear("invalid", "2026"))

        assertEquals(listOf("2025", "2026", "2027"), sessionPickYears("2026", null))
        assertEquals(listOf("2025", "2026", "2027", "2028"), sessionPickYears("2026", "2028"))
    }

    @Test
    fun `orders higher class numbers first so lower classes promote into cleared rooms`() {
        val ordered = topDownPromotionOrder(
            listOf(
                ClassRow("c6", "Class 6", "A", "A", 1, true),
                ClassRow("c10", "Class 10", "A", "A", 5, true),
                ClassRow("c8b", "Class 8", "B", "A", 3, true),
                ClassRow("c8a", "Class 8", "A", "A", 2, true),
                ClassRow("pg", "Playgroup", "A", "A", 0, true),
            ),
        )
        assertEquals(
            listOf("Class 10-A", "Class 8-A", "Class 8-B", "Class 6-A", "Playgroup-A"),
            ordered.map { "${it.className}-${it.section}" },
        )
    }

    @Test
    fun `copies source-year rates missing in target year without overwriting existing ones`() {
        val existing = listOf(
            StructureRow("1", "TUITION", "Class 6", "2026", 500.0),
            StructureRow("2", "TUITION", "Class 7", "2026", 600.0),
            StructureRow("3", "TUITION", "Class 7", "2027", 650.0),
            StructureRow("4", "EXAM", "Class 6", "2025", 200.0),
        )
        assertEquals(
            listOf(PlannedRate("TUITION", "Class 6", "2027", 500.0)),
            ratesToCopy(existing, "2026", "2027"),
        )
    }

    @Test
    fun `proposes Half Yearly and Annual (final) only when missing in that year`() {
        assertEquals(
            listOf(
                PlannedExam("Half Yearly 2027", "2027", 1, false),
                PlannedExam("Annual 2027", "2027", 2, true),
            ),
            defaultSessionExams("2027", emptyList()),
        )

        assertEquals(
            listOf(PlannedExam("Annual 2027", "2027", 2, true)),
            defaultSessionExams(
                "2027",
                listOf(Exam("e1", "Half Yearly 2027", "2027", "HALF-2027", false, 1L, false)),
            ),
        )
    }

    @Test
    fun `includes unmarked active students during the current session`() {
        val got = historicalCohort(
            roster = listOf(student("s1", 1), student("s2", 2)),
            marks = listOf(mark("s1", "c9a", 1)),
            fetched = emptyMap(),
            classId = "c9a",
            className = "Class 9",
            section = "A",
        )
        assertEquals(listOf("s1:1", "s2:2"), got.map { "${it.studentId}:${it.rollNo}" })
    }

    @Test
    fun `restores promoted or archived students under their exam-time roll without mixing in next year roster`() {
        val promotedFrom9 = student("s1", 4, classId = "c10a", className = "Class 10")
        val archivedFrom9 = student("s2", 12, classId = "c10a", status = "I")
        val incoming2027 = student("s99", 1, classId = "c9a")

        val got = historicalCohort(
            roster = listOf(incoming2027),
            marks = listOf(mark("s1", "c9a", 2), mark("s2", "c9a", 5)),
            fetched = mapOf("s1" to promotedFrom9, "s2" to archivedFrom9),
            classId = "c9a",
            className = "Class 9",
            section = "A",
        )

        assertEquals(
            listOf("s1:Class 9:2", "s2:Class 9:5"),
            got.map { "${it.studentId}:${it.className}:${it.rollNo}" },
        )
    }

    @Test
    fun `restores a single student sitting class and roll from their exam marks`() {
        val promoted = student("s1", 3, classId = "c9a", className = "Class 9").copy(section = "A")
        val classes = listOf(
            ClassRow("c8a", "Class 8", "A", "Class 8 - A", 8, true),
            ClassRow("c9a", "Class 9", "A", "Class 9 - A", 9, true),
        )
        val sitter = studentAsSat(
            promoted,
            listOf(mark("s1", "c8a", 7)),
            classes,
        )
        assertEquals("c8a", sitter.classId)
        assertEquals("Class 8", sitter.className)
        assertEquals("A", sitter.section)
        assertEquals(7L, sitter.rollNo)
    }

    @Test
    fun `examsForActiveSession filters out previous sessions exams`() {
        val list = listOf(
            Exam("hy27", "Half Yearly 2027", "2027", "HALF_YEARLY-2027", false, 1, false),
            Exam("an26", "Annual 2026", "2026", "ANNUAL-2026", true, 2, true),
            Exam("hy26", "Half Yearly 2026", "2026", "HALF_YEARLY-2026", true, 1, false),
        )
        assertEquals(listOf("hy27"), examsForActiveSession(list, "2027", "2027").map { it.examId })
        assertEquals(listOf("hy27"), examsForActiveSession(list, "2027-2028", "2027").map { it.examId })
    }
}

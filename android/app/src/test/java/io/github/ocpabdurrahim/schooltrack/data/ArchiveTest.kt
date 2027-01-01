package io.github.ocpabdurrahim.schooltrack.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ArchiveTest {
    private fun cls(id: String, name: String, sec: String, order: Long) =
        ClassRow(id, name, sec, "$name - $sec", order, true)

    private fun stu(id: String, roll: Long, classId: String, className: String, status: String = "A") =
        StudentDetail(id, "Student $id", roll, null, classId, className, "A", null, null, null, null, null, null, null, null, status)

    private fun mark(studentId: String, classId: String, rollNo: Long) =
        ResultRow("ex2026", studentId, "BAN1", "Bangla", 80.0, false, classId, rollNo, 100.0, false)

    @Test
    fun `collects available session years and picks previous completed session by default`() {
        val years = availableSessionYears(
            sessionLabel = "2027",
            exams = listOf(Exam("e1", "Annual", "2025", "", true), Exam("e2", "Annual", "2026", "", true)),
            structure = listOf(StructureRow("r1", "t", "Class 8", "2026", 500.0)),
            currentYear = "2026",
        )
        assertEquals(listOf("2027", "2026", "2025"), years)
        assertEquals("2026", defaultArchiveSession(years, "2027"))
    }

    @Test
    fun `reconstructs session students under exam or payment class without mixing new year`() {
        val classes = listOf(cls("c8a", "Class 8", "A", 8), cls("c9a", "Class 9", "A", 9))
        val promoted = stu("s1", 1, "c9a", "Class 9", "A")
        val pending = stu("s2", 12, "c8a", "Class 8", "I")
        val new2027 = stu("s3", 1, "c8a", "Class 8", "A")

        val got = archiveStudentsForSession(
            sessionYear = "2026",
            isCurrentSession = false,
            allStudents = listOf(promoted, pending, new2027),
            classes = classes,
            sessionMarks = listOf(mark("s1", "c8a", 5)),
            attendanceClassByStudent = mapOf("s2" to "c8a"),
        )
        assertEquals(
            listOf("s1:Class 8:5", "s2:Class 8:12"),
            got.map { "${it.studentId}:${it.className}:${it.rollNo}" },
        )
        assertTrue(got.all { it.session == "2026" })
    }

    @Test
    fun `excludes future-session 2027 students from 2026 archive even if currentSession is 2026 or attendance exists`() {
        val classes = listOf(cls("c6a", "Class 6", "A", 6))
        val y2026 = stu("s26", 1, "c6a", "Class 6").copy(session = "2026")
        val explicit2027 = stu("s27a", 2, "c6a", "Class 6").copy(session = "2027", newAdmission = false)
        val admitted2027 = stu("s27b", 3, "c6a", "Class 6").copy(admissionDate = "2027-01-05", newAdmission = false)

        val in2026 = archiveStudentsForSession(
            sessionYear = "2026",
            isCurrentSession = true,
            allStudents = listOf(y2026, explicit2027, admitted2027),
            classes = classes,
            attendanceClassByStudent = mapOf("s27a" to "c6a"),
            sessionMarks = listOf(mark("s27a", "c6a", 2).copy(marks = null, absent = false)),
        )
        assertEquals(listOf("s26"), in2026.map { it.studentId })

        val in2027 = archiveStudentsForSession(
            sessionYear = "2027",
            isCurrentSession = false,
            allStudents = listOf(y2026, explicit2027, admitted2027),
            classes = classes,
        )
        assertEquals(listOf("s27a"), in2027.map { it.studentId })

        assertEquals(
            listOf("2027", "2026"),
            availableSessionYears(students = listOf(y2026, explicit2027), currentYear = "2026"),
        )
    }

    @Test
    fun `filters multi-session receipts strictly to the selected session year`() {
        val payment = Payment(
            receiptNo = "R-20",
            studentId = "s1",
            studentName = "Student 1",
            classLabel = "Class 8 - A",
            rollNo = 5,
            paymentDate = "2026-12-20",
            totalAmount = 1500.0,
            method = "CASH",
            remarks = null,
            lines = listOf(
                PaymentLine("t", "Tuition", "2026", "Dec 2026", 500.0, 0.0, 500.0),
                PaymentLine("a", "Admission", "2027", "2027", 1000.0, 0.0, 1000.0),
            ),
            createdBy = "admin@test",
        )
        val rows = sessionReceiptsForYear(listOf(payment), "2026")
        assertEquals(1, rows.size)
        assertEquals(500.0, rows[0].sessionPaid, 0.001)
        assertEquals("Dec 2026", rows[0].lineSummary)
    }

    @Test
    fun previousSessionYears_excludesCurrentAndFutureSessionsSortedDescending() {
        assertEquals(
            listOf("2026", "2025"),
            previousSessionYears(listOf("2025", "2026", "2027", "2028"), "2027"),
        )
        assertEquals(
            listOf("2025"),
            previousSessionYears(listOf("2025", "2026"), "Session 2026"),
        )
    }
}

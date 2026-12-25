package io.github.ocpabdurrahim.schooltrack.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class StudentStatusTest {
    @Test
    fun `defines canonical statuses and parses aliases`() {
        assertEquals(listOf("Running", "Irregular", "Pending", "Left on TC"), STUDENT_STATUSES)
        assertEquals("Running", parseStudentStatus("running"))
        assertEquals("Irregular", parseStudentStatus("irregular"))
        assertEquals("Pending", parseStudentStatus("pending"))
        assertEquals("Pending", parseStudentStatus("undecided"))
        assertEquals("Left on TC", parseStudentStatus("Left on TC"))
        assertEquals("", parseStudentStatus("unknown"))
    }

    @Test
    fun `maps legacy status and studentStatus cleanly`() {
        assertEquals("Running", normalStudentStatus("A", null))
        assertEquals("Left on TC", normalStudentStatus("I", null))
        assertEquals("Pending", normalStudentStatus("I", "Pending"))
        assertEquals("A", legacyStatusFor("Running"))
        assertEquals("A", legacyStatusFor("Irregular"))
        assertEquals("I", legacyStatusFor("Pending"))
        assertEquals("I", legacyStatusFor("Left on TC"))
    }

    @Test
    fun `counts only Running students in fee collection`() {
        assertTrue(isFeeEligibleStudent("A", "Running"))
        assertTrue(isFeeEligibleStudent("A", null))
        assertFalse(isFeeEligibleStudent("A", "Irregular"))
        assertFalse(isFeeEligibleStudent("I", "Pending"))
        assertFalse(isFeeEligibleStudent("I", "Left on TC"))
    }
}

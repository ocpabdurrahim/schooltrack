package io.github.ocpabdurrahim.schooltrack.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The SAME cases exist in web/src/data/studentsearch.test.ts. If the two ever
 * disagree, the office gets a different answer on the phone from the one on
 * the desk, which is worse than either answer being wrong.
 */
private data class Pupil(
    override val studentId: String,
    override val fullName: String,
    override val rollNo: Any?,
    override val regNo: String? = null,
) : SearchableStudent

// A section shaped like the one that broke: dense, consecutive registration
// numbers, all sharing most of their digits. Invented, like every name here.
private val classNine = listOf(
    Pupil("s1", "Mitu Akter", 1L, "900001"),
    Pupil("s2", "Rony Das", 10L, "900010"),
    Pupil("s3", "Sabbir Ahmed", 7L, "900002"),
    Pupil("s4", "Tahmina Begum", 12L, "900003"),
    Pupil("s5", "Kamal Uddin", 2L, null), // a child with no regNo yet
)

private fun found(needle: String) =
    classNine.filter { it.matches(searchNeedle(needle)) }.map { it.fullName }

class StudentSearchTest {

    @Test
    fun `the needle is trimmed and folded`() {
        assertEquals("mitu", searchNeedle("  Mitu  "))
        assertEquals("r-1001", searchNeedle("R-1001"))
        assertEquals("", searchNeedle("   "))
    }

    // The bug, in one test: every registration number here contains a "1".
    @Test
    fun `a roll number finds one child, not everyone whose regNo contains the digit`() {
        assertEquals(listOf("Mitu Akter"), found("1"))
        assertEquals(listOf("Kamal Uddin"), found("2"))
        assertEquals(listOf("Sabbir Ahmed"), found("7"))
        assertEquals(listOf("Tahmina Begum"), found("12"))
    }

    @Test
    fun `a roll nobody has finds nobody`() {
        assertTrue(found("99").isEmpty())
    }

    @Test
    fun `a roll stored as a string matches just the same`() {
        assertTrue(Pupil("x", "Someone", "14").matches("14"))
    }

    @Test
    fun `a registration number is found when given in full`() {
        assertEquals(listOf("Mitu Akter"), found("900001"))
        assertEquals(listOf("Rony Das"), found("900010"))
    }

    @Test
    fun `part of a registration number matches nothing, which is the fix`() {
        assertTrue(found("900").isEmpty())
        assertTrue(found("9000").isEmpty())
        assertTrue(found("001").isEmpty())
    }

    @Test
    fun `a registration number ignores surrounding space and case`() {
        assertTrue(Pupil("x", "Someone", 3L, "R-1001").matches(searchNeedle(" r-1001 ")))
    }

    @Test
    fun `a student with no registration number never matches one`() {
        assertTrue(Pupil("x", "Someone", 3L, null).matches(""))      // empty box: everybody
        assertFalse(Pupil("x", "Someone", 3L, null).matches("anything"))
        assertFalse(Pupil("x", "Someone", 3L, "").matches("anything"))
    }

    @Test
    fun `a name is matched loosely, anywhere in it`() {
        assertEquals(listOf("Mitu Akter"), found("mitu"))      // the start
        assertEquals(listOf("Tahmina Begum"), found("begum"))  // the end
        assertEquals(listOf("Sabbir Ahmed"), found("bbir"))    // the middle
    }

    @Test
    fun `a shared fragment matches more than one child`() {
        val two = listOf(Pupil("a", "Sabbir Ahmed", 1L), Pupil("b", "Ahmed Uddin", 2L))
        assertEquals(2, two.count { it.matches("ahmed") })
    }

    @Test
    fun `a name ignores case`() {
        assertEquals(listOf("Mitu Akter"), found("MITU"))
    }

    @Test
    fun `the student id matches exactly and not in part`() {
        assertTrue(Pupil("abc900", "Someone", 5L).matches("abc900"))
        assertFalse(Pupil("abc900", "Someone", 5L).matches("abc"))
    }

    @Test
    fun `an empty box matches everybody`() {
        assertEquals(classNine.size, found("").size)
        assertEquals(classNine.size, found("   ").size)
    }

    @Test
    fun `a missing name costs that record, not the search`() {
        assertFalse(matchesStudent("x", null, 4L, null, "anything"))
        assertTrue(matchesStudent("x", null, 4L, null, "4"))
    }

    @Test
    fun `a missing roll does not match the word null`() {
        assertFalse(matchesStudent("x", "Someone", null, null, "null"))
    }
}

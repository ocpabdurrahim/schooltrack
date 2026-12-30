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
    override val groupName: String? = null,
    override val gender: String? = null,
    override val religion: String? = null,
    override val optionalSubjectId: String? = null,
    override val privilege: String? = null,
    override val bloodGroup: String? = null,
    override val session: String? = null,
) : SearchableStudent

// A section shaped like the one that broke: dense, consecutive registration
// numbers, all sharing most of their digits. Invented, like every name here.
private val classNine = listOf(
    Pupil(
        "s1", "Mitu Akter", 1L, "900001",
        groupName = "Science", gender = "F", religion = "Islam",
        optionalSubjectId = "HIGHER_MATHS", privilege = "Scholarship", bloodGroup = "A+", session = "2026",
    ),
    Pupil(
        "s2", "Rony Das", 10L, "900010",
        groupName = "Science", gender = "M", religion = "Hindu",
        optionalSubjectId = "AGRI", privilege = "", bloodGroup = "b+", session = "2027",
    ),
    Pupil(
        "s3", "Sabbir Ahmed", 7L, "900002",
        groupName = "sci", gender = "male", religion = "muslim",
        optionalSubjectId = "HIGHER_MATHS", privilege = "Half fee", bloodGroup = "O+",
    ),
    Pupil(
        "s4", "Tahmina Begum", 12L, "900003",
        groupName = "Humanities", gender = "female", religion = "Islam",
        optionalSubjectId = null, privilege = "Donor family", bloodGroup = null,
    ),
    Pupil(
        "s5", "Kamal Uddin", 2L, null,
        groupName = "", gender = null, religion = "Other",
        optionalSubjectId = "", privilege = null, bloodGroup = "",
    ),
)

private fun found(needle: String) =
    classNine.filter { it.matches(searchNeedle(needle)) }.map { it.fullName }

private fun filtered(filters: StudentFilters) =
    filterStudents(classNine, filters).map { it.fullName }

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

    @Test
    fun `normalises sex spellings and formats labels`() {
        assertEquals("M", normalSex("male"))
        assertEquals("F", normalSex("F"))
        assertEquals("", normalSex("  "))
        assertEquals("Male", sexLabel("M"))
        assertEquals("Female", sexLabel("F"))
    }

    @Test
    fun `filters by group using normalised names and supports unset`() {
        assertEquals(
            listOf("Mitu Akter", "Rony Das", "Sabbir Ahmed"),
            filtered(StudentFilters(group = "Science")),
        )
        assertEquals(listOf("Tahmina Begum"), filtered(StudentFilters(group = "Humanities")))
        assertEquals(listOf("Kamal Uddin"), filtered(StudentFilters(group = UNSET_FILTER)))
    }

    @Test
    fun `filters by sex using normalised M and F and supports unset`() {
        assertEquals(listOf("Mitu Akter", "Tahmina Begum"), filtered(StudentFilters(gender = "F")))
        assertEquals(listOf("Rony Das", "Sabbir Ahmed"), filtered(StudentFilters(gender = "M")))
        assertEquals(listOf("Kamal Uddin"), filtered(StudentFilters(gender = UNSET_FILTER)))
    }

    @Test
    fun `filters by religion using normalised names`() {
        assertEquals(
            listOf("Mitu Akter", "Sabbir Ahmed", "Tahmina Begum"),
            filtered(StudentFilters(religion = "Islam")),
        )
        assertEquals(listOf("Rony Das"), filtered(StudentFilters(religion = "Hindu")))
        assertEquals(listOf("Kamal Uddin"), filtered(StudentFilters(religion = "Other")))
    }

    @Test
    fun `filters by 4th subject and finds students with none set`() {
        assertEquals(
            listOf("Mitu Akter", "Sabbir Ahmed"),
            filtered(StudentFilters(optionalSubjectId = "HIGHER_MATHS")),
        )
        assertEquals(listOf("Rony Das"), filtered(StudentFilters(optionalSubjectId = "AGRI")))
        assertEquals(
            listOf("Tahmina Begum", "Kamal Uddin"),
            filtered(StudentFilters(optionalSubjectId = UNSET_FILTER)),
        )
    }

    @Test
    fun `filters by session including unset students`() {
        assertEquals(listOf("Mitu Akter"), filtered(StudentFilters(session = "2026")))
        assertEquals(listOf("Rony Das"), filtered(StudentFilters(session = "2027")))
        assertEquals(
            listOf("Sabbir Ahmed", "Tahmina Begum", "Kamal Uddin"),
            filtered(StudentFilters(session = UNSET_FILTER)),
        )
    }

    @Test
    fun `filters by fee privilege treating blank as Regular`() {
        assertEquals(
            listOf("Rony Das", "Kamal Uddin"),
            filtered(StudentFilters(privilege = "Regular")),
        )
        assertEquals(listOf("Sabbir Ahmed"), filtered(StudentFilters(privilege = "Half fee")))
        assertEquals(listOf("Mitu Akter"), filtered(StudentFilters(privilege = "Scholarship")))
    }

    @Test
    fun `filters by blood group ignoring case and supports unset`() {
        assertEquals(listOf("Rony Das"), filtered(StudentFilters(bloodGroup = "B+")))
        assertEquals(
            listOf("Tahmina Begum", "Kamal Uddin"),
            filtered(StudentFilters(bloodGroup = UNSET_FILTER)),
        )
    }

    @Test
    fun `combines text search with multiple attribute filters`() {
        assertEquals(
            listOf("Sabbir Ahmed"),
            filtered(StudentFilters(group = "Science", gender = "M", religion = "Islam")),
        )
        assertEquals(
            listOf("Mitu Akter"),
            filtered(StudentFilters(group = "Science", text = "mitu")),
        )
        assertTrue(filtered(StudentFilters(group = "Science", text = "tahmina")).isEmpty())
    }

    @Test
    fun `collects distinct choices present and counts active filters`() {
        val opts = filterOptionsFor(classNine)
        assertEquals(FilterChoices(listOf("Humanities", "Science"), true), opts.groups)
        assertEquals(FilterChoices(listOf("F", "M"), true), opts.genders)
        assertEquals(FilterChoices(listOf("Hindu", "Islam", "Other"), false), opts.religions)
        assertEquals(FilterChoices(listOf("AGRI", "HIGHER_MATHS"), true), opts.optionals)
        assertEquals(
            FilterChoices(listOf("Donor family", "Half fee", "Regular", "Scholarship"), false),
            opts.privileges,
        )
        assertEquals(FilterChoices(listOf("A+", "B+", "O+"), true), opts.bloodGroups)
        assertFalse(FilterChoices(listOf("Islam"), false).hasChoices())
        assertTrue(FilterChoices(listOf("Islam"), true).hasChoices())
        assertEquals(0, activeFilterCount(StudentFilters()))
        assertEquals(2, activeFilterCount(StudentFilters(group = "Science", gender = "F")))
    }
}

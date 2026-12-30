package io.github.ocpabdurrahim.schooltrack.data

import org.junit.Assert.assertEquals
import org.junit.Test

class SubjectCatalogTest {
    private val catalog = listOf(
        Subject("BAN1", "Bangla 1st Paper", "101", listOf("Class 6", "Class 9"), 100.0, false, 1L, combineGroup = "BAN"),
        Subject("PHY", "Physics", "136", listOf("Class 9", "Class 10"), 100.0, false, 2L, groupNames = listOf("Science")),
        Subject("HIST", "History", "153", listOf("Class 9", "Class 10"), 100.0, false, 3L, groupNames = listOf("Humanities")),
        Subject("HMATH", "Higher Maths", "126", listOf("Class 9", "Class 10"), 100.0, true, 4L, groupNames = listOf("Science")),
    )

    @Test
    fun `filters catalog by class, group, optional, and query`() {
        assertEquals(listOf("BAN1"), filterSubjectsCatalog(catalog, SubjectFilter(className = "Class 6")).map { it.subjectId })
        assertEquals(listOf("BAN1", "PHY", "HMATH"), filterSubjectsCatalog(catalog, SubjectFilter(groupName = "Science")).map { it.subjectId })
        assertEquals(listOf("HMATH"), filterSubjectsCatalog(catalog, SubjectFilter(optionalOnly = true)).map { it.subjectId })
        assertEquals(listOf("PHY"), filterSubjectsCatalog(catalog, SubjectFilter(query = "136")).map { it.subjectId })
    }

    @Test
    fun `summarises compulsory, optional, and combined papers`() {
        assertEquals(SubjectSummaryCounts(4, 3, 1, 1), subjectSummaryCounts(catalog))
    }
}

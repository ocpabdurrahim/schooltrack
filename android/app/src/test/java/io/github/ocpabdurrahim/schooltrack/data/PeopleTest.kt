package io.github.ocpabdurrahim.schooltrack.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class PeopleTest {
    private val existing = listOf(
        StudentDetail(
            "s1", "Ayesha", 1L, null, "c1", "Class 6", "A",
            null, null, null, null, null, null, null, null, "A",
        ),
        StudentDetail(
            "s2", "Rakib", 2L, null, "c1", "Class 6", "A",
            null, null, null, null, null, null, null, null, "A",
        ),
        StudentDetail(
            "s3", "Left Student", 3L, null, "c1", "Class 6", "A",
            null, null, null, null, null, null, null, null, "I",
        ),
    )

    @Test
    fun `rejects non-positive rolls`() {
        assertTrue(validateRollInSection(0L, existing).contains("1 or greater"))
        assertTrue(validateRollInSection(-3L, existing).contains("1 or greater"))
    }

    @Test
    fun `rejects duplicate roll held by active student in section`() {
        assertTrue(validateRollInSection(2L, existing).contains("Rakib"))
        assertTrue(validateRollInSection(2L, existing, "s1").contains("Rakib"))
    }

    @Test
    fun `allows own roll when editing or inactive student roll`() {
        assertEquals("", validateRollInSection(2L, existing, "s2"))
        assertEquals("", validateRollInSection(3L, existing))
        assertEquals("", validateRollInSection(4L, existing))
    }
}

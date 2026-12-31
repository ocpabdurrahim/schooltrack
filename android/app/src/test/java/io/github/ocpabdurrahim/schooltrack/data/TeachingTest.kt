package io.github.ocpabdurrahim.schooltrack.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The SAME cases exist in web/src/data/teaching.test.ts, and the rule they
 * mirror is proved against the emulator in web/rules/firestore.rules.test.ts.
 * Three statements of one rule: if they ever disagree, the rules file wins,
 * because it is the only one that is actually enforced.
 */
private fun teacher(vararg papers: String) =
    Access.Staff("TEACHER", "T", "t@x", papers.toList())

private fun admin() = Access.Staff("ADMIN", "A", "a@x")

private data class C(val classId: String, val className: String = "")
private data class S(val subjectId: String)

class TeachingTest {

    @Test
    fun `a key is class then subject, barred`() {
        assertEquals("61|ENG1", teachKey("61", "ENG1"))
    }

    @Test
    fun `parts split on the FIRST bar, so a barred subject id survives`() {
        assertEquals("61" to "ENG1", teachParts("61|ENG1"))
        assertEquals("61" to "ODD|ID", teachParts("61|ODD|ID"))
        assertEquals("61" to "", teachParts("61"))
    }

    @Test
    fun `a paper is theirs only if it is in the list`() {
        val t = teacher("61|ENG1", "61|ENG2")
        assertTrue(teachesPaper(t.teaches, "61", "ENG1"))
        assertFalse(teachesPaper(t.teaches, "61", "MATH"))
        assertFalse(teachesPaper(t.teaches, "91", "ENG1"))
    }

    @Test
    fun `an empty or missing class or subject is never theirs`() {
        val t = teacher("61|ENG1")
        assertFalse(teachesPaper(t.teaches, "", "ENG1"))
        assertFalse(teachesPaper(t.teaches, "61", ""))
        assertFalse(teachesPaper(null, "61", "ENG1"))
    }

    @Test
    fun `an administrator may enter any paper`() {
        assertTrue(admin().canEnterMarks("61", "ENG1"))
        assertTrue(admin().canEnterMarks("99", "ANYTHING"))
        assertTrue(admin().hasPapers)
    }

    @Test
    fun `a teacher may enter only their own`() {
        val t = teacher("61|ENG1")
        assertTrue(t.canEnterMarks("61", "ENG1"))
        assertFalse(t.canEnterMarks("61", "MATH"))
    }

    @Test
    fun `a teacher given nothing may enter nothing`() {
        // The safe way round: a brand-new account starts with no reach
        // rather than all of it.
        val t = teacher()
        assertFalse(t.canEnterMarks("61", "ENG1"))
        assertFalse(t.hasPapers)
    }

    @Test
    fun `no other role may enter marks at all`() {
        val accounts = Access.Staff("ACCOUNTS", "C", "c@x", listOf("61|ENG1"))
        assertFalse(accounts.canEnterMarks("61", "ENG1"))
        assertFalse(accounts.hasPapers)
    }

    @Test
    fun `a guardian and a stranger may enter nothing`() {
        assertFalse(Access.Guardian("G", "g@x", listOf("1")).canEnterMarks("61", "ENG1"))
        assertFalse(Access.None("n@x").canEnterMarks("61", "ENG1"))
        assertFalse(Access.SignedOut.canEnterMarks("61", "ENG1"))
        assertFalse(Access.None("n@x").hasPapers)
    }

    @Test
    fun `a teacher is offered only the classes they have a paper in`() {
        val classes = listOf(C("61"), C("62"), C("91"))
        val t = teacher("61|ENG1", "91|ENG2")
        assertEquals(listOf("61", "91"), t.classesFor(classes) { it.classId }.map { it.classId })
    }

    @Test
    fun `an administrator is offered every class`() {
        val classes = listOf(C("61"), C("62"))
        assertEquals(2, admin().classesFor(classes) { it.classId }.size)
    }

    @Test
    fun `a teacher is offered only their subjects, class by class`() {
        val subjects = listOf(S("ENG1"), S("ENG2"), S("MATH"))
        val t = teacher("61|ENG1", "91|MATH")
        assertEquals(
            listOf("ENG1"),
            t.subjectsFor("61", subjects) { it.subjectId }.map { it.subjectId },
        )
        assertEquals(
            listOf("MATH"),
            t.subjectsFor("91", subjects) { it.subjectId }.map { it.subjectId },
        )
        assertTrue(t.subjectsFor("62", subjects) { it.subjectId }.isEmpty())
    }

    @Test
    fun `class teacher sees only classes and subjects they teach in mark entry`() {
        val classes = listOf(C("61"), C("62"), C("91"))
        val subjects = listOf(S("ENG1"), S("MATH"))
        val ct = Access.Staff("CLASS_TEACHER", "R", "r@x", listOf("61|ENG1"))
        assertEquals(listOf("61"), ct.classesFor(classes) { it.classId }.map { it.classId })
        assertEquals(listOf("ENG1"), ct.subjectsFor("61", subjects) { it.subjectId }.map { it.subjectId })
        assertTrue(Access.Staff("CLASS_TEACHER", "R", "r@x").classesFor(classes) { it.classId }.isEmpty())
    }

    @Test
    fun `an administrator is offered every subject`() {
        val subjects = listOf(S("ENG1"), S("MATH"))
        assertEquals(2, admin().subjectsFor("61", subjects) { it.subjectId }.size)
    }

    @Test
    fun `nobody who is not staff is offered anything`() {
        val classes = listOf(C("61"))
        val subjects = listOf(S("ENG1"))
        assertTrue(Access.None("n@x").classesFor(classes) { it.classId }.isEmpty())
        assertTrue(Access.None("n@x").subjectsFor("61", subjects) { it.subjectId }.isEmpty())
    }
}

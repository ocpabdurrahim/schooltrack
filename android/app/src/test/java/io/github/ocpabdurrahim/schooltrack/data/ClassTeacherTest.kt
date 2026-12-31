package io.github.ocpabdurrahim.schooltrack.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The SAME cases exist in web/src/data/classteacher.test.ts, and the rule
 * they mirror is proved against the emulator in web/rules/firestore.rules.test.ts.
 * Three statements of one rule: if they ever disagree, the rules file wins,
 * because it is the only one that is actually enforced.
 */
private fun ct(email: String) = Access.Staff("TEACHER", "T", email)
private fun head() = Access.Staff("ADMIN", "A", "head@school.bd")
private fun cashier() = Access.Staff("ACCOUNTS", "C", "cash@school.bd")

private data class Sec(
    override val classId: String,
    override val classTeacher: String = "",
) : TaughtClass

private val six = Sec("61", "rahim@school.bd")
private val seven = Sec("62", "karim@school.bd")
private val nine = Sec("91")   // nobody named yet

private fun rosterRow(email: String, name: String, active: Boolean = true) =
    MemberRow(email = email, name = name, role = "TEACHER", active = active)

class ClassTeacherTest {

    @Test
    fun `is the named class teacher of that section only`() {
        assertTrue(ct("rahim@school.bd").isClassTeacherOf(six.classTeacher))
        assertFalse(ct("karim@school.bd").isClassTeacherOf(six.classTeacher))
    }

    @Test
    fun `folds case and trims, because an admin may have typed it by hand`() {
        assertTrue(ct("Rahim@School.BD").isClassTeacherOf(six.classTeacher))
        assertTrue(ct(" rahim@school.bd ").isClassTeacherOf(six.classTeacher))
    }

    @Test
    fun `is false when no class teacher is named`() {
        assertFalse(ct("rahim@school.bd").isClassTeacherOf(nine.classTeacher))
        assertFalse(ct("rahim@school.bd").isClassTeacherOf(null))
    }

    @Test
    fun `never matches an empty address against an unset one`() {
        assertFalse(ct("").isClassTeacherOf(""))
        assertFalse(ct("").isClassTeacherOf(null))
    }

    @Test
    fun `an admin is not a class teacher just by being able to mark`() {
        assertFalse(head().isClassTeacherOf(six.classTeacher))
    }

    @Test
    fun `an administrator may mark any section, named or not`() {
        assertTrue(head().canMarkRegister(six.classTeacher))
        assertTrue(head().canMarkRegister(nine.classTeacher))
        assertTrue(head().canMarkRegister(null))
    }

    @Test
    fun `a class teacher may mark their own section only`() {
        assertTrue(ct("rahim@school.bd").canMarkRegister(six.classTeacher))
        assertFalse(ct("rahim@school.bd").canMarkRegister(seven.classTeacher))
    }

    @Test
    fun `a teacher who is nobody's class teacher may mark nothing`() {
        // The safe way round: a brand-new account starts with no reach rather
        // than all of it.
        assertFalse(ct("new@school.bd").canMarkRegister(six.classTeacher))
        assertFalse(ct("new@school.bd").canMarkRegister(nine.classTeacher))
    }

    @Test
    fun `no other role may mark attendance at all`() {
        assertFalse(cashier().canMarkRegister(six.classTeacher))
        // even if somebody put their address on the class
        assertFalse(
            Access.Staff("OFFICE", "O", "rahim@school.bd")
                .canMarkRegister(six.classTeacher),
        )
    }

    @Test
    fun `a guardian and a stranger may mark nothing`() {
        assertFalse(Access.Guardian("G", "g@x", listOf("1")).canMarkRegister("g@x"))
        assertFalse(Access.None("n@x").canMarkRegister("n@x"))
        assertFalse(Access.SignedOut.canMarkRegister("rahim@school.bd"))
    }

    @Test
    fun `an administrator is offered every section`() {
        val all = listOf(six, seven, nine)
        assertEquals(3, head().registersFor(all) { it.classTeacher }.size)
    }

    @Test
    fun `a teacher is offered only the sections they are class teacher of`() {
        val all = listOf(six, seven, nine)
        assertEquals(
            listOf("61"),
            ct("rahim@school.bd").registersFor(all) { it.classTeacher }.map { it.classId },
        )
    }

    @Test
    fun `a teacher can be class teacher of more than one section`() {
        val both = listOf(Sec("61", "r@s.bd"), Sec("62", "r@s.bd"))
        assertEquals(2, ct("r@s.bd").registersFor(both) { it.classTeacher }.size)
    }

    @Test
    fun `a teacher with no section is offered nothing, and it is reported`() {
        val all = listOf(six, seven, nine)
        assertTrue(ct("new@school.bd").registersFor(all) { it.classTeacher }.isEmpty())
        assertFalse(ct("new@school.bd").hasRegisters(all) { it.classTeacher })
        assertTrue(ct("rahim@school.bd").hasRegisters(all) { it.classTeacher })
        assertTrue(head().hasRegisters(all) { it.classTeacher })
    }

    @Test
    fun `nobody who is not staff is offered anything`() {
        val all = listOf(six)
        assertTrue(Access.None("n@x").registersFor(all) { it.classTeacher }.isEmpty())
        assertTrue(cashier().registersFor(all) { it.classTeacher }.isEmpty())
    }

    @Test
    fun `the class teacher's name is given for showing`() {
        val staff = listOf(rosterRow("rahim@school.bd", "Abdur Rahim"))
        assertEquals("Abdur Rahim", classTeacherName(six.classTeacher, staff))
    }

    @Test
    fun `the name is empty when nobody is named`() {
        val staff = listOf(rosterRow("rahim@school.bd", "Abdur Rahim"))
        assertEquals("", classTeacherName(nine.classTeacher, staff))
        assertEquals("", classTeacherName(null, staff))
    }

    @Test
    fun `a name reads as unset once the person has left the staff list`() {
        // Better than printing a stranger's address at the top of a register.
        val staff = listOf(rosterRow("gone@school.bd", "Left Us", active = false))
        assertEquals("", classTeacherName("gone@school.bd", staff))
        assertEquals("", classTeacherName("ghost@school.bd", staff))
    }

    @Test
    fun `the address stands in when the record has no name`() {
        val staff = listOf(rosterRow("x@school.bd", ""))
        assertEquals("x@school.bd", classTeacherName("x@school.bd", staff))
    }

    @Test
    fun `CLASS_TEACHER manages students only in assigned class while plain TEACHER cannot`() {
        val all = listOf(six, seven, nine)
        val roleCt = Access.Staff("CLASS_TEACHER", "Rahim", "rahim@school.bd")
        val office = Access.Staff("OFFICE", "Office", "office@school.bd")

        assertTrue(roleCt.isClassTeacherOf(six.classTeacher))
        assertTrue(roleCt.canMarkRegister(six.classTeacher))
        assertFalse(roleCt.canMarkRegister(seven.classTeacher))
        assertEquals(listOf("61"), roleCt.managedClassesFor(all) { it.classTeacher }.map { it.classId })
        assertTrue(roleCt.canEditStudentInClass(six.classId, six.classTeacher))
        assertFalse(roleCt.canEditStudentInClass(seven.classId, seven.classTeacher))
        assertFalse(roleCt.canEditStudentInClass(nine.classId, nine.classTeacher))

        assertTrue(ct("rahim@school.bd").managedClassesFor(all) { it.classTeacher }.isEmpty())
        assertFalse(ct("rahim@school.bd").canEditStudentInClass(six.classId, six.classTeacher))
        assertEquals(3, office.managedClassesFor(all) { it.classTeacher }.size)
        assertTrue(head().canEditStudentInClass(nine.classId, nine.classTeacher))
    }

    @Test
    fun `feeClassesFor and role gates separate fee collection from school finance`() {
        val roleCt = Access.Staff("CLASS_TEACHER", "Rahim", "rahim@school.bd")
        val accounts = Access.Staff("ACCOUNTS", "Acc", "acc@school.bd")
        val teacher = Access.Staff("TEACHER", "Plain", "t@school.bd")
        val all = listOf(six, seven, nine)

        assertTrue(roleCt.canCollectFees)
        assertFalse(roleCt.canSeeFinance)
        assertTrue(accounts.canCollectFees)
        assertTrue(accounts.canSeeFinance)
        assertFalse(teacher.canCollectFees)
        assertFalse(teacher.canSeeFinance)

        assertEquals(listOf("61"), roleCt.feeClassesFor(all) { it.classTeacher }.map { it.classId })
        assertEquals(listOf("61", "62", "91"), accounts.feeClassesFor(all) { it.classTeacher }.map { it.classId })
        assertTrue(teacher.feeClassesFor(all) { it.classTeacher }.isEmpty())
    }

    @Test
    fun `visibleClassesFor and studentMatchesSession scope CLASS_TEACHER strictly`() {
        val roleCt = Access.Staff("CLASS_TEACHER", "Rahim", "rahim@school.bd")
        val unassigned = Access.Staff("CLASS_TEACHER", "Other", "none@school.bd")
        val all = listOf(six, seven, nine)

        assertEquals(listOf("61"), roleCt.visibleClassesFor(all) { it.classTeacher }.map { it.classId })
        assertTrue(unassigned.visibleClassesFor(all) { it.classTeacher }.isEmpty())
        assertEquals(3, head().visibleClassesFor(all) { it.classTeacher }.size)

        assertTrue(studentMatchesSession("2027", "2027"))
        assertFalse(studentMatchesSession("2026", "2027"))
        assertTrue(studentMatchesSession(null, "2027"))
        assertTrue(studentMatchesSession("", "2027"))
    }
}

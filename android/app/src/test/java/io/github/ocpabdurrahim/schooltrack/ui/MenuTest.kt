package io.github.ocpabdurrahim.schooltrack.ui

import io.github.ocpabdurrahim.schooltrack.data.Access
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** The same cases exist in web/src/nav.test.ts. */
class MenuTest {

    private fun staff(role: String) = Access.Staff(role = role, name = role, email = "$role@test.local")
    private val guardian = Access.Guardian("Parent", "p@test.local", listOf("76"))
    private val none = Access.None("nobody@test.local")

    private fun groups(access: Access) = menuFor(access).map { it.label }
    private fun items(access: Access, group: String) =
        menuFor(access).find { it.label == group }?.items?.map { it.label } ?: emptyList()

    @Test
    fun `an administrator gets every menu`() {
        assertEquals(
            listOf("Students", "Attendance", "Exams", "Results", "Archive", "Fees", "Finance", "Setup"),
            groups(staff("ADMIN")),
        )
        assertEquals(
            listOf("Students info", "Results info", "Attendance info", "Fee info"),
            items(staff("ADMIN"), "Archive"),
        )
    }

    @Test
    fun `only an administrator can move a class up`() {
        // It rewrites every child's class and roll number. A teacher entering
        // marks has no business with it.
        assertTrue("Move a class up" in items(staff("ADMIN"), "Results"))
        assertTrue("Move a class up" !in items(staff("TEACHER"), "Results"))
    }

    @Test
    fun `only an administrator can back the school up`() {
        // The backup reads EVERY collection in one go -- members, guardians,
        // every payment -- so it is the one screen that sees all of it at
        // once. The office role can reach Setup for course signups, which is
        // exactly why this needs asserting rather than assuming.
        assertTrue("Backup" in items(staff("ADMIN"), "Setup"))
        assertTrue("Backup" !in items(staff("ACCOUNTS"), "Setup"))
        assertTrue("Backup" !in items(staff("OFFICE"), "Setup"))
        assertTrue("Backup" !in items(staff("TEACHER"), "Setup"))
        assertTrue("Backup" !in items(guardian, "Setup"))
        assertTrue("Backup" !in items(none, "Setup"))
    }

    @Test
    fun `a teacher gets no money and no setup at all`() {
        // Not an empty Fees section — no Fees section. A teacher cannot read a
        // payment, so every item in it would refuse.
        assertEquals(
            listOf("Students", "Attendance", "Exams", "Results", "Archive"),
            groups(staff("TEACHER")),
        )
        assertEquals(
            listOf("Students info", "Results info", "Attendance info"),
            items(staff("TEACHER"), "Archive"),
        )
        assertEquals(listOf("All students", "Subjects", "Class routine"), items(staff("TEACHER"), "Students"))
        assertTrue("Holidays" !in items(staff("TEACHER"), "Attendance"))
        assertEquals(
            listOf("Enter marks", "Quick entry", "Scan a mark sheet", "Seat plan"),
            items(staff("TEACHER"), "Exams"),
        )
        assertEquals(
            listOf("Result sheets", "Progress report"),
            items(staff("TEACHER"), "Results"),
        )
    }

    @Test
    fun `the accounts user gets the money screens but not the records`() {
        assertEquals(
            listOf("Students", "Attendance", "Exams", "Results", "Archive", "Fees", "Finance"),
            groups(staff("ACCOUNTS")),
        )
        assertEquals(
            listOf("Students info", "Results info", "Attendance info", "Fee info"),
            items(staff("ACCOUNTS"), "Archive"),
        )
        assertEquals(listOf("Collect a fee", "Receipts", "Dues"), items(staff("ACCOUNTS"), "Fees"))
        assertEquals(listOf("Expenses", "Income and expense"), items(staff("ACCOUNTS"), "Finance"))
        assertEquals(listOf("All students", "Subjects", "Class routine"), items(staff("ACCOUNTS"), "Students"))
    }

    @Test
    fun `the office gets the student records but no money`() {
        // Setup appears here for ONE item, and only since the course signups
        // arrived: the office rings the people who asked for a place, so it
        // reads that queue, and nothing else in Setup is theirs. On the web
        // the same group also holds "Staff ID cards"; this app prints an ID
        // card from the student instead, so there it is a group of one.
        assertEquals(
            listOf("Students", "Attendance", "Exams", "Results", "Archive", "Setup"),
            groups(staff("OFFICE")),
        )
        assertEquals(
            listOf("Students info", "Results info", "Attendance info"),
            items(staff("OFFICE"), "Archive"),
        )
        assertEquals(
            listOf(
                "All students", "Add a student", "Add many students",
                "Certificates", "Subjects", "Class routine",
            ),
            items(staff("OFFICE"), "Students"),
        )
        assertEquals(listOf("Course signups"), items(staff("OFFICE"), "Setup"))
    }

    @Test
    fun `a guardian and an unknown account get no menu whatsoever`() {
        assertEquals(emptyList<MenuGroup>(), menuFor(guardian))
        assertEquals(emptyList<MenuGroup>(), menuFor(none))
    }

    @Test
    fun `every entry points at a screen only its role may open`() {
        // The drawer must never offer a screen the gate in SchoolTrackApp would
        // bounce: an item that opens and immediately returns home is worse than
        // no item at all.
        for (group in menuFor(staff("TEACHER"))) {
            for (item in group.items) {
                assertTrue("${item.label} is offered to a teacher", allows(staff("TEACHER"), item.needs))
            }
        }
    }

    @Test
    fun `a class teacher can open add student and fee collection screens without seeing office or finance menus`() {
        assertEquals(
            listOf("Students", "Attendance", "Exams", "Results", "Archive", "Fees"),
            groups(staff("CLASS_TEACHER")),
        )
        assertEquals(
            listOf("All students", "Add a student", "Add many students", "Subjects", "Class routine"),
            items(staff("CLASS_TEACHER"), "Students"),
        )
        assertEquals(
            listOf("Collect a fee", "Receipts", "Dues"),
            items(staff("CLASS_TEACHER"), "Fees"),
        )
    }
}

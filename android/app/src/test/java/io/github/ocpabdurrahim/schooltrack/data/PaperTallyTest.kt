package io.github.ocpabdurrahim.schooltrack.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * The same cases as tallyPaper in web/src/data/grading.test.ts, on purpose:
 * the phone and the website must never tell a teacher two different stories
 * about the same class.
 */
class PaperTallyTest {

    private fun sat(marks: Double?) = SubjectMark(
        subjectId = "MATH", subjectName = "Mathematics", fullMarks = 100.0, marks = marks,
    )

    private val away = SubjectMark(
        subjectId = "MATH", subjectName = "Mathematics", fullMarks = 100.0,
        marks = null, absent = true,
    )

    @Test
    fun `counts nobody when nobody sits the paper`() {
        val t = tallyPaper(emptyList())
        assertEquals(0, t.onRoll)
        assertEquals(0, t.appeared)
        assertNull(t.highest)
        assertNull(t.average)
    }

    @Test
    fun `counts a finished paper`() {
        val t = tallyPaper(listOf(sat(80.0), sat(33.0), sat(32.0), sat(10.0)))
        assertEquals(4, t.onRoll)
        assertEquals(4, t.appeared)
        assertEquals(2, t.passed)       // 33 is the pass mark, so 33 passes
        assertEquals(2, t.failed)
        assertEquals(80.0, t.highest!!, 0.001)
        assertEquals((80 + 33 + 32 + 10) / 4.0, t.average!!, 0.001)
    }

    @Test
    fun `keeps absent apart from failed`() {
        val t = tallyPaper(listOf(sat(70.0), away, away))
        assertEquals(1, t.appeared)
        assertEquals(1, t.passed)
        assertEquals(0, t.failed)
        assertEquals(2, t.absent)
        // and the marksheet has not changed its mind
        assertEquals("F", gradeForSubject(away).letter)
    }

    @Test
    fun `does not count an unmarked student as failed`() {
        val t = tallyPaper(listOf(sat(70.0), sat(null), sat(null)))
        assertEquals(1, t.appeared)
        assertEquals(2, t.waiting)
        assertEquals(0, t.failed)
    }

    @Test
    fun `fails a paper that passed on total but failed a component`() {
        // 60 + 8 is 68 out of 100 and still a fail, because the MCQ pass is 10.
        val components = listOf(
            Component(name = "CQ", max = 70.0, pass = 23.0),
            Component(name = "MCQ", max = 30.0, pass = 10.0),
        )
        val t = tallyPaper(
            listOf(
                SubjectMark(
                    subjectId = "MATH", subjectName = "Mathematics", fullMarks = 100.0,
                    marks = null, components = components,
                    parts = mapOf("CQ" to 60.0, "MCQ" to 8.0),
                ),
            ),
        )
        assertEquals(1, t.appeared)
        assertEquals(1, t.failed)
        assertEquals(0, t.passed)
        assertEquals(68.0, t.highest!!, 0.001)
    }

    @Test
    fun `counts everyone exactly once`() {
        val t = tallyPaper(listOf(sat(90.0), sat(5.0), sat(null), away))
        assertEquals(t.onRoll, t.appeared + t.absent + t.waiting)
        assertEquals(t.appeared, t.passed + t.failed)
    }

    @Test
    fun `takes the highest and the average from those who appeared only`() {
        val t = tallyPaper(listOf(sat(60.0), sat(40.0), away, sat(null)))
        assertEquals(60.0, t.highest!!, 0.001)
        assertEquals(50.0, t.average!!, 0.001)
    }

    @Test
    fun `pass rate is out of those who appeared, not those on the roll`() {
        assertNull(passRate(tallyPaper(emptyList())))
        assertNull(passRate(tallyPaper(listOf(sat(null)))))
        assertEquals(50.0, passRate(tallyPaper(listOf(sat(50.0), sat(10.0), away, away)))!!, 0.001)
        assertEquals(100.0, passRate(tallyPaper(listOf(sat(50.0), sat(90.0))))!!, 0.001)
    }

    @Test
    fun `says it in the same words the website uses`() {
        val t = tallyPaper(listOf(sat(93.0), sat(50.0), sat(10.0), away, sat(null)))
        assertEquals(
            "3 appeared  ·  2 passed  ·  1 failed  ·  1 absent  ·  1 still to mark  ·  " +
                "67% pass rate  ·  93 highest  ·  51.0 average",
            tallyLine(t),
        )
    }

    @Test
    fun `leaves out absent and still to mark when there are none`() {
        assertEquals(
            "2 appeared  ·  2 passed  ·  0 failed  ·  100% pass rate  ·  " +
                "60 highest  ·  50.0 average",
            tallyLine(tallyPaper(listOf(sat(60.0), sat(40.0)))),
        )
    }
}

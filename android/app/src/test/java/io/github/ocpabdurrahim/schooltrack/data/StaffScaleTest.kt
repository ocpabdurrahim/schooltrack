package io.github.ocpabdurrahim.schooltrack.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * The SAME cases exist in web/src/data/staffscale.test.ts. If the two ever
 * disagree, a teacher's basic reads differently on the phone from the desk,
 * and one of the two is telling somebody the wrong wage.
 *
 * The figures here are a published government pay scale, not anybody's
 * record: a scale starting at 16,000 with a ceiling of 38,640.
 */
class StaffScaleTest {

    // ---------------------------------------------------------------- the rung

    @Test
    fun `the rung is five per cent, rounded UP to the next ten`() {
        assertEquals(16800, nextRung(16000))   // 5% is exactly 800, so no rounding
        assertEquals(18530, nextRung(17640))   // 18,522 rounded up
        assertEquals(24870, nextRung(23680))   // 24,864 rounded up
    }

    @Test
    fun `a figure already on a clean ten is not bumped`() {
        // 16,000 + 5% = 16,800 exactly. Rounding up must leave it alone rather
        // than push it to 16,810 -- the floating-point trap this avoids.
        assertEquals(16800, nextRung(16000))
        assertEquals(8400, nextRung(8000))
    }

    @Test
    fun `nothing at all gives nothing at all`() {
        assertEquals(0, nextRung(0))
        assertEquals(0, nextRung(-100))
    }

    // ------------------------------------------- the ladder, against real pay

    // The anchor. A record of "16,000 scale, 9 increments" was accepted as
    // correct against the real salary sheet, and the basic on it is 24,870.
    @Test
    fun `the ninth rung from 16,000 is 24,870`() {
        assertEquals(24870, basicAfter(16000, 9))
    }

    @Test
    fun `the ladder climbs the published rungs on the way`() {
        assertEquals(
            listOf(
                16000, 16800, 17640, 18530, 19460, 20440, 21470, 22550, 23680, 24870,
                26120, 27430, 28810, 30260, 31780, 33370, 35040, 36800, 38640,
            ),
            ladder(16000, 38640),
        )
    }

    // The second anchor, independent of the first: the eighteenth rung is the
    // published ceiling of the scale, exactly.
    @Test
    fun `the eighteenth rung lands on the ceiling of 38,640 to the taka`() {
        assertEquals(38640, basicAfter(16000, 18))
        assertEquals(19, ladder(16000, 38640).size)   // the start plus 18 rungs
    }

    @Test
    fun `neither nearest-ten nor rounding down would reach either figure`() {
        // Guarding the rule itself: if somebody "simplifies" nextRung to a
        // rounded multiplication, this test fails rather than a payslip.
        assertNotEquals(24820, basicAfter(16000, 9))   // nearest ten
        assertNotEquals(24800, basicAfter(16000, 9))   // rounded down
    }

    // ------------------------------------------------------------- the ceiling

    @Test
    fun `the ceiling holds however many years are served`() {
        assertEquals(38640, basicAfter(16000, 18, 38640))
        assertEquals(38640, basicAfter(16000, 25, 38640))
        assertEquals(38640, basicAfter(16000, 400, 38640))
    }

    @Test
    fun `no ceiling is ignored, because plenty of records have none`() {
        assertEquals(16800, basicAfter(16000, 1, 0))
    }

    @Test
    fun `the climb never passes the ceiling even on the first rung`() {
        assertEquals(16200, basicAfter(16000, 1, 16200))
    }

    // --------------------------------------------------------- no increments

    @Test
    fun `no increments leaves the starting basic alone`() {
        assertEquals(16000, basicAfter(16000, 0))
        assertEquals(16000, basicAfter(16000, -3))
    }

    @Test
    fun `no scale is nothing`() {
        assertEquals(0, basicAfter(0, 9))
    }

    // ------------------------------------------- counting increments backwards

    @Test
    fun `the increment count reads off a scale and a basic`() {
        assertEquals(9, incrementsTo(16000, 24870))
        assertEquals(0, incrementsTo(16000, 16000))
        assertEquals(1, incrementsTo(16000, 16800))
        assertEquals(18, incrementsTo(16000, 38640, 38640))
    }

    @Test
    fun `a figure not on the ladder is refused, which is how a typo shows`() {
        // 17,680 was a real transcription error for a basic. It is not a rung.
        assertNull(incrementsTo(16000, 17680))
        assertNull(incrementsTo(16000, 24871))
        assertNull(incrementsTo(16000, 20000))
    }

    @Test
    fun `a basic below the start of the scale is refused`() {
        assertNull(incrementsTo(16000, 15000))
    }

    @Test
    fun `nonsense is refused rather than guessed`() {
        assertNull(incrementsTo(0, 24870))
        assertNull(incrementsTo(16000, 0))
    }

    // ------------------------------------------------------- reading a scale

    @Test
    fun `a plain hyphenated scale reads`() {
        assertEquals(Scale(16000, 38640), parseScale("16000-38640"))
    }

    @Test
    fun `commas, spaces and a taka sign read`() {
        assertEquals(Scale(16000, 38640), parseScale(" \u09F3 16,000 - 38,640 "))
    }

    @Test
    fun `an en dash reads, because a word processor makes one out of a hyphen`() {
        assertEquals(Scale(16000, 38640), parseScale("16000\u201338640"))
        assertEquals(Scale(16000, 38640), parseScale("16000\u201438640"))
    }

    @Test
    fun `16000 to 38640 reads`() {
        assertEquals(Scale(16000, 38640), parseScale("16000 to 38640"))
    }

    @Test
    fun `a bare starting figure is a scale with no ceiling`() {
        assertEquals(Scale(16000, 0), parseScale("16000"))
    }

    @Test
    fun `nothing is null, so an empty box is not a scale of zero`() {
        assertNull(parseScale(""))
        assertNull(parseScale("   "))
        assertNull(parseScale("abc"))
    }

    @Test
    fun `a scale written backwards is refused`() {
        assertNull(parseScale("38640-16000"))
    }

    // ------------------------------------------------------ showing a scale

    @Test
    fun `a scale shows with its thousands separated`() {
        assertEquals("16,000 - 38,640", formatScale(Scale(16000, 38640)))
    }

    @Test
    fun `only the start shows when there is no ceiling`() {
        assertEquals("16,000", formatScale(Scale(16000, 0)))
    }

    @Test
    fun `nothing shows as empty, not as zero`() {
        assertEquals("", formatScale(null))
        assertEquals("", formatScale(Scale(0, 0)))
    }

    // ------------------------------------------------ a scale, stored in one form

    @Test
    fun `everything meaning the same scale becomes the same string`() {
        listOf(
            "16000-38640",
            "16,000 - 38,640",
            "16000–38640",
            " ৳ 16,000 – 38,640 ",
            "16000 to 38640",
        ).forEach { assertEquals("16000-38640", canonicalScale(it)) }
    }

    @Test
    fun `a bare starting figure stays bare`() {
        assertEquals("16000", canonicalScale("16,000"))
    }

    @Test
    fun `text that is not a scale is left exactly as typed, note and all`() {
        // a save must not eat what somebody wrote in the box
        assertEquals("to be confirmed", canonicalScale("to be confirmed"))
        assertEquals("ask the head", canonicalScale("  ask the head  "))
        assertEquals("", canonicalScale(""))
        assertEquals("", canonicalScale(null))
    }

    @Test
    fun `a backwards scale is kept as typed rather than silently swapped`() {
        assertEquals("38640-16000", canonicalScale("38640-16000"))
    }

    // ------------------------------------------------------------ a pay grade

    @Test
    fun `a grade reads with or without the word`() {
        assertEquals(10, parseGrade("10"))
        assertEquals(10, parseGrade("Grade 10"))
        assertEquals(1, parseGrade(" grade-1 "))
    }

    @Test
    fun `the grades stop at twenty`() {
        assertEquals(20, parseGrade("20"))
        assertNull(parseGrade("21"))
        assertNull(parseGrade("0"))
        assertEquals(5, parseGrade("-5"))    // the minus is not a grade, the 5 is
    }

    @Test
    fun `an empty grade box is null`() {
        assertNull(parseGrade(""))
        assertNull(parseGrade(null))
    }

    // --------------------------------------------------------- an index number

    @Test
    fun `an index number folds case and loses its spaces`() {
        assertEquals("N9000001", cleanIndexNo(" n9000001 "))
        assertEquals("N9000001", cleanIndexNo("N 900 0001"))
    }

    @Test
    fun `an empty index stays empty`() {
        assertEquals("", cleanIndexNo(""))
        assertEquals("", cleanIndexNo("   "))
    }

    // ------------------------------------------------------ the one-line summary

    // ------------------------------------------- which of the two scales counts

    @Test
    fun `the scale they are on now is preferred`() {
        assertEquals(Scale(22000, 53060), effectiveScale("22000-53060", "16000-38640"))
    }

    @Test
    fun `the joining scale stands in, which is the usual case`() {
        assertEquals(Scale(16000, 38640), effectiveScale("", "16000-38640"))
        assertEquals(Scale(16000, 38640), effectiveScale(null, "16000-38640"))
        assertEquals(Scale(16000, 0), effectiveScale(null, "16000"))
    }

    @Test
    fun `an unreadable current scale falls back rather than giving up`() {
        assertEquals(Scale(16000, 38640), effectiveScale("n/a", "16000-38640"))
    }

    @Test
    fun `neither scale is null`() {
        assertNull(effectiveScale("", ""))
        assertNull(effectiveScale(null, null))
    }

    // ------------------------------------------------------ the one-line summary

    // The bug this guards: the form fell back to the joining scale and the list
    // did not, so one record read "basic 24,870" while being typed and showed
    // no basic at all the moment it was saved.
    @Test
    fun `the joining scale is used when it is the only one filled in`() {
        assertEquals(
            "Grade 10  ·  16,000 scale  ·  9 increments  ·  basic 24,870",
            payLine("10", null, "16000-38640", 9),
        )
    }

    @Test
    fun `the current scale beats the joining one`() {
        assertEquals(
            "22,000 scale  ·  basic 22,000",
            payLine(null, "22000-53060", "16000-38640", 0),
        )
    }

    @Test
    fun `the summary reads the whole salary off the record`() {
        assertEquals(
            "Grade 10  \u00b7  16,000 scale  \u00b7  9 increments  \u00b7  basic 24,870",
            payLine("10", "16000-38640", null, 9),
        )
    }

    @Test
    fun `the summary says one increment, not one increments`() {
        assertEquals(
            "Grade 10  \u00b7  16,000 scale  \u00b7  1 increment  \u00b7  basic 16,800",
            payLine("10", "16000", null, 1),
        )
    }

    @Test
    fun `the summary leaves out what the record does not say`() {
        assertEquals("Grade 10", payLine("10", null, null, 0))
        assertEquals("16,000 scale  \u00b7  basic 16,000", payLine(null, "16000", null, 0))
        assertEquals("", payLine(null, null, null, 0))
    }

    @Test
    fun `a record with nothing on it is empty, not a row of separators`() {
        assertEquals("", payLine("", "", null, 0))
    }
}

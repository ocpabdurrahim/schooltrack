package io.github.ocpabdurrahim.schooltrack.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The SAME cases exist in web/src/data/publiccourses.test.ts, minus the ones
 * for faultInSignup, which this side has no copy of: the form that needs it
 * is on the website.
 *
 * Worth having twice over. A phone number is normalised in two languages and
 * then used to BUILD A DOCUMENT ID, so if the two ever disagree about what
 * +8801712345678 is, the same person gets two rows on the web and one on the
 * phone, and the rule that says one request per course per number quietly
 * stops being true.
 */
class PublicCoursesTest {

    @Test
    fun `strips whatever punctuation somebody typed`() {
        assertEquals("01712345678", normalisePhone("01712-345678"))
        assertEquals("01712345678", normalisePhone("01712 345 678"))
        assertEquals("01712345678", normalisePhone(" 01712345678 "))
    }

    @Test
    fun `takes the country code off, written either way`() {
        assertEquals("01712345678", normalisePhone("+8801712345678"))
        assertEquals("01712345678", normalisePhone("8801712345678"))
        assertEquals("01712345678", normalisePhone("+880 1712-345678"))
    }

    @Test
    fun `puts back the nought somebody left off`() {
        assertEquals("01712345678", normalisePhone("1712345678"))
    }

    @Test
    fun `accepts every operator`() {
        for (d in 3..9) {
            val n = "01${d}12345678"
            assertTrue(n, PHONE_RE.matches(n))
        }
    }

    @Test
    fun `refuses what is not a mobile number`() {
        assertFalse(PHONE_RE.matches("01212345678"))   // no such operator
        assertFalse(PHONE_RE.matches("0171234567"))    // a digit short
        assertFalse(PHONE_RE.matches("017123456789"))  // a digit over
        assertFalse(PHONE_RE.matches("8801712345678")) // not normalised
        assertFalse(PHONE_RE.matches(""))
    }

    @Test
    fun `builds the same address from any way of writing the number`() {
        val want = "01712345678_grammar"
        assertEquals(want, signupId("01712345678", "grammar"))
        assertEquals(want, signupId("+8801712345678", "grammar"))
        assertEquals(want, signupId("01712-345678", "grammar"))
    }

    @Test
    fun `collapses a run of days`() {
        assertEquals("Sun to Thu", daysInWords(listOf("SUN", "MON", "TUE", "WED", "THU")))
        assertEquals("Mon to Wed", daysInWords(listOf("MON", "TUE", "WED")))
    }

    @Test
    fun `lists days that do not run together`() {
        assertEquals("Mon, Wed, Sat", daysInWords(listOf("MON", "WED", "SAT")))
    }

    @Test
    fun `reads the week in order however it was ticked`() {
        assertEquals("Mon, Wed, Sat", daysInWords(listOf("SAT", "MON", "WED")))
    }

    @Test
    fun `leaves two days as two days`() {
        // "Sun to Mon" is longer than "Sun, Mon" and says no more.
        assertEquals("Sun, Mon", daysInWords(listOf("SUN", "MON")))
    }

    @Test
    fun `copes with one day, no days, and a day that is not one`() {
        assertEquals("Fri", daysInWords(listOf("FRI")))
        assertEquals("", daysInWords(emptyList()))
        assertEquals("", daysInWords(listOf("SOMEDAY")))
    }

    @Test
    fun `writes a day the way a timetable does`() {
        assertEquals("Sun", dayShort("SUN"))
        assertEquals("Thu", dayShort("THU"))
    }

    @Test
    fun `uses the register's own week`() {
        // Not a second list of day names to fall out of step with the one the
        // attendance register and the holiday calendar already share.
        assertEquals(WEEKDAY_CODES, DAY_CODES)
        assertEquals("SUN", DAY_CODES.first())
    }
}

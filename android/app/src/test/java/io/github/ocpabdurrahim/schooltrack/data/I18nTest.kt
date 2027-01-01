package io.github.ocpabdurrahim.schooltrack.data

import org.junit.Assert.assertEquals
import org.junit.Test

class I18nTest {
    @Test
    fun `bangla numerals convert cleanly while grade letters and gpa stay English`() {
        assertEquals("85.5", AppI18n.normalizeBanglaDigits("৮৫.৫"))
        assertEquals("0123456789", AppI18n.normalizeBanglaDigits("০১২৩৪৫৬৭৮৯"))
        assertEquals("৮৫.৫", AppI18n.toBanglaDigits("85.5"))
        assertEquals("৭৮", AppI18n.fmtMark(78.0, AppLang.BN))
        assertEquals("78", AppI18n.fmtMark(78.0, AppLang.EN))

        val g = gradeFor(85.0, 100.0)
        assertEquals("A+", g.letter)
        assertEquals("5.00", gpaText(g.point))
    }

    @Test
    fun `subjectDisplayName prefers stored Bangla name and falls back to curriculum map`() {
        assertEquals(
            "গণিত (আবশ্যিক)",
            AppI18n.subjectDisplayName("Mathematics", "গণিত (আবশ্যিক)", AppLang.BN),
        )
        assertEquals("বাংলা ১ম পত্র", AppI18n.subjectDisplayName("Bangla 1st Paper", null, AppLang.BN))
        assertEquals("ইংরেজি ২য় পত্র", AppI18n.subjectDisplayName("English 2nd Paper", null, AppLang.BN))
        assertEquals("পদার্থবিজ্ঞান", AppI18n.subjectDisplayName("Physics", null, AppLang.BN))
    }

    @Test
    fun `trClassName and trExamName translate into Bangla`() {
        assertEquals("৮ম শ্রেণি", AppI18n.trClassName("Class 8", AppLang.BN))
        assertEquals("বার্ষিক পরীক্ষা ২০২৭", AppI18n.trExamName("Annual Exam 2027", AppLang.BN))
    }
}

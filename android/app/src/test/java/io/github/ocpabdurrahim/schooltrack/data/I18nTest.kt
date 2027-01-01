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
        assertEquals("উচ্চতর গণিত", AppI18n.subjectDisplayName("Higher Maths", null, AppLang.BN))
        assertEquals("কৃষি শিক্ষা", AppI18n.subjectDisplayName("Agriculture", null, AppLang.BN))
        assertEquals("কৃষি শিক্ষা", AppI18n.subjectDisplayName("Agriculture Studies", null, AppLang.BN))
        assertEquals(
            "ইসলাম/হিন্দু",
            listOf("Islam and Morality Education", "Hindu Religion")
                .mapNotNull { shortReligionBn(it) }
                .joinToString("/"),
        )
    }

    @Test
    fun `trClassName and trExamName translate into Bangla`() {
        assertEquals("৮ম শ্রেণি", AppI18n.trClassName("Class 8", AppLang.BN))
        assertEquals("বার্ষিক পরীক্ষা ২০২৭", AppI18n.trExamName("Annual Exam 2027", AppLang.BN))
        assertEquals("সরাসরি যান", AppI18n.tr("GO STRAIGHT TO", AppLang.BN))
        assertEquals("উপস্থিতি নিন", AppI18n.tr("Mark attendance", AppLang.BN))
        assertEquals("ফি আদায়", AppI18n.tr("Collect fee", AppLang.BN))
    }

    @Test
    fun `receipt-book and registration fee heads and session periods translate`() {
        assertEquals("রসিদ বইয়ের মূল্য", AppI18n.trFeeHead("RECEIPT BOOK PRICE", AppLang.BN))
        assertEquals("নিবন্ধন ফি", AppI18n.trFeeHead("Registration Fee", AppLang.BN))
        assertEquals("সেশন-২০২৭", AppI18n.tr("SESSION-2027", AppLang.BN))
        assertEquals("Registration Fee", AppI18n.trFeeHead("Registration Fee", AppLang.EN))
    }

    @Test
    fun `schoolNameFor and schoolAddressFor translate Matkhola school and address into Bangla`() {
        assertEquals(
            "মঠখোলা বহুমুখী উচ্চ বিদ্যালয়",
            AppI18n.schoolNameFor("Matkhola ML High School", null, AppLang.BN),
        )
        assertEquals(
            "মঠখোলা, পাকুন্দিয়া, কিশোরগঞ্জ",
            AppI18n.schoolAddressFor("Matkhola, Pakundia, Kishoreganj", null, AppLang.BN),
        )
        assertEquals(
            "Matkhola ML High School",
            AppI18n.schoolNameFor("Matkhola ML High School", null, AppLang.EN),
        )
    }

    @Test
    fun `transliterateNameToBn and studentDisplayName handle Bangladeshi names and overrides`() {
        assertEquals("মোঃ আবদুর রহিম", AppI18n.transliterateNameToBn("Md. Abdur Rahim"))
        assertEquals("নুসরাত জাহান", AppI18n.transliterateNameToBn("Nusrat Jahan"))
        assertEquals("লামিয়া", AppI18n.transliterateNameToBn("Lamia"))
        assertEquals(
            "লামিয়া আক্তার",
            AppI18n.studentDisplayName("Lamia", "লামিয়া আক্তার", AppLang.BN),
        )
        assertEquals(
            "Lamia",
            AppI18n.studentDisplayName("Lamia", "লামিয়া আক্তার", AppLang.EN),
        )
    }
}

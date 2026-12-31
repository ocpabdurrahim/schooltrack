package io.github.ocpabdurrahim.schooltrack.data

import org.junit.Assert.assertEquals
import org.junit.Test

class WordsTest {

    @Test
    fun formatsTakaAmountsUsingSouthAsianGrouping() {
        assertEquals("Zero Taka Only", takaInWords(0.0))
        assertEquals("Five Hundred Taka Only", takaInWords(500.0))
        assertEquals("One Lakh Twenty Five Thousand Four Hundred Fifty Taka Only", takaInWords(125450.0))
        assertEquals("Twelve Taka and Fifty Paisa Only", takaInWords(12.50))
    }

    @Test
    fun collapsesRepeatedPeriodsForChallanPrint() {
        val lines = listOf(
            PaymentLine("TUITION", "Monthly Tuition", "2026", "JAN-2026", 500.0, 0.0, 500.0),
            PaymentLine("TUITION", "Monthly Tuition", "2026", "FEB-2026", 500.0, 0.0, 500.0),
            PaymentLine("TUITION", "Monthly Tuition", "2026", "MAR-2026", 500.0, 50.0, 450.0),
            PaymentLine("EXAM", "Exam Fee", "2026", "ANNUAL-2026", 600.0, 0.0, 0.0, billedAmount = 600.0),
        )
        val got = summarizeChallanLines(lines)
        assertEquals(2, got.size)
        assertEquals("JAN-2026 .. MAR-2026 (3)", got[0].periodSummary)
        assertEquals(1450.0, got[0].amountPaid, 0.001)
        assertEquals(50.0, got[0].discountAmount, 0.001)
        assertEquals("ANNUAL-2026", got[1].periodSummary)
        assertEquals(600.0, got[1].billedAmount, 0.001)
    }
}

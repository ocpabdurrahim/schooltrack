package io.github.ocpabdurrahim.schooltrack.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The SAME cases exist in web/src/data/collectbuilder.test.ts.
 */
class CollectBuilderTest {

    private fun head(id: String, name: String, frequency: Frequency, sortOrder: Long = 0) = FeeHead(
        feeHeadId = id,
        headCode = id,
        headName = name,
        frequency = frequency,
        active = true,
        sortOrder = sortOrder,
    )

    private val tuition = head("TUITION", "Monthly Tuition Fee", Frequency.MONTHLY, 1)
    private val session = head("SESSION", "Annual Session Fee", Frequency.ONE_TIME, 2)
    private val exam = head("EXAM", "Examination Fee", Frequency.EXAM, 3)

    private fun col(
        h: FeeHead,
        periodLabel: String,
        grossAmount: Double,
        paid: Double = 0.0,
        discount: Double = 0.0,
        waived: Double = 0.0,
        unitRate: Double? = null,
    ) = Collectable(h, periodLabel, grossAmount, waived, paid, discount, unitRate)

    private val sampleRows = listOf(
        col(tuition, "JAN-2026", 200.0, paid = 200.0),
        col(tuition, "FEB-2026", 200.0, paid = 100.0),
        col(tuition, "MAR-2026", 200.0),
        col(tuition, "APR-2026", 200.0),
        col(session, "SESSION-2026", 1000.0, paid = 1000.0),
        col(exam, "HALF_YEARLY-2026", 600.0),
        col(exam, "ANNUAL_EXAM-2026", 600.0),
    )

    @Test
    fun groupsCollectablesByHeadWithPaidAndRemainingCounts() {
        val groups = groupCollectables(sampleRows)
        assertEquals(listOf("TUITION", "SESSION", "EXAM"), groups.map { it.head.feeHeadId })

        val (tuit, sess, ex) = groups
        assertFalse(tuit.isFullyPaid)
        assertEquals(300.0, tuit.paidAmount, 0.001)
        assertEquals(500.0, tuit.remainingAmount, 0.001)
        assertEquals(2.5, tuit.remainingQty, 0.001)
        assertEquals(1.0, tuit.defaultQty, 0.001)

        assertTrue(sess.isFullyPaid)
        assertEquals(0.0, sess.remainingQty, 0.001)
        assertEquals(0.0, sess.defaultQty, 0.001)

        assertFalse(ex.isFullyPaid)
        assertEquals(1200.0, ex.remainingAmount, 0.001)
        assertEquals(2.0, ex.remainingQty, 0.001)
        assertEquals(1.0, ex.defaultQty, 0.001)
    }

    @Test
    fun computesAnnualBillingSummaryAcrossAllHeads() {
        val groups = groupCollectables(sampleRows)
        assertEquals(
            AnnualSummary(3000.0, 1300.0, 0.0, 1700.0),
            annualSummaryFor(groups),
        )
    }

    @Test
    fun generatesAppropriateQtyPresets() {
        val groups = groupCollectables(sampleRows)
        assertEquals(listOf("1 mo", "Remaining (2.5 mos)"), qtyPresetsFor(groups[0]).map { it.label })
        assertEquals(emptyList<QtyPreset>(), qtyPresetsFor(groups[1]))
        assertEquals(listOf("1 Term", "2 Terms"), qtyPresetsFor(groups[2]).map { it.label })
    }

    @Test
    fun expandsPartialAndMultiPeriodSelectionWithDiscount() {
        val groups = groupCollectables(sampleRows)
        val lines = expandGroupToLines(
            groups[0],
            BuilderRowState(checked = true, unitRate = "200.00", qty = "2", discount = "50"),
            "2026",
        )
        assertEquals(
            listOf(
                PaymentLine("TUITION", "Monthly Tuition Fee", "2026", "FEB-2026", 200.0, 12.5, 87.5),
                PaymentLine("TUITION", "Monthly Tuition Fee", "2026", "MAR-2026", 200.0, 25.0, 175.0),
                PaymentLine("TUITION", "Monthly Tuition Fee", "2026", "APR-2026", 200.0, 12.5, 87.5),
            ),
            lines,
        )
        assertEquals(350.0, lines.sumOf { it.amountPaid }, 0.001)
        assertEquals(50.0, lines.sumOf { it.discountAmount }, 0.001)
    }

    @Test
    fun keepsInitialStateUncheckedForPaidHeadsAndCheckedForUnpaid() {
        val groups = groupCollectables(sampleRows)
        val init = initialBuilderRows(groups)
        assertTrue(init.getValue("TUITION").checked)
        assertEquals("1", init.getValue("TUITION").qty)
        assertFalse(init.getValue("SESSION").checked)
        assertEquals("0", init.getValue("SESSION").qty)
        assertTrue(init.getValue("EXAM").checked)
        assertEquals("1", init.getValue("EXAM").qty)
        assertEquals("HALF_YEARLY-2026", selectedPeriodSummary(groups[2], 1.0))
        assertEquals("HALF_YEARLY-2026, ANNUAL_EXAM-2026", selectedPeriodSummary(groups[2], 2.0))
    }

    @Test
    fun calculatesRowSubtotalsAndBuildsCustomFeeLines() {
        assertEquals(RowTotals(750.0, 50.0, 700.0), calcRowTotals("250", "3", "50"))
        val custom = buildCustomLine(
            CustomFeeItem("c1", "EXAM", "special-2026", "300", "2", "100", checked = true),
            exam,
            "2026",
        )
        assertEquals(
            PaymentLine("EXAM", "Examination Fee", "2026", "SPECIAL-2026", 600.0, 100.0, 500.0),
            custom,
        )
    }

    @Test
    fun groupsPerAbsenceFinesAndExpandsIntoDatedLines() {
        val fine = head("ABSENCE_FINE", "Absence Fine", Frequency.PER_ABSENCE, 4)
        val rows = listOf(
            col(fine, "ABS-2026-03-10", 20.0, paid = 20.0),
            col(fine, "ABS-2026-03-12", 20.0),
            col(fine, "ABS-2026-03-18", 20.0),
        )
        val groups = groupCollectables(rows)
        assertEquals(1, groups.size)
        assertEquals(20.0, groups[0].paidAmount, 0.001)
        assertEquals(40.0, groups[0].remainingAmount, 0.001)
        assertEquals(2.0, groups[0].remainingQty, 0.001)
        assertEquals(2.0, groups[0].defaultQty, 0.001)
        assertFalse(groups[0].isFullyPaid)
        assertEquals("Per Absence", freqBadgeLabel(Frequency.PER_ABSENCE))
        assertEquals("Days", qtyUnitLabel(Frequency.PER_ABSENCE))
        assertEquals(
            listOf("1 day" to 1.0, "All (2 days)" to 2.0),
            qtyPresetsFor(groups[0]).map { it.label to it.qty },
        )

        val lines = expandGroupToLines(
            groups[0],
            BuilderRowState(checked = true, unitRate = "20", qty = "2", discount = "0"),
            "2026",
        )
        assertEquals(
            listOf("ABS-2026-03-12" to 20.0, "ABS-2026-03-18" to 20.0),
            lines.map { it.periodLabel to it.amountPaid },
        )
    }

    @Test
    fun supportsSingleRowMultiDayImportedAbsenceFinesWithPartialCollection() {
        val fine = head("ABSENCE_FINE", "Absence Fine", Frequency.PER_ABSENCE, 4)
        val rows = listOf(
            col(fine, "ABSENCE-2026", 780.0, unitRate = 30.0),
        )
        val groups = groupCollectables(rows)
        assertEquals(30.0, groups[0].baseRate, 0.001)
        assertEquals(780.0, groups[0].remainingAmount, 0.001)
        assertEquals(26.0, groups[0].remainingQty, 0.001)
        assertEquals(26.0, groups[0].defaultQty, 0.001)

        val partial = expandGroupToLines(
            groups[0],
            BuilderRowState(checked = true, unitRate = "30", qty = "10", discount = "0"),
            "2026",
        )
        assertEquals(
            listOf(PaymentLine("ABSENCE_FINE", "Absence Fine", "2026", "ABSENCE-2026", 300.0, 0.0, 300.0)),
            partial,
        )
    }
}

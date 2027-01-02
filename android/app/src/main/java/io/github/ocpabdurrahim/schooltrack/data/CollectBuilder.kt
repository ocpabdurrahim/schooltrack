package io.github.ocpabdurrahim.schooltrack.data

import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min
import kotlin.math.round

private fun round2(n: Double): Double = round(n * 100.0) / 100.0

private fun fmtNum(n: Double): String =
    if (n == n.toLong().toDouble()) n.toLong().toString() else n.toString()

data class FeeHeadGroup(
    /** sessionYear + feeHeadId: the same head in two years is two rows. */
    val key: String,
    val sessionYear: String,
    val head: FeeHead,
    val periods: List<Collectable>,
    val unpaid: List<Collectable>,
    val cardRate: Double,
    val baseRate: Double,
    val waivedPerUnit: Double,
    val paidAmount: Double,
    val paidDiscount: Double,
    val remainingAmount: Double,
    val remainingQty: Double,
    val paidPeriodsCount: Int,
    val isFullyPaid: Boolean,
    val defaultQty: Double,
)

data class BuilderRowState(
    val checked: Boolean = false,
    val unitRate: String = "0",
    val qty: String = "0",
    val discount: String = "0",
)

data class CustomFeeItem(
    val id: String,
    val feeHeadId: String,
    val periodLabel: String,
    val unitRate: String,
    val qty: String,
    val discount: String,
    val checked: Boolean = true,
)

data class AnnualSummary(
    val netAnnualTotal: Double,
    val totalPaid: Double,
    val totalDiscount: Double,
    val remainingDue: Double,
)

data class QtyPreset(val label: String, val qty: Double, val primary: Boolean = false)

data class RowTotals(val gross: Double, val discount: Double, val subtotal: Double)

fun freqBadgeLabel(freq: Frequency): String = when (freq) {
    Frequency.MONTHLY -> "Monthly"
    Frequency.EXAM -> "Per Exam"
    Frequency.PER_ABSENCE -> "Per Absence"
    Frequency.ONE_TIME -> "Annual"
}

fun qtyUnitLabel(freq: Frequency): String = when (freq) {
    Frequency.MONTHLY -> "Months"
    Frequency.EXAM -> "Terms"
    Frequency.PER_ABSENCE -> "Days"
    Frequency.ONE_TIME -> "Times / Year"
}

/**
 * Groups period-level Collectables by fee head while keeping exact period
 * ordering so expanding any quantity back into PaymentLines stays 100%
 * aligned with Dues, StudentFees, and Receipts.
 *
 * Twin of web/src/data/collectbuilder.ts.
 */
fun groupCollectables(rows: List<Collectable>): List<FeeHeadGroup> {
    val byHead = linkedMapOf<String, MutableList<Collectable>>()
    for (c in rows) {
        byHead.getOrPut(c.sessionYear + "|" + c.head.feeHeadId) { mutableListOf() }.add(c)
    }

    val out = mutableListOf<FeeHeadGroup>()
    for (periods in byHead.values) {
        val head = periods[0].head
        val unpaid = periods.filter { it.outstanding > 0.0 }
        val ref = unpaid.firstOrNull() ?: periods[0]
        val baseRate = if (ref.unitRate != null && ref.unitRate > 0.0) ref.unitRate else ref.grossAmount
        val waivedPerUnit = if (ref.unitRate != null && ref.unitRate > 0.0) 0.0 else ref.waived
        val cardRate = round2(baseRate + waivedPerUnit)
        val paidAmount = round2(periods.sumOf { it.paid })
        val paidDiscount = round2(periods.sumOf { it.discount })
        val remainingAmount = round2(periods.sumOf { it.outstanding })
        val isFullyPaid = remainingAmount <= 0.0 || unpaid.isEmpty()
        val remainingQty = when {
            isFullyPaid -> 0.0
            baseRate > 0.0 -> round2(remainingAmount / baseRate)
            else -> unpaid.size.toDouble()
        }
        val paidPeriodsCount = periods.size - unpaid.size
        val defaultQty = when {
            isFullyPaid -> 0.0
            head.frequency == Frequency.PER_ABSENCE -> remainingQty
            remainingQty >= 1.0 -> 1.0
            else -> remainingQty
        }

        out += FeeHeadGroup(
            key = periods[0].sessionYear + "|" + head.feeHeadId,
            sessionYear = periods[0].sessionYear,
            head = head,
            periods = periods,
            unpaid = unpaid,
            cardRate = cardRate,
            baseRate = baseRate,
            waivedPerUnit = waivedPerUnit,
            paidAmount = paidAmount,
            paidDiscount = paidDiscount,
            remainingAmount = remainingAmount,
            remainingQty = remainingQty,
            paidPeriodsCount = paidPeriodsCount,
            isFullyPaid = isFullyPaid,
            defaultQty = defaultQty,
        )
    }
    return out
}

fun initialBuilderRows(groups: List<FeeHeadGroup>): Map<String, BuilderRowState> =
    groups.associate { g ->
        g.key to BuilderRowState(
            checked = !g.isFullyPaid,
            unitRate = String.format(java.util.Locale.US, "%.2f", g.baseRate),
            qty = fmtNum(g.defaultQty),
            discount = "0",
        )
    }

fun qtyPresetsFor(group: FeeHeadGroup): List<QtyPreset> {
    if (group.isFullyPaid || group.remainingQty <= 0.0) return emptyList()
    val rem = group.remainingQty

    if (group.head.frequency == Frequency.MONTHLY) {
        val std = listOf(1.0, 3.0, 6.0, 12.0)
        val presets = std.filter { it <= rem }.map { q ->
            val qi = q.toInt()
            QtyPreset(label = "$qi mo${if (qi > 1) "s" else ""}", qty = q)
        }.toMutableList()
        if (std.none { it == rem }) {
            presets += QtyPreset(
                label = "Remaining (${fmtNum(rem)} mo${if (rem == 1.0) "" else "s"})",
                qty = rem,
                primary = true,
            )
        }
        return presets
    }

    if (group.head.frequency == Frequency.EXAM) {
        val whole = rem.toInt()
        val presets = mutableListOf<QtyPreset>()
        for (t in 1..min(2, whole)) {
            presets += QtyPreset(label = "$t Term${if (t > 1) "s" else ""}", qty = t.toDouble())
        }
        if (rem > 2.0 || rem != whole.toDouble()) {
            presets += QtyPreset(label = "Remaining (${fmtNum(rem)})", qty = rem, primary = true)
        }
        return presets
    }

    if (group.head.frequency == Frequency.PER_ABSENCE) {
        val presets = mutableListOf<QtyPreset>()
        if (rem > 1.0) presets += QtyPreset(label = "1 day", qty = 1.0)
        presets += QtyPreset(
            label = "All (${fmtNum(rem)} day${if (rem == 1.0) "" else "s"})",
            qty = rem,
            primary = true,
        )
        return presets
    }

    if (rem < 1.0 || group.paidAmount > 0.0 || group.paidDiscount > 0.0) {
        return listOf(QtyPreset(label = "Remaining (${fmtNum(rem)}x)", qty = rem, primary = true))
    }
    return listOf(
        QtyPreset(label = "0.5x (Half)", qty = 0.5),
        QtyPreset(label = "1x (Full)", qty = 1.0),
    )
}

fun selectedPeriodSummary(group: FeeHeadGroup, qty: Double): String {
    if (group.isFullyPaid) {
        return group.periods.joinToString(", ") { it.periodLabel }
    }
    if (qty <= 0.0) return "${group.unpaid.size} unpaid period(s) available"
    val count = min(group.unpaid.size, max(1, ceil(qty).toInt()))
    val slice = group.unpaid.take(count).map { it.periodLabel }
    if (slice.size <= 3) return slice.joinToString(", ")
    return "${slice.first()} .. ${slice.last()} (${slice.size})"
}

fun calcRowTotals(unitRate: String, qty: String, discount: String): RowTotals {
    val rate = max(0.0, unitRate.toDoubleOrNull() ?: 0.0)
    val q = max(0.0, qty.toDoubleOrNull() ?: 0.0)
    val gross = round2(rate * q)
    val disc = min(gross, max(0.0, round2(discount.toDoubleOrNull() ?: 0.0)))
    val subtotal = max(0.0, round2(gross - disc))
    return RowTotals(gross = gross, discount = disc, subtotal = subtotal)
}

fun calcRowTotals(state: BuilderRowState): RowTotals =
    calcRowTotals(state.unitRate, state.qty, state.discount)

fun calcRowTotals(item: CustomFeeItem): RowTotals =
    calcRowTotals(item.unitRate, item.qty, item.discount)

fun annualSummaryFor(groups: List<FeeHeadGroup>): AnnualSummary {
    var netAnnualTotal = 0.0
    var totalPaid = 0.0
    var totalDiscount = 0.0
    var remainingDue = 0.0
    for (g in groups) {
        for (c in g.periods) netAnnualTotal += c.grossAmount
        totalPaid += g.paidAmount
        totalDiscount += g.paidDiscount
        remainingDue += g.remainingAmount
    }
    return AnnualSummary(
        netAnnualTotal = round2(netAnnualTotal),
        totalPaid = round2(totalPaid),
        totalDiscount = round2(totalDiscount),
        remainingDue = round2(remainingDue),
    )
}

fun expandGroupToLines(
    group: FeeHeadGroup,
    state: BuilderRowState?,
    sessionYear: String,
): List<PaymentLine> {
    if (state == null || !state.checked || group.isFullyPaid) return emptyList()
    val rate = max(0.0, state.unitRate.toDoubleOrNull() ?: 0.0)
    val qty = max(0.0, state.qty.toDoubleOrNull() ?: 0.0)
    if (rate <= 0.0 || qty <= 0.0) return emptyList()

    val targetGross = round2(rate * qty)
    val targetDiscount = min(targetGross, max(0.0, round2(state.discount.toDoubleOrNull() ?: 0.0)))
    val rateOverridden = kotlin.math.abs(rate - group.baseRate) >= 0.005
    val scale = if (group.baseRate > 0.0) rate / group.baseRate else 1.0

    val allocs = mutableListOf<Pair<Collectable, Double>>()
    var left = targetGross
    for (c in group.unpaid) {
        if (left <= 0.0001) break
        val cap = if (rateOverridden) round2(c.outstanding * scale) else c.outstanding
        val take = round2(min(cap, left))
        if (take <= 0.0) continue
        allocs += c to take
        left = round2(left - take)
    }
    if (left > 0.005 && allocs.isNotEmpty()) {
        val last = allocs.last()
        allocs[allocs.lastIndex] = last.first to round2(last.second + left)
    }
    if (allocs.isEmpty()) return emptyList()

    val allocSum = round2(allocs.sumOf { it.second })
    var discLeft = targetDiscount
    val lines = mutableListOf<PaymentLine>()
    for (i in allocs.indices) {
        val (c, grossShare) = allocs[i]
        val disc = if (i == allocs.lastIndex) {
            min(grossShare, round2(discLeft))
        } else {
            min(grossShare, round2((targetDiscount * grossShare) / (if (allocSum != 0.0) allocSum else 1.0)))
        }
        discLeft = round2(discLeft - disc)
        val paid = round2(max(0.0, grossShare - disc))
        if (paid <= 0.0 && disc <= 0.0) continue

        lines += PaymentLine(
            feeHeadId = group.head.feeHeadId,
            headName = group.head.headName,
            sessionYear = group.sessionYear.ifEmpty { sessionYear },
            periodLabel = c.periodLabel,
            grossAmount = when {
                rateOverridden -> round2(rate)
                c.unitRate != null -> round2(grossShare)
                else -> c.grossAmount
            },
            discountAmount = disc,
            amountPaid = paid,
        )
    }
    return lines
}

fun buildCustomLine(
    item: CustomFeeItem,
    head: FeeHead?,
    sessionYear: String,
): PaymentLine? {
    if (!item.checked || head == null) return null
    val period = item.periodLabel.trim().uppercase()
    if (period.isEmpty()) return null
    val (gross, discount, subtotal) = calcRowTotals(item)
    if (gross <= 0.0 || (subtotal <= 0.0 && discount <= 0.0)) return null
    return PaymentLine(
        feeHeadId = head.feeHeadId,
        headName = head.headName,
        sessionYear = sessionYear,
        periodLabel = period,
        grossAmount = gross,
        discountAmount = discount,
        amountPaid = subtotal,
    )
}

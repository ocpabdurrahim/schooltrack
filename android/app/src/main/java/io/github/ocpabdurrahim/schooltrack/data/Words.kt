package io.github.ocpabdurrahim.schooltrack.data

import kotlin.math.floor
import kotlin.math.round

private val ONES = listOf(
    "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
    "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
    "Seventeen", "Eighteen", "Nineteen",
)
private val TENS = listOf(
    "", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety",
)

private fun underHundred(n: Int): String {
    if (n < 20) return ONES[n]
    val t = n / 10
    val o = n % 10
    return if (o > 0) "${TENS[t]} ${ONES[o]}" else TENS[t]
}

private fun underThousand(n: Int): String {
    val h = n / 100
    val rest = n % 100
    val parts = mutableListOf<String>()
    if (h > 0) parts += "${ONES[h]} Hundred"
    if (rest > 0) parts += underHundred(rest)
    return parts.joinToString(" ")
}

private fun wordsForInt(n: Long): String {
    if (n == 0L) return "Zero"
    val crore = n / 10_000_000L
    val lakh = (n % 10_000_000L) / 100_000L
    val thousand = (n % 100_000L) / 1_000L
    val rem = (n % 1_000L).toInt()
    val parts = mutableListOf<String>()
    if (crore > 0L) parts += "${wordsForInt(crore)} Crore"
    if (lakh > 0L) parts += "${underHundred(lakh.toInt())} Lakh"
    if (thousand > 0L) parts += "${underHundred(thousand.toInt())} Thousand"
    if (rem > 0) parts += underThousand(rem)
    return parts.joinToString(" ")
}

/**
 * Formats a numeric taka amount in English words (South Asian grouping).
 * Twin of takaInWords() in web/src/data/words.ts.
 */
fun takaInWords(amount: Double): String {
    if (!amount.isFinite() || amount < 0.0) return "Zero Taka Only"
    val whole = floor(amount + 1e-6).toLong()
    val paisa = round((amount - whole) * 100.0).toInt()
    val main = "${wordsForInt(whole)} Taka"
    return if (paisa > 0) "$main and ${underHundred(paisa)} Paisa Only" else "$main Only"
}

data class ChallanItem(
    val feeHeadId: String,
    val headName: String,
    val periodSummary: String,
    val grossAmount: Double,
    val discountAmount: Double,
    val amountPaid: Double,
    val billedAmount: Double,
    val pendingDiscount: Double,
)

private fun round2Words(n: Double): Double = round(n * 100.0) / 100.0

/**
 * Collapses repeated periods of the same head (e.g. 12 months of tuition)
 * into one compact line for the 3-part A4 landscape challan.
 * Twin of summarizeChallanLines() in web/src/data/words.ts.
 */
fun summarizeChallanLines(lines: List<PaymentLine>): List<ChallanItem> {
    val byHead = linkedMapOf<String, MutableList<PaymentLine>>()
    for (l in lines) {
        val key = l.feeHeadId.ifEmpty { l.headName }
        byHead.getOrPut(key) { mutableListOf() }.add(l)
    }

    return byHead.values.map { group ->
        val first = group[0]
        val periods = group.map { it.periodLabel }.filter { it.isNotBlank() }
        val periodSummary = when {
            periods.isEmpty() -> ""
            periods.size == 1 -> periods[0]
            periods.size <= 2 -> periods.joinToString(", ")
            else -> "${periods.first()} .. ${periods.last()} (${periods.size})"
        }
        ChallanItem(
            feeHeadId = first.feeHeadId,
            headName = first.headName,
            periodSummary = periodSummary,
            grossAmount = round2Words(group.sumOf { it.grossAmount }),
            discountAmount = round2Words(group.sumOf { it.discountAmount }),
            amountPaid = round2Words(group.sumOf { it.amountPaid }),
            billedAmount = round2Words(group.sumOf { it.billedAmount ?: it.amountPaid }),
            pendingDiscount = round2Words(group.sumOf { it.pendingDiscount }),
        )
    }
}

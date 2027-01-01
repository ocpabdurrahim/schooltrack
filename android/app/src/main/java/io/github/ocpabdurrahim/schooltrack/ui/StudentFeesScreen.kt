package io.github.ocpabdurrahim.schooltrack.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import io.github.ocpabdurrahim.schooltrack.data.AdminRepository
import io.github.ocpabdurrahim.schooltrack.data.AppI18n
import io.github.ocpabdurrahim.schooltrack.data.AppLang
import io.github.ocpabdurrahim.schooltrack.data.FeeStatement
import io.github.ocpabdurrahim.schooltrack.data.FeesRepository
import io.github.ocpabdurrahim.schooltrack.data.Frequency
import io.github.ocpabdurrahim.schooltrack.data.Payment
import io.github.ocpabdurrahim.schooltrack.data.PeopleRepository
import io.github.ocpabdurrahim.schooltrack.data.SchoolSettings
import io.github.ocpabdurrahim.schooltrack.data.StudentDetail
import io.github.ocpabdurrahim.schooltrack.data.effectivePrivilege
import io.github.ocpabdurrahim.schooltrack.data.explainPrivilege
import io.github.ocpabdurrahim.schooltrack.data.formatClassLabel
import io.github.ocpabdurrahim.schooltrack.data.money
import io.github.ocpabdurrahim.schooltrack.data.sessionPickYears
import io.github.ocpabdurrahim.schooltrack.data.studentFeesPrintHtml

private val PERIOD_PREFIX_BN_STF = mapOf(
    "JAN" to "জানু", "FEB" to "ফেব্রু", "MAR" to "মার্চ", "APR" to "এপ্রিল",
    "MAY" to "মে", "JUN" to "জুন", "JUL" to "জুলাই", "AUG" to "আগস্ট",
    "SEP" to "সেপ্টে", "OCT" to "অক্টো", "NOV" to "নভে", "DEC" to "ডিসে",
    "SESSION" to "সেশন", "EXTRA" to "অতিরিক্ত", "ABSENCE" to "অনুপস্থিতি", "ABS" to "অনু.",
)

private fun trPeriodStudentFees(period: String, lang: AppLang): String {
    if (lang == AppLang.EN) return period
    val dashIdx = period.indexOf('-')
    if (dashIdx > 0) {
        val prefix = period.substring(0, dashIdx).uppercase()
        val rest = period.substring(dashIdx + 1)
        val bnPrefix = PERIOD_PREFIX_BN_STF[prefix]
        if (bnPrefix != null) return "$bnPrefix-${AppI18n.toBanglaDigits(rest)}"
    }
    return AppI18n.toBanglaDigits(period)
}

private fun trPrivilegeExplainStudentFees(privilege: String, lang: AppLang): String {
    val raw = explainPrivilege(privilege)
    if (lang == AppLang.EN) return raw
    return when (raw) {
        "no waiver — the full rate" -> "কোনো মওকুফ নেই — পূর্ণ হার"
        "no tuition fee" -> "বেতন সম্পূর্ণ মওকুফ"
        "50% off tuition" -> "বেতন ৫০% মওকুফ"
        else -> raw
    }
}

/**
 * What a child owes and has paid — the Compose twin of the web's StudentFees
 * page, and the fees report a parent opens.
 *
 * The arithmetic is the office's, from the same function the dues screen uses:
 * a monthly fee counted only up to the month the school has reached, a
 * one-time fee once, an exam fee never predicted. A parent and the office
 * reading different numbers would be worse than no report at all.
 *
 * Receipts are listed in full rather than linked: the receipt screen belongs to
 * the people who take money, so everything a receipt says is shown here.
 */
@Composable
fun StudentFeesScreen(
    studentId: String,
    onBack: () -> Unit,
    people: PeopleRepository = remember { PeopleRepository() },
    fees: FeesRepository = remember { FeesRepository() },
) {
    val lang by AppI18n.lang.collectAsState()
    var student by remember { mutableStateOf<StudentDetail?>(null) }
    var settings by remember { mutableStateOf<SchoolSettings?>(null) }
    var session by remember { mutableStateOf(fees.currentYear()) }
    var statement by remember { mutableStateOf<FeeStatement?>(null) }
    var receipts by remember { mutableStateOf<List<Payment>>(emptyList()) }
    var refused by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(true) }
    var problem by remember { mutableStateOf("") }
    val printHtml = rememberHtmlPrinter()

    LaunchedEffect(studentId) {
        settings = AdminRepository().getSettings()
        student = try {
            people.getStudent(studentId)
        } catch (_: Exception) {
            problem = AppI18n.bi("Those records could not be read.", "তথ্যগুলো পড়া যায়নি।", lang)
            null
        }
    }

    LaunchedEffect(student, session) {
        val s = student ?: return@LaunchedEffect
        busy = true
        val report = fees.feeReport(s, session)
        if (report == null) {
            refused = true
        } else {
            refused = false
            statement = report.first
            receipts = report.second.filter { r -> r.lines.any { it.sessionYear == session } }
        }
        busy = false
    }

    AdminScaffold(
        title = AppI18n.bi("Fees report", "ফি বিবরণী", lang),
        subtitle = student?.let {
            val classText = if (lang == AppLang.BN) {
                formatClassLabel(AppI18n.trClassName(it.className, lang), it.section)
            } else {
                formatClassLabel(it.className, it.section)
            }
            "${AppI18n.studentDisplayName(it.fullName, it.fullNameBn, lang)} · $classText · " +
                "${AppI18n.bi("Roll ", "রোল ", lang)}${AppI18n.fmtNum(it.rollNo, lang)}"
        },
        onBack = onBack,
    ) {
        Problem(problem)

        val years = sessionPickYears(fees.currentYear(), settings?.sessionLabel)
        Picker(
            AppI18n.bi("Session", "শিক্ষাবর্ষ", lang),
            years.map { it to AppI18n.fmtNum(it, lang) },
            session,
        ) { session = it }

        if (refused) {
            FeeCard {
                Text(
                    AppI18n.bi(
                        "Your account may not read the fee records. The head teacher and the " +
                            "accounts user can; a teacher cannot.",
                        "আপনার অ্যাকাউন্ট থেকে ফি রেকর্ড দেখা যাবে না। প্রধান শিক্ষক ও হিসাবরক্ষক এটি দেখতে পারেন; সাধারণ শিক্ষক নন।",
                        lang,
                    ),
                    style = MaterialTheme.typography.bodyMedium,
                    color = Muted,
                )
            }
            return@AdminScaffold
        }

        if (busy && statement == null) {
            Text(AppI18n.bi("Loading…", "লোড হচ্ছে…", lang), Modifier.padding(top = 12.dp), color = Muted)
            return@AdminScaffold
        }

        val report = statement ?: return@AdminScaffold

        FeeCard {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Figure(AppI18n.fmtNum(money(report.charged), lang), AppI18n.bi("charged so far", "এ পর্যন্ত ধার্য", lang), Ink, Modifier.weight(1f))
                Figure(AppI18n.fmtNum(money(report.paid), lang), AppI18n.bi("paid", "পরিশোধিত", lang), Green, Modifier.weight(1f))
                Figure(
                    AppI18n.fmtNum(money(report.outstanding), lang),
                    AppI18n.bi("outstanding", "বকেয়া", lang),
                    if (report.outstanding > 0) Bad else Green,
                    Modifier.weight(1f),
                )
            }
            if (report.waived > 0) {
                val privilege = effectivePrivilege(student?.privilege, student?.gender, session, settings)
                Text(
                    AppI18n.bi(
                        "$privilege — ${explainPrivilege(privilege)}. ${money(report.waived)} off this session's bill. The rates below are the ones this student is charged.",
                        "${AppI18n.tr(privilege, lang)} — ${trPrivilegeExplainStudentFees(privilege, lang)}। এই শিক্ষাবর্ষের বিলে ${AppI18n.fmtNum(money(report.waived), lang)} টাকা মওকুফ। নিচে এই শিক্ষার্থীর জন্য প্রযোজ্য হার দেখানো হয়েছে।",
                        lang,
                    ),
                    style = MaterialTheme.typography.bodySmall,
                    color = Green,
                    modifier = Modifier.padding(top = 10.dp),
                )
            }
            if (report.discount > 0) {
                Text(
                    AppI18n.bi(
                        "Discount allowed: ${money(report.discount)}",
                        "প্রদত্ত ছাড়: ${AppI18n.fmtNum(money(report.discount), lang)}",
                        lang,
                    ),
                    style = MaterialTheme.typography.bodySmall,
                    color = Muted,
                    modifier = Modifier.padding(top = 10.dp),
                )
            }
        }

        FeeCard {
            if (report.lines.isEmpty()) {
                Text(
                    AppI18n.bi(
                        "Nothing has been charged for this session yet.",
                        "এই শিক্ষাবর্ষের জন্য এখনো কোনো ফি ধার্য হয়নি।",
                        lang,
                    ),
                    style = MaterialTheme.typography.bodyMedium,
                    color = Muted,
                )
            }
            report.lines.forEach { l ->
                Row(
                    Modifier.fillMaxWidth().padding(vertical = 7.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(Modifier.weight(1f)) {
                        Text(
                            AppI18n.trFeeHead(l.headName, lang),
                            style = MaterialTheme.typography.bodyMedium,
                            fontWeight = FontWeight.SemiBold,
                        )
                        Text(
                            buildString {
                                append(
                                    if (l.rate == null) AppI18n.bi("no rate set", "হার নির্ধারিত নেই", lang)
                                    else AppI18n.fmtNum(money(l.rate!!), lang),
                                )
                                when {
                                    l.frequency == Frequency.MONTHLY && l.periods > 0 ->
                                        append(
                                            AppI18n.bi(
                                                " × ${l.periods} month" + if (l.periods == 1) "" else "s",
                                                " × ${AppI18n.fmtNum(l.periods, lang)} মাস",
                                                lang,
                                            ),
                                        )
                                    l.frequency == Frequency.EXAM && l.periods > 0 ->
                                        append(
                                            AppI18n.bi(
                                                " × ${l.periods} exam" + if (l.periods == 1) "" else "s",
                                                " × ${AppI18n.fmtNum(l.periods, lang)} পরীক্ষা",
                                                lang,
                                            ),
                                        )
                                    l.frequency == Frequency.EXAM -> append(AppI18n.bi(" per exam", " প্রতি পরীক্ষা", lang))
                                    else -> Unit
                                }
                                if (l.waived > 0) {
                                    append(
                                        AppI18n.bi(
                                            "  ·  ${money(l.waived)} waived",
                                            "  ·  ${AppI18n.fmtNum(money(l.waived), lang)} মওকুফ",
                                            lang,
                                        ),
                                    )
                                }
                                append(
                                    AppI18n.bi(
                                        "  ·  paid ${money(l.paid)}",
                                        "  ·  পরিশোধিত ${AppI18n.fmtNum(money(l.paid), lang)}",
                                        lang,
                                    ),
                                )
                                if (l.discount > 0) {
                                    append(
                                        AppI18n.bi(
                                            " + ${money(l.discount)} disc.",
                                            " + ${AppI18n.fmtNum(money(l.discount), lang)} ছাড়",
                                            lang,
                                        ),
                                    )
                                }
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = Muted,
                        )
                    }
                    Spacer(Modifier.width(10.dp))
                    Column(horizontalAlignment = Alignment.End) {
                        Text(
                            AppI18n.fmtNum(money(l.charged), lang),
                            style = MaterialTheme.typography.bodyMedium,
                        )
                        Text(
                            when {
                                l.balance > 0 -> AppI18n.bi(
                                    "owing ${money(l.balance)}",
                                    "বকেয়া ${AppI18n.fmtNum(money(l.balance), lang)}",
                                    lang,
                                )
                                // A free place is not "not charged yet": the
                                // school has decided, and the line should say so
                                l.waived > 0 && l.charged == 0.0 && l.paid == 0.0 ->
                                    AppI18n.bi("waived in full", "সম্পূর্ণ মওকুফ", lang)
                                // "settled" would be a strange thing to say
                                // about a fee nobody has been charged yet
                                l.charged == 0.0 && l.paid == 0.0 ->
                                    AppI18n.bi("not charged yet", "এখনো ধার্য হয়নি", lang)
                                else -> AppI18n.bi("settled", "পরিশোধিত", lang)
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = when {
                                l.balance > 0 -> Bad
                                l.waived > 0 && l.charged == 0.0 && l.paid == 0.0 -> Green
                                l.charged == 0.0 && l.paid == 0.0 -> Muted
                                else -> Green
                            },
                        )
                    }
                }
                HorizontalDivider(color = LineSoft)
            }
        }

        FeeCard {
            Text(
                AppI18n.bi("RECEIPTS", "রসিদসমূহ", lang),
                style = MaterialTheme.typography.labelMedium,
                fontWeight = FontWeight.Bold,
                color = Muted,
            )
            if (receipts.isEmpty()) {
                Text(
                    AppI18n.bi(
                        "No fees have been paid for this session yet.",
                        "এই শিক্ষাবর্ষে এখনো কোনো ফি পরিশোধ করা হয়নি।",
                        lang,
                    ),
                    style = MaterialTheme.typography.bodyMedium,
                    color = Muted,
                    modifier = Modifier.padding(top = 8.dp),
                )
            }
            receipts.forEach { r ->
                Row(
                    Modifier.fillMaxWidth().padding(top = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(Modifier.weight(1f)) {
                        Text(
                            AppI18n.fmtNum(r.receiptNo, lang),
                            style = MaterialTheme.typography.bodyMedium,
                            fontWeight = FontWeight.Bold,
                        )
                        Text(
                            "${AppI18n.fmtNum(r.paymentDate, lang)} · ${AppI18n.tr(r.method, lang)}",
                            style = MaterialTheme.typography.bodySmall,
                            color = Muted,
                        )
                    }
                    Text(
                        AppI18n.fmtNum(money(r.totalAmount), lang),
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.Bold,
                    )
                }
                r.lines.filter { it.sessionYear == session }.forEach { l ->
                    Row(
                        Modifier.fillMaxWidth().padding(start = 12.dp, top = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            "${AppI18n.trFeeHead(l.headName, lang)} · ${trPeriodStudentFees(l.periodLabel, lang)}",
                            style = MaterialTheme.typography.bodySmall,
                            color = Muted,
                            modifier = Modifier.weight(1f),
                        )
                        Text(
                            AppI18n.fmtNum(money(l.amountPaid), lang) +
                                if (l.discountAmount > 0) {
                                    AppI18n.bi(
                                        " (disc. ${money(l.discountAmount)})",
                                        " (ছাড় ${AppI18n.fmtNum(money(l.discountAmount), lang)})",
                                        lang,
                                    )
                                } else {
                                    ""
                                },
                            style = MaterialTheme.typography.bodySmall,
                            color = Muted,
                        )
                    }
                }
            }
        }

        Text(
            AppI18n.bi(
                "Monthly fees are counted up to this month only, so nothing is shown as owing for " +
                    "months that have not happened. An exam fee is charged once per exam set up " +
                    "for the session. A balance is worked out fee by fee: paying one fee in " +
                    "advance does not settle another. If any of this disagrees with the school's own " +
                    "ledger, the office's figure is the one to go by.",
                "মাসিক ফি শুধু চলতি মাস পর্যন্ত গণনা করা হয়েছে, তাই ভবিষ্যতের মাসের বকেয়া দেখানো হয়নি। শিক্ষাবর্ষে নির্ধারিত প্রতিটি পরীক্ষার জন্য একবার পরীক্ষার ফি ধার্য হয়। প্রতিটি ফি খাতের বকেয়া আলাদাভাবে হিসাব হয়: একটি ফি অগ্রিম দিলে অন্য ফি সমন্বয় হয় না। কোনো অমিল দেখা গেলে বিদ্যালয়ের অফিসের হিসাবই চূড়ান্ত।",
                lang,
            ),
            style = MaterialTheme.typography.bodySmall,
            color = Muted,
            modifier = Modifier.padding(top = 14.dp),
        )
        if (!busy && !refused && student != null && statement != null) {
            Row(Modifier.fillMaxWidth().padding(top = 10.dp), horizontalArrangement = Arrangement.End) {
                PrintPdfButton(label = AppI18n.bi("Print / Save PDF", "প্রিন্ট / পিডিএফ সংরক্ষণ", lang)) {
                    printHtml(
                        AppI18n.bi(
                            "Fees - ${student!!.fullName}",
                            "ফি বিবরণী - ${AppI18n.studentDisplayName(student!!.fullName, student!!.fullNameBn, lang)}",
                            lang,
                        ),
                        studentFeesPrintHtml(settings, student!!, session, statement!!, receipts),
                        false,
                    )
                }
            }
        }
    }
}

@Composable
private fun FeeCard(content: @Composable ColumnScope.() -> Unit) {
    Card(
        Modifier.fillMaxWidth().padding(top = 10.dp),
        colors = CardDefaults.cardColors(containerColor = Color.White),
        border = BorderStroke(1.dp, Line),
        elevation = CardDefaults.cardElevation(defaultElevation = 0.dp),
    ) {
        Column(Modifier.padding(14.dp), content = content)
    }
}

@Composable
private fun Figure(value: String, label: String, colour: Color, modifier: Modifier = Modifier) {
    Column(
        modifier
            .clip(RoundedCornerShape(10.dp))
            .border(BorderStroke(1.dp, Line), RoundedCornerShape(10.dp))
            .background(Color.White)
            .padding(vertical = 10.dp, horizontal = 8.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(value, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = colour)
        Text(label, style = MaterialTheme.typography.labelSmall, color = Muted, textAlign = TextAlign.Center)
    }
}

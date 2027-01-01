package io.github.ocpabdurrahim.schooltrack.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.Checkbox
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import io.github.ocpabdurrahim.schooltrack.data.AppI18n
import io.github.ocpabdurrahim.schooltrack.data.Expense
import io.github.ocpabdurrahim.schooltrack.data.ExpenseHead
import io.github.ocpabdurrahim.schooltrack.data.ExpensesRepository
import io.github.ocpabdurrahim.schooltrack.data.FeesRepository
import io.github.ocpabdurrahim.schooltrack.data.MonthSummary
import io.github.ocpabdurrahim.schooltrack.data.expenseBreakdown
import io.github.ocpabdurrahim.schooltrack.data.lastMonths
import io.github.ocpabdurrahim.schooltrack.data.money
import io.github.ocpabdurrahim.schooltrack.data.monthLabel
import kotlinx.coroutines.launch

@Composable
fun ExpensesScreen(
    email: String,
    isAdmin: Boolean,
    onBack: () -> Unit,
    repo: ExpensesRepository = remember { ExpensesRepository() },
    fees: FeesRepository = remember { FeesRepository() },
) {
    val lang by AppI18n.lang.collectAsState()
    val scope = rememberCoroutineScope()
    val today = remember { fees.todayDate() }

    var heads by remember { mutableStateOf<List<ExpenseHead>>(emptyList()) }
    var headId by remember { mutableStateOf("") }
    var amount by remember { mutableStateOf("") }
    var expenseDate by remember { mutableStateOf(today) }
    var paidTo by remember { mutableStateOf("") }
    var method by remember { mutableStateOf("Cash") }
    var remarks by remember { mutableStateOf("") }

    var headCode by remember { mutableStateOf("") }
    var headName by remember { mutableStateOf("") }

    var from by remember { mutableStateOf(today.substring(0, 7) + "-01") }
    var to by remember { mutableStateOf(today) }
    var rows by remember { mutableStateOf<List<Expense>>(emptyList()) }
    var busy by remember { mutableStateOf(true) }
    var note by remember { mutableStateOf("") }
    var problem by remember { mutableStateOf("") }

    suspend fun loadHeads() {
        heads = try {
            repo.listHeads()
        } catch (_: Exception) {
            problem = AppI18n.bi("Could not read the expense heads. Only the head and accounts may.", "ব্যয়ের খাত পড়া যায়নি। শুধু প্রধান শিক্ষক ও হিসাবরক্ষক এটি দেখতে পারেন।", lang)
            emptyList()
        }
        if (headId.isBlank()) headId = heads.firstOrNull { it.active }?.expenseHeadId.orEmpty()
        busy = false
    }

    LaunchedEffect(Unit) { loadHeads() }

    LaunchedEffect(from, to, note) {
        rows = try { repo.between(from, to) } catch (_: Exception) { emptyList() }
    }

    val head = heads.firstOrNull { it.expenseHeadId == headId }
    val (total, byHead) = expenseBreakdown(rows)

    AdminScaffold(AppI18n.tr("Expenses", lang), AppI18n.bi("What the school spends, and on what", "বিদ্যালয় কোথায় কত খরচ করে", lang), onBack) {
        if (note.isNotEmpty()) {
            Text(note, color = MaterialTheme.colorScheme.primary,
                 modifier = Modifier.padding(bottom = 8.dp))
        }
        Problem(problem)

        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Text(AppI18n.bi("Record a payment", "পরিশোধ নথিভুক্ত করুন", lang), style = MaterialTheme.typography.titleMedium)
                Picker(
                    AppI18n.bi("Head", "খাত", lang),
                    heads.filter { it.active }.map { it.expenseHeadId to AppI18n.tr(it.headName, lang) },
                    headId,
                ) { headId = it }
                Field(AppI18n.bi("Amount", "পরিমাণ", lang), amount, numeric = true) { amount = it }
                Field(AppI18n.bi("Date (YYYY-MM-DD)", "তারিখ (YYYY-MM-DD)", lang), expenseDate) { expenseDate = it }
                Field(AppI18n.bi("Paid to", "যাকে দেওয়া হয়েছে", lang), paidTo) { paidTo = it }
                Picker(
                    AppI18n.tr("Method", lang),
                    listOf("Cash", "bKash", "Bank", "Cheque").map { it to AppI18n.tr(it, lang) },
                    method,
                ) { method = it }
                Field(AppI18n.tr("Remarks", lang), remarks) { remarks = it }

                Button(
                    enabled = !busy && heads.isNotEmpty(),
                    onClick = {
                        val h = head ?: run { problem = AppI18n.bi("Pick an expense head.", "ব্যয়ের একটি খাত বেছে নিন।", lang); return@Button }
                        val value = amount.trim().toDoubleOrNull() ?: 0.0
                        if (value <= 0) { problem = AppI18n.bi("Enter an amount.", "পরিমাণ লিখুন।", lang); return@Button }
                        busy = true; problem = ""; note = ""
                        scope.launch {
                            try {
                                val voucher = repo.record(
                                    head = h,
                                    amount = value,
                                    expenseDate = expenseDate,
                                    paidTo = paidTo.ifBlank { null },
                                    method = method,
                                    remarks = remarks.ifBlank { null },
                                    enteredBy = email,
                                )
                                amount = ""; paidTo = ""; remarks = ""
                                note = AppI18n.bi("Recorded as $voucher.", "${AppI18n.fmtNum(voucher, lang)} হিসেবে নথিভুক্ত হয়েছে।", lang)
                            } catch (_: Exception) {
problem = AppI18n.bi("That was refused. Only the head or the accounts user may record an expense.", "অনুমতি দেওয়া হয়নি। শুধু প্রধান শিক্ষক বা হিসাবরক্ষক ব্যয় নথিভুক্ত করতে পারেন।", lang)
                            }
                            busy = false
                        }
                    },
                    modifier = Modifier.padding(top = 12.dp),
                ) { Text(AppI18n.bi("Record expense", "ব্যয় নথিভুক্ত করুন", lang)) }

                Text(
AppI18n.bi("The voucher number is given as the entry is written, in one transaction. An expense is never deleted: one entered wrongly is corrected by another entry.", "এন্ট্রি লেখার সময়ই এক লেনদেনে ভাউচার নম্বর দেওয়া হয়। ব্যয় কখনো মুছে ফেলা হয় না: ভুল এন্ট্রি আরেকটি এন্ট্রি দিয়ে সংশোধন করা হয়।", lang),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 8.dp),
                )
            }
        }

        Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
            Column(Modifier.padding(16.dp)) {
                Field(AppI18n.bi("From (YYYY-MM-DD)", "শুরু (YYYY-MM-DD)", lang), from) { from = it }
                Field(AppI18n.bi("To (YYYY-MM-DD)", "শেষ (YYYY-MM-DD)", lang), to) { to = it }

                Row(
                    Modifier.fillMaxWidth().padding(top = 12.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column {
                        Text(AppI18n.fmtNum(money(total), lang), style = MaterialTheme.typography.headlineSmall)
                        Text(
                            AppI18n.bi("spent", "ব্যয় হয়েছে", lang),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    Column(horizontalAlignment = Alignment.End) {
                        Text(AppI18n.fmtNum(rows.size, lang), style = MaterialTheme.typography.headlineSmall)
                        Text(
                            AppI18n.bi("vouchers", "ভাউচার", lang),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }

                if (byHead.isNotEmpty()) {
                    HorizontalDivider(Modifier.padding(vertical = 10.dp))
                    byHead.forEach { (name, amt) ->
                        Row(
                            Modifier.fillMaxWidth().padding(vertical = 4.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(AppI18n.tr(name, lang), style = MaterialTheme.typography.bodyMedium)
                            Text(AppI18n.fmtNum(money(amt), lang), style = MaterialTheme.typography.bodyMedium)
                        }
                    }
                }
            }
        }

        Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
            Column(Modifier.padding(16.dp)) {
                Text(AppI18n.bi("Vouchers", "ভাউচারসমূহ", lang), style = MaterialTheme.typography.titleMedium)
                if (rows.isEmpty()) Text(AppI18n.bi("Nothing was spent in this period.", "এই সময়ে কোনো ব্যয় হয়নি।", lang))
                rows.forEach { e ->
                    Row(
                        Modifier.fillMaxWidth().padding(vertical = 8.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(AppI18n.fmtNum(e.voucherNo, lang), style = MaterialTheme.typography.bodyLarge)
                            Text(
                                AppI18n.tr(e.headName, lang) + (e.paidTo?.let { "  ·  " + it } ?: "") +
                                    "  ·  " + AppI18n.fmtNum(e.expenseDate, lang),
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        Text(AppI18n.fmtNum(money(e.amount), lang), fontWeight = FontWeight.Bold)
                    }
                    HorizontalDivider()
                }
            }
        }

        if (isAdmin) {
            Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
                Column(Modifier.padding(16.dp)) {
                    Text(AppI18n.bi("Expense heads", "ব্যয়ের খাতসমূহ", lang), style = MaterialTheme.typography.titleMedium)
                    heads.forEach { h ->
                        Row(
                            Modifier.fillMaxWidth()
                                .clickable { headCode = h.headCode; headName = h.headName }
                                .padding(vertical = 8.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(AppI18n.tr(h.headName, lang), style = MaterialTheme.typography.bodyMedium)
                            Text(
                                h.headCode + if (!h.active) AppI18n.bi("  ·  off", "  ·  বন্ধ", lang) else "",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        HorizontalDivider()
                    }

                    Field(AppI18n.tr("Code", lang), headCode) { headCode = it }
                    Field(AppI18n.bi("Name", "নাম", lang), headName) { headName = it }
                    Button(
                        enabled = !busy,
                        onClick = {
                            if (headCode.isBlank() || headName.isBlank()) {
                                problem = AppI18n.bi("An expense head needs a code and a name.", "ব্যয়ের খাতের জন্য কোড ও নাম দুটোই লাগবে।", lang)
                                return@Button
                            }
                            busy = true; problem = ""
                            scope.launch {
                                try {
                                    repo.saveHead(
                                        ExpenseHead(
                                            expenseHeadId = "",
                                            headCode = headCode,
                                            headName = headName,
                                            active = true,
                                            sortOrder = (heads.lastOrNull()?.sortOrder ?: 0L) + 1,
                                        ),
                                    )
                                    headCode = ""; headName = ""
                                    loadHeads()
                                } catch (_: Exception) {
                                    problem = AppI18n.bi("Only an administrator may change the expense heads.", "শুধু অ্যাডমিন ব্যয়ের খাত বদলাতে পারেন।", lang)
                                    busy = false
                                }
                            }
                        },
                        modifier = Modifier.padding(top = 12.dp),
                    ) { Text(AppI18n.bi("Save head", "খাত সংরক্ষণ করুন", lang)) }
                }
            }
        }
    }
}

// ===========================================================================
// income against expense

@Composable
fun IncomeExpenseScreen(
    onBack: () -> Unit,
    repo: ExpensesRepository = remember { ExpensesRepository() },
    fees: FeesRepository = remember { FeesRepository() },
) {
    val lang by AppI18n.lang.collectAsState()
    var count by remember { mutableStateOf(6) }
    var rows by remember { mutableStateOf<List<MonthSummary>>(emptyList()) }
    var busy by remember { mutableStateOf(true) }
    var problem by remember { mutableStateOf("") }

    LaunchedEffect(count) {
        busy = true
        rows = try {
            repo.incomeExpense(lastMonths(fees.todayDate(), count))
        } catch (_: Exception) {
            problem = AppI18n.bi("Could not build the report. Only the head and accounts may.", "প্রতিবেদন তৈরি করা যায়নি। শুধু প্রধান শিক্ষক ও হিসাবরক্ষক এটি দেখতে পারেন।", lang)
            emptyList()
        }
        busy = false
    }

    val income = rows.sumOf { it.income }
    val expense = rows.sumOf { it.expense }
    // null all the way through when payroll is not this user's to read, so the
    // screen can say "not shown" instead of printing a confident zero.
    val salaryShown = rows.any { it.salary != null }
    val salary = rows.sumOf { it.salary ?: 0.0 }
    val net = income - expense - salary
    val peak = maxOf(1.0, rows.maxOfOrNull { maxOf(it.income, it.spent) } ?: 1.0)

    AdminScaffold(AppI18n.tr("Income and expense", lang), AppI18n.bi("Fees collected against money spent", "আদায়কৃত ফি বনাম ব্যয়", lang), onBack) {
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Picker(
                    AppI18n.bi("Months", "মাসের সংখ্যা", lang),
                    listOf("3", "6", "12").map { it to AppI18n.fmtNum(it, lang) },
                    count.toString(),
                ) { count = it.toIntOrNull() ?: 6 }

                Row(
                    Modifier.fillMaxWidth().padding(top = 12.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column {
                        Text(
                            AppI18n.fmtNum(money(income), lang),
                            style = MaterialTheme.typography.titleLarge,
                            color = MaterialTheme.colorScheme.primary,
                        )
                        Text(
                            AppI18n.bi("collected", "আদায় হয়েছে", lang),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(
                            AppI18n.fmtNum(money(expense), lang),
                            style = MaterialTheme.typography.titleLarge,
                            color = MaterialTheme.colorScheme.error,
                        )
                        Text(
                            AppI18n.bi("on vouchers", "ভাউচারে ব্যয়", lang),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    Column(horizontalAlignment = Alignment.End) {
                        Text(
                            if (salaryShown) AppI18n.fmtNum(money(salary), lang) else "—",
                            style = MaterialTheme.typography.titleLarge,
                            color = if (salaryShown) MaterialTheme.colorScheme.error
                            else MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        Text(
                            if (salaryShown) AppI18n.bi("on salaries", "বেতনে ব্যয়", lang) else AppI18n.bi("salaries not shown", "বেতন দেখানো হয়নি", lang),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    Column(horizontalAlignment = Alignment.End) {
                        Text(AppI18n.fmtNum(money(net), lang), style = MaterialTheme.typography.titleLarge)
                        Text(
                            if (net < 0) AppI18n.bi("short", "ঘাটতি", lang) else AppI18n.bi("left", "অবশিষ্ট", lang),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
                Problem(problem)
            }
        }

        Card(Modifier.fillMaxWidth().padding(top = 12.dp)) {
            Column(Modifier.padding(16.dp)) {
                if (busy) Text(AppI18n.bi("Working…", "হিসাব হচ্ছে…", lang))
                rows.forEach { r ->
                    Text(
                        AppI18n.tr(monthLabel(r.month), lang),
                        style = MaterialTheme.typography.bodyMedium,
                        modifier = Modifier.padding(top = 10.dp),
                    )
                    Text(
                        AppI18n.fmtNum(money(r.income), lang) + " − " + AppI18n.fmtNum(money(r.spent), lang) +
                            (r.salary?.takeIf { it > 0 }
                                ?.let { AppI18n.bi("  (incl. " + money(it) + " salary)", "  (বেতন " + AppI18n.fmtNum(money(it), lang) + "সহ)", lang) } ?: "") +
                            " = " + AppI18n.fmtNum(money(r.net), lang),
                        style = MaterialTheme.typography.bodySmall,
                        color = if (r.net < 0) MaterialTheme.colorScheme.error
                        else MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    // two bars on the same scale, so the months compare
                    Bar(r.income / peak, MaterialTheme.colorScheme.primary)
                    Bar(r.spent / peak, MaterialTheme.colorScheme.error)
                }

                Text(
                    AppI18n.bi(
                        "Income is what was actually collected in the month, not what was billed — unpaid dues are not income. Salaries are counted in the month they were PAID, not the month they were earned, so both sides of a month are money that actually moved. They come straight from the payroll screen: do not enter a salary as an expense voucher as well, or it will be counted twice." +
                            if (!salaryShown) {
                                "  Salaries are NOT included in these figures: what each member of staff is paid is the head teacher's to see. The totals above are fees against vouchers only."
                            } else {
                                ""
                            },
                        "আয় মানে ওই মাসে প্রকৃতপক্ষে আদায় হওয়া অর্থ, ধার্য করা অর্থ নয় — অপরিশোধিত বকেয়া আয় নয়। বেতন যে মাসে পরিশোধ করা হয়েছে সেই মাসেই ধরা হয়, যে মাসের জন্য প্রাপ্য সেই মাসে নয়, যাতে মাসের দুই দিকই প্রকৃত অর্থের চলাচল হয়। বেতন সরাসরি বেতন-পরিশোধের পর্দা থেকে আসে: বেতনকে ব্যয়ের ভাউচার হিসেবেও লিখবেন না, তাহলে তা দুইবার গণনা হবে।" +
                            if (!salaryShown) {
                                "  এই হিসাবে বেতন অন্তর্ভুক্ত নয়: প্রত্যেক কর্মীর বেতন প্রধান শিক্ষকেরই দেখার বিষয়। উপরের মোট শুধু ফি বনাম ভাউচার।"
                            } else {
                                ""
                            },
                        lang,
                    ),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 14.dp),
                )
            }
        }
    }
}

@Composable
private fun Bar(fraction: Double, colour: androidx.compose.ui.graphics.Color) {
    Box(
        Modifier.fillMaxWidth().height(6.dp).padding(top = 2.dp)
            .clip(RoundedCornerShape(3.dp))
            .background(MaterialTheme.colorScheme.surfaceVariant),
    ) {
        Box(
            Modifier.fillMaxWidth(fraction.coerceIn(0.0, 1.0).toFloat())
                .height(6.dp)
                .clip(RoundedCornerShape(3.dp))
                .background(colour),
        )
    }
}

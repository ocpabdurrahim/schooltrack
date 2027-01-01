package io.github.ocpabdurrahim.schooltrack.ui

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import io.github.ocpabdurrahim.schooltrack.data.Access
import io.github.ocpabdurrahim.schooltrack.data.AdminRepository
import io.github.ocpabdurrahim.schooltrack.data.AppI18n
import io.github.ocpabdurrahim.schooltrack.data.AppLang
import io.github.ocpabdurrahim.schooltrack.data.Cells
import io.github.ocpabdurrahim.schooltrack.data.ClassRow
import io.github.ocpabdurrahim.schooltrack.data.PeopleRepository
import io.github.ocpabdurrahim.schooltrack.data.StudentDetail
import io.github.ocpabdurrahim.schooltrack.data.StudentRow
import io.github.ocpabdurrahim.schooltrack.data.blankGrid
import io.github.ocpabdurrahim.schooltrack.data.classLabelFor
import io.github.ocpabdurrahim.schooltrack.data.clipboardCells
import io.github.ocpabdurrahim.schooltrack.data.gridToList
import io.github.ocpabdurrahim.schooltrack.data.isClassTeacherRole
import io.github.ocpabdurrahim.schooltrack.data.managedClassesFor
import io.github.ocpabdurrahim.schooltrack.data.normalizeSessionYear
import io.github.ocpabdurrahim.schooltrack.data.parseStudentRows
import io.github.ocpabdurrahim.schooltrack.data.pasteInto
import io.github.ocpabdurrahim.schooltrack.data.prepareStudentRows
import io.github.ocpabdurrahim.schooltrack.data.removeRow
import io.github.ocpabdurrahim.schooltrack.data.setCell
import io.github.ocpabdurrahim.schooltrack.data.studentColumn
import io.github.ocpabdurrahim.schooltrack.data.underColumns
import io.github.ocpabdurrahim.schooltrack.data.withSpareRows
import kotlinx.coroutines.launch

private enum class RowState { READY, STOPPED, SAVED, FAILED }

private data class Shown(
    val row: StudentRow,
    val state: RowState,
    val studentId: String = "",
)

/**
 * The form's columns, in the order the office reads them off a register.
 *
 * The keys are the headings the list parser already understands, so the grid
 * is a nicer way to TYPE the list and not a second way to interpret it.
 */
private val COLUMNS = listOf(
    SheetColumn("roll", "Roll", 52.dp, numeric = true),
    SheetColumn("name", "Name", 168.dp),
    SheetColumn("father", "Father", 150.dp),
    SheetColumn("mother", "Mother", 150.dp),
    SheetColumn("mobile", "Mobile", 130.dp, numeric = true),
    SheetColumn("dob", "Date of birth", 118.dp),
    SheetColumn("session", "Session", 90.dp),
    SheetColumn("reg no", "Reg no", 110.dp),
    SheetColumn("group", "Group", 120.dp),
    SheetColumn("religion", "Religion", 100.dp),
    SheetColumn("privilege", "Privilege", 120.dp),
    SheetColumn("sex", "Sex", 70.dp),
    SheetColumn("blood", "Blood", 80.dp),
)

private val HEADINGS = COLUMNS.map { it.key }

private fun localizedColumns(lang: AppLang): List<SheetColumn> {
    if (lang == AppLang.EN) return COLUMNS
    return COLUMNS.map { col ->
        val bn = when (col.key) {
            "roll" -> "রোল"
            "name" -> "নাম"
            "father" -> "পিতার নাম"
            "mother" -> "মাতার নাম"
            "mobile" -> "মোবাইল"
            "dob" -> "জন্ম তারিখ"
            "session" -> "শিক্ষাবর্ষ"
            "reg no" -> "রেজি নং"
            "group" -> "বিভাগ"
            "religion" -> "ধর্ম"
            "privilege" -> "সুবিধা"
            "sex" -> "লিঙ্গ"
            "blood" -> "রক্তের গ্রুপ"
            else -> col.label
        }
        col.copy(label = bn)
    }
}

/**
 * A whole section typed in at once — the Compose twin of the web's "Add many
 * students".
 *
 * The single form is right for one student and wrong for forty, which is what
 * January is. This is a grid because the register the office copies from is a
 * grid and the file the list arrives in is a grid; a box of text asks somebody
 * to hold eleven columns in their head and shows nothing when they lose
 * count.
 *
 * The grid is only a way of typing. What was typed goes to the same
 * parseStudentRows the paste box used, and each row is saved through the same
 * saveStudent as the single form, so the student numbers, the rules and the
 * audit stamp are identical on both clients.
 *
 * It shows the reading before it writes anything on purpose: a bulk import
 * that saves first and reports afterwards leaves someone deleting forty
 * records by hand, and this app does not delete students at all.
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun StudentsBatchScreen(
    onOpen: (String) -> Unit,
    onBack: () -> Unit,
    access: Access? = null,
    admin: AdminRepository = remember { AdminRepository() },
    people: PeopleRepository = remember { PeopleRepository() },
) {
    val scope = rememberCoroutineScope()
    val clipboard = LocalClipboardManager.current
    val lang by AppI18n.lang.collectAsState()
    val displayColumns = remember(lang) { localizedColumns(lang) }
    var classes by remember { mutableStateOf<List<ClassRow>>(emptyList()) }
    var classId by remember { mutableStateOf("") }
    var cells by remember { mutableStateOf(blankGrid(8, COLUMNS.size)) }
    var fromFile by remember { mutableStateOf("") }
    var rows by remember { mutableStateOf<List<Shown>?>(null) }
    var taken by remember { mutableStateOf(0) }
    var sectionStudents by remember { mutableStateOf<List<StudentDetail>>(emptyList()) }
    var activeSession by remember {
        mutableStateOf(java.util.Calendar.getInstance().get(java.util.Calendar.YEAR).toString())
    }
    var busy by remember { mutableStateOf(true) }
    var problem by remember { mutableStateOf("") }
    var done by remember { mutableStateOf(false) }

    // Typing in the form is the one thing that must never be answered with a
    // stale reading. Every change drops it, the same as the web.
    fun edited(next: Cells) {
        cells = next; fromFile = ""; rows = null; done = false
    }

    LaunchedEffect(Unit) {
        try {
            val all = admin.listAllClasses()
            val settings = runCatching { admin.getSettings() }.getOrNull()
            activeSession = normalizeSessionYear(
                settings?.sessionLabel,
                java.util.Calendar.getInstance().get(java.util.Calendar.YEAR).toString(),
            )
            val visible = if (access?.isClassTeacherRole == true) {
                access.managedClassesFor(all) { it.classTeacher }
            } else {
                all
            }
            classes = visible
            classId = visible.firstOrNull { it.active }?.classId.orEmpty()
        } catch (_: Exception) {
            problem = AppI18n.bi("Could not read the sections.", "শাখাগুলো পড়া যায়নি।", lang)
        }
        busy = false
    }

    LaunchedEffect(classId) {
        sectionStudents = if (classId.isBlank()) {
            emptyList()
        } else {
            runCatching { people.findStudents(classId, "") }.getOrDefault(emptyList())
        }
    }

    val liveRollWarnings = remember(cells, sectionStudents, lang) {
        val byExisting = sectionStudents.associate { it.rollNo to it.fullName }
        val seen = mutableMapOf<Long, Int>()
        val errs = mutableListOf<String>()
        cells.forEachIndexed { idx, row ->
            if (row.all { it.isBlank() }) return@forEachIndexed
            val rawRoll = row.getOrNull(0)?.trim().orEmpty()
            if (rawRoll.isEmpty()) return@forEachIndexed
            val n = rawRoll.toLongOrNull()
            if (n == null || n < 1L) {
                errs += AppI18n.bi(
                    "Line ${idx + 1}: \"$rawRoll\" is not a valid roll number.",
                    "সারি ${AppI18n.fmtNum(idx + 1, lang)}: \"$rawRoll\" সঠিক রোল নম্বর নয়।",
                    lang,
                )
            } else {
                val prev = seen[n]
                if (prev != null) {
                    errs += AppI18n.bi(
                        "Line ${idx + 1}: roll $n is already entered on line $prev.",
                        "সারি ${AppI18n.fmtNum(idx + 1, lang)}: রোল ${AppI18n.fmtNum(n, lang)} ইতোমধ্যে ${AppI18n.fmtNum(prev, lang)} নম্বর সারিতে লেখা হয়েছে।",
                        lang,
                    )
                } else {
                    seen[n] = idx + 1
                    val owner = byExisting[n]
                    if (owner != null) {
                        val ownerDisp = AppI18n.studentDisplayName(owner, null, lang)
                        errs += AppI18n.bi(
                            "Line ${idx + 1}: roll $n is already taken by $owner in this section.",
                            "সারি ${AppI18n.fmtNum(idx + 1, lang)}: এই শাখায় রোল ${AppI18n.fmtNum(n, lang)} ইতোমধ্যে $ownerDisp-এর নামে আছে।",
                            lang,
                        )
                    }
                }
            }
        }
        errs
    }

    val pickFile = rememberSheetPicker(
        onText = { name, loaded ->
            // Into the grid, where it can be looked at and corrected, rather
            // than into a box of text where a wrong column is invisible until
            // it saves.
            val lines = clipboardCells(loaded)
            if (lines.isEmpty()) {
                problem = AppI18n.bi("There is nothing in $name.", "$name ফাইলে কোনো তথ্য নেই।", lang)
            } else {
                cells = withSpareRows(underColumns(lines, HEADINGS, ::studentColumn))
                fromFile = name; rows = null; done = false; problem = ""
            }
        },
        onProblem = { problem = it; fromFile = "" },
    )

    val section = classes.firstOrNull { it.classId == classId }
    val ready = rows?.count { it.state == RowState.READY } ?: 0
    val stopped = rows?.count { it.state == RowState.STOPPED } ?: 0
    val saved = rows?.count { it.state == RowState.SAVED } ?: 0

    fun read() {
        if (classId.isBlank()) {
            problem = AppI18n.bi("Pick a section first.", "প্রথমে একটি শাখা নির্বাচন করুন।", lang)
            return
        }
        problem = ""; done = false; busy = true
        scope.launch {
            try {
                // The rolls already in use, so a clash can be named before
                // anything is written. Only the students still studying count:
                // a roll left behind by someone who has gone is free again.
                val here = people.findStudents(classId, "")
                taken = here.size
                // The parser counts lines in the text it was handed, and
                // gridToList puts a heading line at the top of that text — so
                // line 2 is the row the person can see numbered 1. Pointing
                // them at the wrong row is worse than not pointing at all.
                val parsed = prepareStudentRows(
                    parseStudentRows(gridToList(HEADINGS, cells)),
                    here.map { it.rollNo },
                ).map { it.copy(line = it.line - 1) }
                rows = if (parsed.isEmpty()) {
                    problem = AppI18n.bi("Nothing has been filled in yet.", "এখনও কোনো তথ্য পূরণ করা হয়নি।", lang)
                    null
                } else {
                    parsed.map {
                        Shown(it, if (it.problem.isEmpty()) RowState.READY else RowState.STOPPED)
                    }
                }
            } catch (_: Exception) {
                problem = AppI18n.bi(
                    "Could not read this section. Only the head or the office may add students.",
                    "এই শাখাটি পড়া যায়নি। শুধুমাত্র প্রধান শিক্ষক বা অফিস শিক্ষার্থী যোগ করতে পারবেন।",
                    lang,
                )
            }
            busy = false
        }
    }

    // ---------------------------------------------------------------------
    // The reading, once it exists, takes the whole screen.
    //
    // On a phone it is one or the other: filling the form in, or looking at
    // what was understood. Stacking them, as the web can, puts the list that
    // matters below a grid that is taller than the screen.
    val shown = rows
    if (shown != null) {
        BatchReview(
            shown = shown,
            section = section?.displayName?.let { classLabelFor(it, lang) }.orEmpty(),
            taken = taken,
            ready = ready,
            stopped = stopped,
            saved = saved,
            busy = busy,
            done = done,
            problem = problem,
            onBack = { rows = null; problem = "" },
            onOpen = onOpen,
            onStartAnother = {
                cells = blankGrid(8, COLUMNS.size)
                rows = null; done = false; fromFile = ""; problem = ""
            },
            onSave = {
                busy = true; problem = ""
                scope.launch {
                    val out = shown.toMutableList()
                    var stop = false
                    for (i in out.indices) {
                        if (stop || out[i].state != RowState.READY) continue
                        val r = out[i].row
                        try {
                            // One at a time, deliberately: each save takes the
                            // next student number from the counter, and a
                            // counter read in parallel hands out the same
                            // number twice.
                            val id = admin.saveStudent(
                                StudentDetail(
                                    studentId = "",
                                    fullName = r.fullName,
                                    rollNo = r.rollNo ?: 0L,
                                    regNo = r.regNo.ifBlank { null },
                                    classId = classId,
                                    className = "",
                                    section = "",
                                    groupName = r.groupName.ifBlank { null },
                                    religion = r.religion.ifBlank { null },
                                    privilege = r.privilege,
                                    gender = r.gender.ifBlank { null },
                                    dob = r.dob.ifBlank { null },
                                    fatherName = r.fatherName.ifBlank { null },
                                    motherName = r.motherName.ifBlank { null },
                                    bloodGroup = r.bloodGroup.ifBlank { null },
                                    mobileNo = r.mobileNo.ifBlank { null },
                                    status = "A",
                                    session = r.session.ifBlank { activeSession },
                                ),
                                classes,
                            )
                            out[i] = out[i].copy(state = RowState.SAVED, studentId = id)
                        } catch (_: Exception) {
                            // Stop at the first refusal. Carrying on would pile
                            // up forty identical failures and bury the one line
                            // that says why.
                            out[i] = out[i].copy(state = RowState.FAILED)
                            problem = AppI18n.bi(
                                "That save was refused, so the rest were left alone. Only the head or the office may add students.",
                                "সংরক্ষণ প্রত্যাখ্যাত হয়েছে, তাই বাকিগুলো অপরিবর্তিত রাখা হয়েছে। শুধুমাত্র প্রধান শিক্ষক বা অফিস শিক্ষার্থী যোগ করতে পারবেন।",
                                lang,
                            )
                            stop = true
                        }
                        rows = out.toList()
                    }
                    rows = out.toList()
                    done = !stop
                    busy = false
                }
            },
        )
        return
    }

    // ---------------------------------------------------------------------
    // The form.
    //
    // Its own layout rather than AdminScaffold's single scroll: the headings
    // have to stay over their columns while the rows move, and the grid has
    // to be a list of its own so a section of eighty is as cheap to show as
    // one of eight.
    //
    // Everything except the title and the button is INSIDE that list, the
    // headings as a sticky header. A section picker and a file button pinned
    // above it cost nothing until the keyboard opens, and then they take the
    // whole grid with them: the first build of this screen left no rows on
    // screen at all while somebody was typing in one.
    val across = rememberScrollState()

    Column(Modifier.fillMaxSize().padding(horizontal = 16.dp)) {
        Row(Modifier.fillMaxWidth().padding(top = 16.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(AppI18n.tr("Add many students", lang), style = MaterialTheme.typography.headlineSmall)
            Spacer(Modifier.weight(1f))
            TextButton(onClick = onBack) { Text(AppI18n.tr("Back", lang)) }
        }

        LazyColumn(Modifier.weight(1f).fillMaxWidth()) {
            item {
                Card(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(horizontal = 14.dp, vertical = 6.dp)) {
                        Picker(
                            AppI18n.tr("Section", lang),
                            classes.filter { it.active }.map { it.classId to classLabelFor(it.displayName, lang) },
                            classId,
                        ) { classId = it; rows = null; done = false }

                        OutlinedButton(
                            onClick = pickFile,
                            modifier = Modifier.fillMaxWidth().padding(top = 8.dp, bottom = 6.dp),
                        ) {
                            Text(
                                if (fromFile.isBlank()) {
                                    AppI18n.bi(
                                        "Fill the form from an Excel or CSV file",
                                        "এক্সেল বা সিএসভি ফাইল থেকে ফর্ম পূরণ করুন",
                                        lang,
                                    )
                                } else {
                                    AppI18n.bi(
                                        "Read from $fromFile — choose another",
                                        "$fromFile থেকে নেওয়া হয়েছে — অন্য ফাইল বেছে নিন",
                                        lang,
                                    )
                                },
                            )
                        }

                        // The short version, up here where it is read before the form
                        // is touched. The fuller note sits under the rows, which on a
                        // phone is a screen away.
                        Text(
                            AppI18n.bi(
                                "A row a student, a column a field. Only the name is needed — leave " +
                                    "Roll empty and the next free number is given out.",
                                "প্রতি সারিতে একজন শিক্ষার্থী, প্রতি কলামে একটি তথ্য। শুধু নাম দিলেই চলবে — রোল খালি রাখলে পরবর্তী খালি রোল স্বয়ংক্রিয়ভাবে দেওয়া হবে।",
                                lang,
                            ),
                            style = MaterialTheme.typography.bodySmall,
                            color = Muted,
                        )

                        Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            TextButton(
                                enabled = !busy,
                                onClick = {
                                    val text = clipboard.getText()?.text.orEmpty()
                                    if (text.isBlank()) {
                                        problem = AppI18n.bi(
                                            "There is nothing on the clipboard.",
                                            "ক্লিপবোর্ডে কোনো লেখা নেই।",
                                            lang,
                                        )
                                    } else {
                                        problem = ""
                                        edited(withSpareRows(pasteInto(cells, 0, 0, text)))
                                    }
                                },
                            ) { Text(AppI18n.bi("Paste a block", "কপি করা অংশ পেস্ট করুন", lang)) }
                            TextButton(
                                enabled = !busy,
                                onClick = { edited(blankGrid(8, COLUMNS.size)) },
                            ) { Text(AppI18n.bi("Empty the form", "ফর্ম খালি করুন", lang)) }
                        }
                    }
                }
            }
            stickyHeader {
                // On the page's own colour, or the rows would show through it
                // as they slide under.
                Column(Modifier.background(Canvas)) {
                    SheetHeadings(displayColumns, across)
                    HorizontalDivider(color = Line)
                }
            }
            itemsIndexed(cells) { r, row ->
                SheetRow(
                    number = r + 1,
                    row = row,
                    columns = displayColumns,
                    scroll = across,
                    enabled = !busy,
                    onCell = { col, value ->
                        // Typing in the last row makes another, so the form
                        // never runs out underneath somebody.
                        edited(withSpareRows(setCell(cells, r, col, value)))
                    },
                    onBlock = { col, text ->
                        edited(withSpareRows(pasteInto(cells, r, col, text)))
                    },
                    onRemove = { edited(withSpareRows(removeRow(cells, r))) },
                )
            }
            item {
                Column(Modifier.padding(top = 10.dp, bottom = 24.dp)) {
                    Text(
                        AppI18n.bi(
                            "Type straight into the boxes, or paste a block out of Excel — it lands " +
                                "from the box it is dropped in and the form grows to fit. Next moves " +
                                "along the row, and a spare row appears as the last one is filled.",
                            "সরাসরি ঘরে লিখুন অথবা এক্সেল থেকে কপি করে পেস্ট করুন — প্রয়োজন অনুযায়ী নতুন সারি যোগ হবে। 'Next' চেপে পাশের ঘরে যান।",
                            lang,
                        ),
                        style = MaterialTheme.typography.bodySmall,
                        color = Muted,
                    )
                    Text(
                        AppI18n.bi(
                            "Only the name is needed. Leave Roll empty and the next free " +
                                "number in the section is given out, after the highest one " +
                                "already there. A date like 05/03/2012 is read as 5 March.",
                            "শুধু নামই যথেষ্ট। রোল খালি রাখলে শাখার সর্বোচ্চ রোলের পরের খালি নম্বর দেওয়া হবে। 05/03/2012-এর মতো তারিখ ৫ মার্চ হিসেবে পড়া হয়।",
                            lang,
                        ),
                        style = MaterialTheme.typography.bodySmall,
                        color = Muted,
                        modifier = Modifier.padding(top = 6.dp),
                    )
                }
            }
        }

        Column(Modifier.fillMaxWidth().padding(bottom = 16.dp)) {
            if (liveRollWarnings.isNotEmpty()) {
                Text(
                    liveRollWarnings.take(4).joinToString("\n") +
                        if (liveRollWarnings.size > 4) {
                            AppI18n.bi(
                                "\n…and ${liveRollWarnings.size - 4} more roll issue(s).",
                                "\n…এবং আরও ${AppI18n.fmtNum(liveRollWarnings.size - 4, lang)}টি রোল সংক্রান্ত সমস্যা আছে।",
                                lang,
                            )
                        } else {
                            ""
                        },
                    color = MaterialTheme.colorScheme.error,
                    style = MaterialTheme.typography.bodySmall,
                    modifier = Modifier.padding(top = 6.dp),
                )
            }
            Problem(problem)
            Button(
                enabled = !busy,
                onClick = { read() },
                modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
            ) {
                Text(
                    if (busy) AppI18n.bi("Reading…", "পড়া হচ্ছে…", lang)
                    else AppI18n.bi("Read the list", "তালিকা যাচাই করুন", lang),
                )
            }
        }
    }
}

/**
 * What the app understood, before a single student is written.
 *
 * Deliberately a screen of its own and not a card under the grid: this is the
 * last look anybody gets, and on a phone a list below a form eleven columns
 * wide is a list nobody scrolls to.
 */
@Composable
private fun BatchReview(
    shown: List<Shown>,
    section: String,
    taken: Int,
    ready: Int,
    stopped: Int,
    saved: Int,
    busy: Boolean,
    done: Boolean,
    problem: String,
    onBack: () -> Unit,
    onOpen: (String) -> Unit,
    onSave: () -> Unit,
    onStartAnother: () -> Unit,
) {
    val lang by AppI18n.lang.collectAsState()
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(AppI18n.bi("The reading", "যাচাইকৃত তালিকা", lang), style = MaterialTheme.typography.headlineSmall)
            Spacer(Modifier.weight(1f))
            TextButton(onClick = onBack, enabled = !busy) {
                Text(AppI18n.bi("Back to the form", "ফর্মে ফিরে যান", lang))
            }
        }

        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Text(
                    AppI18n.bi(
                        "${shown.size} line(s) read",
                        "${AppI18n.fmtNum(shown.size, lang)}টি সারি পড়া হয়েছে",
                        lang,
                    ) +
                        (if (section.isNotBlank()) "  ·  $section" else "") +
                        if (taken > 0) {
                            AppI18n.bi(
                                "  ·  $taken already in this section",
                                "  ·  ইতোমধ্যে এই শাখায় ${AppI18n.fmtNum(taken, lang)} জন আছেন",
                                lang,
                            )
                        } else {
                            ""
                        },
                    style = MaterialTheme.typography.titleMedium,
                )
                Text(
                    listOfNotNull(
                        if (saved > 0) {
                            AppI18n.bi("$saved saved", "${AppI18n.fmtNum(saved, lang)} জন সংরক্ষিত", lang)
                        } else {
                            AppI18n.bi("$ready ready to save", "${AppI18n.fmtNum(ready, lang)} জন সংরক্ষণের জন্য প্রস্তুত", lang)
                        },
                        if (stopped > 0) {
                            AppI18n.bi("$stopped need fixing", "${AppI18n.fmtNum(stopped, lang)}টি সংশোধন প্রয়োজন", lang)
                        } else {
                            null
                        },
                    ).joinToString("  ·  "),
                    style = MaterialTheme.typography.bodyMedium,
                    color = if (stopped > 0) Bad else Muted,
                    modifier = Modifier.padding(top = 4.dp),
                )

                shown.forEach { s ->
                    Row(
                        Modifier.fillMaxWidth().padding(top = 10.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Text(
                            s.row.rollNo?.let { AppI18n.fmtNum(it, lang) } ?: "—",
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.width(34.dp),
                        )
                        Column(Modifier.weight(1f)) {
                            Text(
                                s.row.fullName.ifBlank { AppI18n.bi("(no name)", "(নাম নেই)", lang) }
                                    .let { if (s.row.fullName.isNotBlank()) AppI18n.studentDisplayName(it, null, lang) else it },
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = FontWeight.SemiBold,
                            )
                            val also = listOf(
                                s.row.fatherName, s.row.motherName, s.row.mobileNo,
                                s.row.dob, s.row.bloodGroup, s.row.groupName, s.row.regNo,
                            ).filter { it.isNotBlank() }.joinToString(" · ")
                            if (also.isNotEmpty()) {
                                Text(also, style = MaterialTheme.typography.bodySmall, color = Muted)
                            }
                            when (s.state) {
                                RowState.STOPPED -> Text(
                                    AppI18n.bi(
                                        "Row ${s.row.line}: ${s.row.problem}",
                                        "সারি ${AppI18n.fmtNum(s.row.line, lang)}: ${s.row.problem}",
                                        lang,
                                    ),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = Bad,
                                )
                                RowState.FAILED -> Text(
                                    AppI18n.bi("refused", "প্রত্যাখ্যাত", lang),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = Bad,
                                )
                                RowState.SAVED -> Text(
                                    AppI18n.bi(
                                        "saved as ${s.studentId}",
                                        "সংরক্ষিত (আইডি: ${AppI18n.fmtNum(s.studentId, lang)})",
                                        lang,
                                    ),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = Green,
                                )
                                RowState.READY -> if (s.row.note.isNotEmpty()) {
                                    Text(
                                        s.row.note,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = Muted,
                                    )
                                }
                            }
                        }
                    }
                    HorizontalDivider(color = LineSoft, modifier = Modifier.padding(top = 8.dp))
                }

                if (stopped > 0) {
                    Text(
                        AppI18n.bi(
                            "The $stopped row(s) in red will be left out. Go back to the form, " +
                                "correct them and read the list again.",
                            "লাল রঙের ${AppI18n.fmtNum(stopped, lang)}টি সারি বাদ দেওয়া হবে। ফর্মে ফিরে গিয়ে সেগুলো ঠিক করে আবার তালিকা যাচাই করুন।",
                            lang,
                        ),
                        style = MaterialTheme.typography.bodySmall,
                        color = Muted,
                        modifier = Modifier.padding(top = 10.dp),
                    )
                }

                if (!done) {
                    Button(
                        enabled = !busy && ready > 0,
                        onClick = onSave,
                        modifier = Modifier.padding(top = 12.dp),
                    ) {
                        Text(
                            if (busy) AppI18n.tr("Saving…", lang)
                            else AppI18n.bi(
                                "Save $ready student(s)",
                                "${AppI18n.fmtNum(ready, lang)} জন শিক্ষার্থী সংরক্ষণ করুন",
                                lang,
                            ),
                        )
                    }
                }

                if (done) {
                    Text(
                        AppI18n.bi(
                            "$saved student(s) added to $section. They are in the register now, " +
                                "so reading this same list again would add them a second time.",
                            "${AppI18n.fmtNum(saved, lang)} জন শিক্ষার্থীকে $section শাখায় যুক্ত করা হয়েছে। তারা এখন হাজিরা খাতায় আছেন, তাই একই তালিকা আবার যোগ করলে দ্বিতীয়বার এন্ট্রি হবে।",
                            lang,
                        ),
                        style = MaterialTheme.typography.bodyMedium,
                        color = Green,
                        modifier = Modifier.padding(top = 12.dp),
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Button(
                            onClick = onStartAnother,
                            modifier = Modifier.padding(top = 10.dp),
                        ) { Text(AppI18n.bi("Start another list", "নতুন তালিকা শুরু করুন", lang)) }
                        shown.firstOrNull { it.state == RowState.SAVED }?.let { first ->
                            Button(
                                onClick = { onOpen(first.studentId) },
                                modifier = Modifier.padding(top = 10.dp),
                            ) { Text(AppI18n.bi("Open the first", "প্রথম শিক্ষার্থী খুলুন", lang)) }
                        }
                    }
                }

                Problem(problem)
            }
        }
    }
}

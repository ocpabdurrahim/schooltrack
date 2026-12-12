package io.github.ocpabdurrahim.schooltrack.ui

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.Checkbox
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import io.github.ocpabdurrahim.schooltrack.data.Batch
import io.github.ocpabdurrahim.schooltrack.data.Course
import io.github.ocpabdurrahim.schooltrack.data.DAY_CODES
import io.github.ocpabdurrahim.schooltrack.data.PublicCoursesRepository
import io.github.ocpabdurrahim.schooltrack.data.Signup
import io.github.ocpabdurrahim.schooltrack.data.SignupStatus
import io.github.ocpabdurrahim.schooltrack.data.dayShort
import io.github.ocpabdurrahim.schooltrack.data.daysInWords
import kotlinx.coroutines.launch

/**
 * The public page's prospectus, from the phone.
 *
 * These are the first screens in this app that edit the PUBLIC page -- every
 * other public-page screen lives only on the web. They are here because the
 * two halves are shaped differently: setting a course up is a desk job and is
 * better on the web, but working the signup queue is a list of people to
 * ring, which is a thing done standing in a corridor with a phone in your
 * hand. The queue is the reason this file exists; the course editor is here
 * so the phone is not a read-only half of the app.
 *
 * Whatever is saved here is on the internet immediately. There is no publish
 * step, for the reason given in the web twin: the control for "not yet" is
 * `open`, which keeps the course on the page and takes the button off it.
 */

/** Field() is singleLine; a summary and a topic list are not. */
@Composable
private fun LongField(
    label: String,
    value: String,
    lines: Int,
    onChange: (String) -> Unit,
) {
    OutlinedTextField(
        value = value,
        onValueChange = onChange,
        label = { Text(label) },
        minLines = lines,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Text),
        modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
    )
}

@Composable
private fun Tick(label: String, hint: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth().padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        Checkbox(checked = checked, onCheckedChange = onChange)
        Column {
            Text(label, style = MaterialTheme.typography.bodyLarge)
            Text(
                hint,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
fun CoursesScreen(
    onBack: () -> Unit,
    repo: PublicCoursesRepository = remember { PublicCoursesRepository() },
) {
    val scope = rememberCoroutineScope()
    var courses by remember { mutableStateOf<List<Course>>(emptyList()) }
    var batches by remember { mutableStateOf<List<Batch>>(emptyList()) }
    var busy by remember { mutableStateOf(true) }
    var problem by remember { mutableStateOf("") }
    var said by remember { mutableStateOf("") }

    var course by remember { mutableStateOf(Course()) }
    /**
     * The topics box keeps its own text rather than being rebuilt from
     * course.topics on every keystroke: splitting and rejoining as somebody
     * types eats the blank line they just made with Enter, so the box fights
     * back every time a new topic is started. It is split once, on save.
     */
    var topicsText by remember { mutableStateOf("") }
    var batch by remember { mutableStateOf(Batch()) }
    /** What is about to be removed, once the tap has been confirmed. */
    var removingCourse by remember { mutableStateOf<Course?>(null) }
    var removingBatch by remember { mutableStateOf<Batch?>(null) }

    suspend fun load() {
        try {
            courses = repo.listCourses()
            batches = repo.listBatches()
        } catch (_: Exception) {
            problem = "The courses could not be loaded."
        }
        busy = false
    }

    LaunchedEffect(Unit) { load() }

    fun run(what: String, note: String, job: suspend () -> Unit) {
        scope.launch {
            busy = true; problem = ""; said = ""
            try {
                job()
                load()
                said = note
            } catch (_: Exception) {
                problem = "$what was refused. Only an administrator may change the public page."
            } finally {
                busy = false
            }
        }
    }

    fun clearCourse() { course = Course(); topicsText = "" }

    AdminScaffold(
        "Courses",
        if (busy) "Working…" else "${courses.size} course(s), ${batches.size} batch(es)",
        onBack,
    ) {
        Text(
            "What the academy teaches, and when. Everything here is on the public "
                + "page as soon as it is saved.",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(bottom = 8.dp),
        )
        Problem(problem)
        if (said.isNotEmpty()) {
            Text(said, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.primary)
        }

        Card(Modifier.fillMaxWidth().padding(top = 8.dp)) {
            Column(Modifier.padding(16.dp)) {
                Text(
                    if (course.courseId.isEmpty()) "Add a course" else "Edit this course",
                    style = MaterialTheme.typography.titleMedium,
                )
                Field("Course name", course.title) { course = course.copy(title = it) }
                Field("Course name in Bangla (optional)", course.titleBn) {
                    course = course.copy(titleBn = it)
                }
                Field("Who it is for", course.level) { course = course.copy(level = it) }
                Field("How long it runs", course.duration) { course = course.copy(duration = it) }
                Field("Fee (optional)", course.fee) { course = course.copy(fee = it) }
                LongField("In a sentence or two", course.summary, 3) {
                    course = course.copy(summary = it)
                }
                LongField("What is covered — one topic a line", topicsText, 6) { topicsText = it }
                Field("Where it sits in the list", course.order.toString(), numeric = true) {
                    course = course.copy(order = it.toLongOrNull() ?: 0)
                }
                Tick(
                    "Taking students",
                    "Unticked, it still shows but cannot be signed up for.",
                    course.open,
                ) { course = course.copy(open = it) }

                Row(Modifier.padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(
                        enabled = !busy && course.title.isNotBlank(),
                        onClick = {
                            // Taken NOW, into a local. run() starts a coroutine
                            // that reads what it is given when it gets to run,
                            // and the next line blanks the form -- so passing
                            // `course` itself saved an empty one, losing the id
                            // and adding a second copy instead of editing this.
                            val saving = course.copy(
                                topics = topicsText.split("\n")
                                    .map { it.trim() }.filter { it.isNotEmpty() },
                            )
                            run("Saving the course", "The course is on the page.") {
                                repo.saveCourse(saving)
                            }
                            clearCourse()
                        },
                    ) { Text(if (course.courseId.isEmpty()) "Add this course" else "Save the changes") }
                    if (course.courseId.isNotEmpty()) {
                        OutlinedButton(onClick = { clearCourse() }) { Text("New course instead") }
                    }
                }
            }
        }

        courses.forEach { c ->
            Card(Modifier.fillMaxWidth().padding(top = 8.dp)) {
                Column(
                    Modifier
                        .clickable { course = c; topicsText = c.topics.joinToString("\n"); said = "" }
                        .padding(16.dp),
                ) {
                    Text(c.title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                    Text(
                        listOf(
                            c.level, c.duration, "${c.topics.size} topics",
                            if (c.open) "" else "not taking students",
                        ).filter { it.isNotEmpty() }.joinToString("  ·  "),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        TextButton(onClick = {
                            course = c; topicsText = c.topics.joinToString("\n"); said = ""
                        }) { Text("Edit") }
                        TextButton(enabled = !busy, onClick = { removingCourse = c }) { Text("Remove") }
                    }
                }
            }
        }

        Card(Modifier.fillMaxWidth().padding(top = 16.dp)) {
            Column(Modifier.padding(16.dp)) {
                Text(
                    if (batch.batchId.isEmpty()) "Add a batch" else "Edit this batch",
                    style = MaterialTheme.typography.titleMedium,
                )
                if (courses.isEmpty()) {
                    Text(
                        "Add a course first — a batch belongs to one.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                } else {
                    Picker(
                        "Course",
                        courses.map { it.courseId to it.title },
                        batch.courseId,
                    ) { batch = batch.copy(courseId = it) }
                    Field("What it is called", batch.name) { batch = batch.copy(name = it) }

                    Text(
                        "Days it sits",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 12.dp),
                    )
                    // Two rows of chips, not seven checkboxes across: seven
                    // does not fit the narrowest handset this app supports.
                    listOf(DAY_CODES.take(4), DAY_CODES.drop(4)).forEach { week ->
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            week.forEach { d ->
                                FilterChip(
                                    selected = d in batch.days,
                                    onClick = {
                                        batch = batch.copy(
                                            days = if (d in batch.days) batch.days - d else batch.days + d,
                                        )
                                    },
                                    label = { Text(dayShort(d)) },
                                )
                            }
                        }
                    }

                    Field("Time", batch.time) { batch = batch.copy(time = it) }
                    Field("Starts (YYYY-MM-DD, blank if rolling)", batch.startDate) {
                        batch = batch.copy(startDate = it)
                    }
                    Field("Seats (0 to say nothing)", batch.seats.toString(), numeric = true) {
                        batch = batch.copy(seats = it.toLongOrNull() ?: 0)
                    }
                    Field("Where it sits in the list", batch.order.toString(), numeric = true) {
                        batch = batch.copy(order = it.toLongOrNull() ?: 0)
                    }
                    Tick(
                        "Has room",
                        "Unticked, it shows marked full and cannot be chosen.",
                        batch.open,
                    ) { batch = batch.copy(open = it) }

                    Row(Modifier.padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(
                            enabled = !busy && batch.courseId.isNotEmpty() && batch.name.isNotBlank(),
                            onClick = {
                                // A local, for the reason given on the course
                                // button above: blanking the form below would
                                // otherwise be what the coroutine saves.
                                val saving = batch
                                run("Saving the batch", "The batch is on the page.") {
                                    repo.saveBatch(saving)
                                }
                                batch = Batch(courseId = saving.courseId)
                            },
                        ) { Text(if (batch.batchId.isEmpty()) "Add this batch" else "Save the changes") }
                        if (batch.batchId.isNotEmpty()) {
                            OutlinedButton(onClick = { batch = Batch(courseId = batch.courseId) }) {
                                Text("New batch instead")
                            }
                        }
                    }
                }
            }
        }

        batches.forEach { b ->
            Card(Modifier.fillMaxWidth().padding(top = 8.dp)) {
                Column(Modifier.clickable { batch = b; said = "" }.padding(16.dp)) {
                    Text(
                        b.name + (if (b.open) "" else "  ·  full"),
                        style = MaterialTheme.typography.titleMedium,
                    )
                    Text(
                        listOf(
                            courses.firstOrNull { it.courseId == b.courseId }?.title
                                ?: "a course that is gone",
                            daysInWords(b.days),
                            b.time,
                        ).filter { it.isNotEmpty() }.joinToString("  ·  "),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        TextButton(onClick = { batch = b; said = "" }) { Text("Edit") }
                        TextButton(enabled = !busy, onClick = { removingBatch = b }) { Text("Remove") }
                    }
                }
            }
        }
        Spacer(Modifier.padding(bottom = 8.dp))
    }

    removingCourse?.let { c ->
        val mine = batches.count { it.courseId == c.courseId }
        AlertDialog(
            onDismissRequest = { removingCourse = null },
            title = { Text("Take \"${c.title}\" off the public page?") },
            text = {
                Text(
                    if (mine > 0) {
                        "Its $mine batch(es) will be left behind, pointing at a course that is gone."
                    } else {
                        "It will stop being offered on the website."
                    },
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    removingCourse = null
                    run("Removing the course", "The course is off the page.") {
                        repo.deleteCourse(c.courseId)
                    }
                }) { Text("Remove") }
            },
            dismissButton = { TextButton(onClick = { removingCourse = null }) { Text("Keep it") } },
        )
    }

    removingBatch?.let { b ->
        AlertDialog(
            onDismissRequest = { removingBatch = null },
            title = { Text("Take the \"${b.name}\" batch off the page?") },
            text = { Text("Anybody who already asked for it keeps their request.") },
            confirmButton = {
                TextButton(onClick = {
                    removingBatch = null
                    run("Removing the batch", "The batch is off the page.") {
                        repo.deleteBatch(b.batchId)
                    }
                }) { Text("Remove") }
            },
            dismissButton = { TextButton(onClick = { removingBatch = null }) { Text("Keep it") } },
        )
    }
}

/**
 * People who asked for a place, from the website.
 *
 * The one screen in this app that shows a phone number belonging to somebody
 * with no account, who may never become a student. The rules keep the
 * collection closed to ADMIN and OFFICE; this is where that reach is spent,
 * so it is worth saying plainly that every row is a stranger's name and
 * number, given for one purpose.
 *
 * "Call" opens the DIALLER with the number in it. It does not place the call:
 * ACTION_DIAL hands over to the phone app with the number filled in and the
 * green button still to press, which needs no permission and -- more to the
 * point -- never rings somebody because a list scrolled under a thumb.
 */
@Composable
fun SignupsScreen(
    onBack: () -> Unit,
    isAdmin: Boolean,
    repo: PublicCoursesRepository = remember { PublicCoursesRepository() },
) {
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    var rows by remember { mutableStateOf<List<Signup>>(emptyList()) }
    var courses by remember { mutableStateOf<List<Course>>(emptyList()) }
    var batches by remember { mutableStateOf<List<Batch>>(emptyList()) }
    var show by remember { mutableStateOf("ALL") }
    var busy by remember { mutableStateOf(true) }
    var problem by remember { mutableStateOf("") }
    var removing by remember { mutableStateOf<Signup?>(null) }

    suspend fun load() {
        try {
            rows = repo.listSignups()
            courses = repo.listCourses()
            batches = repo.listBatches()
        } catch (_: Exception) {
            problem = "The requests could not be loaded."
        }
        busy = false
    }

    LaunchedEffect(Unit) { load() }

    fun run(what: String, job: suspend () -> Unit) {
        scope.launch {
            busy = true; problem = ""
            try {
                job()
                load()
            } catch (_: Exception) {
                problem = "$what was refused."
            } finally {
                busy = false
            }
        }
    }

    val shown = if (show == "ALL") rows else rows.filter { it.status.name == show }
    val toCall = rows.count { it.status == SignupStatus.NEW }

    AdminScaffold(
        "Course signups",
        when {
            busy -> "Working…"
            toCall > 0 -> "${rows.size} request(s), $toCall nobody has called yet"
            else -> "${rows.size} request(s)"
        },
        onBack,
    ) {
        Text(
            "People who asked for a place from the website. They have no account — "
                + "this is a list of names and numbers to ring.",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(bottom = 8.dp),
        )
        Problem(problem)

        Picker(
            "Show",
            listOf("ALL" to "Everything") + SignupStatus.entries.map {
                it.name to it.name.lowercase().replaceFirstChar { c -> c.uppercase() }
            },
            show,
        ) { show = it }

        if (shown.isEmpty() && !busy) {
            Text(
                if (rows.isEmpty()) {
                    "No requests yet. They arrive the moment somebody sends the form on the website."
                } else {
                    "Nothing under that heading."
                },
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(top = 16.dp),
            )
        }

        shown.forEach { s ->
            Card(Modifier.fillMaxWidth().padding(top = 8.dp)) {
                Column(Modifier.padding(16.dp)) {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(
                                s.name,
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.Bold,
                            )
                            if (s.grade.isNotEmpty()) {
                                Text(
                                    s.grade,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        }
                        Button(onClick = {
                            context.startActivity(
                                Intent(Intent.ACTION_DIAL, Uri.parse("tel:${s.phone}")),
                            )
                        }) { Text("Call") }
                    }

                    Text(s.phone, style = MaterialTheme.typography.bodyLarge)
                    Text(
                        listOf(
                            courses.firstOrNull { it.courseId == s.courseId }?.title
                                ?: "a course since removed",
                            if (s.batchId.isEmpty()) {
                                "no batch preference"
                            } else {
                                batches.firstOrNull { it.batchId == s.batchId }?.let { b ->
                                    "wants " + listOf(b.name, daysInWords(b.days), b.time)
                                        .filter { t -> t.isNotEmpty() }.joinToString(" · ")
                                } ?: "a batch since removed"
                            },
                        ).joinToString("  ·  "),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    if (s.email.isNotEmpty()) {
                        Text(
                            s.email,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    if (s.note.isNotEmpty()) {
                        Text(s.note, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(top = 6.dp))
                    }

                    Picker(
                        "Where this stands",
                        SignupStatus.entries.map {
                            it.name to when (it) {
                                SignupStatus.NEW -> "New — nobody has called yet"
                                SignupStatus.CONTACTED -> "Contacted — we have spoken to them"
                                SignupStatus.ENROLLED -> "Enrolled — they joined"
                                SignupStatus.DECLINED -> "Declined — they are not coming"
                            }
                        },
                        s.status.name,
                    ) { picked ->
                        if (picked != s.status.name) {
                            run("Changing the status") {
                                repo.setSignupStatus(s.signupId, SignupStatus.valueOf(picked))
                            }
                        }
                    }

                    if (isAdmin) {
                        TextButton(enabled = !busy, onClick = { removing = s }) { Text("Delete") }
                    }
                }
            }
        }
        Spacer(Modifier.padding(bottom = 8.dp))
    }

    removing?.let { s ->
        AlertDialog(
            onDismissRequest = { removing = null },
            title = { Text("Delete the request from ${s.name}?") },
            // Worth saying: deleting is also the UNDO for a request filed by
            // mistake, because the address is their number and the course.
            text = { Text("They would be able to send a new one for this course.") },
            confirmButton = {
                TextButton(onClick = {
                    removing = null
                    run("Deleting the request") { repo.deleteSignup(s.signupId) }
                }) { Text("Delete") }
            },
            dismissButton = { TextButton(onClick = { removing = null }) { Text("Keep it") } },
        )
    }
}

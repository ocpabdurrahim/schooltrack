package io.github.ocpabdurrahim.schooltrack.data

/**
 * The school's records as a workbook, one sheet per collection — the Kotlin
 * twin of web/src/data/backupsheet.ts.
 *
 * AdminRepository.backupEverything() already reads every collection; it
 * produces JSON, which is the right shape for restoring a school and the
 * wrong one for looking at it. This turns the same reading into sheets.
 *
 * Same rules as the twin, same tests, both sides. If you change a rule here,
 * change it there.
 *
 * It is a BACKUP, not a report: nothing is dropped to make the page tidy.
 * Every collection gets a sheet even when it is empty, because a missing
 * sheet reads as an export that failed rather than as a collection with
 * nothing in it.
 */

/** One document, as backupEverything() records it. */
data class BackupDoc(val id: String, val data: Any?)

/** As much of backupEverything()'s result as this file needs. */
data class Backup(
    val school: String = "",
    val projectId: String = "",
    val takenAt: String = "",
    val collections: Map<String, List<BackupDoc>> = emptyMap(),
)

// ---------------------------------------------------------------------------
// JSON, written here rather than with org.json

/**
 * org.json would do this, and its output is not the twin's: it has its own
 * ideas about spacing, and about what to do with a Double that happens to be
 * whole. A backup opened beside the web's copy of the same school should not
 * differ because of the platform it was taken on, so the few lines are worth
 * it. 5.0 is written 5, as JavaScript writes it.
 */
internal fun jsonOf(value: Any?): String = when (value) {
    null -> "null"
    is Boolean -> value.toString()
    is Double -> if (value.isFinite() && value == Math.floor(value) &&
        Math.abs(value) < 1e15
    ) value.toLong().toString() else value.toString()
    is Float -> jsonOf(value.toDouble())
    is Number -> value.toString()
    is List<*> -> value.joinToString(",", "[", "]") { jsonOf(it) }
    is Map<*, *> -> value.entries.joinToString(",", "{", "}") {
        "${jsonString(it.key.toString())}:${jsonOf(it.value)}"
    }
    else -> jsonString(value.toString())
}

private fun jsonString(s: String): String = buildString {
    append('"')
    for (c in s) when {
        c == '"' -> append("\\\"")
        c == '\\' -> append("\\\\")
        c == '\n' -> append("\\n")
        c == '\r' -> append("\\r")
        c == '\t' -> append("\\t")
        c < ' ' -> append("\\u%04x".format(c.code))
        else -> append(c)
    }
    append('"')
}

// ---------------------------------------------------------------------------
// one value -> one cell

/**
 * A Firestore timestamp survives backupEverything() as a map carrying its own
 * type, not as a Date: the JSON has to cross a file and come back, so the
 * type is written down beside the value.
 */
private fun timestampIso(value: Map<*, *>): String? {
    if (value["__type"] != "timestamp") return null
    return value["iso"] as? String
}

/**
 * ISO, not a prettier local format. A backup is read by a person today and
 * possibly by a restore tomorrow, and "13/12/2026 06:24" is ambiguous to the
 * second reader and to half the first ones. ISO sorts correctly as text in a
 * spreadsheet, which is the only sorting anybody will do to it.
 *
 * Numbers stay NUMBERS so a column of fees can be summed where it sits.
 * Everything nested becomes JSON rather than something friendlier: a joined
 * list reads better right up to the first value containing the separator, and
 * then it reads wrong with no way to tell.
 */
fun cellOf(value: Any?): Any? = when (value) {
    null -> ""
    is Boolean -> if (value) "TRUE" else "FALSE"
    is Double -> if (value.isFinite()) value else value.toString()
    is Float -> cellOf(value.toDouble())
    is Number -> value
    is String -> value
    is List<*> -> jsonOf(value)
    is Map<*, *> -> timestampIso(value) ?: jsonOf(value)
    else -> value.toString()
}

// ---------------------------------------------------------------------------
// documents -> rows

/**
 * Every field name any document in the collection carries, with `id` first.
 *
 * SORTED, not first-seen. Firestore hands documents back in whatever order it
 * likes, so a first-seen order would shuffle the columns between two exports
 * of the same unchanged school -- and the first thing anybody does with two
 * backups is compare them.
 */
fun columnsFor(docs: List<BackupDoc>): List<String> {
    val keys = sortedSetOf<String>()
    for (d in docs) (d.data as? Map<*, *>)?.keys?.forEach { keys.add(it.toString()) }
    return listOf("id") + keys
}

/** The header row, then one row per document, in the order they were read. */
fun rowsFor(docs: List<BackupDoc>): List<List<Any?>> {
    val columns = columnsFor(docs)
    val rows = mutableListOf<List<Any?>>(columns)
    for (d in docs) {
        val data = d.data as? Map<*, *> ?: emptyMap<String, Any?>()
        rows.add(columns.map { c -> if (c == "id") d.id else cellOf(data[c]) })
    }
    return rows
}

// ---------------------------------------------------------------------------
// sheet names

private val FORBIDDEN = Regex("[\\[\\]:*?/\\\\]")

/**
 * A name Excel will actually open the file with.
 *
 * Thirty-one characters, none of []:*?/\, never blank, and never the same as
 * a sheet already in the book -- Excel does not report which rule you broke,
 * it reports that the file is corrupt.
 */
fun sheetTitles(names: List<String>): List<String> {
    val used = mutableSetOf<String>()
    return names.map { raw ->
        val cleaned = FORBIDDEN.replace(raw, "-").trim().ifEmpty { "sheet" }
        val base = cleaned.take(31)
        if (used.add(base.lowercase())) {
            base
        } else {
            var n = 2
            var candidate: String
            while (true) {
                val suffix = "~$n"
                candidate = base.take(31 - suffix.length) + suffix
                if (used.add(candidate.lowercase())) break
                n += 1
            }
            candidate
        }
    }
}

// ---------------------------------------------------------------------------
// the workbook

/**
 * The first sheet says what the file IS.
 *
 * Two schools look identical once the rows are out of context, and a backup
 * restored into the wrong school is the worst thing this feature could cause.
 */
fun summaryRows(backup: Backup, names: List<String>): List<List<Any?>> {
    val rows = mutableListOf<List<Any?>>(
        listOf("SchoolTrack backup"),
        listOf("School", backup.school),
        listOf("Firebase project", backup.projectId),
        listOf("Taken", backup.takenAt),
        emptyList(),
        listOf("Collection", "Documents"),
    )
    var total = 0
    for (name in names) {
        val n = backup.collections[name]?.size ?: 0
        total += n
        rows.add(listOf(name, n))
    }
    rows.add(emptyList())
    rows.add(listOf("Total", total))
    return rows
}

/**
 * Every collection as a sheet, the summary first.
 *
 * Returns Xlsx.kt's own SheetInput rather than a type of its own: a sheet is
 * a name and some rows, and two records meaning that would only ever be
 * converted into each other.
 *
 * `names` decides the order and the membership, so the caller passes
 * ALL_COLLECTIONS and the backup covers exactly what "Start a new school"
 * would clear -- the two lists cannot drift apart without somebody noticing.
 */
fun sheetsFor(backup: Backup, names: List<String>): List<SheetInput> {
    val titles = sheetTitles(listOf("Backup") + names)
    val sheets = mutableListOf(SheetInput(titles[0], summaryRows(backup, names)))
    names.forEachIndexed { i, name ->
        sheets.add(SheetInput(titles[i + 1], rowsFor(backup.collections[name] ?: emptyList())))
    }
    return sheets
}

/** What to call the file. Dated, because nobody keeps only one backup. */
fun backupFileName(backup: Backup): String {
    val day = backup.takenAt.take(10).ifEmpty { "undated" }
    val school = backup.school.ifEmpty { "school" }
    return "schooltrack-$school-$day.xlsx"
}

/**
 * The raw map backupEverything() returns, as the shape above.
 *
 * Kept apart from the rules so every function above can be tested without a
 * database, which is the only way the two sides' tests can be the same tests.
 */
@Suppress("UNCHECKED_CAST")
fun backupOf(raw: Map<String, Any?>): Backup {
    val collections = (raw["collections"] as? Map<String, List<Map<String, Any?>>>).orEmpty()
    return Backup(
        school = raw["school"] as? String ?: "",
        projectId = raw["projectId"] as? String ?: "",
        takenAt = raw["takenAt"] as? String ?: "",
        collections = collections.mapValues { (_, docs) ->
            docs.map { BackupDoc(it["id"] as? String ?: "", it["data"]) }
        },
    )
}

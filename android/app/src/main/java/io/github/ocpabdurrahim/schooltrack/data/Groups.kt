package io.github.ocpabdurrahim.schooltrack.data

/**
 * The groups a secondary school streams classes 9 and 10 into — the same three
 * the APEX app seeds into its `groups` table (SCI / HUM / BUS), in that order.
 *
 * Classes 6 to 8 have no group at all, which is why every picker built from
 * this list keeps a blank option at the top. A blank group is a real answer
 * here, not a missing one.
 *
 * The twin of web/src/data/groups.ts.
 */
val GROUPS = listOf("Science", "Humanities", "Business Studies")

/** Spellings that turn up in the office's own lists, as letters only. */
private val ALIASES = mapOf(
    "science" to "Science",
    "sci" to "Science",
    "sciencegroup" to "Science",
    "humanities" to "Humanities",
    "humanity" to "Humanities",
    "hum" to "Humanities",
    "arts" to "Humanities",
    "art" to "Humanities",
    "humanitiesgroup" to "Humanities",
    "artsgroup" to "Humanities",
    "businessstudies" to "Business Studies",
    "business" to "Business Studies",
    "businessstudiesgroup" to "Business Studies",
    "businessgroup" to "Business Studies",
    "bus" to "Business Studies",
    "commerce" to "Business Studies",
    "commercegroup" to "Business Studies",
)

/**
 * The proper name for a group however somebody wrote it: "sci", "COMMERCE" and
 * "Business group" all land on one of the three above.
 *
 * Anything it does not recognise comes back trimmed but otherwise untouched.
 * That is deliberate — the record belongs to the school, and a group name we
 * have not thought of is likelier to be theirs than to be a mistake.
 */
fun normalGroup(raw: String?): String {
    val v = raw.orEmpty().trim()
    if (v.isEmpty()) return ""
    return ALIASES[v.lowercase().filter { it in 'a'..'z' }] ?: v
}

/**
 * What the group picker offers: the three groups, and after them whatever is
 * already on this record when it is something else.
 *
 * Without that last part, opening an older record in the form and saving it
 * would quietly wipe a group the picker had no option for — the same trap the
 * section picker avoids by keeping retired sections in its list.
 */
fun groupOptions(stored: String?): List<String> {
    val v = normalGroup(stored)
    return if (v.isEmpty() || v in GROUPS) GROUPS else GROUPS + v
}

/**
 * The stream in three letters, for a column on a sheet that has no room for
 * "Business Studies".
 *
 * A tabulation sheet needs it because a slot column headed PHY/CIV holds
 * Physics on one row and Civics on the next, and the mark alone does not say
 * which — the stream does.
 */
fun shortGroup(stored: String?): String {
    val v = normalGroup(stored)
    return when {
        v.isEmpty() -> ""
        v == "Business Studies" -> "Bus"
        else -> v.take(3)
    }
}

private const val BN_DIGITS = "০১২৩৪৫৬৭৮৯"
private val JUNIOR_BN_RE = Regex("ষষ্ঠ|সপ্তম|অষ্টম|পঞ্চম|চতুর্থ|তৃতীয়|দ্বিতীয়|প্রথম")
private val SENIOR_BN_RE = Regex("নবম|দশম")
private val JUNIOR_ROMAN_RE = Regex("\\b(VIII|VII|VI|IV|V|III|II|I)\\b", RegexOption.IGNORE_CASE)
private val SENIOR_ROMAN_RE = Regex("\\b(IX|X|XI|XII)\\b", RegexOption.IGNORE_CASE)
private val CLASS_NUM_RE = Regex("\\b(\\d{1,2})\\b")

/**
 * Whether a class streams into groups (Science, Humanities, Business Studies).
 *
 * Classes 9 and 10 (and 11-12 if present) stream; Classes 6 to 8 sit Science
 * and Bangladesh & Global Studies separately as common compulsory subjects.
 * When [className] is blank or unrecognized, returns true so callers that do
 * not pass a class keep the existing streamed behavior.
 *
 * The twin of classUsesStreams() in web/src/data/groups.ts.
 */
fun classUsesStreams(className: String?): Boolean {
    val raw = className.orEmpty().trim()
    if (raw.isEmpty()) return true
    val ascii = buildString(raw.length) {
        for (ch in raw) {
            val idx = BN_DIGITS.indexOf(ch)
            append(if (idx >= 0) ('0' + idx) else ch)
        }
    }
    CLASS_NUM_RE.find(ascii)?.let { match ->
        val level = match.groupValues[1].toIntOrNull()
        if (level != null) {
            if (level in 1..8) return false
            if (level >= 9) return true
        }
    }
    if (JUNIOR_BN_RE.containsMatchIn(raw) || JUNIOR_ROMAN_RE.containsMatchIn(raw)) return false
    if (SENIOR_BN_RE.containsMatchIn(raw) || SENIOR_ROMAN_RE.containsMatchIn(raw)) return true
    return true
}

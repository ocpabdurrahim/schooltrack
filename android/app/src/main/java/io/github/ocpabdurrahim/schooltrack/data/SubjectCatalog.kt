package io.github.ocpabdurrahim.schooltrack.data

/**
 * Shared curriculum filtering & summary helpers — the Kotlin twin of
 * web/src/data/subjectcatalog.ts.
 */
data class SubjectFilter(
    val className: String = "",
    val groupName: String = "",
    val optionalOnly: Boolean = false,
    val query: String = "",
)

data class SubjectSummaryCounts(
    val total: Int,
    val compulsory: Int,
    val optional: Int,
    val combined: Int,
)

fun filterSubjectsCatalog(
    subjects: List<Subject>,
    filter: SubjectFilter,
): List<Subject> {
    val needle = filter.query.trim().lowercase()
    val wantedGroup = if (filter.groupName.isNotEmpty()) normalGroup(filter.groupName) else ""

    return subjects.filter { s ->
        if (filter.className.isNotEmpty() && filter.className !in s.classNames) return@filter false
        if (wantedGroup.isNotEmpty()) {
            val gList = s.groupNames.map { normalGroup(it) }
            if (gList.isNotEmpty() && wantedGroup !in gList) return@filter false
        }
        if (filter.optionalOnly && !s.isOptional) return@filter false
        if (needle.isNotEmpty()) {
            val nameHit = s.subjectName.lowercase().contains(needle)
            val bnHit = (s.subjectNameBn ?: AppI18n.autoBanglaSubjectName(s.subjectName))
                .lowercase().contains(needle)
            val codeHit = s.subjectCode.orEmpty().lowercase().contains(needle)
            val combineHit = s.combineGroup.orEmpty().lowercase().contains(needle)
            if (!nameHit && !bnHit && !codeHit && !combineHit) return@filter false
        }
        true
    }
}

fun subjectSummaryCounts(subjects: List<Subject>): SubjectSummaryCounts {
    var compulsory = 0
    var optional = 0
    var combined = 0
    for (s in subjects) {
        if (s.isOptional) optional += 1 else compulsory += 1
        if (!s.combineGroup.isNullOrBlank()) combined += 1
    }
    return SubjectSummaryCounts(subjects.size, compulsory, optional, combined)
}

package io.github.ocpabdurrahim.schooltrack.data

import java.util.Locale
import kotlin.math.roundToInt

/**
 * Pure HTML/CSS generators for printing and Save-as-PDF via Android PrintManager.
 *
 * No Android framework imports live here so every sheet can be unit-tested on the JVM.
 * Uses clean white backgrounds across all print tables so A4 pages print crisply on paper.
 */

private const val BASE_CSS = """
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: #ffffff !important;
    color: #111827;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
    font-size: 11px;
    line-height: 1.35;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .page {
    width: 100%;
    background: #ffffff;
  }
  .page-break {
    page-break-before: always;
    break-before: page;
  }
  .page-after {
    page-break-after: always;
    break-after: page;
  }
  .hdr {
    text-align: center;
    margin-bottom: 10px;
    padding-bottom: 6px;
    border-bottom: 1.5px solid #111827;
  }
  .hdr h1 {
    margin: 0;
    font-size: 16px;
    font-weight: 800;
    letter-spacing: 0.2px;
  }
  .hdr .addr {
    margin: 2px 0 0;
    font-size: 10px;
    color: #4b5563;
  }
  .hdr .title {
    margin: 5px 0 0;
    font-size: 13px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.4px;
  }
  .hdr .sub {
    margin: 2px 0 0;
    font-size: 10.5px;
    color: #374151;
    font-weight: 600;
  }
  .meta-bar {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 8px;
    margin: 6px 0 10px;
    padding: 6px 8px;
    border: 1px solid #d1d5db;
    border-radius: 4px;
    background: #ffffff;
    font-size: 10.5px;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    background: #ffffff !important;
  }
  th, td {
    border: 1px solid #9ca3af;
    padding: 4px 5px;
    background: #ffffff !important;
    vertical-align: middle;
  }
  th {
    font-weight: 700;
    text-align: center;
    color: #111827;
  }
  tr { background: #ffffff !important; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  .ctr { text-align: center; font-variant-numeric: tabular-nums; }
  .lft { text-align: left; }
  .bold { font-weight: 700; }
  .muted { color: #6b7280; }
  .fail { color: #b91c1c; font-weight: 700; }
  .pass { color: #166534; font-weight: 700; }
  .up { color: #166534; font-weight: 700; }
  .down { color: #b91c1c; font-weight: 700; }
  .sep-right { border-right: 2.2px solid #111827 !important; }
  .sep-left { border-left: 2.2px solid #111827 !important; }
  .sigs {
    display: flex;
    justify-content: space-between;
    gap: 24px;
    margin-top: 26px;
    padding-top: 6px;
  }
  .sig {
    flex: 1;
    text-align: center;
    font-size: 10.5px;
    font-weight: 600;
  }
  .sig-line {
    border-top: 1px solid #374151;
    margin: 22px 10px 4px;
  }
  .note {
    margin-top: 8px;
    font-size: 9.5px;
    color: #4b5563;
  }
  .card-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 10px;
  }
  .box {
    border: 1.2px solid #374151;
    border-radius: 4px;
    padding: 10px;
    background: #ffffff;
    break-inside: avoid;
  }
"""

private fun esc(s: String?): String {
    if (s.isNullOrEmpty()) return ""
    val sb = StringBuilder(s.length + 8)
    for (ch in s) {
        when (ch) {
            '&' -> sb.append("&amp;")
            '<' -> sb.append("&lt;")
            '>' -> sb.append("&gt;")
            '"' -> sb.append("&quot;")
            '\'' -> sb.append("&#39;")
            else -> sb.append(ch)
        }
    }
    return sb.toString()
}

private fun printDocument(
    title: String,
    landscape: Boolean,
    extraCss: String = "",
    bodyHtml: String,
): String {
    val pageSize = if (landscape) "A4 landscape" else "A4 portrait"
    val margin = if (landscape) "7mm" else "11mm"
    return buildString {
        append("<!DOCTYPE html><html><head><meta charset=\"utf-8\">")
        append("<title>").append(esc(title)).append("</title>")
        append("<style>@page { size: ").append(pageSize).append("; margin: ").append(margin).append("; }")
        append(BASE_CSS)
        if (extraCss.isNotBlank()) append(extraCss)
        append("</style></head><body><div class=\"page\">")
        append(bodyHtml)
        append("</div></body></html>")
    }
}

private fun schoolHeaderHtml(
    settings: SchoolSettings?,
    title: String,
    subtitle: String? = null,
    meta: List<Pair<String, String>> = emptyList(),
): String = buildString {
    val name = AppI18n.schoolNameFor(settings?.instituteName, settings?.instituteNameBn)
        .takeIf { it.isNotBlank() } ?: "SchoolTrack"
    val addrText = AppI18n.schoolAddressFor(settings?.address, settings?.addressBn)
    val addrParts = listOfNotNull(
        addrText.takeIf { it.isNotBlank() },
        settings?.eiin?.takeIf { it.isNotBlank() }?.let { "EIIN: $it" },
    )
    append("<div class=\"hdr\">")
    append("<h1>").append(esc(name)).append("</h1>")
    if (addrParts.isNotEmpty()) {
        append("<div class=\"addr\">").append(esc(addrParts.joinToString(" · "))).append("</div>")
    }
    append("<div class=\"title\">").append(esc(title)).append("</div>")
    if (!subtitle.isNullOrBlank()) {
        append("<div class=\"sub\">").append(esc(subtitle)).append("</div>")
    }
    append("</div>")
    if (meta.isNotEmpty()) {
        append("<div class=\"meta-bar\">")
        for ((k, v) in meta) {
            append("<div><span class=\"muted\">").append(esc(k)).append(": </span><b>")
                .append(esc(v)).append("</b></div>")
        }
        append("</div>")
    }
}

private fun signatureStripHtml(vararg labels: String): String = buildString {
    append("<div class=\"sigs\">")
    for (lbl in labels) {
        append("<div class=\"sig\"><div class=\"sig-line\"></div>")
            .append(esc(lbl)).append("</div>")
    }
    append("</div>")
}

private fun trimNum(n: Double?): String {
    if (n == null || n.isNaN()) return "—"
    return if (n == n.toLong().toDouble()) n.toLong().toString()
    else String.format(Locale.UK, "%.1f", n)
}

private fun headTeacherLabel(
    @Suppress("UNUSED_PARAMETER") settings: SchoolSettings?,
    lang: AppLang = AppI18n.current(),
): String = AppI18n.bi("Head Teacher", "প্রধান শিক্ষক", lang)

// ---------------------------------------------------------------------------
// 1. Tabulation sheet (A4 Landscape + Subject Summary page + Grade Summary page)

private fun tabCellHtml(g: GradedSubject?, named: Boolean): String {
    if (g == null) return "<td class=\"ctr muted\">&middot;</td>"
    val cell = cellText(g)
    val cls = when {
        g.mark.absent || cell.letter == "F" -> "fail"
        cell.letter.isNotEmpty() -> "bold"
        else -> ""
    }
    return buildString {
        append("<td class=\"ctr\">")
        val lang = AppI18n.current()
        if (named) {
            val sLabel = if (lang == AppLang.BN) {
                shortReligionBn(g.mark.subjectName) ?: AppI18n.subjectDisplayName(g.mark.subjectName, null, lang)
            } else {
                shortName(g.mark.subjectName)
            }
            append("<div class=\"tab-name\">").append(esc(sLabel)).append("</div>")
        }
        if (cell.parts.isNotEmpty()) {
            append("<div class=\"tab-parts\">")
            cell.parts.forEachIndexed { i, p ->
                val gap = if (p.opensPaper) " tab-gap" else (if (i > 0) " tab-sp" else "")
                val fcls = if (p.failed) " fail" else ""
                append("<span class=\"").append(gap.trim()).append(fcls).append("\">")
                    .append(esc(AppI18n.fmtNum(p.text, lang))).append("</span>")
            }
            append("</div>")
        }
        append("<div class=\"tab-main ").append(cls).append("\">")
        append(esc(AppI18n.fmtNum(cell.main, lang)))
        if (cell.letter.isNotEmpty()) {
            append(" <span class=\"tab-let\">").append(esc(cell.letter)).append("</span>")
        }
        append("</div></td>")
    }
}

private val TAB_GRADE_LETTERS = listOf("A+", "A", "A-", "B", "C", "D", "F")

fun tabulationPrintHtml(
    settings: SchoolSettings?,
    exam: Exam,
    className: String,
    section: String,
    results: List<StudentResult>,
    cols: List<SubjectMark>,
): String {
    val lang = AppI18n.current()
    val ordered = results.sortedBy { it.student.rollNo }
    val layout = layout(ordered.map { it.tabulation }, className)
    val commonNames = if (lang == AppLang.BN) {
        layout.common.map { AppI18n.subjectDisplayName(it.second, null, lang) }
    } else {
        shortNames(layout.common.map { it.second })
    }
    val relAt = layout.religionAt.coerceIn(0, commonNames.size)
    val relHeader = if (layout.religion.isNotEmpty()) {
        layout.religion.joinToString("/") {
            if (lang == AppLang.BN) {
                shortReligionBn(it) ?: AppI18n.subjectDisplayName(it, null, lang)
            } else {
                shortName(it)
            }
        }
    } else null
    val optHeader = if (layout.optional.isNotEmpty()) AppI18n.bi("4th Sub", "৪র্থ বিষয়", lang) else null

    val extraCss = """
      .tab-tbl th, .tab-tbl td { padding: 3px 3px; font-size: 10.5px; }
      .tab-tbl th { font-size: 10px; }
      .tab-name { font-size: 8.5px; color: #374151; font-weight: 700; line-height: 1.1; }
      .tab-parts { font-size: 8.5px; color: #374151; font-weight: 600; line-height: 1.15; }
      .tab-sp { margin-left: 3px; }
      .tab-gap { margin-left: 6px; padding-left: 3px; border-left: 1px solid #d1d5db; }
      .tab-main { font-size: 10.5px; font-weight: 700; line-height: 1.2; }
      .tab-let { font-size: 9.5px; font-weight: 800; }
      .sec-title { font-size: 13px; font-weight: 800; margin: 4px 0 8px; text-transform: uppercase; }
    """

    val body = buildString {
        append(
            schoolHeaderHtml(
                settings = settings,
                title = "Tabulation Sheet — ${exam.examName} ${exam.examYear}",
                subtitle = listOfNotNull(
                    className,
                    section.takeIf { it.isNotBlank() }?.let { "Section $it" },
                    "${ordered.size} students",
                ).joinToString(" · "),
            ),
        )

        append("<table class=\"tab-tbl\"><thead><tr>")
        append("<th>Roll</th><th class=\"lft\">Student</th>")
        for (i in commonNames.indices) {
            if (i == relAt && relHeader != null) append("<th>").append(esc(relHeader)).append("</th>")
            append("<th>").append(esc(commonNames[i])).append("</th>")
        }
        if (relAt >= commonNames.size && relHeader != null) {
            append("<th>").append(esc(relHeader)).append("</th>")
        }
        for (slot in layout.groupSlots) {
            val h = slot.joinToString("/") {
                if (lang == AppLang.BN) {
                    shortReligionBn(it) ?: AppI18n.subjectDisplayName(it, null, lang)
                } else {
                    shortName(it)
                }
            }.ifEmpty { AppI18n.bi("Grp", "বিভাগ", lang) }
            append("<th>").append(esc(h)).append("</th>")
        }
        if (optHeader != null) append("<th>").append(esc(optHeader)).append("</th>")
        append("<th>Total</th><th>GPA</th><th>Grade</th><th>Pos</th>")
        append("</tr></thead><tbody>")

        for (r in ordered) {
            val sl = slot(r.tabulation, className)
            val byId = sl.common.associateBy { it.mark.subjectId }
            val t = r.tabulation
            val tot = totalMarks(t)
            append("<tr>")
            append("<td class=\"ctr bold\">").append(r.student.rollNo).append("</td>")
            append("<td class=\"lft bold\">").append(
                esc(AppI18n.studentDisplayName(r.student.fullName, r.student.fullNameBn)),
            )
            streamOf(sl.group)?.let {
                append(" <span class=\"muted\">(").append(esc(it)).append(")</span>")
            }
            append("</td>")
            for (i in layout.common.indices) {
                if (i == relAt && relHeader != null) append(tabCellHtml(sl.religion, layout.religion.size > 1))
                append(tabCellHtml(byId[layout.common[i].first], false))
            }
            if (relAt >= layout.common.size && relHeader != null) {
                append(tabCellHtml(sl.religion, layout.religion.size > 1))
            }
            for (slotNames in layout.groupSlots) {
                val g = groupCellForSlot(sl.group, slotNames)
                append(tabCellHtml(g, slotNames.size > 1))
            }
            if (optHeader != null) append(tabCellHtml(sl.optional, layout.optional.size > 1))
            append("<td class=\"num bold\">").append(if (tot != null) fmtMark(tot) else "—").append("</td>")
            append("<td class=\"ctr bold\">").append(if (t.incomplete) "—" else gpaText(t.gpa)).append("</td>")
            val gradeCls = when {
                t.incomplete -> "muted"
                t.letter == "F" -> "fail"
                else -> "pass"
            }
            append("<td class=\"ctr ").append(gradeCls).append("\">")
                .append(if (t.incomplete) "—" else esc(t.letter)).append("</td>")
            append("<td class=\"ctr bold\">").append(r.position ?: "—").append("</td>")
            append("</tr>")
        }
        append("</tbody></table>")
        append(signatureStripHtml("Prepared by", "Class teacher", headTeacherLabel(settings)))

        // Page 2: Subject-Wise Summary
        val stats = subjectStats(ordered, cols)
        if (stats.isNotEmpty()) {
            append("<div class=\"page-break\"></div>")
            append(
                schoolHeaderHtml(
                    settings = settings,
                    title = "Subject-Wise Summary — ${exam.examName} ${exam.examYear}",
                    subtitle = if (section.isNotBlank()) "$className · Section $section" else className,
                ),
            )
            append("<table><thead><tr>")
            append("<th class=\"lft\">Subject</th><th>Highest</th><th>Lowest</th><th>Average</th>")
            append("<th>Passed</th><th>Failed</th><th>Absent</th><th>Pass %</th>")
            append("</tr></thead><tbody>")
            for (st in stats) {
                val appeared = st.passed + st.failed
                val pct = if (appeared > 0) String.format(Locale.UK, "%.1f%%", st.passed * 100.0 / appeared) else "—"
                append("<tr>")
                append("<td class=\"lft bold\">").append(esc(st.subjectName)).append("</td>")
                append("<td class=\"ctr bold\">").append(st.highest?.let { fmtMark(it) } ?: "—").append("</td>")
                append("<td class=\"ctr\">").append(st.lowest?.let { fmtMark(it) } ?: "—").append("</td>")
                append("<td class=\"ctr\">").append(st.average?.let { String.format(Locale.UK, "%.1f", it) } ?: "—").append("</td>")
                append("<td class=\"ctr pass\">").append(st.passed).append("</td>")
                append("<td class=\"ctr ").append(if (st.failed > 0) "fail" else "").append("\">").append(st.failed).append("</td>")
                append("<td class=\"ctr\">").append(st.absent).append("</td>")
                append("<td class=\"ctr bold\">").append(pct).append("</td>")
                append("</tr>")
            }
            append("</tbody></table>")
            append(signatureStripHtml("Prepared by", "Class teacher", headTeacherLabel(settings)))
        }

        // Page 3: Subject Grading Summary (A+ .. F) + overall grade distribution
        if (cols.isNotEmpty()) {
            append("<div class=\"page-break\"></div>")
            append(
                schoolHeaderHtml(
                    settings = settings,
                    title = "Subject-Wise Grading Summary — ${exam.examName} ${exam.examYear}",
                    subtitle = if (section.isNotBlank()) "$className · Section $section" else className,
                ),
            )
            append("<table><thead><tr><th class=\"lft\">Subject</th>")
            for (gl in TAB_GRADE_LETTERS) append("<th>").append(esc(gl)).append("</th>")
            append("<th>Total Sat</th></tr></thead><tbody>")
            for (col in cols) {
                val counts = mutableMapOf<String, Int>()
                var totalSat = 0
                for (r in ordered) {
                    val gs = r.tabulation.subjects.firstOrNull { it.mark.subjectId == col.subjectId }
                        ?: continue
                    val gl = gs.grade.letter
                    if (gl in TAB_GRADE_LETTERS) {
                        counts[gl] = (counts[gl] ?: 0) + 1
                        totalSat++
                    }
                }
                append("<tr><td class=\"lft bold\">").append(esc(col.subjectName)).append("</td>")
                for (gl in TAB_GRADE_LETTERS) {
                    val c = counts[gl] ?: 0
                    val gCls = if (gl == "F" && c > 0) "fail" else if (c > 0) "bold" else "muted"
                    append("<td class=\"ctr ").append(gCls).append("\">").append(c).append("</td>")
                }
                append("<td class=\"ctr bold\">").append(totalSat).append("</td></tr>")
            }
            append("</tbody></table>")

            val grades = gradeDistribution(ordered)
            if (grades.isNotEmpty()) {
                append("<div class=\"sec-title\" style=\"margin-top:14px\">Overall Grade Distribution</div>")
                append("<table><thead><tr>")
                for ((g, _) in grades) append("<th>").append(esc(g)).append("</th>")
                append("<th>Complete</th></tr></thead><tbody><tr>")
                var complete = 0
                for ((_, cnt) in grades) {
                    complete += cnt
                    append("<td class=\"ctr bold\">").append(cnt).append("</td>")
                }
                append("<td class=\"ctr bold\">").append(complete).append("</td></tr></tbody></table>")
            }
            append(signatureStripHtml("Prepared by", "Class teacher", headTeacherLabel(settings)))
        }
    }
    return printDocument("Tabulation Sheet — ${exam.examName}", landscape = true, extraCss = extraCss, bodyHtml = body)
}

// ---------------------------------------------------------------------------
// 2. Result Sheet (A4 Portrait)

fun resultSheetPrintHtml(
    settings: SchoolSettings?,
    exam: Exam,
    className: String,
    section: String,
    results: List<StudentResult>,
): String {
    val ordered = meritOrder(results)
    val passed = ordered.count { !it.tabulation.incomplete && it.tabulation.failed.isEmpty() }
    val failed = ordered.count { !it.tabulation.incomplete && it.tabulation.failed.isNotEmpty() }
    val incomplete = ordered.count { it.tabulation.incomplete }
    val grades = gradeDistribution(ordered)

    val body = buildString {
        append(
            schoolHeaderHtml(
                settings = settings,
                title = "Result Sheet — ${exam.examName} ${exam.examYear}",
                subtitle = if (section.isNotBlank()) "$className · Section $section" else className,
                meta = listOf(
                    "Students" to ordered.size.toString(),
                    "Passed" to passed.toString(),
                    "Failed" to failed.toString(),
                    "Incomplete" to incomplete.toString(),
                ),
            ),
        )
        append("<table><thead><tr>")
        append("<th>Pos</th><th>Roll</th><th class=\"lft\">Student Name</th>")
        append("<th>Total</th><th>GPA</th><th>Grade</th><th class=\"lft\">Result</th>")
        append("</tr></thead><tbody>")
        for (r in ordered) {
            val t = r.tabulation
            val tot = totalMarks(t)
            val resultCell = when {
                t.incomplete -> "<td class=\"lft muted\">Marks not all in</td>"
                t.failed.isEmpty() -> "<td class=\"lft pass\">Passed</td>"
                else -> "<td class=\"lft fail\">Failed: ${esc(t.failed.joinToString(", "))}</td>"
            }
            append("<tr>")
            append("<td class=\"ctr bold\">").append(r.position ?: "—").append("</td>")
            append("<td class=\"ctr bold\">").append(r.student.rollNo).append("</td>")
            append("<td class=\"lft bold\">").append(
                esc(AppI18n.studentDisplayName(r.student.fullName, r.student.fullNameBn)),
            ).append("</td>")
            append("<td class=\"num bold\">").append(if (tot != null) fmtMark(tot) else "—").append("</td>")
            append("<td class=\"ctr bold\">").append(if (t.incomplete) "—" else gpaText(t.gpa)).append("</td>")
            val gCls = if (t.incomplete) "muted" else if (t.letter == "F") "fail" else "pass"
            append("<td class=\"ctr ").append(gCls).append("\">")
                .append(if (t.incomplete) "—" else esc(t.letter)).append("</td>")
            append(resultCell)
            append("</tr>")
        }
        append("</tbody></table>")

        if (grades.isNotEmpty()) {
            append("<h3 style=\"margin:12px 0 6px;font-size:12px\">Grade Distribution</h3>")
            append("<table><thead><tr>")
            for ((g, _) in grades) append("<th>").append(esc(g)).append("</th>")
            append("</tr></thead><tbody><tr>")
            for ((_, cnt) in grades) append("<td class=\"ctr bold\">").append(cnt).append("</td>")
            append("</tr></tbody></table>")
        }
        append(signatureStripHtml("Class teacher", headTeacherLabel(settings)))
    }
    return printDocument("Result Sheet — ${exam.examName}", landscape = false, bodyHtml = body)
}

// ---------------------------------------------------------------------------
// 3. Merit List (A4 Portrait)

fun meritListPrintHtml(
    settings: SchoolSettings?,
    exam: Exam,
    className: String,
    section: String,
    results: List<StudentResult>,
): String {
    val lang = AppI18n.current()
    val ordered = meritOrder(results)
    val body = buildString {
        append(
            schoolHeaderHtml(
                settings = settings,
                title = "${AppI18n.tr("Merit List", lang)} — ${AppI18n.trExamName("${exam.examName} ${exam.examYear}", lang)}",
                subtitle = listOfNotNull(
                    AppI18n.trClassName(className, lang),
                    section.takeIf { it.isNotBlank() }?.let { "${AppI18n.tr("Section", lang)} $it" },
                    "${AppI18n.fmtNum(ordered.size, lang)} ${AppI18n.tr("Students", lang)}",
                ).joinToString(" · "),
            ),
        )
        append("<table><thead><tr>")
        append("<th>${AppI18n.tr("Position", lang)}</th><th>${AppI18n.tr("Roll", lang)}</th><th class=\"lft\">${AppI18n.tr("Student Name", lang)}</th>")
        append("<th>GPA</th><th>${AppI18n.tr("Failed", lang)}</th><th>${AppI18n.tr("Total", lang)}</th><th>${AppI18n.bi("1st Paper", "১ম পত্র", lang)}</th><th class=\"lft\">${AppI18n.tr("Result", lang)}</th>")
        append("</tr></thead><tbody>")
        for (r in ordered) {
            val m = r.merit
            val gpaStr = if (r.tabulation.incomplete) "(${gpaText(m.gpa)})" else gpaText(m.gpa)
            val status = when {
                r.tabulation.incomplete -> "<span class=\"muted\">${AppI18n.bi("Incomplete", "অসম্পূর্ণ", lang)}</span>"
                r.tabulation.failed.isEmpty() -> "<span class=\"pass\">${AppI18n.tr("PASS", lang)}</span>"
                else -> "<span class=\"fail\">${AppI18n.tr("Failed", lang)} (${AppI18n.fmtNum(r.tabulation.failed.size, lang)})</span>"
            }
            append("<tr>")
            append("<td class=\"ctr bold\">").append(r.position?.let { AppI18n.fmtNum(it, lang) } ?: "—").append("</td>")
            append("<td class=\"ctr bold\">").append(AppI18n.fmtNum(r.student.rollNo, lang)).append("</td>")
            append("<td class=\"lft bold\">").append(
                esc(AppI18n.studentDisplayName(r.student.fullName, r.student.fullNameBn)),
            ).append("</td>")
            append("<td class=\"ctr bold\">").append(esc(gpaStr)).append("</td>")
            append("<td class=\"ctr\">").append(AppI18n.fmtNum(m.failed, lang)).append("</td>")
            append("<td class=\"num bold\">").append(m.total?.let { AppI18n.fmtNum(fmtMark(it), lang) } ?: "—").append("</td>")
            append("<td class=\"num\">").append(m.firstPaper?.let { AppI18n.fmtNum(fmtMark(it), lang) } ?: "—").append("</td>")
            append("<td class=\"lft\">").append(status).append("</td>")
            append("</tr>")
        }
        append("</tbody></table>")
        append(
            "<p class=\"note\">Tie-break order: GPA &rarr; fewer subjects failed &rarr; total marks &rarr; " +
                "first paper marks &rarr; lowest roll number. Bracketed GPA denotes incomplete marks.</p>",
        )
        append(signatureStripHtml("Class teacher", headTeacherLabel(settings)))
    }
    return printDocument("Merit List — ${exam.examName}", landscape = false, bodyHtml = body)
}

// ---------------------------------------------------------------------------
// 4. Progress Reports (A4 Landscape, one student per page matching web ProgressReport)

data class ProgressPrintStudent(
    val student: StudentDetail,
    val was: Tabulation?,
    val now: Tabulation?,
    val posBefore: Int?,
    val posAfter: Int?,
    val attendance: AttendanceStats? = null,
    val combinedRank: CombinedRanking? = null,
)

private fun attendanceSummaryTableHtml(stats: AttendanceStats?): String {
    val has = stats != null && stats.marked > 0
    return buildString {
        append("<table class=\"prg-sum\" style=\"margin-top:6px\"><thead><tr>")
        append("<th>Total Marked Days</th><th>Total Present</th><th>Presence %</th>")
        append("<th>Total Absent</th><th>Absence %</th>")
        append("</tr></thead><tbody><tr>")
        append("<td class=\"ctr\">").append(if (has) stats!!.marked else "—").append("</td>")
        append("<td class=\"ctr ").append(if (has) "pass" else "").append("\">")
            .append(if (has) stats!!.present else "—").append("</td>")
        append("<td class=\"ctr ").append(if (has) "pass" else "").append("\">")
            .append(if (has) esc(percentText(stats!!.presentPercent)) else "—").append("</td>")
        val hasAbsent = has && stats!!.absent > 0
        append("<td class=\"ctr ").append(if (hasAbsent) "fail" else "").append("\">")
            .append(if (has) stats!!.absent else "—").append("</td>")
        append("<td class=\"ctr ").append(if (hasAbsent) "fail" else "").append("\">")
            .append(if (has) esc(percentText(stats!!.absentPercent)) else "—").append("</td>")
        append("</tr></tbody></table>")
    }
}

fun progressReportsPrintHtml(
    settings: SchoolSettings?,
    beforeExam: Exam,
    afterExam: Exam,
    className: String,
    section: String,
    rows: List<ProgressPrintStudent>,
    highestBefore: Map<String, Double>,
    highestAfter: Map<String, Double>,
    highestPapersBefore: Map<String, Double>,
    highestPapersAfter: Map<String, Double>,
    hideBeforeAbsent: Boolean,
    hideBeforeUnentered: Boolean,
    hideAfterAbsent: Boolean,
    hideAfterUnentered: Boolean,
    weights: Weights?,
): String {
    val extraCss = """
      .prg-tbl th, .prg-tbl td { padding: 4px 5px; font-size: 11px; font-weight: 700; }
      .prg-tbl .sub-name { font-weight: 700; text-align: left; }
      .prg-sum { margin-top: 8px; }
      .prg-sum th, .prg-sum td { font-size: 11px; padding: 5px 6px; font-weight: 700; }
    """
    val body = buildString {
        rows.forEachIndexed { idx, row ->
            val p = progressFor(
                before = row.was,
                after = row.now,
                positionBefore = row.posBefore,
                positionAfter = row.posAfter,
                highestBefore = highestBefore,
                highestAfter = highestAfter,
                highestPapersBefore = highestPapersBefore,
                highestPapersAfter = highestPapersAfter,
            )
            val beforeHidden = (hideBeforeAbsent && hasAbsentSubject(row.was)) ||
                (hideBeforeUnentered && hasUnenteredMarks(row.was))
            val afterHidden = (hideAfterAbsent && hasAbsentSubject(row.now)) ||
                (hideAfterUnentered && hasUnenteredMarks(row.now))

            val subMapBefore = row.was?.subjects.orEmpty().associateBy { it.mark.subjectId }
            val subMapAfter = row.now?.subjects.orEmpty().associateBy { it.mark.subjectId }
            val hasCombined = weights != null
            val beforeSummary = examSummary(row.was, p.totalBefore, p.positionBefore)
            val afterSummary = examSummary(row.now, p.totalAfter, p.positionAfter)
            val partLabels = p.partLabels
            val subCols = 2 + partLabels.size + 1 // High + parts + Total + Grade (remember High before MCQ)
            val pageClass = if (idx < rows.lastIndex) "page-after" else ""

            append("<div class=\"").append(pageClass).append("\">")
            append(
                schoolHeaderHtml(
                    settings = settings,
                    title = AppI18n.tr("Progress Report", AppI18n.current()),
                    subtitle = "${beforeExam.examName} ${beforeExam.examYear} vs ${afterExam.examName} ${afterExam.examYear}",
                    meta = listOfNotNull(
                        "Student" to AppI18n.studentDisplayName(row.student.fullName, row.student.fullNameBn),
                        "Class" to formatClassLabel(className, section),
                        "Roll" to row.student.rollNo.toString(),
                        row.student.groupName?.takeIf { it.isNotBlank() }?.let { "Group" to it },
                    ),
                ),
            )

            append("<table class=\"prg-tbl\"><thead><tr>")
            append("<th rowspan=\"2\" class=\"lft sep-right\">Subject</th>")
            append("<th colspan=\"").append(subCols).append("\" class=\"sep-right\">")
                .append(esc("${beforeExam.examName} ${beforeExam.examYear}")).append("</th>")
            append("<th colspan=\"").append(subCols).append("\" class=\"sep-right\">")
                .append(esc("${afterExam.examName} ${afterExam.examYear}")).append("</th>")
            append("<th rowspan=\"2\">Change</th>")
            if (hasCombined) append("<th rowspan=\"2\">Combined %</th>")
            append("</tr><tr>")
            repeat(2) {
                append("<th>High</th>")
                for (pl in partLabels) append("<th>").append(esc(shortPart(pl))).append("</th>")
                append("<th>Total</th><th class=\"sep-right\">Grd</th>")
            }
            append("</tr></thead><tbody>")

            for (s in p.subjects) {
                val ga = subMapBefore[s.subjectId]
                val gb = subMapAfter[s.subjectId]
                val hideA = beforeHidden || (ga != null && ((hideBeforeAbsent && ga.mark.absent) || (hideBeforeUnentered && ga.grade.total == null && !ga.mark.absent)))
                val hideB = afterHidden || (gb != null && ((hideAfterAbsent && gb.mark.absent) || (hideAfterUnentered && gb.grade.total == null && !gb.mark.absent)))

                val chg = if (hideA || hideB) null else s.change
                val chgText = if (chg == null) "—" else signed(chg)
                val chgCls = when {
                    chg == null || chg == 0.0 -> "muted"
                    chg > 0 -> "up"
                    else -> "down"
                }
                val combText = if (!hideA && !hideB && weights != null) {
                    pctText(subjectPercent(s, weights))
                } else "—"

                if (s.papers.size >= 2) {
                    val span = s.papers.size
                    s.papers.forEachIndexed { pi, paper ->
                        append("<tr>")
                        append("<td class=\"sub-name sep-right\">").append(esc(paper.paperName)).append("</td>")

                        // Before paper high + parts
                        append("<td class=\"ctr muted\">")
                            .append(if (hideA) "—" else trimNum(paper.highestBefore)).append("</td>")
                        for (pl in partLabels) {
                            val pv = if (hideA || ga?.mark?.absent == true) null else paper.partsBefore[pl]
                            append("<td class=\"ctr\">")
                                .append(pv?.let { trimNum(it) } ?: if (!paper.hasParts && pl == partLabels.firstOrNull()) trimNum(paper.before) else "—")
                                .append("</td>")
                        }
                        if (pi == 0) {
                            append("<td rowspan=\"").append(span).append("\" class=\"ctr\">")
                                .append(if (hideA) "—" else trimNum(s.before)).append("</td>")
                            val lCls = if (!hideA && s.beforeLetter == "F") "fail" else ""
                            append("<td rowspan=\"").append(span).append("\" class=\"ctr sep-right ").append(lCls).append("\">")
                                .append(if (hideA) "—" else esc(s.beforeLetter.ifBlank { "—" })).append("</td>")
                        }

                        // After paper high + parts
                        append("<td class=\"ctr muted\">")
                            .append(if (hideB) "—" else trimNum(paper.highestAfter)).append("</td>")
                        for (pl in partLabels) {
                            val pv = if (hideB || gb?.mark?.absent == true) null else paper.partsAfter[pl]
                            append("<td class=\"ctr\">")
                                .append(pv?.let { trimNum(it) } ?: if (!paper.hasParts && pl == partLabels.firstOrNull()) trimNum(paper.after) else "—")
                                .append("</td>")
                        }
                        if (pi == 0) {
                            append("<td rowspan=\"").append(span).append("\" class=\"ctr\">")
                                .append(if (hideB) "—" else trimNum(s.after)).append("</td>")
                            val lCls = if (!hideB && s.afterLetter == "F") "fail" else ""
                            append("<td rowspan=\"").append(span).append("\" class=\"ctr sep-right ").append(lCls).append("\">")
                                .append(if (hideB) "—" else esc(s.afterLetter.ifBlank { "—" })).append("</td>")
                            append("<td rowspan=\"").append(span).append("\" class=\"ctr ").append(chgCls).append("\">")
                                .append(esc(chgText)).append("</td>")
                            if (hasCombined) {
                                append("<td rowspan=\"").append(span).append("\" class=\"ctr\">")
                                    .append(esc(combText)).append("</td>")
                            }
                        }
                        append("</tr>")
                    }
                } else {
                    append("<tr>")
                    append("<td class=\"sub-name sep-right\">").append(esc(s.subjectName)).append("</td>")

                    append("<td class=\"ctr muted\">").append(if (hideA) "—" else trimNum(s.highestBefore)).append("</td>")
                    for (pl in partLabels) {
                        val pv = if (hideA) null else s.partsBefore[pl]
                        append("<td class=\"ctr\">").append(pv?.let { trimNum(it) } ?: "—").append("</td>")
                    }
                    append("<td class=\"ctr\">").append(if (hideA) "—" else trimNum(s.before)).append("</td>")
                    val lACls = if (!hideA && s.beforeLetter == "F") "fail" else ""
                    append("<td class=\"ctr sep-right ").append(lACls).append("\">")
                        .append(if (hideA) "—" else esc(s.beforeLetter.ifBlank { "—" })).append("</td>")

                    append("<td class=\"ctr muted\">").append(if (hideB) "—" else trimNum(s.highestAfter)).append("</td>")
                    for (pl in partLabels) {
                        val pv = if (hideB) null else s.partsAfter[pl]
                        append("<td class=\"ctr\">").append(pv?.let { trimNum(it) } ?: "—").append("</td>")
                    }
                    append("<td class=\"ctr\">").append(if (hideB) "—" else trimNum(s.after)).append("</td>")
                    val lBCls = if (!hideB && s.afterLetter == "F") "fail" else ""
                    append("<td class=\"ctr sep-right ").append(lBCls).append("\">")
                        .append(if (hideB) "—" else esc(s.afterLetter.ifBlank { "—" })).append("</td>")

                    append("<td class=\"ctr ").append(chgCls).append("\">").append(esc(chgText)).append("</td>")
                    if (hasCombined) {
                        append("<td class=\"ctr\">").append(esc(combText)).append("</td>")
                    }
                    append("</tr>")
                }
            }
            append("</tbody></table>")

            // Summary strip
            val overallPct = if (weights != null) {
                row.combinedRank?.let { pctText(it.combinedPercent) }
                    ?: if (!beforeHidden && !afterHidden) pctText(overallPercent(p, weights)) else null
            } else null

            append("<table class=\"prg-sum\"><thead><tr>")
            append("<th>Measure</th>")
            append("<th>").append(esc(beforeExam.examName)).append("</th>")
            append("<th>").append(esc(afterExam.examName)).append("</th>")
            append("<th>Change / Verdict</th>")
            append("</tr></thead><tbody>")
            append("<tr><td class=\"lft\">Total Marks (matched subjects)</td>")
            append("<td class=\"ctr\">").append(if (beforeHidden) "—" else trimNum(beforeSummary.total)).append("</td>")
            append("<td class=\"ctr\">").append(if (afterHidden) "—" else trimNum(afterSummary.total)).append("</td>")
            val totChg = if (beforeHidden || afterHidden) "—" else signed(p.totalChange)
            append("<td class=\"ctr\">").append(esc(totChg)).append("</td></tr>")

            append("<tr><td class=\"lft\">GPA / Grade</td>")
            append("<td class=\"ctr\">").append(if (beforeHidden) "—" else "${gpaText(beforeSummary.gpa)} (${esc(beforeSummary.letter)})").append("</td>")
            append("<td class=\"ctr\">").append(if (afterHidden) "—" else "${gpaText(afterSummary.gpa)} (${esc(afterSummary.letter)})").append("</td>")
            val gpaChg = if (beforeHidden || afterHidden) "—" else signed(p.gpaChange, 2)
            append("<td class=\"ctr\">").append(esc("$gpaChg · ${p.verdict}")).append("</td></tr>")

            append("<tr><td class=\"lft\">Position / Result</td>")
            append("<td class=\"ctr\">").append(if (beforeHidden) "—" else "${beforeSummary.position ?: "—"} · ${esc(beforeSummary.result)}").append("</td>")
            append("<td class=\"ctr\">").append(if (afterHidden) "—" else "${afterSummary.position ?: "—"} · ${esc(afterSummary.result)}").append("</td>")
            val posText = if (beforeHidden || afterHidden || p.positionChange == null) "—"
            else "${if (p.positionChange > 0) "+" else ""}${p.positionChange} places"
            append("<td class=\"ctr\">").append(esc(posText)).append(overallPct?.let { " · Combined $it" } ?: "").append("</td></tr>")
            if (weights != null && row.combinedRank != null) {
                val cr = row.combinedRank
                val wRes = if (cr.failedAfter == 0) "Passed" else "Failed"
                append("<tr><td class=\"lft\">Combined (${trimNum(weights.before)}% + ${trimNum(weights.after)}%)</td>")
                append("<td class=\"ctr\" colspan=\"2\">${trimNum(cr.combinedMarks)} (${esc(pctText(cr.combinedPercent))})</td>")
                append("<td class=\"ctr\">Position ${cr.position} · ${esc(wRes)}</td></tr>")
            }
            append("</tbody></table>")
            append(attendanceSummaryTableHtml(row.attendance))

            val lang = AppI18n.current()
            append(
                signatureStripHtml(
                    AppI18n.tr("Guardian", lang),
                    AppI18n.tr("Class Teacher", lang),
                    headTeacherLabel(settings, lang),
                ),
            )
            append("</div>")
        }
    }
    return printDocument("Progress Report — ${afterExam.examName}", landscape = true, extraCss = extraCss, bodyHtml = body)
}

// ---------------------------------------------------------------------------
// 5. Individual Report Card (A4 Portrait)

fun reportCardPrintHtml(
    settings: SchoolSettings?,
    exam: Exam,
    student: StudentDetail,
    tabulation: Tabulation,
    position: Int?,
    outOf: Int,
    classes: Int,
    attendance: Int,
    detailed: Boolean,
    absent: Int = (classes - attendance).coerceAtLeast(0),
): String {
    val (obtained, fullTotal) = marksTotal(tabulation.subjects.map { it.mark })
    val attStats = if (classes > 0) {
        AttendanceStats(
            present = attendance,
            absent = absent,
            leave = 0,
            marked = classes,
            presentPercent = Math.round(attendance * 1000.0 / classes) / 10.0,
            absentPercent = Math.round(absent * 1000.0 / classes) / 10.0,
        )
    } else {
        null
    }
    val lang = AppI18n.current()
    val body = buildString {
        append(
            schoolHeaderHtml(
                settings = settings,
                title = "${AppI18n.tr("Report Card", lang)} — ${AppI18n.trExamName("${exam.examName} ${exam.examYear}", lang)}",
                subtitle = if (student.section.isNotBlank()) {
                    "${AppI18n.trClassName(student.className, lang)} · ${AppI18n.tr("Section", lang)} ${student.section}"
                } else {
                    AppI18n.trClassName(student.className, lang)
                },
                meta = listOfNotNull(
                    AppI18n.tr("Name", lang) to AppI18n.studentDisplayName(student.fullName, student.fullNameBn, lang),
                    AppI18n.tr("Roll", lang) to AppI18n.fmtNum(student.rollNo, lang),
                    student.regNo?.takeIf { it.isNotBlank() }?.let { AppI18n.tr("Reg No", lang) to AppI18n.fmtNum(it, lang) },
                    student.groupName?.takeIf { it.isNotBlank() }?.let { AppI18n.tr("Group", lang) to AppI18n.tr(it, lang) },
                    if (classes > 0) AppI18n.tr("Attendance", lang) to "${AppI18n.fmtNum(attendance, lang)} / ${AppI18n.fmtNum(classes, lang)}" else null,
                ),
            ),
        )
        append("<div class=\"meta-bar\">")
        append("<div><span class=\"muted\">GPA: </span><b>").append(if (tabulation.incomplete) "—" else gpaText(tabulation.gpa)).append("</b></div>")
        append("<div><span class=\"muted\">${AppI18n.tr("Grade", lang)}: </span><b>").append(if (tabulation.incomplete) "—" else esc(tabulation.letter)).append("</b></div>")
        append("<div><span class=\"muted\">${AppI18n.tr("Total Marks", lang)}: </span><b>")
            .append(if (obtained != null) "${AppI18n.fmtNum(fmtMark(obtained), lang)} / ${AppI18n.fmtNum(fmtMark(fullTotal), lang)}" else "—").append("</b></div>")
        append("<div><span class=\"muted\">${AppI18n.tr("Position", lang)}: </span><b>")
            .append(if (position != null) "${AppI18n.fmtNum(position, lang)} / ${AppI18n.fmtNum(outOf, lang)}" else "—").append("</b></div>")
        append("</div>")

        append("<table><thead><tr>")
        append("<th class=\"lft\">${AppI18n.tr("Subject", lang)}</th><th>${AppI18n.tr("Full marks", lang)}</th>")
        if (detailed) append("<th class=\"lft\">${AppI18n.bi("Components", "অংশ", lang)}</th>")
        append("<th>${AppI18n.tr("Obtained", lang)}</th><th>${AppI18n.tr("Grade", lang)}</th><th>${AppI18n.bi("Point", "পয়েন্ট", lang)}</th>")
        append("</tr></thead><tbody>")
        for (gs in tabulation.subjects) {
            val cell = cellText(gs)
            val compText = if (detailed) partsTitle(gs.mark) else ""
            val lCls = if (gs.grade.letter == "F" || gs.mark.absent) "fail" else if (gs.grade.letter == "-") "muted" else "pass"
            append("<tr>")
            append("<td class=\"lft bold\">").append(esc(AppI18n.subjectDisplayName(gs.mark.subjectName, null, lang)))
            if (gs.mark.isOptional) append(" <span class=\"muted\">(${AppI18n.bi("4th", "৪র্থ", lang)})</span>")
            append("</td>")
            append("<td class=\"ctr\">").append(AppI18n.fmtNum(fmtMark(gs.mark.fullMarks), lang)).append("</td>")
            if (detailed) append("<td class=\"lft muted\">").append(esc(AppI18n.fmtNum(compText.ifBlank { "—" }, lang))).append("</td>")
            append("<td class=\"ctr bold\">").append(esc(AppI18n.fmtNum(cell.main, lang))).append("</td>")
            append("<td class=\"ctr ").append(lCls).append("\">").append(esc(gs.grade.letter)).append("</td>")
            append("<td class=\"ctr\">").append(if (gs.grade.letter == "-") "—" else gpaText(gs.grade.point)).append("</td>")
            append("</tr>")
        }
        append("</tbody></table>")
        if (attStats != null) {
            append(attendanceSummaryTableHtml(attStats))
        }

        val status = when {
            tabulation.incomplete -> "<p class=\"note\">${AppI18n.bi("Marks not all in yet — GPA and total wait for remaining papers.", "সব বিষয়ের নম্বর এখনো এন্ট্রি হয়নি।", lang)}</p>"
            tabulation.failed.isEmpty() -> "<p class=\"note pass\">${AppI18n.tr("Result", lang)}: ${AppI18n.tr("PASS", lang)}</p>"
            else -> "<p class=\"note fail\">${AppI18n.tr("Result", lang)}: ${AppI18n.tr("FAIL", lang)} (${esc(tabulation.failed.joinToString(", ") { AppI18n.subjectDisplayName(it, null, lang) })})</p>"
        }
        append(status)
        append(signatureStripHtml(AppI18n.tr("Guardian", lang), AppI18n.tr("Class Teacher", lang), headTeacherLabel(settings)))
    }
    return printDocument("Report Card — ${student.fullName}", landscape = false, bodyHtml = body)
}

// ---------------------------------------------------------------------------
// 6. Student All-Exams Results Report (A4 Portrait)

fun studentResultsPrintHtml(
    settings: SchoolSettings?,
    student: StudentDetail,
    lines: List<ResultLine>,
    byExam: Map<String, Tabulation>,
    classes: List<ClassRow>,
): String {
    val now = formatClassLabel(student.className, student.section)
    val body = buildString {
        append(
            schoolHeaderHtml(
                settings = settings,
                title = "Academic Results Report",
                subtitle = "${AppI18n.studentDisplayName(student.fullName, student.fullNameBn)} · Now in $now · Roll ${student.rollNo}",
            ),
        )
        append("<table><thead><tr>")
        append("<th class=\"lft\">Exam</th><th class=\"lft\">Class Sat</th>")
        append("<th>Marks</th><th>Percent</th><th>GPA</th><th>Grade</th>")
        append("</tr></thead><tbody>")
        for (l in lines) {
            val where = sittingName(l.sat, classes, now) + ((l.sat?.rollNo ?: student.rollNo).let { " (Roll $it)" })
            val marksStr = if (l.obtained != null) "${trimNum(l.obtained)} / ${trimNum(l.outOf)}" else "marks not all in"
            val pctStr = l.percent?.let { "${trimNum(it)}%" } ?: "—"
            val lCls = if (l.letter == "F") "fail" else if (l.incomplete) "muted" else "pass"
            append("<tr>")
            append("<td class=\"lft bold\">").append(esc("${l.examName} ${l.examYear}")).append("</td>")
            append("<td class=\"lft\">").append(esc(where)).append("</td>")
            append("<td class=\"ctr\">").append(esc(marksStr)).append("</td>")
            append("<td class=\"ctr\">").append(esc(pctStr)).append("</td>")
            append("<td class=\"ctr bold\">").append(gpaText(l.gpa)).append("</td>")
            append("<td class=\"ctr ").append(lCls).append("\">").append(esc(l.letter)).append("</td>")
            append("</tr>")
        }
        append("</tbody></table>")

        for (l in lines) {
            val t = byExam[l.examId] ?: continue
            append("<h3 style=\"margin:14px 0 6px;font-size:12px\">")
                .append(esc("${l.examName} ${l.examYear}")).append(" — Subject Breakdown</h3>")
            append("<table><thead><tr><th class=\"lft\">Subject</th><th>Marks</th><th>Grade</th></tr></thead><tbody>")
            for (gs in t.subjects) {
                val markStr = when {
                    gs.mark.absent -> "absent"
                    gs.mark.marks == null -> "—"
                    else -> "${trimNum(gs.mark.marks)} / ${trimNum(gs.mark.fullMarks)}"
                }
                val lCls = if (gs.grade.letter == "F") "fail" else "bold"
                append("<tr>")
                append("<td class=\"lft\">").append(esc(gs.mark.subjectName + if (gs.mark.isOptional) " (optional)" else "")).append("</td>")
                append("<td class=\"ctr\">").append(esc(markStr)).append("</td>")
                append("<td class=\"ctr ").append(lCls).append("\">").append(esc(gs.grade.letter)).append("</td>")
                append("</tr>")
            }
            append("</tbody></table>")
        }
        append(signatureStripHtml("Class teacher", headTeacherLabel(settings)))
    }
    return printDocument("Results — ${student.fullName}", landscape = false, bodyHtml = body)
}

// ---------------------------------------------------------------------------
// 7. Fee Receipt, Student Fee Statement, Certificate, Admit Cards, Seat Plan, Payslip

fun receiptPrintHtml(settings: SchoolSettings?, payment: Payment): String {
    val unpaid = payment.isUnpaid()
    val body = buildString {
        append(
            schoolHeaderHtml(
                settings = settings,
                title = "Fee Receipt",
                subtitle = "${payment.receiptNo} · ${payment.status}",
                meta = listOf(
                    "Student" to payment.studentName,
                    "Class" to payment.classLabel,
                    "Roll" to payment.rollNo.toString(),
                    "Date" to payment.paymentDate,
                    "Method" to payment.method,
                ),
            ),
        )
        append("<table><thead><tr>")
        append("<th class=\"lft\">Fee Head</th><th class=\"lft\">Period</th>")
        append("<th>Gross</th><th>Discount</th><th>")
        append(if (unpaid) "Payable" else "Paid")
        append("</th></tr></thead><tbody>")
        for (l in payment.lines) {
            val disc = if (unpaid) l.pendingDiscount else l.discountAmount
            val amt = if (unpaid) (l.billedAmount ?: l.amountPaid) else l.amountPaid
            append("<tr>")
            append("<td class=\"lft bold\">").append(esc(l.headName)).append("</td>")
            append("<td class=\"lft\">").append(esc(l.periodLabel)).append("</td>")
            append("<td class=\"num\">").append(esc(money(l.grossAmount))).append("</td>")
            append("<td class=\"num\">").append(esc(money(disc))).append("</td>")
            append("<td class=\"num bold\">").append(esc(money(amt))).append("</td>")
            append("</tr>")
        }
        append("<tr><td colspan=\"4\" class=\"num bold\">")
        append(if (unpaid) "Total Payable (Unpaid)" else "Total")
        append("</td><td class=\"num bold\">").append(esc(money(payment.billedTotal()))).append("</td></tr>")
        append("</tbody></table>")
        if (!payment.remarks.isNullOrBlank()) {
            append("<p class=\"note\">Remarks: ").append(esc(payment.remarks)).append("</p>")
        }
        append(signatureStripHtml("Depositor", "Received by (${payment.createdBy})"))
    }
    return printDocument("Receipt ${payment.receiptNo}", landscape = false, bodyHtml = body)
}

private data class ChallanCopyDef(
    val banner: String,
    val sub: String,
    val note: String,
)

private val CHALLAN_COPIES = listOf(
    ChallanCopyDef(
        banner = "[ 1. Student Copy ]",
        sub = "To be kept by student / guardian",
        note = "• Student / Guardian: Please preserve this stamped copy carefully as official proof of fee payment.",
    ),
    ChallanCopyDef(
        banner = "[ 2. School Copy ]",
        sub = "To be kept in school accounts register",
        note = "• School office: File this copy in the fee accounts ledger against the sequential receipt register.",
    ),
    ChallanCopyDef(
        banner = "[ 3. Bank / Office Copy ]",
        sub = "To be kept at bank or office upon deposit",
        note = "• Bank / Office cashier: Receive deposit, seal all 3 copies, retain this copy and return student & school copies.",
    ),
)

private fun formatChallanDate(iso: String): String {
    val m = Regex("^(\\d{4})-(\\d{2})-(\\d{2})$").matchEntire(iso.trim()) ?: return iso
    return "${m.groupValues[3]}/${m.groupValues[2]}/${m.groupValues[1]}"
}

/**
 * Renders the 3-Part A4 Landscape Student / School / Bank Fee Deposit Challan
 * HTML matching web/src/pages/Receipt.tsx (transparent/clean print styling).
 */
fun challan3PartPrintHtml(
    settings: SchoolSettings?,
    payment: Payment,
    student: StudentDetail? = null,
): String {
    val unpaid = payment.isUnpaid()
    val billedTotal = payment.billedTotal()
    val totalGross = kotlin.math.round(payment.lines.sumOf { it.grossAmount } * 100.0) / 100.0
    val discount = kotlin.math.round(
        payment.lines.sumOf { if (unpaid) it.pendingDiscount else it.discountAmount } * 100.0,
    ) / 100.0
    val items = summarizeChallanLines(payment.lines)
    val sessions = payment.lines.map { it.sessionYear }.filter { it.isNotBlank() }.distinct()
    val sessionText = if (sessions.isNotEmpty()) {
        sessions.joinToString(", ")
    } else {
        settings?.sessionLabel ?: payment.paymentDate.take(4)
    }
    val addrText = AppI18n.schoolAddressFor(settings?.address, settings?.addressBn)
    val subParts = listOfNotNull(
        addrText.takeIf { it.isNotBlank() },
        settings?.eiin?.takeIf { it.isNotBlank() }?.let { "EIIN: $it" },
    )
    val words = takaInWords(if (unpaid) billedTotal else payment.totalAmount)
    val regNo = student?.regNo?.takeIf { it.isNotBlank() }
    val groupName = student?.groupName?.takeIf { it.isNotBlank() }

    val css = """
        .ch-row { display: flex; flex-direction: row; width: 100%; align-items: stretch; }
        .ch-col { width: 32%; flex: 0 0 32%; padding: 0 2px; box-sizing: border-box; }
        .ch-box {
          background: transparent; border: 1px solid #1e293b; border-radius: 6px;
          padding: 6px 8px; font-size: 7.4pt; line-height: 1.24;
          display: flex; flex-direction: column; justify-content: space-between; height: 100%; box-sizing: border-box;
        }
        .ch-hdr { text-align: center; padding-bottom: 4px; border-bottom: 1.4px solid #000; }
        .ch-sch { font-size: 8.8pt; font-weight: 800; color: #000; text-transform: uppercase; }
        .ch-sub { font-size: 6pt; color: #333; margin-top: 1px; }
        .ch-tbar { display: flex; justify-content: space-between; font-size: 6.4pt; font-weight: 700; margin-top: 3px; }
        .ch-bann {
          text-align: center; padding: 2px 4px; margin: 4px 0; border-radius: 4px;
          border: 1px solid #000; font-size: 7pt; font-weight: 800; text-transform: uppercase; color: #000;
        }
        .ch-bsub { display: block; font-size: 5.7pt; font-weight: 400; text-transform: none; color: #333; }
        .ch-meta {
          border: .8px solid #64748b; border-radius: 5px; padding: 4px 6px; margin-bottom: 5px; font-size: 6.8pt;
        }
        .ch-mrow { display: flex; justify-content: space-between; gap: 4px; padding: 1px 0; }
        .ch-mdiv { height: 1px; background: #cbd5e1; margin: 2px 0; }
        .ch-pill { border: 1px solid #000; border-radius: 3px; padding: 0 4px; font-size: 6.2pt; font-weight: 700; }
        table.ch-tbl { width: 100%; border-collapse: collapse; margin: 3px 0; }
        table.ch-tbl th {
          font-size: 6.7pt; padding: 2px 4px; text-align: left; color: #000; background: transparent;
          border-top: 1px solid #000; border-bottom: 1.2px solid #000;
        }
        table.ch-tbl td {
          font-size: 6.8pt; padding: 2.5px 4px; border-bottom: .5px solid #cbd5e1; background: transparent;
        }
        .ch-per { font-size: 5.8pt; color: #475569; }
        .ch-sum { border: .8px solid #64748b; border-radius: 5px; padding: 4px 6px; margin-top: 4px; font-size: 6.8pt; }
        .ch-hi { font-size: 7.8pt; font-weight: 800; border-top: 1px solid #000; padding-top: 2px; margin-top: 2px; }
        .ch-wds { font-size: 5.9pt; font-style: italic; margin-top: 2px; }
        .ch-sigs { display: flex; gap: 6px; margin-top: 14px; }
        .ch-sig { flex: 1; text-align: center; border-top: .8px dashed #000; padding-top: 2px; font-size: 6pt; }
        .ch-note { font-size: 5.5pt; color: #444; margin-top: 3px; }
        .ch-cut { width: 2%; flex: 0 0 2%; display: flex; flex-direction: column; align-items: center; }
        .ch-cline { flex: 1; border-left: 1px dashed #64748b; margin: 2px 0; }
        .ch-scis { font-size: 7pt; color: #475569; }
    """.trimIndent()

    val body = buildString {
        append("<div class=\"ch-row\">")
        CHALLAN_COPIES.forEachIndexed { idx, copy ->
            append("<div class=\"ch-col\"><div class=\"ch-box\"><div>")
            append("<div class=\"ch-hdr\">")
            append("<div class=\"ch-sch\">").append(
                esc(AppI18n.schoolNameFor(settings?.instituteName, settings?.instituteNameBn).ifBlank { "School" }),
            ).append("</div>")
            if (subParts.isNotEmpty()) {
                append("<div class=\"ch-sub\">").append(esc(subParts.joinToString(" · "))).append("</div>")
            }
            append("<div class=\"ch-tbar\"><span>FEE DEPOSIT CHALLAN</span><span>Session: ")
                .append(esc(sessionText)).append("</span></div>")
            append("</div>")

            append("<div class=\"ch-bann\">").append(esc(copy.banner))
            append("<span class=\"ch-bsub\">").append(esc(copy.sub)).append("</span></div>")

            append("<div class=\"ch-meta\">")
            append("<div class=\"ch-mrow\"><span><strong>Receipt:</strong> ").append(esc(payment.receiptNo))
                .append("</span><span><strong>Date:</strong> ").append(esc(formatChallanDate(payment.paymentDate)))
                .append("</span></div>")
            append("<div class=\"ch-mrow\"><span><strong>Method:</strong> ").append(esc(payment.method))
                .append("</span><span><strong>Status:</strong> <span class=\"ch-pill\">")
                .append(if (unpaid) "Unpaid" else "Paid").append("</span></span></div>")
            append("<div class=\"ch-mdiv\"></div>")
            append("<div class=\"ch-mrow\"><span><strong>Student:</strong> <strong>")
                .append(esc(payment.studentName)).append("</strong></span>")
            if (regNo != null) {
                append("<span class=\"ch-pill\">").append(esc(regNo)).append("</span>")
            }
            append("</div>")
            append("<div class=\"ch-mrow\"><span><strong>Class:</strong> ").append(esc(payment.classLabel))
                .append(" (Roll: <strong>").append(payment.rollNo).append("</strong>)</span>")
            if (groupName != null) append("<span>").append(esc(groupName)).append("</span>")
            append("</div></div>")

            append("<table class=\"ch-tbl\"><thead><tr><th>Fee Particulars</th>")
            append("<th class=\"num\" style=\"width:32%\">Amount (৳)</th></tr></thead><tbody>")
            for (item in items) {
                val showAmt = if (unpaid) item.billedAmount else item.amountPaid
                append("<tr><td><strong>").append(esc(item.headName)).append("</strong>")
                if (item.periodSummary.isNotBlank()) {
                    append("<div class=\"ch-per\">").append(esc(item.periodSummary)).append("</div>")
                }
                append("</td><td class=\"num bold\">৳").append(esc(money(showAmt))).append("</td></tr>")
            }
            append("</tbody></table>")

            append("<div class=\"ch-sum\">")
            append("<div class=\"ch-mrow\"><span>Total Gross:</span><strong>৳").append(esc(money(totalGross)))
                .append("</strong></div>")
            if (discount > 0.0) {
                append("<div class=\"ch-mrow\"><span>Discount Allowed:</span><strong>-৳")
                    .append(esc(money(discount))).append("</strong></div>")
            }
            if (unpaid) {
                append("<div class=\"ch-mrow\"><span>Paid to Date:</span><strong>৳0</strong></div>")
                append("<div class=\"ch-mrow ch-hi\"><span>Net Payable / Due:</span><span>৳")
                    .append(esc(money(billedTotal))).append("</span></div>")
                append("<div class=\"ch-wds\"><strong>In Words (Payable):</strong> ").append(esc(words))
                    .append("</div>")
            } else {
                append("<div class=\"ch-mrow ch-hi\"><span>Total Paid:</span><span>৳")
                    .append(esc(money(payment.totalAmount))).append("</span></div>")
                append("<div class=\"ch-wds\"><strong>In Words:</strong> ").append(esc(words)).append("</div>")
            }
            append("</div></div>")

            append("<div><div class=\"ch-sigs\">")
            append("<div class=\"ch-sig\">Depositor / Student</div>")
            append("<div class=\"ch-sig\">Bank / Cashier &amp; Seal</div>")
            append("<div class=\"ch-sig\">School Accounts</div>")
            append("</div><div class=\"ch-note\">").append(esc(copy.note)).append("</div></div>")
            append("</div></div>")

            if (idx < CHALLAN_COPIES.lastIndex) {
                append("<div class=\"ch-cut\"><span class=\"ch-scis\">✂</span>")
                append("<div class=\"ch-cline\"></div>")
                append("<span class=\"ch-scis\">✂</span></div>")
            }
        }
        append("</div>")
    }

    return printDocument(
        title = "Challan ${payment.receiptNo}",
        landscape = true,
        extraCss = css,
        bodyHtml = body,
    )
}

fun studentFeesPrintHtml(
    settings: SchoolSettings?,
    student: StudentDetail,
    sessionYear: String,
    statement: FeeStatement,
    receipts: List<Payment>,
): String {
    val body = buildString {
        append(
            schoolHeaderHtml(
                settings = settings,
                title = "Student Fees Statement — $sessionYear",
                subtitle = "${AppI18n.studentDisplayName(student.fullName, student.fullNameBn)} · ${formatClassLabel(student.className, student.section)} · Roll ${student.rollNo}",
                meta = listOf(
                    "Charged" to money(statement.charged),
                    "Paid" to money(statement.paid),
                    "Discount" to money(statement.discount),
                    "Outstanding" to money(statement.outstanding),
                ),
            ),
        )
        append("<table><thead><tr>")
        append("<th class=\"lft\">Fee Head</th><th>Rate</th><th>Periods</th>")
        append("<th>Charged</th><th>Paid</th><th>Discount</th><th>Due</th>")
        append("</tr></thead><tbody>")
        for (l in statement.lines) {
            append("<tr>")
            append("<td class=\"lft bold\">").append(esc(l.headName)).append("</td>")
            append("<td class=\"num\">").append(l.rate?.let { esc(money(it)) } ?: "—").append("</td>")
            append("<td class=\"ctr\">").append(l.periods).append("</td>")
            append("<td class=\"num\">").append(esc(money(l.charged))).append("</td>")
            append("<td class=\"num\">").append(esc(money(l.paid))).append("</td>")
            append("<td class=\"num\">").append(esc(money(l.discount))).append("</td>")
            append("<td class=\"num bold\">").append(esc(money(l.balance))).append("</td>")
            append("</tr>")
        }
        append("</tbody></table>")
        if (receipts.isNotEmpty()) {
            append("<h3 style=\"margin:12px 0 6px;font-size:12px\">Receipts</h3>")
            append("<table><thead><tr><th class=\"lft\">Receipt No</th><th>Date</th><th>Method</th><th>Amount</th></tr></thead><tbody>")
            for (r in receipts) {
                append("<tr>")
                append("<td class=\"lft bold\">").append(esc(r.receiptNo))
                if (r.isUnpaid()) append(" (UNPAID)")
                append("</td>")
                append("<td class=\"ctr\">").append(esc(r.paymentDate)).append("</td>")
                append("<td class=\"ctr\">").append(esc(r.method)).append("</td>")
                append("<td class=\"num bold\">").append(esc(money(r.billedTotal()))).append("</td>")
                append("</tr>")
            }
            append("</tbody></table>")
        }
        append(signatureStripHtml("Accounts office", headTeacherLabel(settings)))
    }
    return printDocument("Fees — ${student.fullName}", landscape = false, bodyHtml = body)
}

fun certificatePrintHtml(
    settings: SchoolSettings?,
    doc: IssuedDocument,
    lang: AppLang = AppI18n.current(),
    classes: List<SchoolClass> = emptyList(),
): String {
    val displayTitle = doc.type.labelFor(lang)
    val displayName = AppI18n.studentDisplayName(doc.studentName, doc.studentNameBn, lang)
    val displayFather = doc.fatherName?.takeIf { it.isNotBlank() }
        ?.let { AppI18n.studentDisplayName(it, null, lang) }
    val displayMother = doc.motherName?.takeIf { it.isNotBlank() }
        ?.let { AppI18n.studentDisplayName(it, null, lang) }
    val displayClass = classLabelFor(
        doc.classLabel,
        lang,
        classes,
        omitDeletedSection = doc.type == DocumentType.TESTIMONIAL,
    )
    val displayRoll = AppI18n.fmtNum(doc.rollNo, lang)
    val displayConduct = conductLabelFor(doc.conduct, lang)
    val body = buildString {
        append("<div style=\"border:2px solid #111827;padding:24px;min-height:220mm\">")
        val hdrName = AppI18n.schoolNameFor(settings?.instituteName, settings?.instituteNameBn, lang)
            .takeIf { it.isNotBlank() } ?: "SchoolTrack"
        val hdrAddr = AppI18n.schoolAddressFor(settings?.address, settings?.addressBn, lang)
        val hdrParts = listOfNotNull(
            hdrAddr.takeIf { it.isNotBlank() },
            settings?.eiin?.takeIf { it.isNotBlank() }?.let {
                AppI18n.bi("EIIN: $it", "ইআইআইএন: ${AppI18n.fmtNum(it, lang)}", lang)
            },
        )
        append("<div class=\"hdr\">")
        append("<h1>").append(esc(hdrName)).append("</h1>")
        if (hdrParts.isNotEmpty()) {
            append("<div class=\"addr\">").append(esc(hdrParts.joinToString(" · "))).append("</div>")
        }
        append("<div class=\"title\">").append(esc(displayTitle)).append("</div>")
        append("<div class=\"sub\">").append(
            esc(
                AppI18n.bi(
                    "Serial No: ${doc.serialNo} · Issued: ${doc.issueDate}",
                    "ক্রমিক নং: ${doc.serialNo} · তারিখ: ${AppI18n.fmtNum(doc.issueDate, lang)}",
                    lang,
                ),
            ),
        ).append("</div>")
        append("</div>")
        append("<p style=\"font-size:13px;line-height:1.9;margin-top:20px\">")
        if (lang == AppLang.BN) {
            when (doc.type) {
                DocumentType.TRANSFER -> {
                    append("এই মর্মে প্রত্যয়ন করা যাচ্ছে যে, <b>").append(esc(displayName)).append("</b>")
                    displayFather?.let { append(", পিতা: <b>").append(esc(it)).append("</b>") }
                    displayMother?.let { append(", মাতা: <b>").append(esc(it)).append("</b>") }
                    append(", অত্র প্রতিষ্ঠানের <b>").append(esc(displayClass)).append("</b>-এর একজন শিক্ষার্থী ছিল, যার রোল নং <b>")
                        .append(esc(displayRoll)).append("</b>")
                    doc.regNo?.takeIf { it.isNotBlank() }?.let {
                        append(", রেজিস্ট্রেশন নং <b>").append(esc(AppI18n.fmtNum(it, lang))).append("</b>")
                    }
                    append("। সে গত <b>").append(esc(AppI18n.fmtNum(doc.dateOfLeaving ?: "—", lang))).append("</b> তারিখে")
                    doc.reason?.takeIf { it.isNotBlank() }?.let {
                        append(" (<b>").append(esc(it)).append("</b> কারণে)")
                    }
                    append(" অত্র প্রতিষ্ঠান ত্যাগ করেছে। প্রতিষ্ঠানের সকল পাওনা পরিশোধ করা হয়েছে। আমি তার জীবনের সার্বিক মঙ্গল ও সাফল্য কামনা করছি।")
                }
                DocumentType.TESTIMONIAL -> {
                    append("এই মর্মে প্রত্যয়ন করা যাচ্ছে যে, <b>").append(esc(displayName)).append("</b>")
                    displayFather?.let { append(", পিতা: <b>").append(esc(it)).append("</b>") }
                    displayMother?.let { append(", মাতা: <b>").append(esc(it)).append("</b>") }
                    append(", অত্র প্রতিষ্ঠানের <b>").append(esc(displayClass)).append("</b>-এর একজন শিক্ষার্থী ছিল, যার রোল নং <b>")
                        .append(esc(displayRoll)).append("</b>")
                    doc.dob?.takeIf { it.isNotBlank() }?.let {
                        append(", জন্ম তারিখ: <b>").append(esc(AppI18n.fmtNum(it, lang))).append("</b>")
                    }
                    append("। বিদ্যালয়ের নথিপত্র অনুযায়ী তার আচার-আচরণ <b>").append(esc(displayConduct))
                        .append("</b> ছিল। আমি তার জীবনের সার্বিক মঙ্গল ও উত্তরোত্তর সাফল্য কামনা করছি।")
                }
                DocumentType.CHARACTER -> {
                    append("এই মর্মে প্রত্যয়ন করা যাচ্ছে যে, <b>").append(esc(displayName)).append("</b>")
                    displayFather?.let { append(", পিতা: <b>").append(esc(it)).append("</b>") }
                    append(", অত্র প্রতিষ্ঠানের <b>").append(esc(displayClass))
                        .append("</b>-এর একজন শিক্ষার্থী। তার নৈতিক চরিত্র <b>").append(esc(displayConduct))
                        .append("</b>। আমার জানামতে সে প্রতিষ্ঠানের শৃঙ্খলা পরিপন্থী কোনো কর্মকাণ্ডে জড়িত ছিল না।")
                }
            }
        } else {
            val parents = listOfNotNull(
                doc.fatherName?.takeIf { it.isNotBlank() }?.let { "son/daughter of $it" },
                doc.motherName?.takeIf { it.isNotBlank() }?.let { "and $it" },
            ).joinToString(" ")
            append("This is to certify that <b>").append(esc(doc.studentName)).append("</b>")
            if (parents.isNotBlank()) append(", ").append(esc(parents))
            append(", was a student of this institution in <b>").append(esc(displayClass)).append("</b>, Roll No. <b>")
                .append(doc.rollNo).append("</b>")
            doc.regNo?.takeIf { it.isNotBlank() }?.let { append(", Registration No. <b>").append(esc(it)).append("</b>") }
            doc.dob?.takeIf { it.isNotBlank() }?.let { append(", born on <b>").append(esc(it)).append("</b>") }
            append(".")
            doc.dateOfLeaving?.takeIf { it.isNotBlank() }?.let {
                append(" Date of leaving: <b>").append(esc(it)).append("</b>.")
            }
            doc.reason?.takeIf { it.isNotBlank() }?.let {
                append(" Reason for leaving: ").append(esc(it)).append(".")
            }
            doc.conduct?.takeIf { it.isNotBlank() }?.let {
                append(" Conduct and character during stay: <b>").append(esc(it.lowercase())).append("</b>.")
            }
        }
        append("</p>")
        doc.remarks?.takeIf { it.isNotBlank() }?.let {
            append("<p class=\"note\">").append(AppI18n.bi("Remarks: ", "মন্তব্য: ", lang)).append(esc(it)).append("</p>")
        }
        append(
            signatureStripHtml(
                AppI18n.bi("Prepared by (${doc.issuedBy})", "প্রস্তুতকারী (${doc.issuedBy})", lang),
                headTeacherLabel(settings, lang),
            ),
        )
        append("</div>")
    }
    return printDocument("$displayTitle — ${doc.serialNo}", landscape = false, bodyHtml = body)
}

fun admitCardsPrintHtml(
    settings: SchoolSettings?,
    exam: Exam,
    students: List<StudentDetail>,
    routine: List<RoutineEntry>,
    plans: List<RoomPlan>,
): String {
    val body = buildString {
        append("<div class=\"card-grid\">")
        for (st in students.sortedBy { it.rollNo }) {
            val seat = seatOf(plans, st.studentId)
            val myRoutine = routineFor(routine, st.classId)
            append("<div class=\"box\">")
            append(
                schoolHeaderHtml(
                    settings = settings,
                    title = "Admit Card — ${exam.examName} ${exam.examYear}",
                    subtitle = "${AppI18n.studentDisplayName(st.fullName, st.fullNameBn)} · Roll ${st.rollNo}",
                ),
            )
            append("<div style=\"font-size:10px;margin-bottom:6px\">")
            append("Class: <b>").append(esc(formatClassLabel(st.className, st.section))).append("</b>")
            seat?.let {
                append(" · Room: <b>").append(esc(it.first)).append("</b> · Seat: <b>").append(it.second).append("</b>")
            }
            append("</div>")
            if (myRoutine.isNotEmpty()) {
                append("<table><thead><tr><th>Date</th><th>Time</th><th class=\"lft\">Subject</th></tr></thead><tbody>")
                for (r in myRoutine) {
                    append("<tr><td class=\"ctr\">").append(esc(r.date)).append("</td>")
                    append("<td class=\"ctr\">").append(esc("${r.startTime}-${r.endTime}")).append("</td>")
                    append("<td class=\"lft\">").append(esc(r.subjectName)).append("</td></tr>")
                }
                append("</tbody></table>")
            }
            append(signatureStripHtml("Invigilator", headTeacherLabel(settings)))
            append("</div>")
        }
        append("</div>")
    }
    return printDocument("Admit Cards — ${exam.examName}", landscape = false, bodyHtml = body)
}

fun seatPlanPrintHtml(
    settings: SchoolSettings?,
    exam: Exam,
    plan: SeatPlan,
): String {
    val body = buildString {
        append(
            schoolHeaderHtml(
                settings = settings,
                title = "Exam Seat Plan — ${exam.examName} ${exam.examYear}",
                subtitle = "${plan.plans.size} rooms · ${plan.plans.sumOf { it.seats.size }} seated",
            ),
        )
        for (rp in plan.plans) {
            append("<h3 style=\"margin:12px 0 6px;font-size:12px\">")
                .append(esc("${rp.room.roomName} (${rp.seats.size}/${rp.room.capacity})"))
                .append("</h3>")
            append("<table><thead><tr><th>Seat</th><th>Roll</th><th class=\"lft\">Student</th><th class=\"lft\">Class</th></tr></thead><tbody>")
            for (seat in rp.seats) {
                append("<tr><td class=\"ctr bold\">").append(seat.seatNo).append("</td>")
                append("<td class=\"ctr bold\">").append(seat.student.rollNo).append("</td>")
                append("<td class=\"lft bold\">").append(
                    esc(AppI18n.studentDisplayName(seat.student.fullName, seat.student.fullNameBn)),
                ).append("</td>")
                append("<td class=\"lft\">").append(esc("${seat.student.className} - ${seat.student.section}")).append("</td></tr>")
            }
            append("</tbody></table>")
        }
        if (plan.unseated.isNotEmpty()) {
            append("<p class=\"note fail\">Unseated: ").append(plan.unseated.size).append(" students</p>")
        }
    }
    return printDocument("Seat Plan — ${exam.examName}", landscape = false, bodyHtml = body)
}

fun payslipPrintHtml(settings: SchoolSettings?, p: SalaryPayment): String {
    val body = buildString {
        append(
            schoolHeaderHtml(
                settings = settings,
                title = "Salary Payslip — ${monthLabel(p.month)}",
                subtitle = p.staffName + (p.designation?.let { " · $it" } ?: ""),
                meta = listOf(
                    "Paid on" to p.paidOn,
                    "Method" to p.method,
                    "Paid by" to p.paidBy,
                ),
            ),
        )
        append("<table><thead><tr><th class=\"lft\">Component</th><th>Amount</th></tr></thead><tbody>")
        append("<tr><td class=\"lft\">Basic</td><td class=\"num\">").append(esc(money(p.basic))).append("</td></tr>")
        append("<tr><td class=\"lft\">House rent</td><td class=\"num\">").append(esc(money(p.houseRent))).append("</td></tr>")
        append("<tr><td class=\"lft\">Medical</td><td class=\"num\">").append(esc(money(p.medical))).append("</td></tr>")
        append("<tr><td class=\"lft\">Transport</td><td class=\"num\">").append(esc(money(p.transport))).append("</td></tr>")
        append("<tr><td class=\"lft\">Other allowance</td><td class=\"num\">").append(esc(money(p.otherAllowance))).append("</td></tr>")
        append("<tr><td class=\"lft bold\">Gross</td><td class=\"num bold\">").append(esc(money(p.gross))).append("</td></tr>")
        append("<tr><td class=\"lft\">Provident fund</td><td class=\"num\">-").append(esc(money(p.providentFund))).append("</td></tr>")
        append("<tr><td class=\"lft\">Tax</td><td class=\"num\">-").append(esc(money(p.tax))).append("</td></tr>")
        append("<tr><td class=\"lft\">Other deduction</td><td class=\"num\">-").append(esc(money(p.otherDeduction))).append("</td></tr>")
        append("<tr><td class=\"lft bold\">Net Paid</td><td class=\"num bold\">").append(esc(money(p.net))).append("</td></tr>")
        append("</tbody></table>")
        append(signatureStripHtml("Employee", headTeacherLabel(settings)))
    }
    return printDocument("Payslip — ${p.staffName} (${p.month})", landscape = false, bodyHtml = body)
}

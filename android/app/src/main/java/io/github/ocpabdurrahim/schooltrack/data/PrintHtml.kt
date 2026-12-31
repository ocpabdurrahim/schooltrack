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
    val name = settings?.instituteName?.takeIf { it.isNotBlank() } ?: "SchoolTrack"
    val addrParts = listOfNotNull(
        settings?.address?.takeIf { it.isNotBlank() },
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

private fun headTeacherLabel(settings: SchoolSettings?): String =
    settings?.headTeacher?.takeIf { it.isNotBlank() }
        ?.let { "Head of the institute ($it)" }
        ?: "Head of the institute"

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
        if (named) {
            append("<div class=\"tab-name\">").append(esc(shortName(g.mark.subjectName))).append("</div>")
        }
        if (cell.parts.isNotEmpty()) {
            append("<div class=\"tab-parts\">")
            cell.parts.forEachIndexed { i, p ->
                val gap = if (p.opensPaper) " tab-gap" else (if (i > 0) " tab-sp" else "")
                val fcls = if (p.failed) " fail" else ""
                append("<span class=\"").append(gap.trim()).append(fcls).append("\">")
                    .append(esc(p.text)).append("</span>")
            }
            append("</div>")
        }
        append("<div class=\"tab-main ").append(cls).append("\">")
        append(esc(cell.main))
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
    val ordered = results.sortedBy { it.student.rollNo }
    val layout = layout(ordered.map { it.tabulation })
    val commonNames = shortNames(layout.common.map { it.second })
    val relAt = layout.religionAt.coerceIn(0, commonNames.size)
    val relHeader = if (layout.religion.isNotEmpty()) {
        layout.religion.joinToString("/") { shortName(it) }
    } else null
    val optHeader = if (layout.optional.isNotEmpty()) "4th Sub" else null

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
                subtitle = "$className · Section $section · ${ordered.size} students",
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
            val h = slot.joinToString("/") { shortName(it) }.ifEmpty { "Grp" }
            append("<th>").append(esc(h)).append("</th>")
        }
        if (optHeader != null) append("<th>").append(esc(optHeader)).append("</th>")
        append("<th>Total</th><th>GPA</th><th>Grade</th><th>Pos</th>")
        append("</tr></thead><tbody>")

        for (r in ordered) {
            val sl = slot(r.tabulation)
            val byId = sl.common.associateBy { it.mark.subjectId }
            val t = r.tabulation
            val tot = totalMarks(t)
            append("<tr>")
            append("<td class=\"ctr bold\">").append(r.student.rollNo).append("</td>")
            append("<td class=\"lft bold\">").append(esc(r.student.fullName))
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
            for (i in layout.groupSlots.indices) {
                val g = sl.group.getOrNull(i)
                append(tabCellHtml(g, layout.groupSlots[i].size > 1))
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
                    subtitle = "$className · Section $section",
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
                    subtitle = "$className · Section $section",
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
                subtitle = "$className · Section $section",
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
            append("<td class=\"lft bold\">").append(esc(r.student.fullName)).append("</td>")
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
    val ordered = meritOrder(results)
    val body = buildString {
        append(
            schoolHeaderHtml(
                settings = settings,
                title = "Merit List — ${exam.examName} ${exam.examYear}",
                subtitle = "$className · Section $section · ${ordered.size} students",
            ),
        )
        append("<table><thead><tr>")
        append("<th>Pos</th><th>Roll</th><th class=\"lft\">Student Name</th>")
        append("<th>GPA</th><th>Failed</th><th>Total</th><th>1st Paper</th><th class=\"lft\">Standing</th>")
        append("</tr></thead><tbody>")
        for (r in ordered) {
            val m = r.merit
            val gpaStr = if (r.tabulation.incomplete) "(${gpaText(m.gpa)})" else gpaText(m.gpa)
            val status = when {
                r.tabulation.incomplete -> "<span class=\"muted\">Incomplete</span>"
                r.tabulation.failed.isEmpty() -> "<span class=\"pass\">Passed</span>"
                else -> "<span class=\"fail\">Failed (${r.tabulation.failed.size})</span>"
            }
            append("<tr>")
            append("<td class=\"ctr bold\">").append(r.position ?: "—").append("</td>")
            append("<td class=\"ctr bold\">").append(r.student.rollNo).append("</td>")
            append("<td class=\"lft bold\">").append(esc(r.student.fullName)).append("</td>")
            append("<td class=\"ctr bold\">").append(esc(gpaStr)).append("</td>")
            append("<td class=\"ctr\">").append(m.failed).append("</td>")
            append("<td class=\"num bold\">").append(m.total?.let { fmtMark(it) } ?: "—").append("</td>")
            append("<td class=\"num\">").append(m.firstPaper?.let { fmtMark(it) } ?: "—").append("</td>")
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
                    title = "Progress Report",
                    subtitle = "${beforeExam.examName} ${beforeExam.examYear} vs ${afterExam.examName} ${afterExam.examYear}",
                    meta = listOfNotNull(
                        "Student" to row.student.fullName,
                        "Class" to "$className · $section",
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
            val overallPct = if (!beforeHidden && !afterHidden && weights != null) {
                pctText(overallPercent(p, weights))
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
            append("</tbody></table>")
            append(attendanceSummaryTableHtml(row.attendance))

            append(signatureStripHtml("Guardian", "Class teacher", headTeacherLabel(settings)))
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
    val body = buildString {
        append(
            schoolHeaderHtml(
                settings = settings,
                title = "Report Card — ${exam.examName} ${exam.examYear}",
                subtitle = if (student.section.isNotBlank()) {
                    "${student.className} · Section ${student.section}"
                } else {
                    student.className
                },
                meta = listOfNotNull(
                    "Name" to student.fullName,
                    "Roll" to student.rollNo.toString(),
                    student.regNo?.takeIf { it.isNotBlank() }?.let { "Reg No" to it },
                    student.groupName?.takeIf { it.isNotBlank() }?.let { "Group" to it },
                    if (classes > 0) "Attendance" to "$attendance / $classes" else null,
                ),
            ),
        )
        append("<div class=\"meta-bar\">")
        append("<div><span class=\"muted\">GPA: </span><b>").append(if (tabulation.incomplete) "—" else gpaText(tabulation.gpa)).append("</b></div>")
        append("<div><span class=\"muted\">Grade: </span><b>").append(if (tabulation.incomplete) "—" else esc(tabulation.letter)).append("</b></div>")
        append("<div><span class=\"muted\">Total Marks: </span><b>")
            .append(if (obtained != null) "${fmtMark(obtained)} / ${fmtMark(fullTotal)}" else "—").append("</b></div>")
        append("<div><span class=\"muted\">Position: </span><b>")
            .append(if (position != null) "$position / $outOf" else "—").append("</b></div>")
        append("</div>")

        append("<table><thead><tr>")
        append("<th class=\"lft\">Subject</th><th>Full Marks</th>")
        if (detailed) append("<th class=\"lft\">Components</th>")
        append("<th>Obtained</th><th>Grade</th><th>Point</th>")
        append("</tr></thead><tbody>")
        for (gs in tabulation.subjects) {
            val cell = cellText(gs)
            val compText = if (detailed) partsTitle(gs.mark) else ""
            val lCls = if (gs.grade.letter == "F" || gs.mark.absent) "fail" else if (gs.grade.letter == "-") "muted" else "pass"
            append("<tr>")
            append("<td class=\"lft bold\">").append(esc(gs.mark.subjectName))
            if (gs.mark.isOptional) append(" <span class=\"muted\">(4th)</span>")
            append("</td>")
            append("<td class=\"ctr\">").append(fmtMark(gs.mark.fullMarks)).append("</td>")
            if (detailed) append("<td class=\"lft muted\">").append(esc(compText.ifBlank { "—" })).append("</td>")
            append("<td class=\"ctr bold\">").append(esc(cell.main)).append("</td>")
            append("<td class=\"ctr ").append(lCls).append("\">").append(esc(gs.grade.letter)).append("</td>")
            append("<td class=\"ctr\">").append(if (gs.grade.letter == "-") "—" else gpaText(gs.grade.point)).append("</td>")
            append("</tr>")
        }
        append("</tbody></table>")
        if (attStats != null) {
            append(attendanceSummaryTableHtml(attStats))
        }

        val status = when {
            tabulation.incomplete -> "<p class=\"note\">Marks not all in yet — GPA and total wait for remaining papers.</p>"
            tabulation.failed.isEmpty() -> "<p class=\"note pass\">Result: Passed</p>"
            else -> "<p class=\"note fail\">Result: Failed (${esc(tabulation.failed.joinToString(", "))})</p>"
        }
        append(status)
        append(signatureStripHtml("Guardian", "Class teacher", headTeacherLabel(settings)))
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
    val now = "${student.className} - ${student.section}"
    val body = buildString {
        append(
            schoolHeaderHtml(
                settings = settings,
                title = "Academic Results Report",
                subtitle = "${student.fullName} · Now in $now · Roll ${student.rollNo}",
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
                subtitle = "${student.fullName} · ${student.className} - ${student.section} · Roll ${student.rollNo}",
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

fun certificatePrintHtml(settings: SchoolSettings?, doc: IssuedDocument): String {
    val body = buildString {
        append("<div style=\"border:2px solid #111827;padding:24px;min-height:220mm\">")
        append(
            schoolHeaderHtml(
                settings = settings,
                title = doc.type.label,
                subtitle = "Serial No: ${doc.serialNo} · Issued: ${doc.issueDate}",
            ),
        )
        val parents = listOfNotNull(
            doc.fatherName?.takeIf { it.isNotBlank() }?.let { "son/daughter of $it" },
            doc.motherName?.takeIf { it.isNotBlank() }?.let { "and $it" },
        ).joinToString(" ")
        append("<p style=\"font-size:13px;line-height:1.8;margin-top:20px\">")
        append("This is to certify that <b>").append(esc(doc.studentName)).append("</b>")
        if (parents.isNotBlank()) append(", ").append(esc(parents))
        append(", is a student of <b>").append(esc(doc.classLabel)).append("</b>, Roll No. <b>")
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
            append(" Their conduct and character during their stay have been <b>").append(esc(it.lowercase()))
                .append("</b>.")
        }
        append("</p>")
        doc.remarks?.takeIf { it.isNotBlank() }?.let {
            append("<p class=\"note\">Remarks: ").append(esc(it)).append("</p>")
        }
        append(signatureStripHtml("Prepared by (${doc.issuedBy})", headTeacherLabel(settings)))
        append("</div>")
    }
    return printDocument("${doc.type.label} — ${doc.serialNo}", landscape = false, bodyHtml = body)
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
                    subtitle = "${st.fullName} · Roll ${st.rollNo}",
                ),
            )
            append("<div style=\"font-size:10px;margin-bottom:6px\">")
            append("Class: <b>").append(esc("${st.className} - ${st.section}")).append("</b>")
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
                append("<td class=\"lft bold\">").append(esc(seat.student.fullName)).append("</td>")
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

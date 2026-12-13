package io.github.ocpabdurrahim.schooltrack.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The twin of web/src/data/backupsheet.test.ts, case for case. A rule that
 * holds on one side and not the other is a backup that disagrees with itself
 * depending on which machine took it.
 */
class BackupSheetTest {

    private fun stamp(iso: String) =
        linkedMapOf<String, Any?>("__type" to "timestamp", "iso" to iso, "nanos" to 0)

    private fun doc(id: String, vararg fields: Pair<String, Any?>) =
        BackupDoc(id, linkedMapOf(*fields))

    // --- cellOf ------------------------------------------------------------

    @Test
    fun `leaves a number a number, so a column of fees can be summed`() {
        assertEquals(1200, cellOf(1200))
        assertEquals(0, cellOf(0))
    }

    @Test
    fun `writes nothing for a missing value, never the word null`() {
        assertEquals("", cellOf(null))
    }

    @Test
    fun `keeps a zero apart from a blank`() {
        // The whole reason cellOf exists rather than toString(): a fee of 0
        // and a fee nobody has set are different facts about a child.
        assertEquals(0, cellOf(0))
        assertEquals("", cellOf(null))
    }

    @Test
    fun `says TRUE and FALSE rather than true and false`() {
        assertEquals("TRUE", cellOf(true))
        assertEquals("FALSE", cellOf(false))
    }

    @Test
    fun `turns a timestamp into its ISO moment`() {
        assertEquals("2026-12-13T06:24:11Z", cellOf(stamp("2026-12-13T06:24:11Z")))
    }

    @Test
    fun `keeps a map that merely looks like a timestamp as a map`() {
        assertEquals(
            """{"__type":"geopoint","iso":"no"}""",
            cellOf(linkedMapOf<String, Any?>("__type" to "geopoint", "iso" to "no")),
        )
        assertEquals(
            """{"__type":"timestamp","nanos":5}""",
            cellOf(linkedMapOf<String, Any?>("__type" to "timestamp", "nanos" to 5)),
        )
    }

    @Test
    fun `writes a list as JSON rather than joining it`() {
        // Joining reads better until a value contains the separator, and then
        // it reads WRONG with nothing to show that it did.
        assertEquals("""["9-A-MATH","10-B-ENG"]""", cellOf(listOf("9-A-MATH", "10-B-ENG")))
        assertEquals("""["a, b","c"]""", cellOf(listOf("a, b", "c")))
    }

    @Test
    fun `writes a nested map as JSON`() {
        assertEquals(
            """{"paid":500,"head":"Tuition"}""",
            cellOf(linkedMapOf<String, Any?>("paid" to 500, "head" to "Tuition")),
        )
    }

    @Test
    fun `writes a whole double the way the other side does`() {
        // Firestore hands back 500.0 where the web gets 500; a backup should
        // not look different because of which app took it.
        assertEquals("""{"paid":500}""", cellOf(linkedMapOf<String, Any?>("paid" to 500.0)))
        assertEquals("""{"paid":500.5}""", cellOf(linkedMapOf<String, Any?>("paid" to 500.5)))
    }

    @Test
    fun `escapes a quote inside a nested value rather than breaking the JSON`() {
        assertEquals("""["a\"b"]""", cellOf(listOf("a\"b")))
    }

    // --- columnsFor --------------------------------------------------------

    @Test
    fun `puts id first and sorts the rest, so two backups can be compared`() {
        val docs = listOf(
            doc("a", "roll" to 1, "name" to "Ayesha"),
            doc("b", "name" to "Bilal", "section" to "A"),
        )
        assertEquals(listOf("id", "name", "roll", "section"), columnsFor(docs))
    }

    @Test
    fun `does not depend on the order the documents came back in`() {
        val one = listOf(doc("a", "z" to 1), doc("b", "a" to 2))
        val other = listOf(doc("b", "a" to 2), doc("a", "z" to 1))
        assertEquals(columnsFor(one), columnsFor(other))
    }

    @Test
    fun `gives an empty collection a header of just id, not nothing`() {
        assertEquals(listOf("id"), columnsFor(emptyList()))
    }

    @Test
    fun `survives a document whose data is not a map`() {
        assertEquals(
            listOf("id"),
            columnsFor(listOf(BackupDoc("a", null), BackupDoc("b", listOf("x")))),
        )
    }

    // --- rowsFor -----------------------------------------------------------

    @Test
    fun `writes the header, then a row per document, in the order read`() {
        val rows = rowsFor(
            listOf(doc("s1", "name" to "Ayesha", "roll" to 1), doc("s2", "name" to "Bilal", "roll" to 2)),
        )
        assertEquals(listOf("id", "name", "roll"), rows[0])
        assertEquals(listOf("s1", "Ayesha", 1), rows[1])
        assertEquals(listOf("s2", "Bilal", 2), rows[2])
    }

    @Test
    fun `leaves a field this document does not have blank`() {
        val rows = rowsFor(listOf(doc("s1", "name" to "A", "section" to "A"), doc("s2", "name" to "B")))
        assertEquals(listOf("s2", "B", ""), rows[2])
    }

    @Test
    fun `gives an empty collection its header and nothing else`() {
        assertEquals(listOf(listOf("id")), rowsFor(emptyList()))
    }

    // --- sheetTitles -------------------------------------------------------

    @Test
    fun `leaves the ordinary collection names alone`() {
        assertEquals(
            listOf("students", "attendanceMarks"),
            sheetTitles(listOf("students", "attendanceMarks")),
        )
    }

    @Test
    fun `replaces what Excel will not have in a tab name`() {
        assertEquals(
            listOf("a-b", "c-d", "e-f", "g-h", "i-j-"),
            sheetTitles(listOf("a/b", "c:d", "e*f", "g?h", "i[j]")),
        )
    }

    @Test
    fun `cuts a long name to the thirty-one Excel allows`() {
        assertEquals(31, sheetTitles(listOf("a".repeat(50))).first().length)
    }

    @Test
    fun `never repeats a name, because Excel calls that a corrupt file`() {
        assertEquals(
            listOf("same", "same~2", "same~3"),
            sheetTitles(listOf("same", "same", "same")),
        )
    }

    @Test
    fun `treats a clash as Excel does, ignoring case`() {
        assertEquals(listOf("Same", "same~2"), sheetTitles(listOf("Same", "same")))
    }

    @Test
    fun `keeps a de-duplicated long name within the limit too`() {
        val titles = sheetTitles(listOf("b".repeat(40), "b".repeat(40)))
        assertEquals(31, titles[0].length)
        assertEquals(31, titles[1].length)
        assertNotEquals(titles[0], titles[1])
    }

    @Test
    fun `gives a blank name something to be called`() {
        assertEquals(listOf("sheet"), sheetTitles(listOf("")))
    }

    // --- the workbook ------------------------------------------------------

    private val backup = Backup(
        school = "matkhola",
        projectId = "schooltrack-1941",
        takenAt = "2026-12-13T06:24:11Z",
        collections = mapOf(
            "students" to listOf(doc("s1", "name" to "Ayesha")),
            "classes" to emptyList(),
        ),
    )

    @Test
    fun `says which school, which project and when, before anything else`() {
        val rows = summaryRows(backup, listOf("students", "classes"))
        assertEquals(listOf("SchoolTrack backup"), rows[0])
        assertEquals(listOf("School", "matkhola"), rows[1])
        assertEquals(listOf("Firebase project", "schooltrack-1941"), rows[2])
        assertEquals(listOf("Taken", "2026-12-13T06:24:11Z"), rows[3])
    }

    @Test
    fun `counts every collection, including the empty ones`() {
        val rows = summaryRows(backup, listOf("students", "classes"))
        assertTrue(rows.contains(listOf<Any?>("students", 1)))
        assertTrue(rows.contains(listOf<Any?>("classes", 0)))
        assertEquals(listOf<Any?>("Total", 1), rows.last())
    }

    @Test
    fun `counts a collection that was never read as none, not as missing`() {
        val rows = summaryRows(backup, listOf("students", "notRead"))
        assertTrue(rows.contains(listOf<Any?>("notRead", 0)))
    }

    @Test
    fun `puts the summary first, then one sheet per collection in the order given`() {
        val sheets = sheetsFor(backup, listOf("students", "classes"))
        assertEquals(listOf("Backup", "students", "classes"), sheets.map { it.name })
    }

    @Test
    fun `gives an EMPTY collection a sheet, because a missing one reads as a failure`() {
        val sheets = sheetsFor(backup, listOf("students", "classes"))
        assertEquals(listOf(listOf("id")), sheets[2].rows)
    }

    @Test
    fun `gives a sheet to a collection the read never returned`() {
        val sheets = sheetsFor(backup, listOf("students", "neverRead"))
        assertTrue(sheets.map { it.name }.contains("neverRead"))
        assertEquals(listOf(listOf("id")), sheets[2].rows)
    }

    @Test
    fun `carries the documents through to their sheet`() {
        val sheets = sheetsFor(backup, listOf("students"))
        assertEquals(listOf(listOf("id", "name"), listOf("s1", "Ayesha")), sheets[1].rows)
    }

    @Test
    fun `does not let a collection called Backup collide with the summary`() {
        val sheets = sheetsFor(backup, listOf("Backup"))
        assertEquals(listOf("Backup", "Backup~2"), sheets.map { it.name })
    }

    // --- the file name and the raw shape -----------------------------------

    @Test
    fun `names the school and the day, because nobody keeps only one backup`() {
        assertEquals("schooltrack-matkhola-2026-12-13.xlsx", backupFileName(backup))
    }

    @Test
    fun `still produces a usable name with nothing to go on`() {
        assertEquals("schooltrack-school-undated.xlsx", backupFileName(Backup()))
    }

    @Test
    fun `reads the shape backupEverything actually returns`() {
        val raw = mapOf<String, Any?>(
            "school" to "uskill",
            "projectId" to "uskillenglishacademy",
            "takenAt" to "2026-12-13T07:00:00Z",
            "collections" to mapOf(
                "students" to listOf(
                    mapOf<String, Any?>("id" to "s1", "data" to linkedMapOf("name" to "Ayesha")),
                ),
            ),
        )
        val read = backupOf(raw)
        assertEquals("uskill", read.school)
        assertEquals("uskillenglishacademy", read.projectId)
        assertEquals(1, read.collections["students"]?.size)
        assertEquals("s1", read.collections["students"]?.first()?.id)
        assertEquals(listOf(listOf("id", "name"), listOf("s1", "Ayesha")),
            rowsFor(read.collections["students"]!!))
    }

    @Test
    fun `does not fall over on a backup with nothing in it`() {
        val read = backupOf(emptyMap())
        assertEquals("", read.school)
        assertEquals(emptyMap<String, List<BackupDoc>>(), read.collections)
    }
}

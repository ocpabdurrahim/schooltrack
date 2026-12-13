package io.github.ocpabdurrahim.schooltrack.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The workbook writer, and the twin of the workbookOf cases in
 * web/src/data/xlsx.test.ts.
 *
 * The strongest case here is the round trip: this app has a real .xlsx READER
 * in Sheet.kt, so a file the writer produces can be handed straight back to
 * it. String-matching the XML says the bytes look right; the round trip says
 * a reader agrees.
 */
class XlsxTest {

    private fun text(bytes: ByteArray) = String(bytes, Charsets.UTF_8)

    @Test
    fun `writes a worksheet part for every sheet`() {
        val book = text(
            workbookOf(
                listOf(
                    SheetInput("Backup", listOf(listOf("SchoolTrack backup"))),
                    SheetInput("students", listOf(listOf("id"))),
                    SheetInput("classes", listOf(listOf("id"))),
                ),
            ),
        )
        assertTrue(book.contains("xl/worksheets/sheet1.xml"))
        assertTrue(book.contains("xl/worksheets/sheet2.xml"))
        assertTrue(book.contains("xl/worksheets/sheet3.xml"))
        assertFalse(book.contains("xl/worksheets/sheet4.xml"))
    }

    @Test
    fun `keeps the three index parts agreeing with each other`() {
        // A reader that finds them disagreeing says the FILE is corrupt, not
        // which of the three is wrong, so this is the test worth having.
        val book = text(
            workbookOf(listOf(SheetInput("one", emptyList()), SheetInput("two", emptyList()))),
        )
        for (n in 1..2) {
            assertTrue("content type for sheet$n", book.contains("PartName=\"/xl/worksheets/sheet$n.xml\""))
            assertTrue("relationship for sheet$n", book.contains("Id=\"rId$n\""))
            assertTrue("target for sheet$n", book.contains("Target=\"worksheets/sheet$n.xml\""))
            assertTrue("tab for sheet$n", book.contains("sheetId=\"$n\" r:id=\"rId$n\""))
        }
    }

    @Test
    fun `puts each sheet name on its tab`() {
        assertTrue(text(workbookOf(listOf(SheetInput("students", emptyList()))))
            .contains("name=\"students\""))
    }

    @Test
    fun `escapes a sheet name rather than ending the attribute early`() {
        // Excel forbids []:*?/\ in a tab name but allows a quote, so the one
        // character the CELL escaper never had to handle is the one that
        // would silently produce an unopenable file.
        val book = text(workbookOf(listOf(SheetInput("a\"b&c<d", emptyList()))))
        assertTrue(book.contains("name=\"a&quot;b&amp;c&lt;d\""))
        assertFalse(book.contains("name=\"a\"b"))
    }

    @Test
    fun `writes each sheet its own rows`() {
        val book = text(
            workbookOf(
                listOf(
                    SheetInput("one", listOf(listOf("first"))),
                    SheetInput("two", listOf(listOf("second"))),
                ),
            ),
        )
        assertTrue(book.contains("<t>first</t>"))
        assertTrue(book.contains("<t>second</t>"))
    }

    @Test
    fun `is byte for byte the same twice, so did it change is answerable`() {
        val of = {
            workbookOf(
                listOf(SheetInput("a", listOf(listOf("x", 1))), SheetInput("b", emptyList())),
            )
        }
        assertArrayEqualsBytes(of(), of())
    }

    private fun assertArrayEqualsBytes(a: ByteArray, b: ByteArray) =
        assertTrue("bytes differ", a.contentEquals(b))

    @Test
    fun `still produces a usable book when given no sheets at all`() {
        // An empty workbook is not a thing a reader will open; one empty
        // sheet is.
        val book = text(workbookOf(emptyList()))
        assertTrue(book.contains("xl/worksheets/sheet1.xml"))
        assertTrue(book.contains("name=\"Sheet1\""))
    }

    @Test
    fun `leaves the one-sheet marks workbook exactly as it was`() {
        val book = text(xlsxOf(listOf(listOf("Roll"))))
        assertTrue(book.contains("name=\"Marks\""))
        assertTrue(book.contains("xl/worksheets/sheet1.xml"))
        assertFalse(book.contains("xl/worksheets/sheet2.xml"))
    }

    @Test
    fun `a multi-sheet book is one this app's own reader can open`() {
        // Sheet.kt reads the FIRST sheet of a workbook, which is why the
        // summary is sheet one: the most useful thing to get back is what the
        // file is and when it was taken.
        val bytes = workbookOf(
            listOf(
                SheetInput("Backup", listOf(listOf("School", "matkhola"), listOf("Total", 128))),
                SheetInput("students", listOf(listOf("id", "name"), listOf("s1", "Ayesha"))),
            ),
        )
        val grid = readSheetGrid("backup.xlsx", bytes)
        assertEquals(listOf("School", "matkhola"), grid[0])
        assertEquals(listOf("Total", "128"), grid[1])
    }

    @Test
    fun `a sheet of real backup rows survives the round trip`() {
        val rows = rowsFor(
            listOf(
                BackupDoc("s1", linkedMapOf("name" to "Ayesha", "roll" to 1)),
                BackupDoc("s2", linkedMapOf("name" to "Bilal", "roll" to 2)),
            ),
        )
        val grid = readSheetGrid("x.xlsx", workbookOf(listOf(SheetInput("students", rows))))
        assertEquals(listOf("id", "name", "roll"), grid[0])
        assertEquals(listOf("s1", "Ayesha", "1"), grid[1])
        assertEquals(listOf("s2", "Bilal", "2"), grid[2])
    }
}

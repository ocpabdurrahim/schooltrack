package io.github.ocpabdurrahim.schooltrack.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The SAME cases exist in web/src/data/grading.test.ts. If a case is added
 * here, add it there: the two apps must never show a student two different
 * GPAs.
 */
class GradingTest {

    private fun sub(
        name: String,
        marks: Double?,
        full: Double = 100.0,
        absent: Boolean = false,
        optional: Boolean = false,
    ) = SubjectMark(name, name, full, marks, absent, optional)

    @Test
    fun mapsTheBands() {
        assertEquals(Grade("A+", 5.0), gradeFor(80.0))
        assertEquals(Grade("A", 4.0), gradeFor(79.0))
        assertEquals(Grade("A", 4.0), gradeFor(70.0))
        assertEquals(Grade("A-", 3.5), gradeFor(69.0))
        assertEquals(Grade("B", 3.0), gradeFor(50.0))
        assertEquals(Grade("C", 2.0), gradeFor(40.0))
        assertEquals(Grade("D", 1.0), gradeFor(33.0))
        assertEquals(Grade("F", 0.0), gradeFor(32.0))
        assertEquals(Grade("F", 0.0), gradeFor(0.0))
    }

    @Test
    fun gradesOnThePercentageNotTheRawMark() {
        assertEquals(Grade("C", 2.0), gradeFor(20.0, 50.0))   // 40%
        assertEquals(Grade("D", 1.0), gradeFor(17.0, 50.0))   // 34%
        assertEquals(Grade("F", 0.0), gradeFor(16.0, 50.0))   // 32%
    }

    @Test
    fun absentIsFAndAMissingMarkIsNoGrade() {
        assertEquals(Grade("F", 0.0), gradeFor(90.0, 100.0, absent = true))
        assertEquals(Grade("-", 0.0), gradeFor(null))
    }

    @Test
    fun averagesThePoints() {
        val t = tabulate(listOf(sub("Bangla", 85.0), sub("English", 75.0), sub("Maths", 65.0)))
        assertEquals(4.17, t.gpa!!, 0.001)
        assertEquals("A", t.letter)
        assertTrue(!t.incomplete)
    }

    @Test
    fun failsTheWholeExamOnOneF() {
        val t = tabulate(listOf(sub("Bangla", 95.0), sub("English", 92.0), sub("Maths", 20.0)))
        assertEquals(0.0, t.gpa!!, 0.001)
        assertEquals("F", t.letter)
        assertEquals(listOf("Maths"), t.failed)
    }

    @Test
    fun countsAnAbsenceAsAFail() {
        val t = tabulate(listOf(sub("Bangla", 95.0), sub("Maths", null, absent = true)))
        assertEquals("F", t.letter)
        assertEquals(listOf("Maths"), t.failed)
    }

    @Test
    fun addsOnlyThePointsAboveTwoFromTheOptionalSubject() {
        val t = tabulate(
            listOf(
                sub("Bangla", 75.0), sub("English", 75.0), sub("Maths", 75.0),
                sub("Agriculture", 85.0, optional = true),
            ),
        )
        assertEquals(5.0, t.gpa!!, 0.001)
        assertEquals("A+", t.letter)
    }

    @Test
    fun givesNoBonusForAnOptionalSubjectAtOrBelowTwoPoints() {
        val t = tabulate(
            listOf(
                sub("Bangla", 75.0), sub("English", 75.0), sub("Maths", 75.0),
                sub("Agriculture", 45.0, optional = true),
            ),
        )
        assertEquals(4.0, t.gpa!!, 0.001)
    }

    @Test
    fun doesNotFailAStudentForFailingTheOptionalSubject() {
        val t = tabulate(
            listOf(
                sub("Bangla", 75.0), sub("English", 75.0), sub("Maths", 75.0),
                sub("Agriculture", 10.0, optional = true),
            ),
        )
        assertEquals(4.0, t.gpa!!, 0.001)
        assertEquals("A", t.letter)
        assertTrue(t.failed.isEmpty())
    }

    @Test
    fun neverExceedsFive() {
        val t = tabulate(
            listOf(
                sub("Bangla", 100.0), sub("English", 100.0), sub("Maths", 100.0),
                sub("Agriculture", 100.0, optional = true),
            ),
        )
        assertEquals(5.0, t.gpa!!, 0.001)
    }

    @Test
    fun reportsIncompleteRatherThanGuessingAGpa() {
        val t = tabulate(listOf(sub("Bangla", 75.0), sub("English", null), sub("Maths", 75.0)))
        assertNull(t.gpa)
        assertTrue(t.incomplete)
        assertEquals("-", t.letter)
    }

    @Test
    fun isIncompleteWhenThereAreNoCompulsorySubjectsAtAll() {
        val t = tabulate(listOf(sub("Agriculture", 80.0, optional = true)))
        assertNull(t.gpa)
        assertTrue(t.incomplete)
    }

    // -----------------------------------------------------------------
    // components

    private val mcqCq = listOf(
        Component("MCQ", 30.0, 10.0),
        Component("CQ", 70.0, 23.0),
    )

    private val science = listOf(
        Component("MCQ", 25.0, 8.0),
        Component("CQ", 50.0, 17.0),
        Component("PRACTICAL", 25.0, 8.0),
    )

    private fun parted(
        name: String,
        components: List<Component>,
        parts: Map<String, Double?>,
        absent: Boolean = false,
        optional: Boolean = false,
        group: String? = null,
    ) = SubjectMark(
        subjectId = name,
        subjectName = name,
        fullMarks = components.sumOf { it.max },
        marks = null,
        absent = absent,
        isOptional = optional,
        components = components,
        parts = parts,
        combineGroup = group,
    )

    @Test
    fun addsThePartsUpAndGradesTheTotal() {
        val g = gradeForSubject(parted("Maths", mcqCq, mapOf("MCQ" to 22.0, "CQ" to 55.0)))
        assertEquals(77.0, g.total!!, 0.001)
        assertEquals("A", g.letter)
        assertEquals(4.0, g.point, 0.001)
        assertEquals(emptyList<String>(), g.failedParts)
    }

    @Test
    fun failsTheSubjectWhenOnePartIsBelowItsOwnPassMark() {
        // 68 out of 100 is a C by percentage, but the MCQ pass is 10.
        val g = gradeForSubject(parted("Maths", mcqCq, mapOf("MCQ" to 8.0, "CQ" to 60.0)))
        assertEquals(68.0, g.total!!, 0.001)
        assertEquals("F", g.letter)
        assertEquals(0.0, g.point, 0.001)
        assertEquals(listOf("MCQ"), g.failedParts)
    }

    @Test
    fun namesEveryPartThatFailedNotJustTheFirst() {
        val g = gradeForSubject(
            parted("Physics", science, mapOf("MCQ" to 5.0, "CQ" to 40.0, "PRACTICAL" to 3.0)),
        )
        assertEquals(listOf("MCQ", "PRACTICAL"), g.failedParts)
        assertEquals("F", g.letter)
    }

    @Test
    fun gradesAPracticalSubjectOnAllThreeParts() {
        val g = gradeForSubject(
            parted("Physics", science, mapOf("MCQ" to 20.0, "CQ" to 40.0, "PRACTICAL" to 20.0)),
        )
        assertEquals(80.0, g.total!!, 0.001)
        assertEquals("A+", g.letter)
        assertEquals(5.0, g.point, 0.001)
    }

    @Test
    fun treatsOneBlankPartAsNotEnteredNotAsAZero() {
        // The practical has not been marked yet. Scoring it 0 would fail a
        // child who has not sat it.
        val g = gradeForSubject(
            parted("Physics", science, mapOf("MCQ" to 20.0, "CQ" to 40.0, "PRACTICAL" to null)),
        )
        assertNull(g.total)
        assertEquals("-", g.letter)
        assertEquals(emptyList<String>(), g.failedParts)
    }

    @Test
    fun stillReadsAResultEnteredBeforeComponentsExisted() {
        // Components are defined on the subject, but this row has only a total.
        val g = gradeForSubject(
            SubjectMark("Maths", "Maths", 100.0, 68.0, components = mcqCq),
        )
        assertEquals(68.0, g.total!!, 0.001)
        assertEquals("A-", g.letter)
        assertEquals(emptyList<String>(), g.failedParts)
    }

    @Test
    fun isFWhenAbsentWhateverIsInTheParts() {
        val g = gradeForSubject(
            parted("Maths", mcqCq, mapOf("MCQ" to 30.0, "CQ" to 70.0), absent = true),
        )
        assertEquals("F", g.letter)
        assertEquals(0.0, g.point, 0.001)
    }

    // -----------------------------------------------------------------
    // papers graded as one unit

    private val ban1 = parted(
        "Bengali First Paper", mcqCq, mapOf("MCQ" to 25.0, "CQ" to 45.0), group = "BAN",
    )
    private val ban2 = parted(
        "Bengali Second Paper", mcqCq, mapOf("MCQ" to 24.0, "CQ" to 56.0), group = "BAN",
    )

    @Test
    fun mergesTheTwoPapersIntoOneSubjectOutOf200() {
        val unit = combineUnits(listOf(ban1, ban2))[0]
        assertEquals("Bengali", unit.subjectName)
        assertEquals(200.0, unit.fullMarks, 0.001)
        assertEquals(150.0, subjectTotal(unit)!!, 0.001)
        assertEquals("A", gradeForSubject(unit).letter)
    }

    @Test
    fun keepsTheUnitWhereTheFirstPaperWasNotAtTheEnd() {
        val maths = parted("Maths", mcqCq, mapOf("MCQ" to 20.0, "CQ" to 50.0))
        val names = combineUnits(listOf(ban1, maths, ban2)).map { it.subjectName }
        assertEquals(listOf("Bengali", "Maths"), names)
    }

    @Test
    fun keepsEachPaperOnTheSheetButJudgesThePartsTogether() {
        val unit = combineUnits(listOf(ban1, ban2))[0]
        // The sheet still shows four figures, one per paper per part...
        assertEquals(
            listOf(
                "Bengali First Paper MCQ", "Bengali First Paper CQ",
                "Bengali Second Paper MCQ", "Bengali Second Paper CQ",
            ),
            unit.components.map { it.name },
        )
        // ...and the pass marks are applied to the two of them added together.
        assertEquals(
            listOf(
                PartGroup("MCQ", 49.0, 20.0, 60.0),
                PartGroup("CQ", 101.0, 46.0, 140.0),
            ),
            partGroups(unit),
        )
    }

    @Test
    fun passesAStudentWhoClearsTheCombinedPartNotEachPaper() {
        // The real case, 2026-11-28: 46 + 19 in the first paper, 18 + 13 in
        // the second. The second paper's CQ alone is under 23, but 46 + 18 =
        // 64 is over the combined 46, so the subject passes.
        val first = parted(
            "Bengali First Paper", mcqCq, mapOf("MCQ" to 19.0, "CQ" to 46.0), group = "BAN",
        )
        val second = parted(
            "Bengali Second Paper", mcqCq, mapOf("MCQ" to 13.0, "CQ" to 18.0), group = "BAN",
        )
        val g = gradeForSubject(combineUnits(listOf(first, second))[0])
        assertEquals(emptyList<String>(), g.failedParts)
        assertEquals(96.0, g.total!!, 0.001)
        assertNotEquals("F", g.letter)
    }

    @Test
    fun stillFailsAStudentUnderTheCombinedPassMark() {
        val first = parted(
            "Bengali First Paper", mcqCq, mapOf("MCQ" to 19.0, "CQ" to 20.0), group = "BAN",
        )
        val second = parted(
            "Bengali Second Paper", mcqCq, mapOf("MCQ" to 13.0, "CQ" to 18.0), group = "BAN",
        )
        // 20 + 18 = 38, under 46. The UNIT's CQ failed, so that is what is
        // named: neither paper failed on its own terms.
        val g = gradeForSubject(combineUnits(listOf(first, second))[0])
        assertEquals(listOf("CQ"), g.failedParts)
        assertEquals("F", g.letter)
    }

    @Test
    fun judgesNothingWhileOnePaperOfThePairIsUnmarked() {
        val half = parted(
            "Bengali Second Paper", mcqCq, mapOf("MCQ" to 13.0), group = "BAN",
        )
        val unit = combineUnits(listOf(ban1, half))[0]
        // Half the evidence is not grounds for failing somebody.
        assertNull(partGroups(unit).first { it.label == "CQ" }.mark)
        assertEquals(emptyList<String>(), gradeForSubject(unit).failedParts)
    }

    @Test
    fun countsTheUnitOnceInTheGpaNotTwice() {
        // English 150/200 = 75% = 4.0, Maths 90 = 5.0 -> 4.5
        val eng1 = sub("English First Paper", 70.0).copy(combineGroup = "ENG")
        val eng2 = sub("English Second Paper", 80.0).copy(combineGroup = "ENG")
        val t = tabulate(listOf(eng1, eng2, sub("Maths", 90.0)))
        assertEquals(listOf("English", "Maths"), t.subjects.map { it.mark.subjectName })
        assertEquals(4.5, t.gpa!!, 0.001)
    }

    @Test
    fun leavesALonePaperAloneWhenItsPartnerIsNotInTheList() {
        val only = sub("Bengali First Paper", 70.0).copy(combineGroup = "BAN")
        assertEquals(
            listOf("Bengali First Paper"),
            combineUnits(listOf(only)).map { it.subjectName },
        )
    }

    @Test
    fun isIncompleteWhileEitherPaperIsUnmarked() {
        val eng1 = sub("English First Paper", 70.0).copy(combineGroup = "ENG")
        val blank = sub("English Second Paper", null).copy(combineGroup = "ENG")
        assertTrue(tabulate(listOf(eng1, blank)).incomplete)
    }

    @Test
    fun unitNameTakesTheCommonBeginningOfThePaperNames() {
        assertEquals("Bengali", unitName(listOf("Bengali First Paper", "Bengali Second Paper"), "BAN"))
        assertEquals("English", unitName(listOf("English 1st Paper", "English 2nd Paper"), "ENG"))
    }

    @Test
    fun unitNameFallsBackToTheGroupWhenTheNamesShareNothing() {
        assertEquals("BAN", unitName(listOf("Bangla", "Sahitya"), "BAN"))
        assertEquals("ENG", unitName(emptyList(), "ENG"))
    }

    // ----------------------------------------------------------------------
    // half a subject
    //
    // From a real morning at the school: English First Paper was keyed in for
    // a whole section and the sheet showed a dash, exactly as it did before
    // anyone had typed anything. English First and Second are ONE subject out
    // of 200, so there genuinely was no mark yet — but the teacher had no way
    // to tell that from their work having been thrown away.

    private val english = SubjectMark(
        subjectId = "UNIT_ENG",
        subjectName = "ENGLISH",
        fullMarks = 200.0,
        marks = null,
        combineGroup = "ENG",
        components = listOf(
            Component("ENGLISH 1ST PAPER WRITTEN", 100.0, 0.0),
            Component("ENGLISH 2ND PAPER WRITTEN", 100.0, 0.0),
        ),
    )

    @Test
    fun addsUpThePapersThatAreInWhileTheSubjectHasNoTotal() {
        val half = english.copy(
            parts = mapOf("ENGLISH 1ST PAPER WRITTEN" to 50.0, "ENGLISH 2ND PAPER WRITTEN" to null),
        )
        assertNull(subjectTotal(half))              // the subject still has no mark
        assertEquals(50.0, enteredSoFar(half)!!, 0.001)   // but half of it has arrived
    }

    @Test
    fun isNullWhenTheSubjectIsFinished() {
        val whole = english.copy(
            parts = mapOf("ENGLISH 1ST PAPER WRITTEN" to 50.0, "ENGLISH 2ND PAPER WRITTEN" to 60.0),
        )
        assertEquals(110.0, subjectTotal(whole)!!, 0.001)
        assertNull(enteredSoFar(whole))
    }

    @Test
    fun isNullWhenNothingHasBeenEnteredAtAll() {
        assertNull(
            enteredSoFar(
                english.copy(
                    parts = mapOf(
                        "ENGLISH 1ST PAPER WRITTEN" to null,
                        "ENGLISH 2ND PAPER WRITTEN" to null,
                    ),
                ),
            ),
        )
        assertNull(enteredSoFar(english.copy(parts = emptyMap())))
    }

    @Test
    fun saysNothingAboutAPaperMarkedAsOneMark() {
        assertNull(
            enteredSoFar(
                SubjectMark(subjectId = "REL", subjectName = "Religion", marks = null),
            ),
        )
    }

    // ----------------------------------------------------------------------
    // the total, and the 4th subject
    //
    // From a real sheet: a Science student had every compulsory subject marked
    // and Higher Maths (optional) marked 85, but Agriculture — the other
    // optional one the class is offered — had no mark, because nobody sits
    // two. The GPA printed 4.33 and the total printed a dash beside it.

    private fun sub(
        marks: Double?,
        optional: Boolean = false,
        absent: Boolean = false,
    ) = SubjectMark(
        subjectId = "S", subjectName = "S", fullMarks = 100.0,
        marks = marks, isOptional = optional, absent = absent,
    )

    @Test
    fun addsUpWhatWasMarked() {
        val (obtained, outOf) = marksTotal(listOf(sub(70.0), sub(80.0), sub(90.0)))
        assertEquals(240.0, obtained!!, 0.001)
        assertEquals(300.0, outOf, 0.001)
    }

    @Test
    fun withholdsTheTotalWhileACompulsoryMarkIsMissing() {
        assertNull(marksTotal(listOf(sub(70.0), sub(null))).first)
    }

    @Test
    fun doesNotWithholdItForAnOptionalSubjectNobodyMarked() {
        val (obtained, outOf) =
            marksTotal(listOf(sub(70.0), sub(80.0), sub(null, optional = true)))
        assertEquals(150.0, obtained!!, 0.001)
        assertEquals(200.0, outOf, 0.001)   // the unsat 4th subject counts on neither side
    }

    @Test
    fun countsAnOptionalSubjectThatWasMarkedOnBothSides() {
        val (obtained, outOf) =
            marksTotal(listOf(sub(70.0), sub(80.0), sub(85.0, optional = true)))
        assertEquals(235.0, obtained!!, 0.001)
        assertEquals(300.0, outOf, 0.001)
    }

    @Test
    fun countsAnAbsenceAsNothingScoredButStillOutOfItsMarks() {
        val (obtained, outOf) = marksTotal(listOf(sub(70.0), sub(null, absent = true)))
        assertEquals(70.0, obtained!!, 0.001)
        assertEquals(200.0, outOf, 0.001)
    }

    @Test
    fun agreesWithTheGpaAboutWhetherAResultIsFinished() {
        // The bug in one line: these two must never disagree.
        val subjects = listOf(sub(70.0), sub(80.0), sub(null, optional = true))
        assertFalse(tabulate(subjects).incomplete)
        assertNotNull(marksTotal(subjects).first)
    }

    // ----------------------------------------------------------------------
    // ranking marks that are not all in
    //
    // The school wanted a merit position before the last subject was keyed in,
    // so a blank compulsory mark is read as a zero FOR THE ORDER ONLY.
    // Everything below is about keeping that zero out of the result: see
    // Merit.kt.

    @Test
    fun missingAsZeroFillsABlankCompulsoryMarkAndLeavesTheRestAlone() {
        val got = missingAsZero(listOf(sub("Bangla", 70.0), sub("Maths", null)))
        assertEquals(70.0, got[0].marks!!, 0.001)
        assertEquals(0.0, got[1].marks!!, 0.001)
    }

    @Test
    fun missingAsZeroTurnsAnUnfinishedResultIntoAFinishedFailureForRanking() {
        val marks = listOf(sub("Bangla", 70.0), sub("English", 80.0), sub("Maths", null))
        // The result itself: nothing to say yet.
        assertTrue(tabulate(marks).incomplete)
        assertNull(tabulate(marks).gpa)
        // The same marks, ranked: a zero in Maths is an F, so GPA 0 and one
        // subject failed -- which is what puts the student among the failures
        // rather than nowhere at all.
        val standing = tabulate(missingAsZero(marks))
        assertFalse(standing.incomplete)
        assertEquals(0.0, standing.gpa!!, 0.001)
        assertEquals(listOf("Maths"), standing.failed)
    }

    @Test
    fun missingAsZeroLeavesAnAbsenceAloneItIsAlreadyAZeroWithAReason() {
        val m = missingAsZero(listOf(sub("Maths", null, absent = true)))[0]
        assertNull(m.marks)
        assertTrue(m.absent)
    }

    @Test
    fun missingAsZeroLeavesTheOptionalSubjectAloneMarkedOrNot() {
        // Zeroing an unmarked 4th subject would invent a paper the student may
        // never have taken, and the optional one only ever helps.
        val m = missingAsZero(listOf(sub("Agri", null, optional = true)))[0]
        assertNull(m.marks)
    }

    @Test
    fun missingAsZeroZeroesTheMissingPartsSoAPartUnderItsPassMarkFailsIt() {
        // 25 in MCQ is a pass on its own; the blank CQ is what fails the
        // subject, and only zeroing the part rather than the total shows that.
        val m = missingAsZero(listOf(parted("Maths", mcqCq, mapOf("MCQ" to 25.0))))[0]
        assertEquals(mapOf("MCQ" to 25.0, "CQ" to 0.0), m.parts)
        assertEquals(25.0, subjectTotal(m)!!, 0.001)
        val g = gradeForSubject(m)
        assertEquals("F", g.letter)
        assertEquals(listOf("CQ"), g.failedParts)
    }

    @Test
    fun missingAsZeroLeavesAResultEnteredBeforeComponentsExistedAlone() {
        // Components on the subject, a bare total on the row. It has a total,
        // so there is no blank to fill.
        val m = missingAsZero(listOf(SubjectMark(
            subjectId = "Maths", subjectName = "Maths", fullMarks = 100.0,
            marks = 68.0, components = mcqCq,
        )))[0]
        assertEquals(68.0, m.marks!!, 0.001)
        assertTrue(m.parts.isEmpty())
    }

    @Test
    fun missingAsZeroCanStillPassAPairOfPapersGradedAsOneUnit() {
        // The surprise worth writing down. English 1st and 2nd are ONE subject
        // out of 200, passed at 33% of the pair. A student with 71 in the first
        // and the second not yet marked ranks on 71/200 = 35.5%, which is a D
        // -- so they rank as PASSING English, not as failing it, and sit above
        // students who really failed something.
        //
        // That follows from the school's own rule rather than from this
        // function: what passes or fails is the unit, never one paper of it. It
        // shows up here because the WRITTEN part of an English paper has no
        // pass mark of its own (pass 0), so the zero cannot fail the part
        // either.
        fun eng(marks: Double?, paper: String) = SubjectMark(
            subjectId = paper,
            subjectName = "English $paper",
            fullMarks = 100.0,
            marks = marks,
            components = listOf(Component("WRITTEN", 100.0, 0.0)),
            parts = mapOf("WRITTEN" to marks),
            combineGroup = "ENGLISH",
        )
        val half = listOf(eng(71.0, "1st"), eng(null, "2nd"))
        assertTrue(tabulate(half).incomplete)

        val standing = tabulate(missingAsZero(half))
        assertFalse(standing.incomplete)
        assertEquals(emptyList<String>(), standing.failed)
        assertEquals("D", standing.subjects[0].grade.letter)
        assertEquals(1.0, standing.gpa!!, 0.001)
    }

    @Test
    fun missingAsZeroDoesNotTouchTheMarksItWasHanded() {
        // The caller holds the real result and ranks a copy. If this ever wrote
        // through, a report card would start claiming a zero nobody entered.
        val marks = listOf(
            sub("Maths", null),
            parted("Science", science, mapOf("MCQ" to 20.0)),
        )
        missingAsZero(marks)
        assertNull(marks[0].marks)
        assertEquals(mapOf("MCQ" to 20.0), marks[1].parts)
    }
}

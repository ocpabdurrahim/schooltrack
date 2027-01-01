package io.github.ocpabdurrahim.schooltrack.data

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PrintHtmlTest {

    private val settings = SchoolSettings(
        instituteName = "Matkhola ML High School & <College>",
        address = "Pakundia, Kishoreganj",
        eiin = "110522",
        headTeacher = "A. Rahim",
    )

    private val halfYearly = Exam(
        examId = "half-yearly-2026",
        examName = "Half Yearly",
        examYear = "2026",
        periodLabel = "HALF_YEARLY-2026",
        published = true,
        sortOrder = 1,
    )

    private val annual = Exam(
        examId = "annual-2026",
        examName = "Annual",
        examYear = "2026",
        periodLabel = "ANNUAL-2026",
        published = true,
        sortOrder = 2,
        isFinal = true,
    )

    private fun student(id: String, name: String, roll: Long, group: String? = "Science") = StudentDetail(
        studentId = id,
        fullName = name,
        rollNo = roll,
        regNo = "REG-$roll",
        classId = "class-9-a",
        className = "Class 9",
        section = "A",
        groupName = group,
        religion = "Islam",
        gender = "Female",
        dob = "2011-05-10",
        fatherName = "Karim Mia",
        motherName = "Salma Begum",
        bloodGroup = "O+",
        mobileNo = "01700000000",
        status = "ACTIVE",
        privilege = "Regular",
        optionalSubjectId = null,
    )

    private fun sampleMarks(cq1: Double, mcq1: Double, cq2: Double, math: Double): List<SubjectMark> = listOf(
        SubjectMark(
            subjectId = "BAN1",
            subjectName = "Bangla 1st Paper",
            fullMarks = 100.0,
            marks = cq1 + mcq1,
            components = listOf(
                Component("CQ", 70.0, 23.0),
                Component("MCQ", 30.0, 10.0),
            ),
            parts = mapOf("CQ" to cq1, "MCQ" to mcq1),
            combineGroup = "BAN",
        ),
        SubjectMark(
            subjectId = "BAN2",
            subjectName = "Bangla 2nd Paper",
            fullMarks = 100.0,
            marks = cq2,
            components = listOf(
                Component("CQ", 70.0, 23.0),
                Component("MCQ", 30.0, 10.0),
            ),
            parts = mapOf("CQ" to cq2, "MCQ" to 20.0),
            combineGroup = "BAN",
        ),
        SubjectMark(
            subjectId = "MATH",
            subjectName = "Mathematics",
            fullMarks = 100.0,
            marks = math,
            components = listOf(
                Component("CQ", 70.0, 23.0),
                Component("MCQ", 30.0, 10.0),
            ),
            parts = mapOf("CQ" to math - 20.0, "MCQ" to 20.0),
        ),
    )

    @Test
    fun escapesHtmlInSchoolNameAndUsesWhiteBackground() {
        val st = student("s1", "Amina <Test>", 1)
        val tab = tabulate(sampleMarks(60.0, 25.0, 55.0, 82.0))
        val res = listOf(
            StudentResult(
                student = st,
                tabulation = tab,
                position = 1,
                merit = MeritKey(gpa = tab.gpa, failed = 0, total = totalMarks(tab), firstPaper = 85.0, rollNo = 1),
            ),
        )

        val html = resultSheetPrintHtml(settings, annual, "Class 9", "A", res)
        assertTrue(html.contains("Matkhola ML High School &amp; &lt;College&gt;"))
        assertTrue(html.contains("Amina &lt;Test&gt;"))
        assertFalse(html.contains("<Test>"))
        assertTrue(html.contains("background: #ffffff !important"))
        assertTrue(html.contains("size: A4 portrait"))
    }

    @Test
    fun tabulationIncludesLandscapeTwoTierSubjectSummaryAndGradeSummaryPages() {
        val st1 = student("s1", "Nusrat", 1)
        val st2 = student("s2", "Tariq", 2)
        val tab1 = tabulate(sampleMarks(60.0, 25.0, 55.0, 85.0))
        val tab2 = tabulate(sampleMarks(25.0, 12.0, 20.0, 35.0))
        val results = listOf(
            StudentResult(st1, tab1, 1, MeritKey(tab1.gpa, 0, totalMarks(tab1), 85.0, 1)),
            StudentResult(st2, tab2, 2, MeritKey(tab2.gpa, 0, totalMarks(tab2), 37.0, 2)),
        )
        val cols = tab1.subjects.map { it.mark }

        val html = tabulationPrintHtml(settings, annual, "Class 9", "A", results, cols)
        assertTrue(html.contains("size: A4 landscape"))
        assertTrue(html.contains("Tabulation Sheet"))
        assertTrue(html.contains("Subject-Wise Summary"))
        assertTrue(html.contains("Pass %"))
        assertTrue(html.contains("Subject-Wise Grading Summary"))
        assertTrue(html.contains("page-break"))
        assertTrue(html.contains("50.0%"))
    }

    @Test
    fun progressReportMergesBanglaPapersWithHighBeforeMcqAndChange() {
        val st = student("s1", "Rafi", 3)
        val beforeTab = tabulate(sampleMarks(50.0, 20.0, 45.0, 70.0))
        val afterTab = tabulate(sampleMarks(60.0, 24.0, 55.0, 86.0))
        val row = ProgressPrintStudent(
            st,
            beforeTab,
            afterTab,
            posBefore = 4,
            posAfter = 2,
            attendance = AttendanceStats(
                present = 85,
                absent = 15,
                leave = 0,
                marked = 100,
                presentPercent = 85.0,
                absentPercent = 15.0,
            ),
        )

        val html = progressReportsPrintHtml(
            settings = settings,
            beforeExam = halfYearly,
            afterExam = annual,
            className = "Class 9",
            section = "A",
            rows = listOf(row),
            highestBefore = mapOf("MATH" to 90.0),
            highestAfter = mapOf("MATH" to 95.0),
            highestPapersBefore = mapOf("UNIT_BAN|Bangla 1st Paper" to 88.0),
            highestPapersAfter = mapOf("UNIT_BAN|Bangla 1st Paper" to 94.0),
            hideBeforeAbsent = false,
            hideBeforeUnentered = false,
            hideAfterAbsent = false,
            hideAfterUnentered = false,
            weights = Weights(30.0, 70.0),
        )

        assertTrue(html.contains("size: A4 landscape"))
        assertTrue(html.contains("<th>High</th><th>MCQ</th>"))
        assertTrue(html.contains("Bangla 1st Paper"))
        assertTrue(html.contains("Bangla 2nd Paper"))
        assertTrue(html.contains("rowspan=\"2\""))
        assertTrue(html.contains("Combined %"))
        assertTrue(html.contains("+2 places"))
        assertTrue(html.contains("Total Present"))
        assertTrue(html.contains("Presence %"))
        assertTrue(html.contains("Total Absent"))
        assertTrue(html.contains("Absence %"))
        assertTrue(html.contains("85%"))
        assertTrue(html.contains("15%"))
    }

    @Test
    fun reportCardRespectsBriefVsDetailedAndStudentResultsPrintsPortrait() {
        val st = student("s1", "Mim", 1)
        val tab = tabulate(sampleMarks(58.0, 24.0, 52.0, 88.0))

        val brief = reportCardPrintHtml(settings, annual, st, tab, 1, 40, 100, 96, detailed = false)
        val detailed = reportCardPrintHtml(settings, annual, st, tab, 1, 40, 100, 96, detailed = true)

        assertFalse(brief.contains("Components</th>"))
        assertTrue(detailed.contains("<th class=\"lft\">Components</th>"))
        assertTrue(detailed.contains("Attendance"))
        assertTrue(detailed.contains("Total Present"))
        assertTrue(detailed.contains("96%"))
        assertTrue(detailed.contains("4%"))

        val line = resultLines(listOf(SatExam(annual, tab, null)))
        val sr = studentResultsPrintHtml(settings, st, line, mapOf(annual.examId to tab), emptyList())
        assertTrue(sr.contains("Academic Results Report"))
        assertTrue(sr.contains("Subject Breakdown"))
    }

    @Test
    fun siblingPrintGeneratorsRenderCleanDocuments() {
        val st = student("s1", "Sadia", 5)
        val pay = Payment(
            receiptNo = "RCP-000010",
            studentId = "s1",
            studentName = "Sadia",
            classLabel = "Class 9 - A",
            rollNo = 5,
            paymentDate = "2026-04-02",
            totalAmount = 1200.0,
            method = "CASH",
            remarks = null,
            lines = listOf(PaymentLine("TUITION", "Tuition Fee", "2026", "APR-2026", 1200.0, 0.0, 1200.0)),
            createdBy = "office@school",
        )
        assertTrue(receiptPrintHtml(settings, pay).contains("RCP-000010"))

        val stmt = FeeStatement(
            "2026",
            listOf(FeeLine("TUITION", "Tuition Fee", Frequency.MONTHLY, 600.0, 4, 2400.0, 0.0, 1200.0, 0.0, 1200.0)),
        )
        assertTrue(studentFeesPrintHtml(settings, st, "2026", stmt, listOf(pay)).contains("Student Fees Statement"))

        val doc = IssuedDocument(
            serialNo = "TST-000001",
            type = DocumentType.TESTIMONIAL,
            studentId = "s1",
            studentName = "Sadia",
            classLabel = "Class 9 - A",
            rollNo = 5,
            issueDate = "2026-04-02",
            issuedBy = "head@school",
            conduct = "Excellent",
        )
        assertTrue(certificatePrintHtml(settings, doc).contains("TST-000001"))

        val plan = SeatPlan(listOf(RoomPlan(Room("R1", "Room 1", 30, 3), listOf(Seat(1, st)))), emptyList())
        assertTrue(admitCardsPrintHtml(settings, annual, listOf(st), emptyList(), plan.plans).contains("Admit Card"))
        assertTrue(seatPlanPrintHtml(settings, annual, plan).contains("Exam Seat Plan"))

        val salary = SalaryPayment(
            staffId = "t1",
            staffName = "Karim Sir",
            designation = "Senior Teacher",
            month = "2026-03",
            basic = 20000.0,
            houseRent = 5000.0,
            medical = 1500.0,
            transport = 1000.0,
            otherAllowance = 0.0,
            providentFund = 2000.0,
            tax = 500.0,
            otherDeduction = 0.0,
            gross = 27500.0,
            totalDeduction = 2500.0,
            net = 25000.0,
            paidOn = "2026-04-01",
            method = "BANK",
            paidBy = "admin@school",
            remarks = null,
        )
        assertTrue(payslipPrintHtml(settings, salary).contains("March 2026"))
    }

    @Test
    fun `unpaid receipt prints payable amount cleanly on white background`() {
        val unpaid = Payment(
            receiptNo = "RCP-000011",
            studentId = "s1",
            studentName = "Sadia",
            classLabel = "Class 9 - A",
            rollNo = 5,
            paymentDate = "2026-04-02",
            totalAmount = 0.0,
            method = "Cash",
            remarks = null,
            lines = listOf(
                PaymentLine(
                    feeHeadId = "TUITION",
                    headName = "Tuition Fee",
                    sessionYear = "2026",
                    periodLabel = "APR-2026",
                    grossAmount = 600.0,
                    discountAmount = 0.0,
                    amountPaid = 0.0,
                    billedAmount = 500.0,
                    pendingDiscount = 100.0,
                ),
            ),
            createdBy = "ct@school",
            status = "UNPAID",
        )
        val html = receiptPrintHtml(settings, unpaid)
        assertTrue(html.contains("Payable"))
        assertTrue(html.contains("Total Payable (Unpaid)"))
        assertTrue(html.contains("500"))
        assertTrue(html.contains("background: #ffffff !important"))

        val challan = challan3PartPrintHtml(settings, unpaid, student("s1", "Sadia", 5))
        assertTrue(challan.contains("A4 landscape"))
        assertTrue(challan.contains("[ 1. Bank / Office Copy ]"))
        assertTrue(challan.contains("[ 2. Student Copy ]"))
        assertTrue(challan.contains("[ 3. School Copy ]"))
        assertTrue(challan.contains("Five Hundred Taka Only"))
        assertTrue(challan.contains("REG-5"))
    }

    @Test
    fun `testimonial prints in Bangla with saved student Bangla name and Head Teacher label`() {
        val doc = IssuedDocument(
            serialNo = "TST-000002",
            type = DocumentType.TESTIMONIAL,
            studentId = "s2",
            studentName = "Sadia Akter",
            studentNameBn = "সাদিয়া আক্তার",
            classLabel = "Class 8 - A",
            rollNo = 5,
            fatherName = "Karim Uddin",
            motherName = "Fatema Begum",
            dob = "2012-03-10",
            issueDate = "2027-01-01",
            issuedBy = "head@school",
            conduct = "Excellent",
        )
        val html = certificatePrintHtml(settings, doc, AppLang.BN)
        assertTrue(html.contains("প্রশংসাপত্র"))
        assertTrue(html.contains("সাদিয়া আক্তার"))
        assertTrue(html.contains("৮ম শ্রেণি - A"))
        assertTrue(html.contains("অতি উত্তম"))
        assertTrue(html.contains("প্রধান শিক্ষক"))
        assertTrue(html.contains("২০২৭-০১-০১"))
    }

    @Test
    fun `testimonial omits section cleanly when class has no section`() {
        val noSectionDoc = IssuedDocument(
            serialNo = "TST-000003",
            type = DocumentType.TESTIMONIAL,
            studentId = "s3",
            studentName = "Tariq",
            studentNameBn = "তারিক",
            classLabel = "Class 8 - ",
            rollNo = 2,
            issueDate = "2027-01-01",
            issuedBy = "head@school",
            conduct = "Good",
        )
        val enHtml = certificatePrintHtml(settings, noSectionDoc, AppLang.EN)
        assertTrue(enHtml.contains("in <b>Class 8</b>"))
        assertFalse(enHtml.contains("Class 8 -"))

        val bnHtml = certificatePrintHtml(settings, noSectionDoc, AppLang.BN)
        assertTrue(bnHtml.contains("<b>৮ম শ্রেণি</b>-এর"))
        assertFalse(bnHtml.contains("৮ম শ্রেণি -"))

        val legacyDocWithDeletedSection = noSectionDoc.copy(classLabel = "Class 8 - A")
        val noSectionClasses = listOf(SchoolClass(classId = "c8", displayName = "Class 8", className = "Class 8", section = ""))
        val strippedEn = certificatePrintHtml(settings, legacyDocWithDeletedSection, AppLang.EN, noSectionClasses)
        assertTrue(strippedEn.contains("in <b>Class 8</b>"))
        assertFalse(strippedEn.contains("Class 8 - A"))
        val strippedBn = certificatePrintHtml(settings, legacyDocWithDeletedSection, AppLang.BN, noSectionClasses)
        assertTrue(strippedBn.contains("<b>৮ম শ্রেণি</b>-এর"))
        assertFalse(strippedBn.contains("৮ম শ্রেণি - A"))
    }
}

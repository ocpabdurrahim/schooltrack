package io.github.ocpabdurrahim.schooltrack.data

import java.io.IOException
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class OfflineSyncTest {
    @Test
    fun `ops list round-trips through JSON codec in FIFO order`() {
        val ops = listOf(
            OfflineOp(
                id = "OFFLINE-1",
                schoolId = "matkhola",
                type = OfflineOpType.COLLECT_PAYMENT,
                label = "Fee receipt • Rahim (৳500)",
                createdAtMs = 1_700_000_000_000L,
                payloadJson = """{"studentId":"STU-1"}""",
            ),
            OfflineOp(
                id = "OFFLINE-2",
                schoolId = "uskill",
                type = OfflineOpType.MARK_RECEIPT_PAID,
                label = "Mark paid • RCPT-000012",
                createdAtMs = 1_700_000_005_000L,
                payloadJson = """{"receiptNo":"RCPT-000012"}""",
            ),
        )

        val encoded = OfflineOutboxCodec.encodeOps(ops)
        val decoded = OfflineOutboxCodec.decodeOps(encoded)

        assertEquals(ops, decoded)
        assertTrue(OfflineOutboxCodec.decodeOps(null).isEmpty())
        assertTrue(OfflineOutboxCodec.decodeOps("not-json").isEmpty())
    }

    @Test
    fun `collect payment payload preserves nulls and preview payment converts unpaid lines`() {
        val payload = CollectPaymentPayload(
            studentId = "STU-10",
            studentName = "Ayesha Akter",
            className = "Grade 8",
            section = "A",
            rollNo = 4L,
            lines = listOf(
                PaymentLine(
                    feeHeadId = "FH-1",
                    headName = "Tuition",
                    sessionYear = "2027",
                    periodLabel = "January",
                    grossAmount = 400.0,
                    discountAmount = 100.0,
                    amountPaid = 300.0,
                ),
            ),
            method = "Cash",
            paymentDate = "2027-01-10",
            remarks = null,
            createdBy = "teacher@school.edu",
            status = "UNPAID",
        )

        val decoded = OfflineOutboxCodec.decodeCollectPayment(
            OfflineOutboxCodec.encodeCollectPayment(payload),
        )
        assertEquals(payload, decoded)
        assertNull(decoded.remarks)

        val preview = OfflineOutboxCodec.toPreviewPayment("OFFLINE-99", decoded)
        assertEquals("UNPAID", preview.status)
        assertEquals(0.0, preview.totalAmount, 0.001)
        assertEquals(300.0, preview.billedTotal(), 0.001)
        assertEquals(100.0, preview.lines.single().pendingDiscount, 0.001)
    }

    @Test
    fun `create student payload preserves nullable fields and optional photo`() {
        val payload = CreateStudentPayload(
            fullName = "Karim Mia",
            rollNo = 12L,
            regNo = null,
            classId = "CLS-7",
            className = "Grade 7",
            section = "B",
            groupName = null,
            religion = "Islam",
            privilege = "Scholarship",
            optionalSubjectId = null,
            gender = "Male",
            dob = "2014-05-02",
            fatherName = "Jamal Mia",
            motherName = null,
            bloodGroup = "O+",
            mobileNo = "01711000000",
            session = "2027",
            status = "A",
            studentStatus = "Regular",
            photoJpeg = "base64data",
            photoBy = "admin@school.edu",
        )

        val decoded = OfflineOutboxCodec.decodeCreateStudent(
            OfflineOutboxCodec.encodeCreateStudent(payload),
        )
        assertEquals(payload, decoded)
    }

    @Test
    fun `isNetworkError distinguishes transient connectivity failures from rule denials`() {
        assertTrue(OfflineSync.isNetworkError(IOException("timeout")))
        assertTrue(OfflineSync.isNetworkError(IllegalStateException("Client is offline")))
        assertTrue(OfflineOutboxCodec.isTransientFirestoreCode("UNAVAILABLE"))
        assertTrue(OfflineOutboxCodec.isTransientFirestoreCode("DEADLINE_EXCEEDED"))
        assertFalse(OfflineOutboxCodec.isTransientFirestoreCode("PERMISSION_DENIED"))
        assertFalse(OfflineSync.isNetworkError(IllegalArgumentException("bad roll")))
    }
}

package io.github.ocpabdurrahim.schooltrack.data

import android.content.Context
import android.content.SharedPreferences
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import com.google.android.gms.tasks.Task
import com.google.firebase.firestore.FirebaseFirestoreException
import java.io.IOException
import java.util.Locale
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONArray
import org.json.JSONObject

enum class OfflineOpType {
    COLLECT_PAYMENT,
    MARK_RECEIPT_PAID,
    CREATE_STUDENT,
}

data class OfflineOp(
    val id: String,
    val schoolId: String,
    val type: OfflineOpType,
    val label: String,
    val createdAtMs: Long,
    val payloadJson: String,
)

internal data class CollectPaymentPayload(
    val studentId: String,
    val studentName: String,
    val className: String,
    val section: String,
    val rollNo: Long,
    val lines: List<PaymentLine>,
    val method: String,
    val paymentDate: String,
    val remarks: String?,
    val createdBy: String,
    val status: String,
)

internal data class MarkReceiptPaidPayload(
    val receiptNo: String,
    val method: String,
    val paymentDate: String,
    val remarks: String?,
    val paidBy: String,
)

internal data class CreateStudentPayload(
    val fullName: String,
    val fullNameBn: String? = null,
    val rollNo: Long,
    val regNo: String?,
    val classId: String,
    val className: String,
    val section: String,
    val groupName: String?,
    val religion: String?,
    val privilege: String?,
    val optionalSubjectId: String?,
    val gender: String?,
    val dob: String?,
    val fatherName: String?,
    val motherName: String?,
    val bloodGroup: String?,
    val mobileNo: String?,
    val session: String?,
    val status: String,
    val studentStatus: String?,
    val photoJpeg: String? = null,
    val photoBy: String? = null,
)

private fun JSONObject.optNullableString(key: String): String? {
    if (!has(key) || isNull(key)) return null
    return optString(key, "").takeIf { it.isNotEmpty() }
}

private fun JSONObject.putNullable(key: String, value: String?): JSONObject {
    if (value == null) put(key, JSONObject.NULL) else put(key, value)
    return this
}

/**
 * Pure JSON codec for [OfflineOp] and its operation payloads. Kept free of
 * Android framework calls so it can be unit-tested on the JVM.
 */
object OfflineOutboxCodec {
    fun encodeOps(ops: List<OfflineOp>): String {
        val arr = JSONArray()
        for (op in ops) {
            arr.put(
                JSONObject()
                    .put("id", op.id)
                    .put("schoolId", op.schoolId)
                    .put("type", op.type.name)
                    .put("label", op.label)
                    .put("createdAtMs", op.createdAtMs)
                    .put("payloadJson", op.payloadJson),
            )
        }
        return arr.toString()
    }

    fun decodeOps(raw: String?): List<OfflineOp> {
        if (raw.isNullOrBlank()) return emptyList()
        return runCatching {
            val arr = JSONArray(raw)
            buildList(arr.length()) {
                for (i in 0 until arr.length()) {
                    val o = arr.optJSONObject(i) ?: continue
                    val id = o.optString("id", "")
                    val schoolId = o.optString("schoolId", "")
                    val typeName = o.optString("type", "")
                    val type = runCatching { OfflineOpType.valueOf(typeName) }.getOrNull() ?: continue
                    val label = o.optString("label", "")
                    val createdAtMs = o.optLong("createdAtMs", 0L)
                    val payloadJson = o.optString("payloadJson", "")
                    if (id.isNotBlank() && schoolId.isNotBlank() && payloadJson.isNotBlank()) {
                        add(OfflineOp(id, schoolId, type, label, createdAtMs, payloadJson))
                    }
                }
            }
        }.getOrDefault(emptyList())
    }

    internal fun encodeCollectPayment(p: CollectPaymentPayload): String {
        val linesArr = JSONArray()
        for (l in p.lines) {
            val obj = JSONObject()
                .put("feeHeadId", l.feeHeadId)
                .put("headName", l.headName)
                .put("sessionYear", l.sessionYear)
                .put("periodLabel", l.periodLabel)
                .put("grossAmount", l.grossAmount)
                .put("discountAmount", l.discountAmount)
                .put("amountPaid", l.amountPaid)
                .put("pendingDiscount", l.pendingDiscount)
            if (l.billedAmount != null) obj.put("billedAmount", l.billedAmount)
            linesArr.put(obj)
        }
        return JSONObject()
            .put("studentId", p.studentId)
            .put("studentName", p.studentName)
            .put("className", p.className)
            .put("section", p.section)
            .put("rollNo", p.rollNo)
            .put("lines", linesArr)
            .put("method", p.method)
            .put("paymentDate", p.paymentDate)
            .putNullable("remarks", p.remarks)
            .put("createdBy", p.createdBy)
            .put("status", p.status)
            .toString()
    }

    internal fun decodeCollectPayment(raw: String): CollectPaymentPayload {
        val o = JSONObject(raw)
        val arr = o.optJSONArray("lines") ?: JSONArray()
        val lines = buildList(arr.length()) {
            for (i in 0 until arr.length()) {
                val lo = arr.optJSONObject(i) ?: continue
                add(
                    PaymentLine(
                        feeHeadId = lo.optString("feeHeadId", ""),
                        headName = lo.optString("headName", ""),
                        sessionYear = lo.optString("sessionYear", ""),
                        periodLabel = lo.optString("periodLabel", ""),
                        grossAmount = lo.optDouble("grossAmount", 0.0),
                        discountAmount = lo.optDouble("discountAmount", 0.0),
                        amountPaid = lo.optDouble("amountPaid", 0.0),
                        billedAmount = if (lo.has("billedAmount") && !lo.isNull("billedAmount")) {
                            lo.optDouble("billedAmount", 0.0)
                        } else {
                            null
                        },
                        pendingDiscount = lo.optDouble("pendingDiscount", 0.0),
                    ),
                )
            }
        }
        return CollectPaymentPayload(
            studentId = o.optString("studentId", ""),
            studentName = o.optString("studentName", ""),
            className = o.optString("className", ""),
            section = o.optString("section", ""),
            rollNo = o.optLong("rollNo", 0L),
            lines = lines,
            method = o.optString("method", "Cash"),
            paymentDate = o.optString("paymentDate", ""),
            remarks = o.optNullableString("remarks"),
            createdBy = o.optString("createdBy", ""),
            status = o.optString("status", "PAID"),
        )
    }

    internal fun encodeMarkReceiptPaid(p: MarkReceiptPaidPayload): String = JSONObject()
        .put("receiptNo", p.receiptNo)
        .put("method", p.method)
        .put("paymentDate", p.paymentDate)
        .putNullable("remarks", p.remarks)
        .put("paidBy", p.paidBy)
        .toString()

    internal fun decodeMarkReceiptPaid(raw: String): MarkReceiptPaidPayload {
        val o = JSONObject(raw)
        return MarkReceiptPaidPayload(
            receiptNo = o.optString("receiptNo", ""),
            method = o.optString("method", "Cash"),
            paymentDate = o.optString("paymentDate", ""),
            remarks = o.optNullableString("remarks"),
            paidBy = o.optString("paidBy", ""),
        )
    }

    internal fun encodeCreateStudent(p: CreateStudentPayload): String = JSONObject()
        .put("fullName", p.fullName)
        .putNullable("fullNameBn", p.fullNameBn)
        .put("rollNo", p.rollNo)
        .putNullable("regNo", p.regNo)
        .put("classId", p.classId)
        .put("className", p.className)
        .put("section", p.section)
        .putNullable("groupName", p.groupName)
        .putNullable("religion", p.religion)
        .putNullable("privilege", p.privilege)
        .putNullable("optionalSubjectId", p.optionalSubjectId)
        .putNullable("gender", p.gender)
        .putNullable("dob", p.dob)
        .putNullable("fatherName", p.fatherName)
        .putNullable("motherName", p.motherName)
        .putNullable("bloodGroup", p.bloodGroup)
        .putNullable("mobileNo", p.mobileNo)
        .putNullable("session", p.session)
        .put("status", p.status)
        .putNullable("studentStatus", p.studentStatus)
        .putNullable("photoJpeg", p.photoJpeg)
        .putNullable("photoBy", p.photoBy)
        .toString()

    internal fun decodeCreateStudent(raw: String): CreateStudentPayload {
        val o = JSONObject(raw)
        return CreateStudentPayload(
            fullName = o.optString("fullName", ""),
            fullNameBn = o.optNullableString("fullNameBn"),
            rollNo = o.optLong("rollNo", 0L),
            regNo = o.optNullableString("regNo"),
            classId = o.optString("classId", ""),
            className = o.optString("className", ""),
            section = o.optString("section", ""),
            groupName = o.optNullableString("groupName"),
            religion = o.optNullableString("religion"),
            privilege = o.optNullableString("privilege"),
            optionalSubjectId = o.optNullableString("optionalSubjectId"),
            gender = o.optNullableString("gender"),
            dob = o.optNullableString("dob"),
            fatherName = o.optNullableString("fatherName"),
            motherName = o.optNullableString("motherName"),
            bloodGroup = o.optNullableString("bloodGroup"),
            mobileNo = o.optNullableString("mobileNo"),
            session = o.optNullableString("session"),
            status = o.optString("status", "A"),
            studentStatus = o.optNullableString("studentStatus"),
            photoJpeg = o.optNullableString("photoJpeg"),
            photoBy = o.optNullableString("photoBy"),
        )
    }

    internal fun isTransientFirestoreCode(codeName: String?): Boolean =
        codeName == "UNAVAILABLE" || codeName == "DEADLINE_EXCEEDED"

    internal fun toPreviewPayment(id: String, p: CollectPaymentPayload): Payment {
        val isUnpaid = p.status.equals("UNPAID", ignoreCase = true)
        val billed = kotlin.math.round(p.lines.sumOf { it.amountPaid } * 100.0) / 100.0
        val mappedLines = if (isUnpaid) {
            p.lines.map { l ->
                l.copy(
                    discountAmount = 0.0,
                    amountPaid = 0.0,
                    billedAmount = l.amountPaid,
                    pendingDiscount = l.discountAmount,
                )
            }
        } else {
            p.lines
        }
        return Payment(
            receiptNo = id,
            studentId = p.studentId,
            studentName = p.studentName,
            classLabel = formatClassLabel(p.className, p.section),
            rollNo = p.rollNo,
            paymentDate = p.paymentDate,
            totalAmount = if (isUnpaid) 0.0 else billed,
            method = p.method,
            remarks = p.remarks,
            lines = mappedLines,
            createdBy = p.createdBy,
            status = if (isUnpaid) "UNPAID" else "PAID",
        )
    }
}

/**
 * Coordinates offline connectivity detection, Firestore pending write tracking,
 * and a persistent FIFO outbox for server-transactional actions (fee receipt
 * numbering and student ID counters) that cannot execute inside Firestore's
 * offline SDK transaction handler.
 */
object OfflineSync {
    private const val PREFS = "schooltrack.offline.outbox"
    private const val KEY_ALL_OPS = "ops.json"

    private val seq = AtomicInteger(0)
    private val syncMutex = Mutex()

    @Volatile
    private var prefs: SharedPreferences? = null

    @Volatile
    private var scope: CoroutineScope? = null

    @Volatile
    private var initialized = false

    private val _isOnline = MutableStateFlow(true)
    val isOnline: StateFlow<Boolean> = _isOnline.asStateFlow()

    private val _isSyncing = MutableStateFlow(false)
    val isSyncing: StateFlow<Boolean> = _isSyncing.asStateFlow()

    private val _pendingOps = MutableStateFlow<List<OfflineOp>>(emptyList())
    val pendingOps: StateFlow<List<OfflineOp>> = _pendingOps.asStateFlow()

    private val _firestorePendingCount = MutableStateFlow(0)
    val firestorePendingCount: StateFlow<Int> = _firestorePendingCount.asStateFlow()

    private val _lastError = MutableStateFlow<String?>(null)
    val lastError: StateFlow<String?> = _lastError.asStateFlow()

    private var allStoredOps: MutableList<OfflineOp> = mutableListOf()

    fun currentlyOnline(): Boolean = _isOnline.value

    fun init(appContext: Context, appScope: CoroutineScope) {
        if (initialized) return
        initialized = true
        val ctx = appContext.applicationContext
        scope = appScope
        prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        allStoredOps = OfflineOutboxCodec.decodeOps(prefs?.getString(KEY_ALL_OPS, null)).toMutableList()
        refreshPendingFlow()

        val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
        if (cm != null) {
            _isOnline.value = checkActiveNetwork(cm)
            runCatching {
                cm.registerDefaultNetworkCallback(
                    object : ConnectivityManager.NetworkCallback() {
                        override fun onAvailable(network: Network) {
                            updateOnlineState(cm)
                        }

                        override fun onLost(network: Network) {
                            updateOnlineState(cm)
                        }

                        override fun onCapabilitiesChanged(
                            network: Network,
                            capabilities: NetworkCapabilities,
                        ) {
                            updateOnlineState(cm)
                        }
                    },
                )
            }
        }
        if (_isOnline.value && _pendingOps.value.isNotEmpty()) {
            triggerSync()
        }
    }

    private fun checkActiveNetwork(cm: ConnectivityManager): Boolean {
        val net = cm.activeNetwork ?: return false
        val caps = cm.getNetworkCapabilities(net) ?: return false
        return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    }

    private fun updateOnlineState(cm: ConnectivityManager) {
        val wasOnline = _isOnline.value
        val nowOnline = checkActiveNetwork(cm)
        _isOnline.value = nowOnline
        if (!wasOnline && nowOnline) {
            triggerSync()
        }
    }

    fun refreshSchool() {
        refreshPendingFlow()
        if (_isOnline.value && _pendingOps.value.isNotEmpty()) {
            triggerSync()
        }
    }

    fun trackWrite(task: Task<Void>) {
        if (task.isComplete) return
        _firestorePendingCount.update { it + 1 }
        task.addOnCompleteListener {
            _firestorePendingCount.update { cur -> maxOf(0, cur - 1) }
        }
    }

    fun triggerSync() {
        scope?.launch(Dispatchers.IO) {
            syncNow()
        }
    }

    fun clearError() {
        _lastError.value = null
    }

    fun removeOp(id: String) {
        synchronized(this) {
            allStoredOps.removeAll { it.id == id }
            persistOpsLocked()
        }
    }

    internal fun enqueueCollectPayment(
        student: StudentDetail,
        lines: List<PaymentLine>,
        method: String,
        paymentDate: String,
        remarks: String?,
        createdBy: String,
        status: String,
    ): String {
        val ts = System.currentTimeMillis()
        val id = "OFFLINE-$ts-${seq.incrementAndGet()}"
        val total = kotlin.math.round(lines.sumOf { it.amountPaid } * 100.0) / 100.0
        val payload = CollectPaymentPayload(
            studentId = student.studentId,
            studentName = student.fullName,
            className = student.className,
            section = student.section,
            rollNo = student.rollNo,
            lines = lines,
            method = method,
            paymentDate = paymentDate,
            remarks = remarks,
            createdBy = createdBy,
            status = status,
        )
        val kind = if (status == "UNPAID") "Challan" else "Fee receipt"
        val amtText = String.format(Locale.UK, "৳%.0f", total)
        val op = OfflineOp(
            id = id,
            schoolId = Schools.id,
            type = OfflineOpType.COLLECT_PAYMENT,
            label = "$kind • ${student.fullName} ($amtText)",
            createdAtMs = ts,
            payloadJson = OfflineOutboxCodec.encodeCollectPayment(payload),
        )
        appendOp(op)
        return id
    }

    internal fun markOfflineChallanPaid(
        tempReceiptId: String,
        method: String,
        paymentDate: String,
        remarks: String?,
        paidBy: String,
    ): Payment? {
        synchronized(this) {
            val idx = allStoredOps.indexOfFirst {
                it.id == tempReceiptId && it.type == OfflineOpType.COLLECT_PAYMENT
            }
            if (idx < 0) return null
            val existing = allStoredOps[idx]
            val p = OfflineOutboxCodec.decodeCollectPayment(existing.payloadJson)
            val updated = p.copy(
                status = "PAID",
                method = method,
                paymentDate = paymentDate,
                remarks = remarks?.trim()?.takeIf { it.isNotEmpty() } ?: p.remarks,
                createdBy = paidBy.ifBlank { p.createdBy },
            )
            val total = kotlin.math.round(updated.lines.sumOf { it.amountPaid } * 100.0) / 100.0
            val amtText = String.format(Locale.UK, "৳%.0f", total)
            allStoredOps[idx] = existing.copy(
                label = "Fee receipt • ${updated.studentName} ($amtText)",
                payloadJson = OfflineOutboxCodec.encodeCollectPayment(updated),
            )
            persistOpsLocked()
            return OfflineOutboxCodec.toPreviewPayment(tempReceiptId, updated)
        }
    }

    internal fun enqueueMarkReceiptPaid(
        receiptNo: String,
        method: String,
        paymentDate: String,
        remarks: String?,
        paidBy: String,
    ) {
        val ts = System.currentTimeMillis()
        val id = "OFFLINE-PAY-$ts-${seq.incrementAndGet()}"
        val payload = MarkReceiptPaidPayload(
            receiptNo = receiptNo,
            method = method,
            paymentDate = paymentDate,
            remarks = remarks,
            paidBy = paidBy,
        )
        synchronized(this) {
            // Avoid queuing duplicate settlement requests for the same receipt.
            allStoredOps.removeAll {
                it.schoolId == Schools.id &&
                    it.type == OfflineOpType.MARK_RECEIPT_PAID &&
                    OfflineOutboxCodec.decodeMarkReceiptPaid(it.payloadJson).receiptNo == receiptNo
            }
            allStoredOps.add(
                OfflineOp(
                    id = id,
                    schoolId = Schools.id,
                    type = OfflineOpType.MARK_RECEIPT_PAID,
                    label = "Mark paid • $receiptNo",
                    createdAtMs = ts,
                    payloadJson = OfflineOutboxCodec.encodeMarkReceiptPaid(payload),
                ),
            )
            persistOpsLocked()
        }
    }

    internal fun enqueueCreateStudent(
        s: StudentDetail,
        classes: List<ClassRow>,
    ): String {
        val ts = System.currentTimeMillis()
        val id = "OFFLINE-STU-$ts-${seq.incrementAndGet()}"
        val cls = classes.firstOrNull { it.classId == s.classId }
        val payload = CreateStudentPayload(
            fullName = s.fullName.trim(),
            fullNameBn = s.fullNameBn?.trim()?.ifBlank { null },
            rollNo = s.rollNo,
            regNo = s.regNo,
            classId = s.classId,
            className = cls?.className ?: s.className,
            section = cls?.section ?: s.section,
            groupName = s.groupName,
            religion = s.religion,
            privilege = normalPrivilege(s.privilege),
            optionalSubjectId = s.optionalSubjectId,
            gender = s.gender,
            dob = s.dob,
            fatherName = s.fatherName,
            motherName = s.motherName,
            bloodGroup = s.bloodGroup,
            mobileNo = s.mobileNo,
            session = s.session?.trim(),
            status = s.status,
            studentStatus = normalStudentStatus(s.status, s.studentStatus),
        )
        appendOp(
            OfflineOp(
                id = id,
                schoolId = Schools.id,
                type = OfflineOpType.CREATE_STUDENT,
                label = "New student • ${payload.fullName}",
                createdAtMs = ts,
                payloadJson = OfflineOutboxCodec.encodeCreateStudent(payload),
            ),
        )
        return id
    }

    internal fun attachPendingStudentPhoto(tempStudentId: String, jpeg: String, uploadedBy: String) {
        synchronized(this) {
            val idx = allStoredOps.indexOfFirst {
                it.id == tempStudentId && it.type == OfflineOpType.CREATE_STUDENT
            }
            if (idx < 0) return
            val existing = allStoredOps[idx]
            val p = OfflineOutboxCodec.decodeCreateStudent(existing.payloadJson)
            allStoredOps[idx] = existing.copy(
                payloadJson = OfflineOutboxCodec.encodeCreateStudent(
                    p.copy(photoJpeg = jpeg, photoBy = uploadedBy),
                ),
            )
            persistOpsLocked()
        }
    }

    fun getOfflinePaymentPreview(receiptNo: String): Payment? {
        if (!receiptNo.startsWith("OFFLINE-")) return null
        val op = synchronized(this) {
            allStoredOps.firstOrNull {
                it.id == receiptNo && it.type == OfflineOpType.COLLECT_PAYMENT
            }
        } ?: return null
        val payload = runCatching { OfflineOutboxCodec.decodeCollectPayment(op.payloadJson) }.getOrNull()
            ?: return null
        return OfflineOutboxCodec.toPreviewPayment(op.id, payload)
    }

    fun offlinePaymentsForStudent(studentId: String): List<Payment> {
        val sid = Schools.id
        val ops = synchronized(this) {
            allStoredOps.filter { it.schoolId == sid && it.type == OfflineOpType.COLLECT_PAYMENT }
        }
        return ops.mapNotNull { op ->
            runCatching {
                val payload = OfflineOutboxCodec.decodeCollectPayment(op.payloadJson)
                if (payload.studentId == studentId) {
                    OfflineOutboxCodec.toPreviewPayment(op.id, payload)
                } else {
                    null
                }
            }.getOrNull()
        }
    }

    internal fun pendingMarkPaidFor(receiptNo: String): MarkReceiptPaidPayload? {
        val sid = Schools.id
        val op = synchronized(this) {
            allStoredOps.firstOrNull {
                it.schoolId == sid &&
                    it.type == OfflineOpType.MARK_RECEIPT_PAID &&
                    runCatching {
                        OfflineOutboxCodec.decodeMarkReceiptPaid(it.payloadJson).receiptNo == receiptNo
                    }.getOrDefault(false)
            }
        } ?: return null
        return runCatching { OfflineOutboxCodec.decodeMarkReceiptPaid(op.payloadJson) }.getOrNull()
    }

    suspend fun syncNow(): Boolean = syncMutex.withLock {
        if (!currentlyOnline()) return false
        val currentSchoolId = Schools.id
        val snapshot = synchronized(this) {
            allStoredOps.filter { it.schoolId == currentSchoolId }
        }
        if (snapshot.isEmpty()) return true

        _isSyncing.value = true
        _lastError.value = null
        val fees = FeesRepository()
        val admin = AdminRepository()
        val photos = PhotosRepository()
        var allSucceeded = true

        try {
            for (op in snapshot) {
                if (!currentlyOnline()) {
                    allSucceeded = false
                    break
                }
                try {
                    when (op.type) {
                        OfflineOpType.COLLECT_PAYMENT -> {
                            val p = OfflineOutboxCodec.decodeCollectPayment(op.payloadJson)
                            val stubStudent = StudentDetail(
                                studentId = p.studentId,
                                fullName = p.studentName,
                                rollNo = p.rollNo,
                                regNo = null,
                                classId = "",
                                className = p.className,
                                section = p.section,
                                groupName = null,
                                religion = null,
                                gender = null,
                                dob = null,
                                fatherName = null,
                                motherName = null,
                                bloodGroup = null,
                                mobileNo = null,
                                status = "A",
                            )
                            fees.collectPaymentOnServer(
                                student = stubStudent,
                                lines = p.lines,
                                method = p.method,
                                paymentDate = p.paymentDate,
                                remarks = p.remarks,
                                createdBy = p.createdBy,
                                status = p.status,
                            )
                        }

                        OfflineOpType.MARK_RECEIPT_PAID -> {
                            val p = OfflineOutboxCodec.decodeMarkReceiptPaid(op.payloadJson)
                            try {
                                fees.markReceiptPaidOnServer(
                                    receiptNo = p.receiptNo,
                                    method = p.method,
                                    paymentDate = p.paymentDate,
                                    remarks = p.remarks,
                                    paidBy = p.paidBy,
                                )
                            } catch (e: IllegalStateException) {
                                // Already paid or deleted on server: drop so it doesn't stall newer items.
                                if (e.message?.contains("already paid", ignoreCase = true) != true &&
                                    e.message?.contains("not found", ignoreCase = true) != true
                                ) {
                                    throw e
                                }
                            }
                        }

                        OfflineOpType.CREATE_STUDENT -> {
                            val p = OfflineOutboxCodec.decodeCreateStudent(op.payloadJson)
                            val stub = StudentDetail(
                                studentId = "",
                                fullName = p.fullName,
                                rollNo = p.rollNo,
                                regNo = p.regNo,
                                classId = p.classId,
                                className = p.className,
                                section = p.section,
                                groupName = p.groupName,
                                religion = p.religion,
                                gender = p.gender,
                                dob = p.dob,
                                fatherName = p.fatherName,
                                motherName = p.motherName,
                                bloodGroup = p.bloodGroup,
                                mobileNo = p.mobileNo,
                                status = p.status,
                                privilege = p.privilege,
                                optionalSubjectId = p.optionalSubjectId,
                                studentStatus = p.studentStatus,
                                session = p.session,
                                fullNameBn = p.fullNameBn,
                            )
                            val realId = admin.saveStudentOnServer(stub, emptyList())
                            if (!p.photoJpeg.isNullOrBlank()) {
                                runCatching {
                                    photos.save(realId, p.photoJpeg, p.photoBy.orEmpty())
                                }
                            }
                        }
                    }
                    removeOp(op.id)
                } catch (e: Exception) {
                    if (isNetworkError(e)) {
                        allSucceeded = false
                        break
                    }
                    _lastError.value = "${op.label}: ${e.message ?: "Sync failed"}"
                    allSucceeded = false
                    break
                }
            }
        } finally {
            _isSyncing.value = false
        }
        allSucceeded
    }

    fun isNetworkError(error: Throwable?): Boolean {
        var cur: Throwable? = error
        var depth = 0
        while (cur != null && depth < 8) {
            if (cur is FirebaseFirestoreException) {
                return OfflineOutboxCodec.isTransientFirestoreCode(cur.code.name)
            }
            if (cur is IOException) return true
            val msg = cur.message.orEmpty()
            if (msg.contains("offline", ignoreCase = true) ||
                msg.contains("unavailable", ignoreCase = true) ||
                msg.contains("unable to resolve host", ignoreCase = true) ||
                msg.contains("failed to connect", ignoreCase = true)
            ) {
                return true
            }
            cur = cur.cause
            depth++
        }
        return false
    }

    private fun appendOp(op: OfflineOp) {
        synchronized(this) {
            allStoredOps.add(op)
            persistOpsLocked()
        }
    }

    private fun persistOpsLocked() {
        prefs?.edit()?.putString(KEY_ALL_OPS, OfflineOutboxCodec.encodeOps(allStoredOps))?.apply()
        refreshPendingFlow()
    }

    private fun refreshPendingFlow() {
        val sid = Schools.id
        _pendingOps.value = allStoredOps.filter { it.schoolId == sid }
    }
}

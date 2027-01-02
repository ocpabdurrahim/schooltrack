package io.github.ocpabdurrahim.schooltrack.data

import com.google.android.gms.tasks.Task
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.FirebaseFirestore
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeoutOrNull


/**
 * Development only. With -PuseEmulators=true the app talks to the Firebase
 * emulators running on the developer's machine, so a half-finished screen can
 * never write to the school's real records. Must be called before anything
 * touches Firestore.
 *
 * The host defaults to 10.0.2.2 -- the development machine as seen from an
 * ANDROID EMULATOR. A real phone cannot reach that address: build with
 * -PemulatorHost=<this machine's LAN IP> and make sure the emulators are
 * listening on 0.0.0.0 rather than loopback.
 */
object Emulators {
    private val wired = mutableSetOf<String>()

    /**
     * Wired PER FirebaseApp, not once for the process: each school has its own
     * app now, and an app that was never pointed at the emulators would quietly
     * talk to that school's real records instead -- which is the exact accident
     * this object exists to prevent.
     */
    fun wire(app: com.google.firebase.FirebaseApp) {
        if (!io.github.ocpabdurrahim.schooltrack.BuildConfig.USE_EMULATORS) return
        if (!wired.add(app.name)) return
        val host = io.github.ocpabdurrahim.schooltrack.BuildConfig.EMULATOR_HOST
        FirebaseAuth.getInstance(app).useEmulator(host, 9099)
        FirebaseFirestore.getInstance(app).useEmulator(host, 8080)
    }
}

/** Who the signed-in person is. Mirrors the web app's Access union. */
sealed interface Access {
    data object Loading : Access
    data object SignedOut : Access
    data class Staff(
        val role: String,
        val name: String,
        val email: String,
        /** A TEACHER's papers, each "classId|subjectId". See Teaching.kt. */
        val teaches: List<String> = emptyList(),
    ) : Access
    data class Guardian(val name: String, val email: String, val studentIds: List<String>) : Access
    data class None(val email: String) : Access
}

// Attendance is NOT a plain role check any more: a register belongs to the
// section's class teacher, so the question needs a section to answer. See
// `canMarkRegister()` in ClassTeacher.kt. The old role-only property lived
// here and was deliberately removed rather than left to be reached for.

val Access.isAdmin: Boolean
    get() = this is Access.Staff && (role == "ADMIN" || role == "HEAD_TEACHER")

/** Removing a user stays with ADMIN; HEAD_TEACHER is admin otherwise. */
val Access.isFullAdmin: Boolean
    get() = this is Access.Staff && role == "ADMIN"

val Access.isClassTeacherRole: Boolean
    get() = this is Access.Staff && role == "CLASS_TEACHER"

fun roleLabel(role: String): String = when (role) {
    "ADMIN" -> "Administrator"
    "HEAD_TEACHER" -> "Head Teacher"
    "CLASS_TEACHER" -> "Class Teacher"
    "TEACHER" -> "Teacher"
    "ACCOUNTS" -> "Accounts"
    "OFFICE" -> "Office"
    else -> role
}

/** Student records are the office's work as much as the head's — the rules
 *  allow ADMIN and OFFICE to write them school-wide, while CLASS_TEACHER may
 *  add and edit students in their assigned class only. */
val Access.canEditStudents: Boolean
    get() = this is Access.Staff && (role == "ADMIN" || role == "HEAD_TEACHER" || role == "OFFICE")

val Access.canAddOrEditStudents: Boolean
    get() = this is Access.Staff && (role == "ADMIN" || role == "HEAD_TEACHER" || role == "OFFICE" || role == "CLASS_TEACHER")

/** Fee collection and class-level dues/receipts: ADMIN, ACCOUNTS, and CLASS_TEACHER. */
val Access.canCollectFees: Boolean
    get() = this is Access.Staff && (role == "ADMIN" || role == "HEAD_TEACHER" || role == "ACCOUNTS" || role == "CLASS_TEACHER")

/** School-wide financial reports, expenses, and cash snapshots: ADMIN and ACCOUNTS only. */
val Access.canSeeFinance: Boolean
    get() = this is Access.Staff && (role == "ADMIN" || role == "HEAD_TEACHER" || role == "ACCOUNTS")

/** Minimal Task -> coroutine bridge, so no extra dependency is needed for it. */
suspend fun <T> Task<T>.await(): T = suspendCancellableCoroutine { cont ->
    addOnSuccessListener { cont.resume(it) }
    addOnFailureListener { cont.resumeWithException(it) }
}

/**
 * Awaits a Firestore write [Task] safely when offline:
 * - Firestore writes hit the local disk cache synchronously before returning the
 *   Task, so returning when offline lets the UI proceed immediately while
 *   [OfflineSync.trackWrite] keeps count until the server acknowledges it.
 * - When online, briefly awaits (up to [timeoutMs]) so immediate rejections
 *   such as PERMISSION_DENIED still surface to the caller; if the connection
 *   drops mid-write or times out, it falls back cleanly to local persistence.
 */
suspend fun Task<Void>.awaitWrite(timeoutMs: Long = 2_500L) {
    OfflineSync.trackWrite(this)
    if (!OfflineSync.currentlyOnline()) return
    withTimeoutOrNull(timeoutMs) {
        await()
    }
}

class AccessRepository(
    private val auth: FirebaseAuth = Schools.auth,
    private val db: FirebaseFirestore = Schools.db,
) {
    private fun school() = db.collection("schools").document(Schools.id)

    /**
     * Resolves access the same way the rules do: staff first, then guardian,
     * then nobody.
     *
     * EACH LOOKUP IS TRIED SEPARATELY. A guardian is not permitted to read
     * `members` at all, and letting that refusal escape would end the chain
     * before the guardian lookup ran — every parent would be told they have no
     * access. In a rules-protected app a denial is often a normal answer.
     */
    suspend fun resolve(): Access {
        val user = auth.currentUser ?: return Access.SignedOut
        val email = user.email?.lowercase().orEmpty()
        if (email.isEmpty()) return Access.None("")

        suspend fun read(collection: String): DocumentSnapshot? = try {
            school().collection(collection).document(email).get().await()
        } catch (_: Exception) {
            null   // denied: this person is simply not that kind of user
        }

        staffFrom(read("members"), email)?.let { return it }

        read("guardians")?.takeIf { it.exists() }?.let { d ->
            val deleted = d.getBoolean("deleted") ?: false
            if (d.getBoolean("active") == true && !deleted) {
                @Suppress("UNCHECKED_CAST")
                val ids = (d.get("studentIds") as? List<String>).orEmpty()
                return Access.Guardian(d.getString("name") ?: email, email, ids)
            }
        }

        return Access.None(email)
    }

    /**
     * The ONE reading of a member document, so `resolve` and `watchStaff`
     * cannot drift apart.
     *
     * Null means "not a serving member of staff" — the document is missing,
     * or it says inactive or deleted. `resolve` then carries on to look for a
     * guardian, exactly as it did when this was written out inline.
     */
    private fun staffFrom(d: DocumentSnapshot?, email: String): Access.Staff? {
        if (d == null || !d.exists()) return null
        val active = d.getBoolean("active") ?: false
        val deleted = d.getBoolean("deleted") ?: false
        if (!active || deleted) return null
        @Suppress("UNCHECKED_CAST")
        return Access.Staff(
            role = d.getString("role").orEmpty(),
            name = d.getString("name") ?: email,
            email = email,
            teaches = (d.get("teaches") as? List<String>).orEmpty(),
        )
    }

    /**
     * The member document, watched. Mirrors the web app's `onSnapshot` in
     * auth.tsx.
     *
     * Access used to be read once at sign-in, which was fine while the record
     * only said yes or no. It now carries `teaches`, so an administrator
     * giving a teacher a paper while that teacher had the app open changed
     * nothing until the app was restarted — the teacher would be told they
     * had no papers while watching the assignment being made.
     *
     * STAFF ONLY. A guardian may not read `members` at all, so pointing a
     * listener there would produce nothing but a refusal. Losing access takes
     * effect at once too, rather than at the next start.
     */
    fun watchStaff(email: String): Flow<Access> = callbackFlow {
        val registration = school().collection("members").document(email)
            .addSnapshotListener { snap, error ->
                // A refusal on the listener is not a reason to throw somebody
                // out: they are signed in and already resolved. Leave them as
                // they are. Same for a document that has gone — the app only
                // ever marks a member `deleted`, which is handled below.
                if (error != null || snap == null || !snap.exists()) {
                    return@addSnapshotListener
                }
                trySend(staffFrom(snap, email) ?: Access.None(email))
            }
        awaitClose { registration.remove() }
    }

    /**
     * Signing in no longer needs a confirmed address.
     *
     * Staff accounts are made by an administrator inside the app, who hands
     * the password over (StaffAccounts.kt), so the school already vouches for
     * the person — and plenty of schools give staff an address that receives
     * no mail at all, which the old check locked out entirely. The rules were
     * changed to match on 11 December 2026: reach still comes only from the
     * member record, which only an administrator can write, so signing in
     * grants nothing by itself either way.
     *
     * There is no signUp here any more for the same reason: a school knows
     * who its teachers are, and strangers only ever filled the join queue.
     */
    suspend fun signIn(email: String, password: String) {
        auth.signInWithEmailAndPassword(email.trim().lowercase(), password).await()
    }

    /**
     * Email somebody a link to choose a new password for themselves.
     *
     * The only self-service left, and it has to exist: without it a school
     * that loses its one administrator password loses the school — see
     * Lockout.kt.
     */
    suspend fun sendPasswordReset(email: String) {
        auth.sendPasswordResetEmail(email.trim().lowercase()).await()
    }

    fun signOut() = auth.signOut()

    fun isSignedIn() = auth.currentUser != null

    fun currentEmail(): String = auth.currentUser?.email?.trim()?.lowercase().orEmpty()
}

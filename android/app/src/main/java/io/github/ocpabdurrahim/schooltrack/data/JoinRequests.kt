package io.github.ocpabdurrahim.schooltrack.data

import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import kotlinx.coroutines.tasks.await

/**
 * Asking to be let in. Mirrors the web app's data/joinrequests.ts.
 *
 * A new teacher makes their own account, confirms their address, and leaves
 * a request here. An administrator then approves it with one press, instead
 * of retyping an email they were sent on paper.
 *
 * THE REQUEST GRANTS NOTHING. Access comes, as it always has, from
 * members/{email}, which only an administrator may write. This collection is
 * a queue of notes, and the rules pin every field of them: the asker's own
 * address as the id, their own address in the body, a name, a short note,
 * and a status that can only read PENDING when they write it. Nobody can
 * approve themselves, and nobody can name their own role.
 */

data class JoinRequest(
    val email: String,
    val name: String,
    /** In their own words: which classes and subjects they teach. */
    val note: String = "",
    val status: String = "PENDING",
)

const val JOIN_NAME_MAX = 80
const val JOIN_NOTE_MAX = 300

/**
 * What is wrong with this request, or "" if nothing is.
 *
 * The same limits the rules enforce, said in words rather than as a refusal.
 */
fun faultInRequest(name: String, note: String): String {
    val n = name.trim()
    return when {
        n.isEmpty() -> "Please give your name, so the school knows who is asking."
        n.length > JOIN_NAME_MAX -> "That name is too long — $JOIN_NAME_MAX letters at most."
        note.trim().length > JOIN_NOTE_MAX -> "Please keep it under $JOIN_NOTE_MAX letters."
        else -> ""
    }
}

class JoinRequestRepository(
    private val db: FirebaseFirestore = FirebaseFirestore.getInstance(),
    private val auth: FirebaseAuth = FirebaseAuth.getInstance(),
) {
    private fun queue() =
        db.collection("schools").document(SCHOOL_ID).collection("joinRequests")

    /**
     * Deliberately NOT AdminRepository.stamp, which drops empty strings: the
     * rules require `note is string`, so an empty note must be written as ""
     * rather than left out, or the whole request is refused.
     */
    private fun stamp(d: Map<String, Any?>) = d + ("updatedAt" to FieldValue.serverTimestamp())

    /** Whether the signed-in person has confirmed the address they used. */
    fun addressConfirmed(): Boolean = auth.currentUser?.isEmailVerified == true

    suspend fun ask(email: String, name: String, note: String) {
        val id = email.trim().lowercase()
        queue().document(id).set(
            stamp(
                mapOf(
                    "email" to id,
                    "name" to name.trim(),
                    "note" to note.trim(),
                    "status" to "PENDING",
                ),
            ),
        ).await()
    }

    /** Their own request, so the screen can say "still waiting" rather than ask twice. */
    suspend fun mine(email: String): JoinRequest? = try {
        val d = queue().document(email.trim().lowercase()).get().await()
        if (!d.exists()) {
            null
        } else {
            JoinRequest(
                email = d.id,
                name = d.getString("name") ?: d.id,
                note = d.getString("note") ?: "",
                status = d.getString("status") ?: "PENDING",
            )
        }
    } catch (_: Exception) {
        null // not signed in, or not theirs: the screen simply offers the form
    }

    suspend fun list(): List<JoinRequest> =
        queue().get().await().documents.map {
            JoinRequest(
                email = it.id,
                name = it.getString("name") ?: it.id,
                note = it.getString("note") ?: "",
                status = it.getString("status") ?: "PENDING",
            )
        }.sortedBy { it.name.lowercase() }

    /** Turned down, but kept: otherwise the same person asks again every week. */
    suspend fun decline(email: String) {
        queue().document(email).set(
            stamp(mapOf("status" to "DECLINED")),
            com.google.firebase.firestore.SetOptions.merge(),
        ).await()
    }

    /** Once they are a member the note has done its job. */
    suspend fun remove(email: String) {
        queue().document(email).delete().await()
    }
}

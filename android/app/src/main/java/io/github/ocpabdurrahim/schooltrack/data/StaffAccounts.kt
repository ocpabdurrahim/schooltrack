package io.github.ocpabdurrahim.schooltrack.data

import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseAuthUserCollisionException
import com.google.firebase.auth.FirebaseAuthWeakPasswordException

/**
 * Making an account for somebody else, from inside the app.
 *
 * There is no "create this other person an account" call in the Firebase
 * client SDK. createUserWithEmailAndPassword signs the NEW user in, which
 * would sign the administrator straight out of their own session in the
 * middle of the screen they are working on. The way round it is a SECOND
 * FirebaseApp -- same project, its own auth instance, its own session --
 * made for the one call and deleted after. The administrator's own sign-in
 * lives on the default app and is never touched.
 *
 * Setting somebody else's password has no client-side equivalent at all:
 * that needs the Admin SDK on a server, which here would mean a billing plan
 * on every school's project. So the administrator sets the password ONCE,
 * when the account is made, and afterwards sends a reset link instead
 * (AccessRepository.sendPasswordReset).
 *
 * This file has a twin: web/src/data/staffaccounts.ts.
 */
object StaffAccounts {

    /**
     * Create the sign-in account. It grants nothing on its own: the member
     * record written next to it is what actually lets the person in.
     */
    suspend fun create(email: String, password: String) {
        // THE CHOSEN SCHOOL'S app, not the default one. Cloning the default
        // would have created uSkill's new teacher an account in Matkhola's
        // project: a sign-in that works, for a school it does not belong to,
        // and no error anywhere to say so.
        val primary = Schools.auth.app
        // A unique name, so two accounts made in the same moment cannot
        // collide with each other or with the default app.
        val name = "staff-" + System.nanoTime()
        val second = FirebaseApp.initializeApp(primary.applicationContext, primary.options, name)
        try {
            val secondAuth = FirebaseAuth.getInstance(second)
            if (io.github.ocpabdurrahim.schooltrack.BuildConfig.USE_EMULATORS) {
                secondAuth.useEmulator(
                    io.github.ocpabdurrahim.schooltrack.BuildConfig.EMULATOR_HOST,
                    9099,
                )
            }
            secondAuth.createUserWithEmailAndPassword(email.trim().lowercase(), password).await()
            secondAuth.signOut()
        } finally {
            // Even when the call failed: a half-made app would leak across
            // retries and the next attempt would fail on the name.
            second.delete()
        }
    }

    /** Firebase's failure, in words a school office can act on. */
    fun problemFor(e: Exception): String = when (e) {
        is FirebaseAuthUserCollisionException ->
            "There is already an account with that email — add them to the staff list instead."
        is FirebaseAuthWeakPasswordException ->
            "Pick a longer password — at least six characters."
        else ->
            "That account could not be created. Check the email address and the connection."
    }
}

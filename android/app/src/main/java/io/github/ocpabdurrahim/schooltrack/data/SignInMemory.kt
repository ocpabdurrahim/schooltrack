package io.github.ocpabdurrahim.schooltrack.data

import android.content.Context

/**
 * The one thing the sign-in screen remembers: which address signed in last.
 *
 * Not the password. That belongs in the phone's own vault, which is encrypted,
 * guarded by the screen lock and already built -- see ui/Autofill.kt, which
 * invites it in. A password kept in this app's SharedPreferences would travel
 * in device backups and would be readable by anything that gets file access,
 * and the account it unlocks can read every child in the school.
 *
 * The twin of web/src/data/signin.ts.
 */

private const val PREFS = "schooltrack"
private const val KEY = "signin.email"

/**
 * What is worth keeping out of what was typed: the address exactly as the app
 * itself would send it, or nothing at all.
 *
 * Pure, and the same rule as worthRemembering() on the web, so a teacher who
 * uses both does not get two different boxes filled in two different ways.
 */
fun worthRemembering(typed: String): String {
    val address = typed.trim().lowercase()
    return if (address.contains("@")) address else ""
}

/** The address to put in the box, or "" for a phone that has none. */
fun lastEmail(context: Context): String =
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, "").orEmpty()

/** Keep it, but only once it has actually worked. */
fun rememberEmail(context: Context, typed: String) {
    val address = worthRemembering(typed)
    if (address.isEmpty()) return
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        .edit().putString(KEY, address).apply()
}

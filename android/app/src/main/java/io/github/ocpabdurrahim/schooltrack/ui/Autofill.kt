@file:OptIn(ExperimentalComposeUiApi::class)

package io.github.ocpabdurrahim.schooltrack.ui

import android.view.autofill.AutofillManager
import androidx.compose.runtime.Composable
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.AutofillNode
import androidx.compose.ui.autofill.AutofillType
import androidx.compose.ui.composed
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalAutofill
import androidx.compose.ui.platform.LocalAutofillTree
import androidx.compose.ui.platform.LocalContext

/*
 * Letting the phone's password manager fill a box, and offer to save it.
 *
 * This is the whole of "remember my details" on Android, and it deliberately
 * remembers NOTHING itself. The password belongs in the keystore-backed vault
 * the phone already has -- Google Password Manager, or whichever the person
 * chose -- not in this app's own storage, where a file-level backup of the
 * handset would hand over an account that can read every child's record.
 * SchoolTrack keeps the email address and stops there; see SignInMemory.kt.
 *
 * WHY THE AWKWARD SHAPE: a text field says what it holds through a semantics
 * property, `contentType`, which arrived in Compose UI 1.8. This app is on the
 * 2024.12.01 bill of materials, which is 1.7.6, so the only way to say it is
 * the older autofill node: register the box in the tree, keep the framework
 * told where it is on screen, and ask for a fill when it takes focus.
 *
 * The experimental API is opted into for this FILE and goes no further: every
 * other file calls autofillEmail() or autofillPassword() and never names a
 * Compose autofill type. That is what makes this file disposable -- when the
 * bill of materials is raised past 1.8, delete it and put
 * `Modifier.semantics { contentType = ContentType.Username }` on the field
 * instead. Same idea, one line, not experimental.
 */

/**
 * Say that this box holds the person's address.
 *
 * Both kinds: a manager that filed this account under a username rather than
 * an email address still offers it.
 */
fun Modifier.autofillEmail(onFill: (String) -> Unit): Modifier =
    autofill(listOf(AutofillType.EmailAddress, AutofillType.Username), onFill)

/** Say that this box holds the password. */
fun Modifier.autofillPassword(onFill: (String) -> Unit): Modifier =
    autofill(listOf(AutofillType.Password), onFill)

private fun Modifier.autofill(
    types: List<AutofillType>,
    onFill: (String) -> Unit,
): Modifier = composed {
    val autofill = LocalAutofill.current
    val node = AutofillNode(autofillTypes = types, onFill = onFill)
    LocalAutofillTree.current += node

    this
        // The framework draws its sheet over the box, so it has to know where
        // the box actually is -- in window coordinates, not the parent's.
        .onGloballyPositioned { node.boundingBox = it.boundsInWindow() }
        .onFocusChanged { state ->
            autofill?.run {
                if (state.isFocused) requestAutofillForNode(node) else cancelAutofillForNode(node)
            }
        }
}

/**
 * Tell the framework the sign-in is finished, so it can offer to save.
 *
 * Without this the manager has filled boxes it never sees submitted: a browser
 * gets a form POST to notice, and a Compose screen gives it nothing. commit()
 * is that signal, and it is why the "Save password?" sheet appears at all.
 *
 * Call it only after the credentials were ACCEPTED. Committing on a failed
 * attempt is how password managers end up storing a typo.
 */
@Composable
fun rememberCommitAutofill(): () -> Unit {
    val context = LocalContext.current
    return {
        runCatching { context.getSystemService(AutofillManager::class.java)?.commit() }
        Unit
    }
}

package io.github.ocpabdurrahim.schooltrack.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import io.github.ocpabdurrahim.schooltrack.data.NoSchoolForAccount
import io.github.ocpabdurrahim.schooltrack.data.lastEmail
import io.github.ocpabdurrahim.schooltrack.data.rememberEmail
import kotlinx.coroutines.launch

@Composable
fun LoadingScreen() {
    Column(
        Modifier.fillMaxSize(),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) { CircularProgressIndicator() }
}

@Composable
fun SignInScreen(
    onSignIn: suspend (String, String) -> Unit,
    onForgot: suspend (String) -> Unit,
) {
    val context = LocalContext.current
    val commitAutofill = rememberCommitAutofill()
    // Whoever signed in on this phone last. The password box stays empty --
    // that one is the phone's password manager to fill, not ours to keep.
    var email by remember { mutableStateOf(lastEmail(context)) }
    var password by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()

    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(24.dp),
        verticalArrangement = Arrangement.Center,
    ) {
        Text("SchoolTrack", style = MaterialTheme.typography.headlineMedium)
        // NO SCHOOL NAME HERE ANY MORE, and nothing to choose. The name used
        // to sit here because a password was checked against one school and
        // the wrong school rejected a good one; the address and password now
        // decide the school themselves, so there is nothing to get wrong and
        // nothing to ask. Whose school it is appears once you are inside it.
        Text("Sign in to continue", style = MaterialTheme.typography.bodyMedium)

        OutlinedTextField(
            value = email,
            onValueChange = { email = it },
            label = { Text("Email") },
            singleLine = true,
            keyboardOptions = KeyboardOptions(
                keyboardType = KeyboardType.Email,
                imeAction = ImeAction.Next,
            ),
            // Both kinds: managers that filed this as a username find it too.
            modifier = Modifier
                .autofillEmail { email = it }
                .fillMaxWidth()
                .padding(top = 24.dp),
        )
        OutlinedTextField(
            value = password,
            onValueChange = { password = it },
            label = { Text("Password") },
            singleLine = true,
            visualTransformation = PasswordVisualTransformation(),
            keyboardOptions = KeyboardOptions(
                keyboardType = KeyboardType.Password,
                imeAction = ImeAction.Done,
            ),
            modifier = Modifier
                .autofillPassword { password = it }
                .fillMaxWidth()
                .padding(top = 8.dp),
        )

        Button(
            enabled = !busy,
            onClick = {
                busy = true
                error = ""
                note = ""
                scope.launch {
                    try {
                        onSignIn(email, password)
                        // Only with the address proved to work. Never on the
                        // failure path below, or managers store typos.
                        rememberEmail(context, email)
                        commitAutofill()
                        // No busy = false: signing in replaces this screen.
                    } catch (e: Exception) {
                        // ONE message for every REJECTION -- naming the reason
                        // would tell a stranger which addresses exist, and
                        // which school they are at. But a phone that never got
                        // an answer is not a rejection, and saying so leaks
                        // nothing. That distinction matters more now that
                        // signing in may ask several schools in turn: a blip
                        // part-way through would otherwise come back as a
                        // confident verdict on a password nobody checked.
                        error = if (e is NoSchoolForAccount) {
                            "That email and password did not match."
                        } else {
                            "Could not reach the school. Check the connection and try again."
                        }
                        busy = false
                    }
                }
            },
            modifier = Modifier.padding(top = 16.dp),
        ) {
            Text(if (busy) "Signing in\u2026" else "Sign in")
        }

        TextButton(
            enabled = !busy,
            onClick = {
                val address = email.trim()
                if (address.isEmpty()) {
                    error = "Type your email address in the box first, then ask for the link."
                } else {
                    busy = true
                    error = ""
                    note = ""
                    scope.launch {
                        // The outcome is not reported either way. Firebase
                        // says when an address has no account, and passing
                        // that on would turn this button into a way of asking
                        // which of a school's addresses are real.
                        try {
                            onForgot(address)
                        } catch (_: Exception) {
                        }
                        note = "If $address has an account, a link to choose a new " +
                            "password is on its way. It expires in an hour, and it may " +
                            "land in the spam folder."
                        busy = false
                    }
                }
            },
            modifier = Modifier.padding(top = 4.dp),
        ) {
            Text("Forgot your password?")
        }

        Text(
            "No account? Accounts are made by the school. Ask your administrator \u2014 " +
                "they create it and give you the password.",
            style = MaterialTheme.typography.bodySmall,
            modifier = Modifier.padding(top = 12.dp),
        )

        if (error.isNotEmpty()) {
            Text(
                error,
                color = MaterialTheme.colorScheme.error,
                modifier = Modifier.padding(top = 12.dp),
            )
        }
        if (note.isNotEmpty()) {
            Text(
                note,
                color = MaterialTheme.colorScheme.primary,
                style = MaterialTheme.typography.bodyMedium,
                modifier = Modifier.padding(top = 12.dp),
            )
        }
    }
}

package io.github.ocpabdurrahim.schooltrack.ui

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusDirection
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import io.github.ocpabdurrahim.schooltrack.data.AppI18n
import io.github.ocpabdurrahim.schooltrack.data.AppLang
import io.github.ocpabdurrahim.schooltrack.data.cleanMark
import io.github.ocpabdurrahim.schooltrack.data.markFieldError

/**
 * Coordinates focus across mark inputs in one form so a cursor cannot move
 * out of an invalid field (via IME Next/Done, Tab/Enter, or tapping another
 * mark box) while still letting navigation, Cancel, and Absent work freely.
 */
class MarkFocusLock {
    var lockedKey: Any? = null
        private set
    var lockedMessage: String = ""
        private set
    var lockedRequester: FocusRequester? = null
        private set

    fun register(key: Any, error: String?, requester: FocusRequester) {
        if (error != null) {
            lockedKey = key
            lockedMessage = error
            lockedRequester = requester
        } else if (lockedKey == key) {
            clear(key)
        }
    }

    fun clear(key: Any? = null) {
        if (key == null || lockedKey == key) {
            lockedKey = null
            lockedMessage = ""
            lockedRequester = null
        }
    }

    fun checkFocusSteal(targetKey: Any, onBlocked: (String) -> Unit): Boolean {
        val held = lockedKey ?: return false
        if (held == targetKey) return false
        onBlocked(lockedMessage)
        lockedRequester?.let { runCatching { it.requestFocus() } }
        return true
    }
}

/**
 * Numeric mark input shared across MarkEntryScreen, QuickBySubjectBody, and
 * QuickByStudentBody. Sanitizes input to valid non-negative decimal numbers,
 * validates against [max], displays inline error text, and refuses cursor
 * movement whenever the entered mark is invalid.
 */
@Composable
fun MarkNumberField(
    fieldKey: Any,
    label: String,
    value: String,
    max: Double,
    enabled: Boolean,
    lock: MarkFocusLock,
    requester: FocusRequester,
    modifier: Modifier = Modifier,
    nextRequester: FocusRequester? = null,
    isLast: Boolean = false,
    visualWarn: Boolean = false,
    onBlockedMove: (String) -> Unit = {},
    onDone: (() -> Unit)? = null,
    onValueChange: (String) -> Unit,
) {
    val focusManager = LocalFocusManager.current
    val lang by AppI18n.lang.collectAsState()
    val err = if (enabled) markFieldError(max, value)?.let { AppI18n.tr(it, lang) } else null

    SideEffect {
        lock.register(fieldKey, err, requester)
    }
    DisposableEffect(fieldKey) {
        onDispose { lock.clear(fieldKey) }
    }

    OutlinedTextField(
        value = value,
        onValueChange = { raw ->
            val cleaned = cleanMark(raw)
            val nextErr = if (enabled) markFieldError(max, cleaned)?.let { AppI18n.tr(it, lang) } else null
            lock.register(fieldKey, nextErr, requester)
            onValueChange(cleaned)
        },
        label = { Text(label) },
        singleLine = true,
        enabled = enabled,
        isError = err != null || (enabled && visualWarn),
        supportingText = err?.let { msg -> { Text(msg) } },
        keyboardOptions = KeyboardOptions(
            keyboardType = if (lang == AppLang.BN) KeyboardType.Text else KeyboardType.Decimal,
            imeAction = if (isLast) ImeAction.Done else ImeAction.Next,
        ),
        keyboardActions = KeyboardActions(
            onNext = {
                if (err != null) {
                    onBlockedMove(err)
                    runCatching { requester.requestFocus() }
                } else if (nextRequester != null) {
                    runCatching { nextRequester.requestFocus() }
                } else {
                    focusManager.moveFocus(FocusDirection.Next)
                }
            },
            onDone = {
                if (err != null) {
                    onBlockedMove(err)
                    runCatching { requester.requestFocus() }
                } else {
                    onDone?.invoke()
                }
            },
        ),
        modifier = modifier
            .fillMaxWidth()
            .padding(top = 8.dp)
            .focusRequester(requester)
            .onFocusChanged { state ->
                if (state.isFocused) {
                    lock.checkFocusSteal(fieldKey, onBlockedMove)
                }
            }
            .onPreviewKeyEvent { ev ->
                if (
                    err != null &&
                    ev.type == KeyEventType.KeyDown &&
                    (
                        ev.key == Key.Tab ||
                            ev.key == Key.Enter ||
                            ev.key == Key.DirectionDown ||
                            ev.key == Key.DirectionRight
                        )
                ) {
                    onBlockedMove(err)
                    runCatching { requester.requestFocus() }
                    true
                } else {
                    false
                }
            },
    )
}

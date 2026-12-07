package io.github.ocpabdurrahim.schooltrack.ui

import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import io.github.ocpabdurrahim.schooltrack.data.playSuccess
import io.github.ocpabdurrahim.schooltrack.data.setSoundOn
import io.github.ocpabdurrahim.schooltrack.data.soundOn

/**
 * The device's sound setting, and the one button that changes it.
 *
 * Sits in AdminScaffold's title row, so it is on every screen rather than on
 * the screens that happen to make a noise. That is about WHO needs it: the
 * bell belongs to the gate, and the gate screen has its own labelled row for
 * it, but the buzz belongs to mark entry, and a subject teacher keying in
 * marks may never open the gate screen. The twin of SoundSwitch.tsx, which
 * sits in the web app's top bar for the same reason.
 *
 * Words, not an icon: this app pulls in no Compose icon set, and one more
 * dependency to draw a speaker is a poor trade.
 *
 * No listener here, unlike the web. The web needs one because the gate screen
 * shows this setting at the same time as the bar above it, and two copies of
 * one setting disagree the moment either is used. On a phone the gate screen
 * draws its own header and does NOT use AdminScaffold, so the switch is never
 * on screen twice; each reads the stored value when it is composed.
 */
@Composable
fun SoundSwitch() {
    val context = LocalContext.current
    var on by remember { mutableStateOf(soundOn(context)) }
    TextButton(
        onClick = {
            on = !on
            setSoundOn(context, on)
            // So the choice is heard and not merely read. Only going ON makes
            // a noise, for the obvious reason.
            if (on) playSuccess(context)
        },
    ) {
        Text(if (on) "Sound on" else "Sound off")
    }
}

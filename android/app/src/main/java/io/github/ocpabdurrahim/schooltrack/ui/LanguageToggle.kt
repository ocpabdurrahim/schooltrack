package io.github.ocpabdurrahim.schooltrack.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.height
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import io.github.ocpabdurrahim.schooltrack.data.AppI18n
import io.github.ocpabdurrahim.schooltrack.data.AppLang

/**
 * Compact two-button language switcher (English / বাংলা) used across the
 * persistent app bar and sign-in screen.
 */
@Composable
fun LanguageToggle(modifier: Modifier = Modifier) {
    val lang by AppI18n.lang.collectAsState()
    Row(modifier = modifier, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        LangChipButton(
            label = "English",
            selected = lang == AppLang.EN,
            onClick = { AppI18n.setLang(AppLang.EN) },
        )
        LangChipButton(
            label = "বাংলা",
            selected = lang == AppLang.BN,
            onClick = { AppI18n.setLang(AppLang.BN) },
        )
    }
}

@Composable
private fun LangChipButton(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
) {
    OutlinedButton(
        onClick = onClick,
        modifier = Modifier.height(30.dp),
        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 0.dp),
        colors = if (selected) {
            ButtonDefaults.outlinedButtonColors(
                containerColor = MaterialTheme.colorScheme.primary,
                contentColor = MaterialTheme.colorScheme.onPrimary,
            )
        } else {
            ButtonDefaults.outlinedButtonColors(
                containerColor = MaterialTheme.colorScheme.surface,
                contentColor = MaterialTheme.colorScheme.onSurface,
            )
        },
    ) {
        Text(label, style = MaterialTheme.typography.labelMedium)
    }
}

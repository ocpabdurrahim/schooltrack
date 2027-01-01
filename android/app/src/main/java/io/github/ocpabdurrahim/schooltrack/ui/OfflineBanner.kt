package io.github.ocpabdurrahim.schooltrack.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import io.github.ocpabdurrahim.schooltrack.data.AppI18n
import io.github.ocpabdurrahim.schooltrack.data.OfflineSync

/**
 * Compact status strip shown whenever the device is offline, has local
 * Firestore/outbox writes waiting to sync, or hit a sync error. Hidden when
 * everything is online and up to date.
 */
@Composable
fun OfflineSyncBanner() {
    val isOnline by OfflineSync.isOnline.collectAsState()
    val isSyncing by OfflineSync.isSyncing.collectAsState()
    val ops by OfflineSync.pendingOps.collectAsState()
    val fsPending by OfflineSync.firestorePendingCount.collectAsState()
    val error by OfflineSync.lastError.collectAsState()
    val lang by AppI18n.lang.collectAsState()
    var expanded by remember { mutableStateOf(false) }

    val totalPending = ops.size + fsPending
    val show = !isOnline || totalPending > 0 || isSyncing || error != null

    AnimatedVisibility(visible = show) {
        val bg = when {
            error != null -> MaterialTheme.colorScheme.errorContainer
            !isOnline -> Color(0xFFFFF3CD)
            else -> Color(0xFFDCEEFF)
        }
        val fg = when {
            error != null -> MaterialTheme.colorScheme.onErrorContainer
            !isOnline -> Color(0xFF664D03)
            else -> Color(0xFF0A3D62)
        }

        Surface(color = bg, contentColor = fg, modifier = Modifier.fillMaxWidth()) {
            Column(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 6.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Column(Modifier.weight(1f)) {
                        val nStr = AppI18n.fmtNum(totalPending, lang)
                        val headline = when {
                            error != null -> AppI18n.tr("Sync error", lang)
                            !isOnline && totalPending == 0 ->
                                AppI18n.tr("Offline mode — changes save locally", lang)
                            !isOnline ->
                                AppI18n.bi(
                                    "Offline • $totalPending change(s) saved locally",
                                    "অফলাইন • ${nStr}টি পরিবর্তন ফোনে সংরক্ষিত",
                                    lang,
                                )
                            isSyncing -> {
                                val sc = AppI18n.fmtNum(maxOf(totalPending, 1), lang)
                                AppI18n.bi(
                                    "Back online • Syncing ${maxOf(totalPending, 1)} change(s)…",
                                    "অনলাইনে ফিরেছেন • ${sc}টি পরিবর্তন সিঙ্ক হচ্ছে…",
                                    lang,
                                )
                            }
                            else ->
                                AppI18n.bi(
                                    "Back online • $totalPending change(s) waiting to sync",
                                    "অনলাইনে ফিরেছেন • ${nStr}টি পরিবর্তন সিঙ্কের অপেক্ষায়",
                                    lang,
                                )
                        }
                        Text(
                            headline,
                            style = MaterialTheme.typography.labelLarge,
                            fontWeight = FontWeight.SemiBold,
                        )
                        if (error != null) {
                            Text(error.orEmpty(), style = MaterialTheme.typography.bodySmall)
                        }
                    }

                    if (ops.isNotEmpty()) {
                        val qCount = AppI18n.fmtNum(ops.size, lang)
                        TextButton(onClick = { expanded = !expanded }) {
                            Text(
                                if (expanded) AppI18n.bi("Hide ($qCount)", "লুকান ($qCount)", lang)
                                else AppI18n.bi("Queue ($qCount)", "অপেক্ষমাণ ($qCount)", lang),
                            )
                        }
                    }
                    if (isOnline && !isSyncing && ops.isNotEmpty()) {
                        TextButton(onClick = { OfflineSync.triggerSync() }) {
                            Text(AppI18n.tr("Sync now", lang))
                        }
                    }
                    if (error != null) {
                        TextButton(onClick = { OfflineSync.clearError() }) {
                            Text(AppI18n.tr("Dismiss", lang))
                        }
                    }
                }

                if (expanded && ops.isNotEmpty()) {
                    HorizontalDivider(
                        color = fg.copy(alpha = 0.2f),
                        modifier = Modifier.padding(vertical = 4.dp),
                    )
                    for (op in ops) {
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(vertical = 2.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                "• ${op.label}",
                                style = MaterialTheme.typography.bodySmall,
                                modifier = Modifier.weight(1f),
                            )
                            Spacer(Modifier.padding(horizontal = 4.dp))
                            TextButton(onClick = { OfflineSync.removeOp(op.id) }) {
                                Text(AppI18n.tr("Remove", lang))
                            }
                        }
                    }
                }
            }
        }
    }
}

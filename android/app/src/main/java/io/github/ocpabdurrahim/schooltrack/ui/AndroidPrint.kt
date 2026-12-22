package io.github.ocpabdurrahim.schooltrack.ui

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.print.PrintAttributes
import android.print.PrintManager
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext

private tailrec fun Context.findActivity(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivity()
    else -> null
}

private class PrintHolder(private val context: Context) {
    var activeWebView: WebView? = null

    fun print(jobName: String, html: String, landscape: Boolean) {
        val activity = context.findActivity() ?: return
        activeWebView?.destroy()
        val wv = WebView(activity).apply {
            settings.javaScriptEnabled = false
            settings.loadsImagesAutomatically = false
            webViewClient = object : WebViewClient() {
                override fun onPageFinished(view: WebView, url: String?) {
                    val mgr = activity.getSystemService(Context.PRINT_SERVICE) as? PrintManager ?: return
                    val adapter = view.createPrintDocumentAdapter(jobName)
                    val media = if (landscape) {
                        PrintAttributes.MediaSize.ISO_A4.asLandscape()
                    } else {
                        PrintAttributes.MediaSize.ISO_A4
                    }
                    val attrs = PrintAttributes.Builder()
                        .setMediaSize(media)
                        .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
                        .build()
                    mgr.print(jobName, adapter, attrs)
                }
            }
        }
        activeWebView = wv
        wv.loadDataWithBaseURL(null, html, "text/html", "utf-8", null)
    }

    fun dispose() {
        activeWebView?.destroy()
        activeWebView = null
    }
}

/**
 * Returns a callback `(jobName, html, landscape) -> Unit` that renders HTML in an offscreen
 * WebView and launches Android's system Print / Save-as-PDF sheet.
 */
@Composable
fun rememberHtmlPrinter(): (String, String, Boolean) -> Unit {
    val context = LocalContext.current
    val holder = remember(context) { PrintHolder(context) }
    DisposableEffect(holder) {
        onDispose { holder.dispose() }
    }
    return remember(holder) {
        { jobName, html, landscape -> holder.print(jobName, html, landscape) }
    }
}

@Composable
fun PrintPdfButton(
    label: String = "Print / Save PDF",
    enabled: Boolean = true,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    OutlinedButton(
        onClick = onClick,
        enabled = enabled,
        modifier = modifier,
    ) {
        Text(label)
    }
}

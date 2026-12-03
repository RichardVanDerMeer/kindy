package nl.richardvandermeer.kindy.widgets

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.Color
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.glance.GlanceId
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetManager
import androidx.glance.appwidget.state.updateAppWidgetState
import androidx.glance.currentState
import nl.richardvandermeer.kindy.MainActivity

/** Colours shared by Kindy's widgets, matching the app. */
internal object WidgetColors {
    val Surface = Color(0xFFFFFDFD)
    val RowSurface = Color(0xFFF6F1FF)
    val Heading = Color(0xFF6633EE)
    val Ink = Color(0xFF1C0752)
    val Muted = Color(0xFF70669A)

    /** The soft background of each circle colour, as in the app. */
    fun circle(token: String): Color = when (token) {
        "family" -> Color(0xFFFFE3DC)
        "team" -> Color(0xFFDFF5E9)
        "work" -> Color(0xFFDDECFF)
        "primary" -> Color(0xFFEEE2FF)
        "note" -> Color(0xFFFFF1B8)
        else -> Color(0xFFEFEAF3)
    }
}

/** Opens a place in Kindy; the app accepts only its own kindy:// links. */
internal fun kindyIntent(context: Context, link: String): Intent =
    Intent(context, MainActivity::class.java).apply {
        action = Intent.ACTION_VIEW
        data = Uri.parse(link)
        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
    }

/** Bumped to make a widget read its data again; see [refresh]. */
internal val RefreshKey = longPreferencesKey("kindy_refresh")

/**
 * Redraws a placed widget with freshly read data. A plain `update()` only
 * recomposes a session that is still running, and data read before
 * `provideContent` would stay stale (e.g. a person widget kept asking
 * "choose someone" right after the choice). Changing the widget's state makes
 * [rememberRefreshed] load again.
 */
internal suspend fun GlanceAppWidget.refresh(context: Context, id: GlanceId) {
    updateAppWidgetState(context, id) { it[RefreshKey] = System.nanoTime() }
    update(context, id)
}

/** [refresh] for every placed widget of this kind. */
internal suspend fun GlanceAppWidget.refreshAll(context: Context) {
    GlanceAppWidgetManager(context).getGlanceIds(javaClass).forEach { id ->
        try {
            refresh(context, id)
        } catch (error: Exception) {
            // Drawn on its next update instead.
        }
    }
}

/**
 * What a widget shows: [initial] (loaded before the first draw), loaded again
 * by [load] whenever [refresh] is called while the widget's session runs.
 */
@Composable
internal fun <T> rememberRefreshed(initial: T, load: suspend () -> T): T {
    val refresh = currentState(RefreshKey)
    val first = remember { refresh }
    var value by remember { mutableStateOf(initial) }
    LaunchedEffect(refresh) {
        if (refresh != first) value = load()
    }
    return value
}

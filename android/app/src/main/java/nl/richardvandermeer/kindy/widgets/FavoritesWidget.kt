package nl.richardvandermeer.kindy.widgets

import android.content.Context
import android.graphics.Bitmap
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.LocalSize
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.lazy.GridCells
import androidx.glance.appwidget.lazy.LazyVerticalGrid
import androidx.glance.appwidget.lazy.items
import androidx.glance.appwidget.provideContent
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Column
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextAlign
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import nl.richardvandermeer.kindy.R

/** "Favourites": the starred people as faces on the home screen; a tap opens them. */
class FavoritesWidget : GlanceAppWidget() {
    override val sizeMode = SizeMode.Exact

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val initial = load(context)
        val fallback = context.getString(R.string.widget_open_app)
        provideContent {
            val data = rememberRefreshed(initial) { load(context) }
            FavoritesContent(context, data.snapshot, data.favorites, data.pictures, fallback)
        }
    }

    private class Data(
        val snapshot: PeopleSnapshot?,
        val favorites: List<WidgetPerson>,
        val pictures: Map<String, Bitmap>,
    )

    private suspend fun load(context: Context): Data {
        val snapshot = PeopleSnapshotStore(context).read()
        val favorites = snapshot?.takeUnless { it.locked }?.people.orEmpty().filter { it.favorite }.take(MAX)
        val size = (AVATAR_DP * context.resources.displayMetrics.density).toInt()
        return Data(snapshot, favorites, favorites.associate { it.id to Avatars.bitmap(context, it, size) })
    }

    companion object {
        /** Widgets share a small memory budget for pictures. */
        private const val MAX = 16
        const val AVATAR_DP = 52
    }
}

class FavoritesWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = FavoritesWidget()
}

@Composable
private fun FavoritesContent(
    context: Context,
    snapshot: PeopleSnapshot?,
    favorites: List<WidgetPerson>,
    pictures: Map<String, Bitmap>,
    fallback: String,
) {
    val muted = TextStyle(color = ColorProvider(WidgetColors.Muted), fontSize = 13.sp)
    // Glance grids take 1 to 5 fixed columns; more throws and the launcher shows "Can't show content".
    val columns = (LocalSize.current.width.value / CELL_WIDTH).toInt().coerceIn(2, MAX_COLUMNS)
    Column(
        modifier = GlanceModifier
            .fillMaxSize()
            .background(WidgetColors.Surface)
            .cornerRadius(24.dp)
            .padding(12.dp),
    ) {
        Text(
            text = snapshot?.labels?.favorites ?: context.getString(R.string.app_name),
            style = TextStyle(
                color = ColorProvider(WidgetColors.Heading),
                fontSize = 15.sp,
                fontWeight = FontWeight.Bold,
            ),
            modifier = GlanceModifier.clickable(actionStartActivity(kindyIntent(context, "kindy://people"))),
        )
        Spacer(GlanceModifier.height(8.dp))
        when {
            snapshot == null -> Text(fallback, style = muted)
            snapshot.locked -> Text(snapshot.labels.locked, style = muted)
            favorites.isEmpty() -> Text(snapshot.labels.noFavorites, style = muted)
            else -> LazyVerticalGrid(gridCells = GridCells.Fixed(columns)) {
                items(favorites, itemId = { it.id.hashCode().toLong() }) { person ->
                    Column(
                        modifier = GlanceModifier
                            .fillMaxWidth()
                            .padding(bottom = 8.dp)
                            .clickable(actionStartActivity(kindyIntent(context, "kindy://people/${person.id}"))),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        pictures[person.id]?.let {
                            Image(
                                provider = ImageProvider(it),
                                contentDescription = person.name,
                                modifier = GlanceModifier.size(FavoritesWidget.AVATAR_DP.dp),
                            )
                        }
                        Text(
                            text = person.firstName,
                            style = TextStyle(
                                color = ColorProvider(WidgetColors.Ink),
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Medium,
                                textAlign = TextAlign.Center,
                            ),
                            maxLines = 1,
                        )
                    }
                }
            }
        }
    }
}

private const val CELL_WIDTH = 76f
private const val MAX_COLUMNS = 5

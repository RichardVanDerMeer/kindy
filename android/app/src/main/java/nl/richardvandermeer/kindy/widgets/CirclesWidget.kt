package nl.richardvandermeer.kindy.widgets

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.lazy.LazyColumn
import androidx.glance.appwidget.lazy.items
import androidx.glance.appwidget.provideContent
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Column
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import nl.richardvandermeer.kindy.R

/** "Circles": each circle in its own colour; a tap opens it in Kindy. */
class CirclesWidget : GlanceAppWidget() {
    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val initial = PeopleSnapshotStore(context).read()
        val fallback = context.getString(R.string.widget_open_app)
        provideContent {
            val snapshot = rememberRefreshed(initial) { PeopleSnapshotStore(context).read() }
            CirclesContent(context, snapshot, fallback)
        }
    }
}

class CirclesWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = CirclesWidget()
}

@Composable
private fun CirclesContent(context: Context, snapshot: PeopleSnapshot?, fallback: String) {
    val muted = TextStyle(color = ColorProvider(WidgetColors.Muted), fontSize = 13.sp)
    Column(
        modifier = GlanceModifier
            .fillMaxSize()
            .background(WidgetColors.Surface)
            .cornerRadius(24.dp)
            .padding(12.dp),
    ) {
        Text(
            text = snapshot?.labels?.circles ?: context.getString(R.string.app_name),
            style = TextStyle(
                color = ColorProvider(WidgetColors.Heading),
                fontSize = 15.sp,
                fontWeight = FontWeight.Bold,
            ),
            modifier = GlanceModifier.clickable(actionStartActivity(kindyIntent(context, "kindy://circles"))),
        )
        Spacer(GlanceModifier.height(6.dp))
        when {
            snapshot == null -> Text(fallback, style = muted)
            snapshot.locked -> Text(snapshot.labels.locked, style = muted)
            snapshot.circles.isEmpty() -> Text(snapshot.labels.noCircles, style = muted)
            else -> LazyColumn {
                items(snapshot.circles, itemId = { it.id.hashCode().toLong() }) { circle ->
                    Column {
                        CircleRow(context, circle)
                        Spacer(GlanceModifier.height(6.dp))
                    }
                }
            }
        }
    }
}

@Composable
private fun CircleRow(context: Context, circle: WidgetCircle) {
    Row(
        modifier = GlanceModifier
            .fillMaxWidth()
            .background(WidgetColors.circle(circle.color))
            .cornerRadius(14.dp)
            .padding(horizontal = 12.dp, vertical = 8.dp)
            .clickable(actionStartActivity(kindyIntent(context, "kindy://circles/${circle.id}"))),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(modifier = GlanceModifier.defaultWeight()) {
            Text(
                text = if (circle.favorite) "★ ${circle.name}" else circle.name,
                style = TextStyle(
                    color = ColorProvider(WidgetColors.Ink),
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Bold,
                ),
                maxLines = 1,
            )
            Text(
                text = circle.subtitle,
                style = TextStyle(color = ColorProvider(WidgetColors.Muted), fontSize = 11.sp),
                maxLines = 1,
            )
        }
        if (circle.members.isNotEmpty()) {
            Spacer(GlanceModifier.width(8.dp))
            Text(
                text = circle.members.joinToString(" "),
                style = TextStyle(
                    color = ColorProvider(WidgetColors.Muted),
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Bold,
                ),
                maxLines = 1,
            )
        }
    }
}

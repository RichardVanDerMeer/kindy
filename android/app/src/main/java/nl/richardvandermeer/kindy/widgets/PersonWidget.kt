package nl.richardvandermeer.kindy.widgets

import android.appwidget.AppWidgetManager
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetManager
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.provideContent
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Column
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import nl.richardvandermeer.kindy.R

/** One person on the home screen: their face, name and next date; a tap opens them. */
class PersonWidget : GlanceAppWidget() {
    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val appWidgetId = GlanceAppWidgetManager(context).getAppWidgetId(id)
        val initial = load(context, appWidgetId)
        val fallback = context.getString(R.string.widget_open_app)
        provideContent {
            val data = rememberRefreshed(initial) { load(context, appWidgetId) }
            PersonContent(context, data.snapshot, data.personId, data.person, data.picture, appWidgetId, fallback)
        }
    }

    private class Data(
        val snapshot: PeopleSnapshot?,
        val personId: String?,
        val person: WidgetPerson?,
        val picture: Bitmap?,
    )

    private suspend fun load(context: Context, appWidgetId: Int): Data {
        val store = PeopleSnapshotStore(context)
        val snapshot = store.read()
        val personId = store.personFor(appWidgetId)
        val person = snapshot?.takeUnless { it.locked }?.person(personId)
        val size = (AVATAR_DP * context.resources.displayMetrics.density).toInt()
        return Data(snapshot, personId, person, person?.let { Avatars.bitmap(context, it, size) })
    }

    companion object {
        const val AVATAR_DP = 56
    }
}

class PersonWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = PersonWidget()

    override fun onDeleted(context: Context, appWidgetIds: IntArray) {
        super.onDeleted(context, appWidgetIds)
        val store = PeopleSnapshotStore(context)
        appWidgetIds.forEach(store::forget)
    }
}

@Composable
private fun PersonContent(
    context: Context,
    snapshot: PeopleSnapshot?,
    personId: String?,
    person: WidgetPerson?,
    picture: Bitmap?,
    appWidgetId: Int,
    fallback: String,
) {
    val muted = TextStyle(color = ColorProvider(WidgetColors.Muted), fontSize = 12.sp)
    // Without a person yet (or after they left), a tap lets the user choose again.
    val choose = Intent(context, PersonWidgetConfigureActivity::class.java).apply {
        putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId)
        flags = Intent.FLAG_ACTIVITY_NEW_TASK
    }
    val action = when {
        person != null -> actionStartActivity(kindyIntent(context, "kindy://people/${person.id}"))
        snapshot == null || snapshot.locked -> actionStartActivity(kindyIntent(context, "kindy://people"))
        else -> actionStartActivity(choose)
    }
    Row(
        modifier = GlanceModifier
            .fillMaxSize()
            .background(WidgetColors.Surface)
            .cornerRadius(24.dp)
            .padding(12.dp)
            .clickable(action),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        when {
            snapshot == null -> Text(fallback, style = muted)
            snapshot.locked -> Text(snapshot.labels.locked, style = muted)
            person == null -> Text(
                if (personId == null) snapshot.labels.choosePerson else snapshot.labels.gone,
                style = muted,
            )
            else -> {
                picture?.let {
                    Image(
                        provider = ImageProvider(it),
                        contentDescription = null,
                        modifier = GlanceModifier.size(PersonWidget.AVATAR_DP.dp),
                    )
                    Spacer(GlanceModifier.width(10.dp))
                }
                Column {
                    Text(
                        text = person.name,
                        style = TextStyle(
                            color = ColorProvider(WidgetColors.Ink),
                            fontSize = 16.sp,
                            fontWeight = FontWeight.Bold,
                        ),
                        maxLines = 2,
                    )
                    person.next?.let {
                        Text(text = "${kindIcon(person.nextKind)} $it", style = muted, maxLines = 1)
                    }
                }
            }
        }
    }
}

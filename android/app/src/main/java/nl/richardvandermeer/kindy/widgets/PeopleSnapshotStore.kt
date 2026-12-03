package nl.richardvandermeer.kindy.widgets

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

internal data class PeopleLabels(
    val favorites: String,
    val circles: String,
    val noFavorites: String,
    val noCircles: String,
    val locked: String,
    val choosePerson: String,
    val search: String,
    val gone: String,
)

internal data class WidgetPerson(
    val id: String,
    val name: String,
    val firstName: String,
    val initials: String,
    val photo: String?,
    val favorite: Boolean,
    val next: String?,
    val nextKind: String?,
)

internal data class WidgetCircle(
    val id: String,
    val name: String,
    val color: String,
    val subtitle: String,
    val favorite: Boolean,
    val members: List<String>,
)

internal data class PeopleSnapshot(
    val locked: Boolean,
    val locale: String,
    val labels: PeopleLabels,
    val people: List<WidgetPerson>,
    val circles: List<WidgetCircle>,
    val shortcuts: List<String>,
) {
    fun person(id: String?): WidgetPerson? = id?.let { wanted -> people.firstOrNull { it.id == wanted } }
}

/**
 * Holds what the favourites, circles and one-person widgets show, as prepared
 * by the app. With the app lock on the app sends no people at all; the widgets
 * never read Kindy's database. Also remembers which person each placed
 * one-person widget shows.
 */
internal class PeopleSnapshotStore(context: Context) {
    private val preferences = context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)

    fun write(json: String) {
        preferences.edit().putString(KEY, json).apply()
    }

    fun read(): PeopleSnapshot? = preferences.getString(KEY, null)?.let(::parse)

    fun personFor(appWidgetId: Int): String? = preferences.getString(personKey(appWidgetId), null)

    fun setPersonFor(appWidgetId: Int, personId: String) {
        preferences.edit().putString(personKey(appWidgetId), personId).apply()
    }

    fun forget(appWidgetId: Int) {
        preferences.edit().remove(personKey(appWidgetId)).apply()
    }

    companion object {
        private const val PREFERENCES = "kindy_widgets"
        private const val KEY = "people"
        private val ID = Regex("^[A-Za-z0-9_-]{1,64}$")

        private fun personKey(appWidgetId: Int) = "person_widget_$appWidgetId"

        private fun JSONObject.optText(name: String): String? =
            optString(name).takeIf { has(name) && !isNull(name) && it.isNotBlank() }

        private fun JSONArray.objects(): List<JSONObject> = (0 until length()).map { getJSONObject(it) }

        /** Returns null for anything that is not a valid snapshot. */
        fun parse(json: String): PeopleSnapshot? = try {
            val root = JSONObject(json)
            val labels = root.getJSONObject("labels")
            PeopleSnapshot(
                locked = root.getBoolean("locked"),
                locale = root.optString("locale", "en"),
                labels = PeopleLabels(
                    favorites = labels.getString("favorites"),
                    circles = labels.getString("circles"),
                    noFavorites = labels.getString("noFavorites"),
                    noCircles = labels.getString("noCircles"),
                    locked = labels.getString("locked"),
                    choosePerson = labels.getString("choosePerson"),
                    search = labels.getString("search"),
                    gone = labels.getString("gone"),
                ),
                people = root.getJSONArray("people").objects().mapNotNull { item ->
                    val id = item.getString("id")
                    if (!id.matches(ID)) return@mapNotNull null
                    WidgetPerson(
                        id = id,
                        name = item.getString("name"),
                        firstName = item.optText("firstName") ?: item.getString("name"),
                        initials = item.optString("initials").take(2),
                        photo = item.optText("photo")?.takeIf { it.startsWith("https://") },
                        favorite = item.optBoolean("favorite"),
                        next = item.optText("next"),
                        nextKind = item.optText("nextKind"),
                    )
                },
                circles = root.getJSONArray("circles").objects().mapNotNull { item ->
                    val id = item.getString("id")
                    if (!id.matches(ID)) return@mapNotNull null
                    val members = item.optJSONArray("members") ?: JSONArray()
                    WidgetCircle(
                        id = id,
                        name = item.getString("name"),
                        color = item.optString("color", "neutral"),
                        subtitle = item.optString("subtitle"),
                        favorite = item.optBoolean("favorite"),
                        members = (0 until members.length()).map { members.getString(it).take(2) },
                    )
                },
                shortcuts = root.optJSONArray("shortcuts")?.let { list ->
                    (0 until list.length()).map { list.getString(it) }.filter { it.matches(ID) }
                }.orEmpty(),
            )
        } catch (error: Exception) {
            null
        }
    }
}

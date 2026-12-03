package nl.richardvandermeer.kindy.widgets

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.core.app.Person
import androidx.core.content.pm.ShortcutInfoCompat
import androidx.core.content.pm.ShortcutManagerCompat
import androidx.core.graphics.drawable.IconCompat
import nl.richardvandermeer.kindy.MainActivity

/**
 * Publishes the people closest to the user as app shortcuts. The launcher
 * offers these in its search (like chats from messaging apps) and in the menu
 * when the Kindy icon is held. Android allows only a handful, so favourites
 * come first. With the app lock on, every person shortcut is taken away.
 */
internal object PeopleShortcuts {
    private const val PREFERENCES = "kindy_shortcuts"
    private const val KEY_SIGNATURE = "signature"
    private const val KEY_IDS = "ids"
    private const val PREFIX = "person-"
    private const val ICON_SIZE = 192

    suspend fun publish(context: Context, snapshot: PeopleSnapshot) {
        val preferences = context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
        val previous = preferences.getStringSet(KEY_IDS, emptySet()).orEmpty()
        val max = ShortcutManagerCompat.getMaxShortcutCountPerActivity(context).coerceAtLeast(4)
        val people = if (snapshot.locked) {
            emptyList()
        } else {
            snapshot.shortcuts.mapNotNull(snapshot::person).take(max)
        }
        // Publishing is rate limited; only when who (or how they look) changed.
        val signature = people.joinToString("|") { "${it.id}:${it.name}:${it.firstName}:${it.photo}" }
        if (signature == preferences.getString(KEY_SIGNATURE, null)) return

        val shortcuts = people.mapIndexed { rank, person ->
            ShortcutInfoCompat.Builder(context, PREFIX + person.id)
                .setShortLabel(person.firstName.take(25))
                .setLongLabel(person.name.take(50))
                .setIcon(IconCompat.createWithAdaptiveBitmap(Avatars.iconBitmap(context, person, ICON_SIZE)))
                .setIntent(
                    Intent(context, MainActivity::class.java).apply {
                        action = Intent.ACTION_VIEW
                        data = Uri.parse("kindy://people/${person.id}")
                    },
                )
                .setPerson(Person.Builder().setName(person.name).setKey(person.id).build())
                .setLongLived(true)
                .setRank(rank)
                .build()
        }
        val current = people.map { PREFIX + it.id }.toSet()
        try {
            ShortcutManagerCompat.setDynamicShortcuts(context, shortcuts)
            // Someone left Kindy (or the app lock went on): a pinned shortcut must not open them.
            val gone = previous - current
            if (gone.isNotEmpty()) {
                ShortcutManagerCompat.removeLongLivedShortcuts(context, gone.toList())
                val stillKnown = snapshot.people.map { PREFIX + it.id }.toSet()
                val disable = gone.filter { snapshot.locked || it !in stillKnown }
                if (disable.isNotEmpty()) {
                    ShortcutManagerCompat.disableShortcuts(context, disable, snapshot.labels.gone)
                }
            }
            if (current.isNotEmpty()) ShortcutManagerCompat.enableShortcuts(context, shortcuts)
            preferences.edit()
                .putString(KEY_SIGNATURE, signature)
                .putStringSet(KEY_IDS, current)
                .apply()
        } catch (error: Exception) {
            // Rate limited or refused by the launcher; the next change tries again.
        }
    }
}

package nl.richardvandermeer.kindy.widgets

import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

@CapacitorPlugin(name = "KindyWidget")
class KindyWidgetPlugin : Plugin() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    /** Stores the prepared "Coming up" content and redraws every placed widget. */
    @PluginMethod
    fun writeComingUp(call: PluginCall) {
        val snapshot = call.getString("snapshot")
        if (snapshot == null || snapshot.length > MAX_SNAPSHOT_LENGTH) {
            call.reject("A widget snapshot is required")
            return
        }
        if (ComingUpSnapshotStore.parse(snapshot) == null) {
            call.reject("The widget snapshot is not valid")
            return
        }
        ComingUpSnapshotStore(context).write(snapshot)
        scope.launch { ComingUpWidget().refreshAll(context) }
        call.resolve()
    }

    /**
     * Stores the people snapshot, redraws the favourites, circles and person
     * widgets, and refreshes the people offered in launcher search.
     */
    @PluginMethod
    fun writePeople(call: PluginCall) {
        val json = call.getString("snapshot")
        if (json == null || json.length > MAX_PEOPLE_SNAPSHOT_LENGTH) {
            call.reject("A people snapshot is required")
            return
        }
        val snapshot = PeopleSnapshotStore.parse(json)
        if (snapshot == null) {
            call.reject("The people snapshot is not valid")
            return
        }
        PeopleSnapshotStore(context).write(json)
        scope.launch {
            listOf(FavoritesWidget(), CirclesWidget(), PersonWidget()).forEach { it.refreshAll(context) }
            PeopleShortcuts.publish(context, snapshot)
        }
        call.resolve()
    }

    companion object {
        private const val MAX_SNAPSHOT_LENGTH = 100_000
        private const val MAX_PEOPLE_SNAPSHOT_LENGTH = 1_500_000
    }
}

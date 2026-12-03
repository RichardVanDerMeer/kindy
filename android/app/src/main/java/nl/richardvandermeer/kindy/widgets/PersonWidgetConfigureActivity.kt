package nl.richardvandermeer.kindy.widgets

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.text.Editable
import android.text.TextWatcher
import android.util.TypedValue
import android.view.Gravity
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.WindowManager
import android.widget.ArrayAdapter
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ListView
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.glance.appwidget.GlanceAppWidgetManager
import java.text.Normalizer
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/**
 * Chooses who a "Person" widget shows. The names come from the snapshot the
 * app prepared; with the app lock on there are none, and the screen says so.
 */
class PersonWidgetConfigureActivity : AppCompatActivity() {
    private var appWidgetId = AppWidgetManager.INVALID_APPWIDGET_ID

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Names are private: no screenshots or previews in the app switcher, as in Kindy itself.
        window.setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE)
        setResult(Activity.RESULT_CANCELED)
        appWidgetId = intent?.extras?.getInt(
            AppWidgetManager.EXTRA_APPWIDGET_ID,
            AppWidgetManager.INVALID_APPWIDGET_ID,
        ) ?: AppWidgetManager.INVALID_APPWIDGET_ID
        if (appWidgetId == AppWidgetManager.INVALID_APPWIDGET_ID) {
            finish()
            return
        }

        val store = PeopleSnapshotStore(this)
        val snapshot = store.read()
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(SURFACE)
        }
        ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime())
            view.setPadding(dp(20) + bars.left, dp(20) + bars.top, dp(20) + bars.right, bars.bottom)
            insets
        }
        setContentView(root)

        val title = TextView(this).apply {
            setTextColor(INK)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 22f)
            typeface = Typeface.DEFAULT_BOLD
        }
        root.addView(title, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))

        if (snapshot == null || snapshot.locked || snapshot.people.isEmpty()) {
            title.text = snapshot?.labels?.locked ?: getString(nl.richardvandermeer.kindy.R.string.widget_open_app)
            return
        }
        title.text = snapshot.labels.choosePerson

        // Favourites first: they are the people one most likely wants close by.
        val people = snapshot.people.sortedByDescending { it.favorite }
        val shown = people.toMutableList()
        val adapter = ArrayAdapter(this, android.R.layout.simple_list_item_1, shown.map(::label).toMutableList())

        val search = EditText(this).apply {
            hint = snapshot.labels.search
            setSingleLine()
            setTextColor(INK)
            background = GradientDrawable().apply {
                cornerRadius = dp(26).toFloat()
                setColor(FIELD)
            }
            setPadding(dp(18), dp(12), dp(18), dp(12))
        }
        root.addView(
            search,
            LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { setMargins(0, dp(16), 0, dp(8)) },
        )
        val list = ListView(this).apply {
            this.adapter = adapter
            divider = null
            setOnItemClickListener { _, _, position, _ -> choose(store, shown[position].id) }
        }
        root.addView(list, LinearLayout.LayoutParams(MATCH_PARENT, 0, 1f))

        search.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(text: CharSequence?, start: Int, count: Int, after: Int) = Unit
            override fun onTextChanged(text: CharSequence?, start: Int, before: Int, count: Int) = Unit
            override fun afterTextChanged(text: Editable?) {
                val query = normalize(text?.toString().orEmpty())
                shown.clear()
                shown.addAll(people.filter { query.isEmpty() || normalize(it.name).contains(query) })
                adapter.clear()
                adapter.addAll(shown.map(::label))
            }
        })
        search.gravity = Gravity.CENTER_VERTICAL
    }

    private fun label(person: WidgetPerson) = if (person.favorite) "★  ${person.name}" else person.name

    private fun choose(store: PeopleSnapshotStore, personId: String) {
        store.setPersonFor(appWidgetId, personId)
        val context = applicationContext
        val widgetId = appWidgetId
        CoroutineScope(SupervisorJob() + Dispatchers.Default).launch {
            try {
                PersonWidget().refresh(context, GlanceAppWidgetManager(context).getGlanceIdBy(widgetId))
            } catch (error: Exception) {
                // Drawn on the next update instead.
            }
        }
        setResult(Activity.RESULT_OK, Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId))
        finish()
    }

    private fun normalize(value: String): String =
        Normalizer.normalize(value, Normalizer.Form.NFD).replace(Regex("\\p{M}"), "").lowercase()

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    companion object {
        private val SURFACE = Color.rgb(0xFF, 0xFD, 0xFD)
        private val FIELD = Color.rgb(0xF2, 0xEE, 0xF7)
        private val INK = Color.rgb(0x1C, 0x07, 0x52)
    }
}

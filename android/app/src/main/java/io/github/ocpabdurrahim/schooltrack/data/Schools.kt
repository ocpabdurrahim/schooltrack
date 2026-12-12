package io.github.ocpabdurrahim.schooltrack.data

import android.content.Context
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FirebaseFirestore
import java.net.HttpURLConnection
import java.net.URL
import org.json.JSONObject

/**
 * Which school this copy of the app is talking to.
 *
 * Every school is its OWN Firebase project -- its own sign-ins, its own
 * records, no shared database and no way for one school to read another by
 * accident. That is the right arrangement and it is not changing. What was
 * wrong is that the project was compiled in, so one APK served exactly one
 * school and a second school meant a second build, a second applicationId, a
 * second keystore and a second update channel. uSkill's head teacher could
 * sign in to their website and not to the app, with the same password, and no
 * message that made sense of it: the account was fine, the app was simply
 * looking in Matkhola's database for it.
 *
 * So the project is chosen at RUN time instead. Pick a school, and this holds
 * the FirebaseApp for it; every repository asks here for its database rather
 * than for "the" database.
 *
 * THE BUILT-IN SCHOOL KEEPS THE DEFAULT FirebaseApp. Firebase stores a signed-
 * in session per app NAME, so moving Matkhola onto a named app would have
 * signed out every teacher already using it, on an update they did not ask
 * for, with no warning and nothing on screen to explain it. Matkhola therefore
 * stays on the default app that google-services.json sets up, and other
 * schools get named ones. The asymmetry is deliberate and it is worth it.
 */
data class SchoolEntry(
    val id: String,
    val name: String,
    val projectId: String,
    val apiKey: String,
    val appId: String,
    val senderId: String,
    val storageBucket: String,
) {
    fun options(): FirebaseOptions = FirebaseOptions.Builder()
        .setProjectId(projectId)
        .setApiKey(apiKey)
        .setApplicationId(appId)
        .setGcmSenderId(senderId)
        .setStorageBucket(storageBucket)
        .build()
}

/** Reads one school out of the registry's JSON, or null if a field is missing. */
fun schoolFromJson(o: JSONObject): SchoolEntry? {
    val id = o.optString("id")
    val projectId = o.optString("projectId")
    val apiKey = o.optString("apiKey")
    val appId = o.optString("appId")
    val senderId = o.optString("senderId")
    if (id.isEmpty() || projectId.isEmpty() || apiKey.isEmpty() ||
        appId.isEmpty() || senderId.isEmpty()
    ) return null
    return SchoolEntry(
        id = id,
        name = o.optString("name").ifEmpty { id },
        projectId = projectId,
        apiKey = apiKey,
        appId = appId,
        senderId = senderId,
        // Older entries may not carry one; Firebase's own default is this shape.
        storageBucket = o.optString("storageBucket").ifEmpty { "$projectId.firebasestorage.app" },
    )
}

/** Every school in a registry document, skipping any entry too incomplete to use. */
fun schoolsFromJson(body: String): List<SchoolEntry> {
    val arr = JSONObject(body).optJSONArray("schools") ?: return emptyList()
    return (0 until arr.length()).mapNotNull { schoolFromJson(arr.getJSONObject(it)) }
}

object Schools {
    /**
     * The school this APK was built around, and the one the default FirebaseApp
     * points at. It is in the list even with no network on a phone's first run,
     * which is the only reason the app can be useful before it has ever
     * reached the registry.
     */
    val BUILT_IN = SchoolEntry(
        id = "matkhola",
        name = "Matkhola ML High School",
        projectId = "schooltrack-1941",
        apiKey = "AIzaSyB6_nAgJNQKMBvLDOvjXxJjWnpbpUwMVvE",
        appId = "1:265452320590:android:4c2c58cea65fe62129501f",
        senderId = "265452320590",
        storageBucket = "schooltrack-1941.firebasestorage.app",
    )

    /**
     * Where the list of schools lives.
     *
     * The repository, not a server of ours: adding a school is then a commit,
     * not a release, and nobody has to wait for an APK to reach their phone.
     * The app already asks GitHub whether there is a newer version of itself,
     * so this adds no new thing that has to be reachable.
     *
     * None of it is secret. A Firebase config names a project; it grants
     * nothing. The rules are what keep one school out of another's records,
     * and they are enforced at the server whoever is asking.
     */
    const val REGISTRY_URL =
        "https://raw.githubusercontent.com/ocpabdurrahim/schooltrack/main/schools.json"

    private const val PREFS = "schooltrack.schools"
    private const val KEY_CHOSEN = "chosen.id"
    private const val KEY_REGISTRY = "registry.json"

    /** Copied from the repository's schools.json at build time. */
    const val SEED_ASSET = "schools.json"

    private var current: SchoolEntry? = null

    /** The chosen school, or null when nobody has chosen one on this phone yet. */
    val chosen: SchoolEntry? get() = current

    /**
     * The school id every record is filed under.
     *
     * Falls back to the built-in school rather than throwing. Nothing should
     * reach a repository before a school is chosen -- the app puts the picker
     * in front of everything -- but a crash on a path I have not thought of
     * would be a worse answer than the behaviour this app has always had.
     */
    val id: String get() = (current ?: BUILT_IN).id

    val db: FirebaseFirestore get() = FirebaseFirestore.getInstance(app())
    val auth: FirebaseAuth get() = FirebaseAuth.getInstance(app())

    private fun app(): FirebaseApp {
        val school = current ?: BUILT_IN
        // The built-in school IS the default app: see the note at the top.
        if (school.projectId == BUILT_IN.projectId) return FirebaseApp.getInstance()
        return try {
            FirebaseApp.getInstance(school.id)
        } catch (_: IllegalStateException) {
            FirebaseApp.getInstance()
        }
    }

    /**
     * Start talking to a school. Safe to call again with the same one.
     *
     * Initialising a FirebaseApp twice under one name throws, so an existing
     * one is reused -- which is what happens on every rotation and every
     * return to the app.
     */
    fun use(context: Context, school: SchoolEntry) {
        if (school.projectId != BUILT_IN.projectId) {
            try {
                FirebaseApp.getInstance(school.id)
            } catch (_: IllegalStateException) {
                FirebaseApp.initializeApp(context.applicationContext, school.options(), school.id)
            }
        }
        current = school
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().putString(KEY_CHOSEN, school.id).apply()
        Emulators.wire(app())
    }

    /** Forget the choice, so the picker comes back. Does not sign anybody out. */
    fun forget(context: Context) {
        current = null
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().remove(KEY_CHOSEN).apply()
    }

    /** The schools this phone knows about: whatever it last fetched, plus the built-in one. */
    fun known(context: Context): List<SchoolEntry> {
        val cached = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString(KEY_REGISTRY, null)
        val fetched = if (cached.isNullOrEmpty()) emptyList() else runCatching {
            schoolsFromJson(cached)
        }.getOrDefault(emptyList())
        // ORDER IS PRECEDENCE: merge() lets later entries overwrite earlier
        // ones by id, so the seed fills in schools this phone has never
        // fetched, and anything actually fetched then wins. A school that
        // moves project or rotates a key is corrected by the registry; the
        // seed only ever answers for what the registry has not said yet.
        return merge(seed(context) + fetched)
    }

    /**
     * The registry as it stood when this APK was built, read from assets.
     *
     * Empty on any failure, which is the honest answer: BUILT_IN is added by
     * merge() regardless, so a missing or broken asset costs the extra schools
     * and nothing else -- the app still starts and still knows its own school.
     */
    fun seed(context: Context): List<SchoolEntry> = runCatching {
        context.assets.open(SEED_ASSET).bufferedReader().use { schoolsFromJson(it.readText()) }
    }.getOrDefault(emptyList())

    /**
     * The built-in school first, then the rest, with no duplicates.
     *
     * The registry's copy of a school wins over the built-in one where both
     * exist: the registry is the thing that can be corrected without a release.
     */
    fun merge(fetched: List<SchoolEntry>): List<SchoolEntry> {
        val byId = LinkedHashMap<String, SchoolEntry>()
        byId[BUILT_IN.id] = BUILT_IN
        for (s in fetched) byId[s.id] = s
        return byId.values.toList()
    }

    /** Re-read the choice a previous run made. Call once, before anything else. */
    fun restore(context: Context) {
        val savedId = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString(KEY_CHOSEN, null) ?: return
        val school = known(context).firstOrNull { it.id == savedId } ?: return
        use(context, school)
    }

    /**
     * Fetch the registry and keep it for next time. Quiet on failure: a phone
     * with no signal still has its cache and the built-in school.
     */
    fun refresh(context: Context): List<SchoolEntry> = fetch(context) ?: known(context)

    /**
     * The same fetch, but it ADMITS FAILURE: null means the registry could not
     * be read, as opposed to "this phone knows one school".
     *
     * refresh() cannot tell those apart -- it returns the cache either way --
     * and a screen built on it shows a one-school list identically whether the
     * school list is short or the network is down. A user whose phone quietly
     * failed to reach the registry is told, in effect, that the other school
     * does not exist. That is the difference this function exists to carry.
     */
    fun fetch(context: Context): List<SchoolEntry>? {
        val body = runCatching { get(REGISTRY_URL) }.getOrNull() ?: return null
        val fetched = runCatching { schoolsFromJson(body) }.getOrDefault(emptyList())
        if (fetched.isEmpty()) return null
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().putString(KEY_REGISTRY, body).apply()
        return merge(fetched)
    }

    private fun get(url: String): String {
        val conn = URL(url).openConnection() as HttpURLConnection
        conn.connectTimeout = 10_000
        conn.readTimeout = 10_000
        try {
            if (conn.responseCode !in 200..299) error("registry: HTTP ${conn.responseCode}")
            return conn.inputStream.bufferedReader().use { it.readText() }
        } finally {
            conn.disconnect()
        }
    }
}

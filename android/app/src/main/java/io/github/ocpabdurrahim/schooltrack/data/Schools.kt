package io.github.ocpabdurrahim.schooltrack.data

import android.content.Context
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseAuthInvalidCredentialsException
import com.google.firebase.auth.FirebaseAuthInvalidUserException
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreSettings
import com.google.firebase.firestore.PersistentCacheSettings
import java.net.HttpURLConnection
import java.net.URL
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withContext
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

/**
 * No school accepted that address and password.
 *
 * Its own type so the sign-in screen can tell it apart from a phone with no
 * signal. Both used to read "That email and password did not match", which is
 * a confident lie when the truth is that nothing was ever asked.
 */
class NoSchoolForAccount : Exception("no school accepted those credentials")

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
        ensure(context, school)
        current = school
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().putString(KEY_CHOSEN, school.id).apply()
        OfflineSync.refreshSchool()
    }

    /**
     * Make sure a school's FirebaseApp exists, WITHOUT choosing it.
     *
     * use() is the one that commits -- it records the choice on the phone and
     * points every repository at it. Signing in has to talk to a school
     * before it knows whether that is the right school, so it needs this
     * half: build the connection, wire the emulators, change nothing else.
     */
    fun ensure(context: Context, school: SchoolEntry): FirebaseApp {
        val app = if (school.projectId == BUILT_IN.projectId) {
            FirebaseApp.getInstance()
        } else {
            try {
                FirebaseApp.getInstance(school.id)
            } catch (_: IllegalStateException) {
                FirebaseApp.initializeApp(context.applicationContext, school.options(), school.id)
            }
        }
        // Before any sign-in, never after: an app that was not pointed at the
        // emulators talks to the school's REAL records instead.
        Emulators.wire(app)
        // Ensure persistent offline cache (100 MB) is active before queries/writes run.
        runCatching {
            val fs = FirebaseFirestore.getInstance(app)
            fs.firestoreSettings = FirebaseFirestoreSettings.Builder()
                .setLocalCacheSettings(
                    PersistentCacheSettings.newBuilder()
                        .setSizeBytes(100L * 1024L * 1024L)
                        .build(),
                )
                .build()
        }
        return app
    }

    /**
     * The schools to try, best guess first.
     *
     * Whoever signed in on this phone last is overwhelmingly likely to be
     * signing in again, so that school goes first and the ordinary case costs
     * one request. The ordering itself is pure and lives in order() below, so
     * it can be tested without a phone.
     */
    fun tryOrder(context: Context): List<SchoolEntry> = order(
        known(context),
        current?.id ?: context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString(KEY_CHOSEN, null),
    )

    /**
     * `first` to the front, everything else in the order it came, nothing
     * dropped and nothing repeated.
     *
     * Every school must still be in the result. Signing in walks this list
     * and gives up at the end of it, so a school quietly lost here is a
     * member of staff told their own password is wrong.
     */
    fun order(all: List<SchoolEntry>, first: String?): List<SchoolEntry> {
        val head = all.firstOrNull { it.id == first } ?: return all
        return listOf(head) + all.filterNot { it.id == head.id }
    }

    /**
     * Sign in without being told which school.
     *
     * THE PHONE NO LONGER ASKS which school you are with. It cannot simply be
     * told from the address either: every school is its own Firebase project
     * with its own sign-ins, so an address and password only mean anything
     * INSIDE one project, and there is no register that maps one to the other
     * -- deliberately, because such a register would answer "does this person
     * work at that school?" to anybody who asked.
     *
     * So it tries them, nearest guess first, and stops at the one that says
     * yes. Two schools means at most two requests. What this costs, said
     * plainly: a password typed here is offered to each school's project
     * until one accepts it. No school can read a password -- Firebase never
     * exposes them -- but a failed attempt is a failed attempt in that
     * project's records. It is the price of not asking the question, and it
     * grows with the number of schools.
     *
     * Returns the school that accepted, or null if none did. Anything that is
     * NOT a rejected credential -- no signal, a throttled phone -- is thrown,
     * because "that password is wrong" is a lie when the truth is that the
     * phone never got an answer.
     */
    suspend fun signInAnywhere(
        context: Context,
        email: String,
        password: String,
    ): SchoolEntry? {
        val address = email.trim().lowercase()
        val tried = mutableSetOf<String>()

        suspend fun attempt(schools: List<SchoolEntry>): SchoolEntry? {
            for (school in schools) {
                if (!tried.add(school.id)) continue
                val auth = FirebaseAuth.getInstance(ensure(context, school))
                try {
                    auth.signInWithEmailAndPassword(address, password).await()
                    use(context, school)
                    return school
                } catch (_: FirebaseAuthInvalidUserException) {
                    continue          // nobody of that name here
                } catch (_: FirebaseAuthInvalidCredentialsException) {
                    continue          // wrong password, or enumeration protection hiding which
                }
            }
            return null
        }

        attempt(tryOrder(context))?.let { return it }

        // Every school this phone knew said no. Before believing that, ask the
        // registry: a school added since this phone last looked would be
        // invisible, and its staff would be told their own password is wrong.
        val fresh = withContext(Dispatchers.IO) { fetch(context) } ?: return null
        return attempt(fresh)
    }

    /**
     * Send a password-reset mail from whichever school knows the address.
     *
     * Same problem as signing in, same answer. Returns the school that sent
     * it, or null if no school has that address.
     */
    suspend fun resetPasswordAnywhere(context: Context, email: String): SchoolEntry? {
        val address = email.trim().lowercase()
        for (school in tryOrder(context)) {
            val auth = FirebaseAuth.getInstance(ensure(context, school))
            try {
                auth.sendPasswordResetEmail(address).await()
                return school
            } catch (_: FirebaseAuthInvalidUserException) {
                continue
            }
        }
        return null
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
     * Fetch the registry and keep it for next time.
     *
     * IT ADMITS FAILURE: null means the registry could not be read, as opposed
     * to "this phone knows these schools". Signing in needs that difference.
     * It walks the schools it knows and, if every one of them says no, comes
     * here before believing it -- because a school added since this phone last
     * looked would otherwise be invisible, and its staff told that their own
     * password is wrong. A version that quietly returned the cache on failure
     * could not tell "no such school" from "no signal", and would hand back
     * the same short list either way.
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

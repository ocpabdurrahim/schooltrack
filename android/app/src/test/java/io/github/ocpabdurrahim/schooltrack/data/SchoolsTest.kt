package io.github.ocpabdurrahim.schooltrack.data

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The registry is fetched from the internet and decides which database the app
 * talks to, so it is parsed defensively: a half-written entry must be left out
 * rather than produce a school that points nowhere, and a bad document must
 * never take the built-in school down with it.
 */
class SchoolsTest {

    private fun entry(
        id: String = "uskill",
        name: String = "uSkill English Academy",
        projectId: String = "uskillenglishacademy",
        apiKey: String = "key-1",
        appId: String = "1:2:android:3",
        senderId: String = "401195010438",
        bucket: String? = null,
    ): JSONObject = JSONObject().apply {
        put("id", id); put("name", name); put("projectId", projectId)
        put("apiKey", apiKey); put("appId", appId); put("senderId", senderId)
        if (bucket != null) put("storageBucket", bucket)
    }

    @Test
    fun `reads every field of a complete entry`() {
        val s = schoolFromJson(entry(bucket = "b.appspot.com"))!!
        assertEquals("uskill", s.id)
        assertEquals("uSkill English Academy", s.name)
        assertEquals("uskillenglishacademy", s.projectId)
        assertEquals("key-1", s.apiKey)
        assertEquals("1:2:android:3", s.appId)
        assertEquals("401195010438", s.senderId)
        assertEquals("b.appspot.com", s.storageBucket)
    }

    @Test
    fun `a missing storage bucket falls back to the project's own`() {
        assertEquals(
            "uskillenglishacademy.firebasestorage.app",
            schoolFromJson(entry())!!.storageBucket,
        )
    }

    @Test
    fun `a missing name falls back to the id, never to blank`() {
        val s = schoolFromJson(entry(name = ""))!!
        assertEquals("uskill", s.name)
    }

    @Test
    fun `an entry without the fields needed to reach a project is refused`() {
        // Each of these alone makes the entry useless, and a school that cannot
        // be reached is worse on the picker than a school that is absent: it
        // fails only after somebody has typed their password into it.
        assertNull(schoolFromJson(entry(id = "")))
        assertNull(schoolFromJson(entry(projectId = "")))
        assertNull(schoolFromJson(entry(apiKey = "")))
        assertNull(schoolFromJson(entry(appId = "")))
        assertNull(schoolFromJson(entry(senderId = "")))
    }

    @Test
    fun `a broken entry is skipped and the good ones still load`() {
        val body = JSONObject().put(
            "schools",
            listOf(entry(id = "good"), entry(id = "broken", apiKey = ""), entry(id = "alsogood"))
                .fold(org.json.JSONArray()) { a, o -> a.put(o) },
        ).toString()
        assertEquals(listOf("good", "alsogood"), schoolsFromJson(body).map { it.id })
    }

    @Test
    fun `a document with no schools in it yields none rather than failing`() {
        assertEquals(emptyList<SchoolEntry>(), schoolsFromJson(JSONObject().toString()))
    }

    @Test
    fun `the built-in school is always offered, even with an empty registry`() {
        val merged = Schools.merge(emptyList())
        assertEquals(listOf(Schools.BUILT_IN.id), merged.map { it.id })
    }

    @Test
    fun `the built-in school comes first, with the rest after it`() {
        val merged = Schools.merge(listOf(schoolFromJson(entry())!!))
        assertEquals(listOf("matkhola", "uskill"), merged.map { it.id })
    }

    @Test
    fun `the registry can correct the built-in school without a new release`() {
        // The whole reason the registry outranks the bundled copy: if Matkhola's
        // project ever moves, every phone must be able to follow it without
        // waiting for an APK.
        val corrected = schoolFromJson(
            entry(id = "matkhola", name = "Matkhola ML High School (new)", projectId = "moved"),
        )!!
        val merged = Schools.merge(listOf(corrected))
        assertEquals(1, merged.size)
        assertEquals("moved", merged[0].projectId)
    }

    @Test
    fun `the same school twice in the registry is listed once`() {
        val merged = Schools.merge(listOf(schoolFromJson(entry())!!, schoolFromJson(entry())!!))
        assertEquals(listOf("matkhola", "uskill"), merged.map { it.id })
    }

    @Test
    fun `the built-in school can actually reach a project`() {
        // A typo in the bundled constants would strand every first run, before
        // the registry has ever been fetched.
        with(Schools.BUILT_IN) {
            assertTrue(id.isNotEmpty())
            assertTrue(projectId.isNotEmpty())
            assertTrue(apiKey.startsWith("AIza"))
            assertTrue(appId.contains(":android:"))
            assertTrue(senderId.isNotEmpty())
        }
    }

    @Test
    fun `the registry lives on a address the app can actually fetch`() {
        assertTrue(Schools.REGISTRY_URL.startsWith("https://"))
        assertTrue(Schools.REGISTRY_URL.endsWith("schools.json"))
    }
}

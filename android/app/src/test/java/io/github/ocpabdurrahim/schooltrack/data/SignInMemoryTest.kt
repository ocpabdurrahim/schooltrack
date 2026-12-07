package io.github.ocpabdurrahim.schooltrack.data

import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * What the sign-in screen will put back in the box.
 *
 * The same cases as worthRemembering in web/src/data/signin.test.ts, on
 * purpose: a teacher who uses the phone and the website should not find two
 * different addresses filled in two different ways.
 */
class SignInMemoryTest {

    @Test
    fun `keeps the address in the form the app actually signs in with`() {
        // Access.kt signs in with the address trimmed and lowercased.
        // Remembering the raw typing would prefill a box that does not match
        // what worked -- which looks identical and behaves differently.
        assertEquals("head@school.example", worthRemembering("  Head@School.Example  "))
    }

    @Test
    fun `keeps an ordinary address unchanged`() {
        assertEquals("teacher@school.example", worthRemembering("teacher@school.example"))
    }

    @Test
    fun `keeps nothing when nothing was typed`() {
        assertEquals("", worthRemembering(""))
        assertEquals("", worthRemembering("   "))
    }

    @Test
    fun `keeps nothing that is not an address`() {
        assertEquals("", worthRemembering("head"))
        assertEquals("", worthRemembering("not an address"))
    }

    @Test
    fun `is generous about what an address looks like`() {
        // This decides what to PREFILL, not who may sign in. The server
        // decides that, and a stricter rule here would only mean a teacher
        // with an unusual address gets an empty box for no benefit.
        assertEquals("a@b", worthRemembering("a@b"))
        assertEquals(
            "first.last+marks@school.example.bd",
            worthRemembering("first.last+marks@school.example.bd"),
        )
    }

    @Test
    fun `never keeps a password, whatever is passed to it`() {
        // This function is the only thing the app remembers about signing in.
        // Nothing ever calls it with a password -- that is the real defence --
        // but it would not keep one if it did.
        assertEquals("", worthRemembering("hunter2"))
    }
}

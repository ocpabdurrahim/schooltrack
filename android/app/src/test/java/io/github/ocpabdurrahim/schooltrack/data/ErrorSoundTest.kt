package io.github.ocpabdurrahim.schooltrack.data

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The twin of the shouldSound tests in web/src/errorsound.test.ts, case for
 * case. The sound itself -- the notes and the rendering -- is ChimeTest's.
 */
class ErrorSoundTest {

    @Test
    fun saysNothingWhenThereIsNoRefusal() {
        assertFalse(shouldSound("", ""))
    }

    @Test
    fun soundsARefusalThatHasJustAppeared() {
        assertTrue(shouldSound("", "That mark is more than the paper is out of."))
    }

    @Test
    fun doesNotSoundTheSameRefusalTwice() {
        val same = "No roll 14 in Class 9 A."
        assertFalse(shouldSound(same, same))
    }

    @Test
    fun soundsADifferentRefusalStraightAfterOneBecauseItIsNews() {
        assertTrue(shouldSound("No roll 14 in Class 9 A.", "That exam is published."))
    }

    @Test
    fun saysNothingWhenARefusalIsCleared() {
        assertFalse(shouldSound("No roll 14 in Class 9 A.", ""))
    }

    @Test
    fun soundsTheSameRefusalAgainOnceItHasBeenClearedInBetween() {
        assertTrue(shouldSound("", "No roll 14 in Class 9 A."))
    }

    @Test
    fun treatsAMessageOfNothingButSpacesAsNoRefusalAtAll() {
        assertFalse(shouldSound("", "   "))
    }
}

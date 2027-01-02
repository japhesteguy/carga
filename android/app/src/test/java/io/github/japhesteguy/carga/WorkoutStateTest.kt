package io.github.japhesteguy.carga

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotSame
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** Robolectric only for Android's own JSON, which treats null in its own way. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class WorkoutStateTest {
    private val now = 1_000_000L

    // As js/remote.js sends it
    private val efforts = """[{"label":"RPE 7","rpe":7},{"label":"RPE 8","rpe":8},{"label":"RPE 9","rpe":9}]"""
    private val w0 = """{"slot":"d1-1","ex":"press","key":"w0","w":12.5,"reps":10,"rest":60,"title":"Press","text":"Warm-up, 12.5 kg × 10","buttons":[{"label":"Save warm-up set","rpe":null}]}"""
    private val s0 = """{"slot":"d1-1","ex":"press","key":"s0","w":20,"reps":8,"rest":150,"title":"Press, set 1 of 2","text":"20 kg × 8","buttons":$efforts}"""
    private val s1 = """{"slot":"d1-1","ex":"press","key":"s1","w":20,"reps":8,"rest":0,"title":"Press, set 2 of 2","text":"20 kg × 8","buttons":$efforts}"""
    private fun message(vararg steps: String, id: Long = 5, seen: Long = 0, rest: Long? = null) =
        JSONObject("""{"type":"workout","seen":$seen,"workout":{"id":$id,"name":"Push","sound":false,"rest":${rest?.let { """{"end":$it,"total":90}""" }},"steps":[${steps.joinToString()}]}}""")
    private val nothing = JSONObject("""{"type":"workout","seen":0,"workout":null}""")

    private val start = WorkoutState().publish(message(w0, s0, s1), now)
    private fun WorkoutState.keys() = steps.map { it.key }

    @Test fun `reads the workout the page sends`() {
        assertEquals(listOf(5L, "Push", false, null), listOf(start.workout, start.name, start.sound, start.restEnd))
        assertEquals(Step("d1-1", "press", "w0", "Press", "Warm-up, 12.5 kg × 10", 12.5, 10, 60, listOf(Button("Save warm-up set", null))), start.steps[0])
        assertEquals(listOf(Button("RPE 7", 7), Button("RPE 8", 8), Button("RPE 9", 9)), start.steps[1].buttons)
    }

    @Test fun `a tap waits for the page, and the next step and the rest start`() {
        val s = start.log(5, "d1-1", "w0", null, now)
        assertEquals(listOf(Event(1, 5, "d1-1", "press", "w0", 12.5, 10, null, now)), s.waiting)
        assertEquals(listOf("s0", "s1"), s.keys())
        assertEquals(now + 60_000, s.restEnd)
        assertEquals(1L, s.lastId)
    }

    @Test fun `no rest after the last step`() {
        val s = WorkoutState().publish(message(s1, rest = now + 5_000), now).log(5, "d1-1", "s1", 8, now)
        assertNull(s.restEnd)
        assertEquals(emptyList<Step>(), s.steps)
        assertSame(s, s.log(5, "d1-1", "s1", 8, now + 60_000))
    }

    @Test fun `a double tap saves one set`() {
        val s = start.log(5, "d1-1", "w0", null, now)
        assertSame(s, s.log(5, "d1-1", "s0", 8, now + 1_999))
    }

    @Test fun `after 2 seconds the next tap counts`() {
        val s = start.log(5, "d1-1", "w0", null, now).log(5, "d1-1", "s0", 9, now + 2_000)
        assertEquals(listOf(1L to null, 2L to 9), s.waiting.map { it.id to it.rpe })
        assertEquals(now + 2_000 + 150_000, s.restEnd)
    }

    @Test fun `a clock set back doesn't block the buttons`() {
        val s = start.log(5, "d1-1", "w0", null, now).log(5, "d1-1", "s0", 8, now - 3_600_000)
        assertEquals(2, s.waiting.size)
    }

    @Test fun `a button of an old notification does nothing`() {
        val s = start.log(5, "d1-1", "w0", null, now)
        val later = now + 10_000
        assertSame(s, s.log(5, "d1-1", "w0", null, later))
        assertSame(s, s.log(5, "d1-2", "s0", 8, later))
        assertSame(s, s.log(4, "d1-1", "s0", 8, later))
        assertSame(s, s.log(5, "d1-1", "s0", null, later)) // not one of its buttons
        assertSame(s, s.log(5, "d1-1", "s0", 10, later))
        val empty = WorkoutState()
        assertSame(empty, empty.log(5, "d1-1", "s0", 8, later))
    }

    @Test fun `a step that needs the app can't be logged`() {
        val s = WorkoutState().publish(message(s0.replace("\"w\":20", "\"w\":null").replace(efforts, "[]")), now)
        assertNull(s.steps[0].w)
        assertSame(s, s.log(5, "d1-1", "s0", 8, now))
    }

    @Test fun `once the page has every tap, its list wins`() {
        val s = start.log(5, "d1-1", "w0", null, now).publish(message(s1, seen = 1, rest = now + 90_000), now + 100)
        assertEquals(emptyList<Event>(), s.waiting)
        assertEquals(listOf("s1"), s.keys())
        assertEquals(now + 90_000, s.restEnd)
        assertEquals(1L, s.lastId)
    }

    @Test fun `a list from before the last tap doesn't undo it`() {
        val tapped = start.log(5, "d1-1", "w0", null, now).log(5, "d1-1", "s0", 8, now + 3_000)
        val s = tapped.publish(message(s0, s1, seen = 1, rest = now + 60_000), now + 3_100)
        assertEquals(listOf(2L), s.waiting.map { it.id })
        assertEquals(listOf("s1"), s.keys())
        assertEquals(now + 3_000 + 150_000, s.restEnd)
    }

    @Test fun `another workout starts clean, but numbers never repeat`() {
        val s = start.log(5, "d1-1", "w0", null, now).publish(message(s0, id = 6), now + 100)
        assertEquals(listOf(6L, emptyList<Event>(), listOf("s0"), null, 1L), listOf(s.workout, s.waiting, s.keys(), s.restEnd, s.lastId))
    }

    @Test fun `no workout leaves nothing`() {
        val s = start.log(5, "d1-1", "w0", null, now).publish(nothing, now + 100)
        assertEquals(listOf(null, "", emptyList<Step>(), null, emptyList<Event>(), 1L), listOf(s.workout, s.name, s.steps, s.restEnd, s.waiting, s.lastId))
    }

    @Test fun `a rest that is running is kept`() {
        assertEquals(now + 1, start.publish(message(s0, rest = now + 1), now).restEnd)
    }

    @Test fun `a rest from hours ago never rings`() {
        assertNull(start.publish(message(s0, rest = now - 7_200_000), now).restEnd)
        assertNull(start.publish(message(s0, rest = now), now).restEnd)
    }

    @Test fun `a save just as the rest ends doesn't silence it`() {
        val resting = start.publish(message(s0, rest = now + 1_000), now)
        assertEquals(now + 1_000, resting.publish(message(s0, rest = now + 1_000), now + 1_200).restEnd)
        assertNull(resting.publish(message(s0), now + 500).restEnd) // skipped in the app
    }

    @Test fun `a rest ends only once, and only its own`() {
        val resting = start.publish(message(s0, rest = now + 1_000), now)
        assertSame(resting, resting.restOver(now + 999))
        val over = resting.restOver(now + 1_000)
        assertNotSame(resting, over)
        assertNull(over.restEnd)
        assertNull(over.publish(message(s0, rest = now + 1_000), now + 1_200).restEnd)
    }

    @Test fun `survives being saved`() {
        val noWeight = s1.replace("\"w\":20", "\"w\":null")
        val s = WorkoutState().publish(message(w0, noWeight, s0), now).log(5, "d1-1", "w0", null, now).log(5, "d1-1", "s1", 8, now + 2_000)
        for (x in listOf(s, start, WorkoutState(), s.publish(nothing, now))) assertEquals(x, WorkoutState.fromJson(JSONObject(x.toJson().toString())))
        assertEquals(listOf(null, 8), s.waiting[1].let { listOf(it.w, it.rpe) })
    }
}

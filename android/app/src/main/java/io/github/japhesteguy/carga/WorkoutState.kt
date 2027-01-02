package io.github.japhesteguy.carga

import org.json.JSONArray
import org.json.JSONObject

/** Taps closer than this to the last one are a double tap: by then the button belongs to the next set. */
private const val DOUBLE_TAP = 2_000L

data class Button(val label: String, val rpe: Int?)

/** One set left to do, already worked out by js/remote.js. Nothing here decides a weight, a target or what comes next. */
data class Step(
    val slot: String, val ex: String, val key: String, val title: String, val text: String,
    val w: Double?, val reps: Int, val rest: Int, val buttons: List<Button>,
)

/** A tap on a button, until the page says it has it. */
data class Event(
    val id: Long, val workout: Long, val slot: String, val ex: String, val key: String,
    val w: Double?, val reps: Int, val rpe: Int?, val t: Long,
)

/**
 * The open workout as the notification needs it, with the taps the page hasn't seen yet. It works while the page is closed.
 * Every change gives a new one. A call that changes nothing gives the same object.
 */
data class WorkoutState(
    val workout: Long? = null, val name: String = "", val sound: Boolean = true,
    val steps: List<Step> = emptyList(), val restEnd: Long? = null,
    val waiting: List<Event> = emptyList(), val lastId: Long = 0, val lastTap: Long = 0,
) {
    /** The page saved something and sent what is left. */
    fun publish(message: JSONObject, now: Long): WorkoutState {
        val next = message.optJSONObject("workout") ?: return WorkoutState(lastId = lastId, lastTap = lastTap)
        val id = next.getLong("id")
        val seen = message.getLong("seen")
        val unseen = if (id == workout) waiting.filter { it.id > seen } else emptyList()
        val fresh = copy(workout = id, name = next.getString("name"), sound = next.getBoolean("sound"), waiting = unseen)
        if (unseen.isNotEmpty()) return fresh // this list is older than those taps, and would bring their sets back
        val end = next.optJSONObject("rest")?.getLong("end")
        // One already over doesn't ring, unless it is the one being waited for: its alarm is about to.
        return fresh.copy(steps = next.getJSONArray("steps").objects().map(::step), restEnd = end?.takeIf { it > now || it == restEnd })
    }

    /** A button of the notification. Only those of the first step count, so an old notification can't save another set. */
    fun log(workout: Long, slot: String, key: String, rpe: Int?, now: Long): WorkoutState {
        val step = steps.firstOrNull() ?: return this
        if (workout != this.workout || slot != step.slot || key != step.key || step.buttons.none { it.rpe == rpe }) return this
        if (now - lastTap in 0 until DOUBLE_TAP) return this
        val event = Event(lastId + 1, workout, step.slot, step.ex, step.key, step.w, step.reps, rpe, now)
        return copy(
            steps = steps.drop(1), restEnd = if (step.rest > 0) now + step.rest * 1_000L else null,
            waiting = waiting + event, lastId = event.id, lastTap = now,
        )
    }

    /** The alarm for this time rang. */
    fun restOver(end: Long) = if (end == restEnd) copy(restEnd = null) else this

    fun toJson(): JSONObject = JSONObject()
        .put("workout", workout.orNull()).put("name", name).put("sound", sound).put("restEnd", restEnd.orNull())
        .put("steps", JSONArray(steps.map { s ->
            JSONObject().put("slot", s.slot).put("ex", s.ex).put("key", s.key).put("title", s.title).put("text", s.text)
                .put("w", s.w.orNull()).put("reps", s.reps).put("rest", s.rest)
                .put("buttons", JSONArray(s.buttons.map { JSONObject().put("label", it.label).put("rpe", it.rpe.orNull()) }))
        }))
        .put("waiting", waitingJson()).put("lastId", lastId).put("lastTap", lastTap)

    /** The waiting taps, in the form js/remote.js reads. */
    fun waitingJson() = JSONArray(waiting.map {
        JSONObject().put("id", it.id).put("workout", it.workout).put("slot", it.slot).put("ex", it.ex).put("key", it.key)
            .put("w", it.w.orNull()).put("reps", it.reps).put("rpe", it.rpe.orNull()).put("t", it.t)
    })

    companion object {
        fun fromJson(json: JSONObject) = WorkoutState(
            workout = json.orNull("workout", json::getLong), name = json.getString("name"), sound = json.getBoolean("sound"),
            steps = json.getJSONArray("steps").objects().map(::step), restEnd = json.orNull("restEnd", json::getLong),
            waiting = json.getJSONArray("waiting").objects().map {
                Event(
                    it.getLong("id"), it.getLong("workout"), it.getString("slot"), it.getString("ex"), it.getString("key"),
                    it.orNull("w", it::getDouble), it.getInt("reps"), it.orNull("rpe", it::getInt), it.getLong("t"),
                )
            },
            lastId = json.getLong("lastId"), lastTap = json.getLong("lastTap"),
        )
    }
}

private fun step(json: JSONObject) = Step(
    json.getString("slot"), json.getString("ex"), json.getString("key"), json.getString("title"), json.getString("text"),
    json.orNull("w", json::getDouble), json.getInt("reps"), json.getInt("rest"),
    json.getJSONArray("buttons").objects().map { Button(it.getString("label"), it.orNull("rpe", it::getInt)) },
)

private fun JSONArray.objects() = List(length(), ::getJSONObject)

/** put(name, null) removes the name, so a missing value has to be written as JSON's own null. */
private fun Any?.orNull() = this ?: JSONObject.NULL
private fun <T> JSONObject.orNull(name: String, get: (String) -> T): T? = if (isNull(name)) null else get(name)

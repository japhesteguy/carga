package io.github.japhesteguy.carga

import android.net.Uri
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/** The app has internet for the GIFs only. Anything else would be a way out for someone's data. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class GifAddressTest {
    private fun gif(url: String, method: String = "GET") = isGif(method, Uri.parse(url))

    @Test fun `every GIF of the library is let through`() {
        val library = RuntimeEnvironment.getApplication().assets.open("data/exercises.json").bufferedReader().readText()
        val codes = Regex("\"gif\": \"([^\"]*)\"").findAll(library).map { it.groupValues[1] }.toList()
        assertTrue(codes.size > 200)
        assertEquals(emptyList<String>(), codes.filterNot { gif("https://static.exercisedb.dev/media/$it.gif") })
    }

    @Test fun `everything else is blocked`() {
        val others = listOf(
            "http://static.exercisedb.dev/media/EIeI8Vf.gif", "https://static.exercisedb.dev/media/EIeI8Vf.gif?data=1",
            "https://static.exercisedb.dev/other/EIeI8Vf.gif", "https://static.exercisedb.dev/media/a/b.gif", "https://static.exercisedb.dev/",
            "https://static.exercisedb.dev.example.com/media/EIeI8Vf.gif", "https://me@static.exercisedb.dev/media/EIeI8Vf.gif",
            "https://static.exercisedb.dev:8443/media/EIeI8Vf.gif", "https://example.com/media/EIeI8Vf.gif", "$ORIGIN/index.html")
        assertEquals(emptyList<String>(), others.filter { gif(it) })
        assertEquals(false, gif("https://static.exercisedb.dev/media/EIeI8Vf.gif", "POST"))
    }
}

package io.github.japhesteguy.carga

import android.content.ClipboardManager
import android.webkit.WebView
import android.view.View
import android.view.ViewGroup
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/** The page's "copy" message with the clipboard of an emulator. */
@RunWith(AndroidJUnit4::class)
class ClipboardTest {
    private fun web(v: View): WebView? = v as? WebView ?: (v as? ViewGroup)?.let { g -> (0 until g.childCount).firstNotNullOfOrNull { web(g.getChildAt(it)) } }

    /** Runs a script in the page and waits for its answer. */
    private fun ActivityScenario<MainActivity>.js(script: String): String {
        val done = CountDownLatch(1)
        var answer = ""
        onActivity { a -> web(a.window.decorView)!!.evaluateJavascript(script) { answer = it; done.countDown() } }
        done.await(10, TimeUnit.SECONDS)
        return answer
    }
    private fun waitFor(what: String, ready: () -> Boolean) {
        repeat(150) { if (ready()) return; Thread.sleep(200) }
        throw AssertionError("Waited 30 seconds for $what")
    }

    @Test fun theWholeTextArrives() = ActivityScenario.launch(MainActivity::class.java).use { app ->
        waitFor("the page") { app.js("!!window.CargaAndroid && document.getElementById('main').innerHTML.length > 0") == "true" }
        app.js("CargaAndroid.postMessage(JSON.stringify({ type: 'copy', text: 'ñ\\n'.repeat(8000) }))")
        var got = ""
        waitFor("the clipboard") {
            app.onActivity { a -> got = a.getSystemService(ClipboardManager::class.java).primaryClip?.getItemAt(0)?.text?.toString().orEmpty() }
            got.length == 16000
        }
        assertEquals("ñ\n".repeat(8000), got)
    }
}

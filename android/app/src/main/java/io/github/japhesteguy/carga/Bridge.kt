package io.github.japhesteguy.carga

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context.MODE_PRIVATE
import android.net.Uri
import android.util.Log
import android.webkit.WebView
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewCompat.WebMessageListener
import org.json.JSONObject
import java.io.File
import java.util.concurrent.Executors
import kotlin.concurrent.thread

/** One at a time and in order, whatever happens to the screen. */
private val copying = Executors.newSingleThreadExecutor()

/** Messages to and from js/native.js. Each one is JSON with a "type". */
class Bridge(private val activity: MainActivity) : WebMessageListener {
    private var page: JavaScriptReplyProxy? = null
    private val toSave get() = File(activity.cacheDir, "save.json") // a file, so it survives while the "Save to" window is open

    override fun onPostMessage(view: WebView, message: WebMessageCompat, sourceOrigin: Uri, isMainFrame: Boolean, reply: JavaScriptReplyProxy) {
        page = reply
        val m = JSONObject(message.data ?: return)
        when (m.getString("type")) {
            "hello" -> {
                Log.i("Carga", "CargaReady") // the build's own check waits for this line
                sendCopied()
                send("state", "last" to 0) // no taps yet, but the page waits for this before it shows anything
            }
            "backup" -> copy(m.getString("name"), m.getString("text"))
            "saveFile" -> {
                toSave.writeText(m.getString("text"))
                activity.askWhereToSave(m.getString("name"))
            }
            "copy" -> activity.getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("Carga", m.getString("text")))
            "leave" -> activity.leave()
        }
    }

    private val memory get() = activity.getSharedPreferences("carga", MODE_PRIVATE)
    private fun sendCopied() = send("copied", "ok" to memory.getBoolean("copyOk", true), "at" to memory.getLong("copyAt", 0))

    private fun copy(name: String, text: String) = copying.execute {
        val ok = BackupFolder(activity.applicationContext).save(name, text)
        memory.edit().apply { putBoolean("copyOk", ok); if (ok) putLong("copyAt", System.currentTimeMillis()) }.apply()
        activity.runOnUiThread { sendCopied() }
    }

    /** False when the page hasn't said hello yet. */
    fun send(type: String, vararg data: Pair<String, Any?>): Boolean {
        val m = JSONObject().put("type", type)
        for ((key, value) in data) m.put(key, value ?: JSONObject.NULL)
        page?.postMessage(m.toString()) ?: return false
        return true
    }

    /** Writes the waiting backup where the user chose. Null when they cancelled. */
    fun saveTo(uri: Uri?) {
        if (uri == null) { send("saved", "ok" to null); return }
        thread {
            val ok = runCatching { activity.contentResolver.openOutputStream(uri, "wt")!!.use { out -> toSave.inputStream().use { it.copyTo(out) } } }
                .onFailure { Log.e("Carga", "The backup couldn't be saved", it) }.isSuccess
            activity.runOnUiThread { send("saved", "ok" to ok) }
        }
    }
}

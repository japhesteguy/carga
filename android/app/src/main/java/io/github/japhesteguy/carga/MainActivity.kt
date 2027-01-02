package io.github.japhesteguy.carga

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.os.SystemClock
import android.view.Gravity
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.addCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts.CreateDocument
import androidx.activity.result.contract.ActivityResultContracts.OpenDocument
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewAssetLoader.AssetsPathHandler
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature

/** The page's address. The database belongs to it, so changing it would lose every workout. */
const val ORIGIN = "https://appassets.androidplatform.net"

/** Where the exercise GIFs are. Their terms forbid keeping them in the app, so each one is loaded when it's on screen. */
private const val GIFS = "static.exercisedb.dev"
private const val HOUR = 3_600_000L

/** The only thing the page may load from the internet. */
fun isGif(method: String, url: Uri) =
    method == "GET" && url.scheme == "https" && url.authority == GIFS && url.query == null && Regex("/media/[A-Za-z0-9]+\\.gif").matches(url.path ?: "")

/** Shows the web screens, and lends them what a page can't do: file windows, the back button, the screen edges. */
class MainActivity : ComponentActivity() {
    private var web: WebView? = null
    private lateinit var bridge: Bridge
    private var cacheCleared: Long? = null
    private var fileChosen: ValueCallback<Array<Uri>>? = null

    private val openFile = registerForActivityResult(OpenDocument()) { answerFile(it) }
    private val createFile = registerForActivityResult(CreateDocument("application/json")) { bridge.saveTo(it) }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(SystemBarStyle.dark(Color.TRANSPARENT), SystemBarStyle.dark(Color.TRANSPARENT))
        super.onCreate(savedInstanceState)
        bridge = Bridge(this)
        val frame = FrameLayout(this)
        setContentView(frame)
        ViewCompat.setOnApplyWindowInsetsListener(frame) { view, insets ->
            val edges = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
            view.setPadding(edges.left, edges.top, edges.right, edges.bottom)
            WindowInsetsCompat.CONSUMED
        }
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            frame.addView(TextView(this).apply { setText(R.string.old_webview); gravity = Gravity.CENTER; setPadding(48, 48, 48, 48) })
            return
        }
        frame.addView(createWeb(), FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        onBackPressedDispatcher.addCallback(this) { if (!bridge.send("back")) leave() }
    }

    @SuppressLint("SetJavaScriptEnabled") // only scripts inside the app ever run
    private fun createWeb(): WebView {
        val files = WebViewAssetLoader.Builder().addPathHandler("/", AssetsPathHandler(this)).build()
        return WebView(this).also { view ->
            web = view
            view.setBackgroundColor(getColor(R.color.background))
            view.settings.javaScriptEnabled = true
            view.settings.allowFileAccess = false
            view.webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(v: WebView, request: WebResourceRequest): WebResourceResponse? =
                    if (isGif(request.method, request.url)) null // null lets it through to the internet
                    else files.shouldInterceptRequest(request.url) ?: WebResourceResponse("text/plain", "utf-8", 403, "Blocked", emptyMap(), ByteArray(0).inputStream())
                override fun shouldOverrideUrlLoading(v: WebView, request: WebResourceRequest) = !request.url.toString().startsWith("$ORIGIN/")
                override fun onRenderProcessGone(v: WebView, detail: RenderProcessGoneDetail): Boolean {
                    (v.parent as? FrameLayout)?.removeView(v)
                    v.destroy()
                    web = null
                    recreate()
                    return true
                }
            }
            view.webChromeClient = object : WebChromeClient() {
                override fun onShowFileChooser(v: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                    answerFile(null)
                    fileChosen = callback
                    // Any type: files sent from an iPhone often arrive without the right one
                    try { openFile.launch(arrayOf("*/*")) } catch (e: ActivityNotFoundException) { answerFile(null) }
                    return true
                }
            }
            WebViewCompat.addWebMessageListener(view, "CargaAndroid", setOf(ORIGIN), bridge)
            view.loadUrl("$ORIGIN/index.html")
        }
    }

    private fun answerFile(uri: Uri?) {
        fileChosen?.onReceiveValue(uri?.let { arrayOf(it) })
        fileChosen = null
    }

    /** Opens Android's "Save to" window. The answer goes to [Bridge.saveTo]. */
    fun askWhereToSave(name: String) {
        try { createFile.launch(name) } catch (e: ActivityNotFoundException) { bridge.send("saved", "ok" to false) }
    }

    /** Back to the phone's home screen. The workout stays open. */
    fun leave() { moveTaskToBack(true) }

    override fun onStart() {
        super.onStart()
        web?.run {
            // GIFs may stay in the browser's temporary files for an hour at most
            val now = SystemClock.elapsedRealtime()
            if (cacheCleared?.let { now - it < HOUR } != true) { clearCache(true); cacheCleared = now }
            onResume(); resumeTimers()
        }
    }

    /** Without this, the page would keep counting with the screen off and use battery. */
    override fun onStop() {
        web?.run { onPause(); pauseTimers() }
        super.onStop()
    }

    override fun onDestroy() {
        web?.destroy()
        super.onDestroy()
    }
}

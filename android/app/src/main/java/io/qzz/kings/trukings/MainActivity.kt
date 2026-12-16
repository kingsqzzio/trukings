package io.qzz.kings.trukings

import android.accounts.AccountManager
import android.annotation.SuppressLint
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.os.Bundle
import android.os.Message
import android.speech.tts.TextToSpeech
import android.speech.tts.Voice
import android.view.View
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import io.qzz.kings.trukings.databinding.ActivityMainBinding
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.io.IOException
import java.util.Locale

class MainActivity : AppCompatActivity() {

    private lateinit var binding: ActivityMainBinding
    private val uiScope = CoroutineScope(SupervisorJob() + Dispatchers.Main)

    private var hasCompletedInitialLoad: Boolean = false
    private var mainFrameLoadFailed: Boolean = false
    private var activeStartUrl: String = LOCAL_APP_URL
    private var tts: TextToSpeech? = null
    @Volatile
    private var ttsReady: Boolean = false

    private val googleAccountPickerLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            val pickedEmail =
                if (result.resultCode == RESULT_OK) {
                    result.data?.getStringExtra(AccountManager.KEY_ACCOUNT_NAME)?.trim()
                } else {
                    null
                }
            if (!pickedEmail.isNullOrBlank()) {
                val safeEmail = JSONObject.quote(pickedEmail)
                binding.webView.post {
                    binding.webView.evaluateJavascript(
                        "window.__trukingsOnGoogleAccountSelected && window.__trukingsOnGoogleAccountSelected($safeEmail);",
                        null
                    )
                }
            } else {
                binding.webView.post {
                    binding.webView.evaluateJavascript(
                        "window.__trukingsOnGoogleAccountCancelled && window.__trukingsOnGoogleAccountCancelled();",
                        null
                    )
                }
            }
        }

    companion object {
        private const val LOCAL_APP_URL = "https://localhost/trukings/"
        private const val FALLBACK_RENDER_URL = "https://trukings.onrender.com/trukings/"
        private const val ASSETS_ROOT = "trukings"
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityMainBinding.inflate(layoutInflater)
        setContentView(binding.root)

        applySystemBarInsets()

        val verText = "v${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})"
        binding.versionLabel.text = verText
        binding.loadingVersionLabel.text = verText

        configureWebView()
        setupTextToSpeech()
        setupBackNavigation()

        activeStartUrl = if (hasBundledLocalAssets()) {
            LOCAL_APP_URL
        } else {
            val configured = BuildConfig.WEB_APP_URL.trim()
            if (configured.startsWith("https://") && !configured.contains("localhost")) {
                if (configured.endsWith("/")) configured else "$configured/"
            } else {
                FALLBACK_RENDER_URL
            }
        }

        binding.retryButton.setOnClickListener {
            loadApp(activeStartUrl)
        }

        binding.checkUpdatesButton.setOnClickListener {
            Toast.makeText(this, "Buscando actualizaciones…", Toast.LENGTH_SHORT).show()
            uiScope.launch {
                AppUpdater.checkAndPromptUpdate(
                    this@MainActivity,
                    idToken = null,
                    silentIfUpToDate = false
                )
            }
        }

        // Launch directly into isolated local WebView (https://localhost/trukings/) matching ChronoTask
        loadApp(activeStartUrl)

        // Check for APK updates once on startup
        checkUpdatesOnStartup()
    }

    override fun onResume() {
        super.onResume()
        AppUpdater.resumePendingInstallIfAuthorized(this)
    }

    private fun hasBundledLocalAssets(): Boolean {
        return try {
            assets.open("$ASSETS_ROOT/index.html").use { true }
        } catch (_: IOException) {
            false
        }
    }

    private fun checkUpdatesOnStartup() {
        uiScope.launch {
            AppUpdater.checkAndPromptUpdate(
                this@MainActivity,
                idToken = null,
                silentIfUpToDate = true
            )
        }
    }

    private fun setupTextToSpeech() {
        try {
            tts = TextToSpeech(this) { status ->
                if (status == TextToSpeech.SUCCESS) {
                    val engine = tts ?: return@TextToSpeech
                    val preferredLocales = listOf(
                        Locale("es", "VE"),
                        Locale("es", "419"),
                        Locale("es", "CO"),
                        Locale("es", "MX"),
                        Locale("es", "US"),
                        Locale("es", "ES"),
                        Locale("es")
                    )
                    for (loc in preferredLocales) {
                        val avail = engine.isLanguageAvailable(loc)
                        if (avail >= TextToSpeech.LANG_AVAILABLE) {
                            engine.language = loc
                            break
                        }
                    }
                    ttsReady = true
                } else {
                    ttsReady = false
                }
            }
        } catch (_: Exception) {
            ttsReady = false
        }
    }

    private fun selectSpanishVoiceAndPitch(
        engine: TextToSpeech,
        gender: String,
        requestedPitch: Float
    ): Pair<Voice?, Float> {
        val wantFemale = gender.equals("female", ignoreCase = true)
        val voices = try {
            engine.voices?.filter { it.locale?.language.equals("es", ignoreCase = true) }.orEmpty()
        } catch (_: Exception) {
            emptyList()
        }

        if (voices.isEmpty()) {
            return Pair(null, requestedPitch)
        }

        val localePriority = listOf("VE", "419", "CO", "MX", "US", "AR", "ES")
        val sorted = voices.sortedWith(compareBy<Voice>(
            { it.isNetworkConnectionRequired },
            { v ->
                val country = v.locale?.country?.uppercase().orEmpty()
                val idx = localePriority.indexOf(country)
                if (idx == -1) 99 else idx
            }
        ))

        val femaleRegex = Regex("(female|woman|mujer|sabina|helena|laura|monica|paulina|lucia|sofia|carmen|elena|x-eea|x-eec|x-sfb|x-esf|femenin)")
        val maleRegex = Regex("(male|man|hombre|jorge|pablo|raul|diego|carlos|enrique|x-eed|x-eef|x-sfd|x-esd|masculin)")

        val matching = sorted.firstOrNull { v ->
            val name = v.name.lowercase()
            if (wantFemale) femaleRegex.containsMatchIn(name) else maleRegex.containsMatchIn(name)
        }

        if (matching != null) {
            val basePitch = if (wantFemale) 1.05f else 0.95f
            return Pair(matching, (requestedPitch * 0.3f) + (basePitch * 0.7f))
        }

        val fallback = sorted.first()
        val fallbackName = fallback.name.lowercase()
        val fallbackIsFemale = femaleRegex.containsMatchIn(fallbackName) || fallbackName.contains("google")
        val shapedPitch = if (wantFemale) {
            if (fallbackIsFemale) 1.12f else 1.24f
        } else {
            if (fallbackIsFemale) 0.75f else 0.88f
        }
        return Pair(fallback, shapedPitch)
    }

    private fun launchNativeGoogleAccountPicker() {
        uiScope.launch {
            try {
                val intent = AccountManager.newChooseAccountIntent(
                    null,
                    null,
                    arrayOf("com.google"),
                    "Elige tu cuenta de Google para vincular tu perfil de TruKings",
                    null,
                    null,
                    null
                )
                googleAccountPickerLauncher.launch(intent)
            } catch (_: Exception) {
                Toast.makeText(
                    this@MainActivity,
                    "No se pudo abrir el selector de cuentas de Google.",
                    Toast.LENGTH_SHORT
                ).show()
                binding.webView.evaluateJavascript(
                    "window.__trukingsOnGoogleAccountCancelled && window.__trukingsOnGoogleAccountCancelled();",
                    null
                )
            }
        }
    }

    override fun onPause() {
        super.onPause()
        try {
            CookieManager.getInstance().flush()
        } catch (_: Exception) {
        }
    }

    private fun applySystemBarInsets() {
        val controller = WindowCompat.getInsetsController(window, window.decorView)
        controller.isAppearanceLightStatusBars = false
        controller.isAppearanceLightNavigationBars = false

        ViewCompat.setOnApplyWindowInsetsListener(binding.root) { view, windowInsets ->
            val insets = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            )
            view.setPadding(insets.left, insets.top, insets.right, insets.bottom)
            WindowInsetsCompat.CONSUMED
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        try {
            tts?.stop()
            tts?.shutdown()
        } catch (_: Exception) {
        }
        tts = null
        ttsReady = false
        uiScope.cancel()
        binding.webView.destroy()
    }

    private fun setupBackNavigation() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (binding.errorContainer.visibility == View.GONE && binding.webView.canGoBack()) {
                    binding.webView.goBack()
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })
    }

    private fun guessMimeType(path: String): String {
        val clean = path.substringBefore('?').substringBefore('#').lowercase()
        return when {
            clean.endsWith(".html") || clean.endsWith(".htm") -> "text/html"
            clean.endsWith(".js") || clean.endsWith(".mjs") -> "application/javascript"
            clean.endsWith(".css") -> "text/css"
            clean.endsWith(".json") -> "application/json"
            clean.endsWith(".svg") -> "image/svg+xml"
            clean.endsWith(".png") -> "image/png"
            clean.endsWith(".jpg") || clean.endsWith(".jpeg") -> "image/jpeg"
            clean.endsWith(".webp") -> "image/webp"
            clean.endsWith(".woff2") -> "font/woff2"
            clean.endsWith(".woff") -> "font/woff"
            clean.endsWith(".ttf") -> "font/ttf"
            clean.endsWith(".mp3") -> "audio/mpeg"
            clean.endsWith(".wav") -> "audio/wav"
            else -> "application/octet-stream"
        }
    }

    private fun serveLocalAsset(uri: Uri): WebResourceResponse? {
        if (!uri.scheme.equals("https", ignoreCase = true) || !uri.host.equals("localhost", ignoreCase = true)) {
            return null
        }

        val rawPath = uri.path ?: "/$ASSETS_ROOT/"
        var relPath = rawPath.removePrefix("/$ASSETS_ROOT").removePrefix("/")
        if (relPath.contains("..")) return null
        if (relPath.isEmpty()) {
            relPath = "index.html"
        }

        val assetPath = "$ASSETS_ROOT/$relPath"
        val stream = try {
            assets.open(assetPath)
        } catch (_: IOException) {
            // SPA fallback for routes without extension
            if (!relPath.substringAfterLast('/').contains('.')) {
                try {
                    assets.open("$ASSETS_ROOT/index.html")
                } catch (_: IOException) {
                    return null
                }
            } else {
                return null
            }
        }

        val mime = if (stream.let { assetPath.endsWith(".html") || !relPath.substringAfterLast('/').contains('.') }) {
            "text/html"
        } else {
            guessMimeType(relPath)
        }
        val encoding = if (mime.startsWith("text/") || mime == "application/javascript" || mime == "application/json" || mime == "image/svg+xml") {
            "UTF-8"
        } else {
            null
        }
        val headers = mapOf(
            "Access-Control-Allow-Origin" to "*",
            "Cache-Control" to "no-cache"
        )
        return WebResourceResponse(mime, encoding, 200, "OK", headers, stream)
    }

    private fun isInAppHost(uri: Uri): Boolean {
        val scheme = uri.scheme?.lowercase().orEmpty()
        if (scheme != "https") return false
        val host = uri.host?.lowercase().orEmpty()
        return host == "localhost" || host == "trukings.onrender.com"
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView() {
        val cookieManager = CookieManager.getInstance()
        cookieManager.setAcceptCookie(true)
        cookieManager.setAcceptThirdPartyCookies(binding.webView, true)

        binding.webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            cacheMode = WebSettings.LOAD_DEFAULT
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            allowFileAccess = false
            allowContentAccess = false
            javaScriptCanOpenWindowsAutomatically = true
            setSupportMultipleWindows(true)
        }

        binding.webView.addJavascriptInterface(TruKingsWebBridge(), "TruKingsNative")

        binding.webView.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                super.onProgressChanged(view, newProgress)
                if (newProgress in 1..99) {
                    binding.topProgressBar.visibility = View.VISIBLE
                    binding.topProgressBar.progress = newProgress
                } else {
                    binding.topProgressBar.visibility = View.GONE
                }

                if (!hasCompletedInitialLoad && newProgress >= 85 && !mainFrameLoadFailed) {
                    hasCompletedInitialLoad = true
                    binding.loadingOverlay.visibility = View.GONE
                }
            }

            override fun onCreateWindow(
                view: WebView?,
                isDialog: Boolean,
                isUserGesture: Boolean,
                resultMsg: Message?
            ): Boolean {
                val transport = resultMsg?.obj as? WebView.WebViewTransport ?: return false
                val tempWebView = WebView(this@MainActivity)
                tempWebView.webViewClient = object : WebViewClient() {
                    override fun shouldOverrideUrlLoading(
                        popupView: WebView?,
                        request: WebResourceRequest?
                    ): Boolean {
                        val targetUri = request?.url ?: return true
                        if (isInAppHost(targetUri)) {
                            binding.webView.loadUrl(targetUri.toString())
                        } else {
                            openExternalUri(targetUri)
                        }
                        tempWebView.destroy()
                        return true
                    }
                }
                transport.webView = tempWebView
                resultMsg.sendToTarget()
                return true
            }
        }

        binding.webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?
            ): WebResourceResponse? {
                val uri = request?.url ?: return null
                return serveLocalAsset(uri)
            }

            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                val uri = request?.url ?: return true
                if (isInAppHost(uri)) {
                    return false
                }
                openExternalUri(uri)
                return true
            }

            override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                super.onPageStarted(view, url, favicon)
                mainFrameLoadFailed = false
                binding.errorContainer.visibility = View.GONE
                binding.webView.visibility = View.VISIBLE
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                if (!mainFrameLoadFailed) {
                    hasCompletedInitialLoad = true
                    binding.loadingOverlay.visibility = View.GONE
                    binding.topProgressBar.visibility = View.GONE
                }
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                super.onReceivedError(view, request, error)
                if (request?.isForMainFrame == true) {
                    mainFrameLoadFailed = true
                    val desc = error?.description?.toString().orEmpty()
                    showErrorScreen(
                        if (desc.isNotBlank()) {
                            "No se pudo abrir TruKings ($desc)."
                        } else {
                            "No se pudo abrir TruKings. Verifica tu conexión."
                        }
                    )
                }
            }
        }
    }

    private fun openExternalUri(uri: Uri) {
        val scheme = uri.scheme?.lowercase().orEmpty()
        if (scheme == "https" || scheme == "http" || scheme == "whatsapp" || scheme == "tg" || scheme == "mailto") {
            try {
                startActivity(Intent(Intent.ACTION_VIEW, uri))
            } catch (_: Exception) {
            }
        }
    }

    private fun loadApp(url: String) {
        mainFrameLoadFailed = false
        hasCompletedInitialLoad = false
        binding.errorContainer.visibility = View.GONE
        binding.loadingOverlay.visibility = View.VISIBLE
        binding.webView.visibility = View.VISIBLE
        binding.webView.loadUrl(url)
    }

    private fun showErrorScreen(message: String) {
        binding.loadingOverlay.visibility = View.GONE
        binding.topProgressBar.visibility = View.GONE
        binding.errorText.text = message
        binding.errorContainer.visibility = View.VISIBLE
    }

    inner class TruKingsWebBridge {
        @JavascriptInterface
        fun getGoogleIdToken(): String? = null

        @JavascriptInterface
        fun isLocalApk(): Boolean = true

        @JavascriptInterface
        fun getAppVersion(): String {
            return "${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})"
        }

        @JavascriptInterface
        fun pickGoogleAccount() {
            launchNativeGoogleAccountPicker()
        }

        @JavascriptInterface
        fun checkForUpdates() {
            uiScope.launch {
                AppUpdater.checkAndPromptUpdate(
                    this@MainActivity,
                    idToken = null,
                    silentIfUpToDate = false
                )
            }
        }

        @JavascriptInterface
        fun speakCanto(phrase: String, gender: String, pitch: Float, rate: Float): Boolean {
            val clean = phrase.trim()
            if (clean.isEmpty()) return false
            val engine = tts ?: return false
            if (!ttsReady) return false
            uiScope.launch {
                try {
                    val (selectedVoice, tunedPitch) = selectSpanishVoiceAndPitch(engine, gender, pitch)
                    if (selectedVoice != null) {
                        engine.voice = selectedVoice
                    }
                    engine.setPitch(tunedPitch.coerceIn(0.55f, 1.65f))
                    engine.setSpeechRate(rate.coerceIn(0.65f, 1.5f))
                    val params = Bundle().apply {
                        putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, 1.0f)
                    }
                    val queueMode = if (engine.isSpeaking) {
                        TextToSpeech.QUEUE_ADD
                    } else {
                        TextToSpeech.QUEUE_FLUSH
                    }
                    engine.speak(clean, queueMode, params, "canto_${System.currentTimeMillis()}")
                } catch (_: Exception) {
                }
            }
            return true
        }

        @JavascriptInterface
        fun stopSpeech() {
            uiScope.launch {
                try {
                    tts?.stop()
                } catch (_: Exception) {
                }
            }
        }

        @JavascriptInterface
        fun signOut() {
            uiScope.launch {
                CookieManager.getInstance().removeAllCookies(null)
                CookieManager.getInstance().flush()
                loadApp(activeStartUrl)
            }
        }
    }
}

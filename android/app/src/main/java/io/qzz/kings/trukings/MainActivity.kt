package io.qzz.kings.trukings

import android.annotation.SuppressLint
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.os.Bundle
import android.os.Message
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

class MainActivity : AppCompatActivity() {

    private lateinit var binding: ActivityMainBinding
    private val uiScope = CoroutineScope(SupervisorJob() + Dispatchers.Main)

    private var currentTargetUrl: String = ""
    private var hasCompletedInitialLoad: Boolean = false
    private var mainFrameLoadFailed: Boolean = false

    private val primaryHubUrl: String by lazy {
        val raw = BuildConfig.WEB_APP_URL.trim()
        val resolved = if (raw.isNotBlank()) raw else "https://kings.qzz.io/trukings/"
        if (resolved.endsWith("/")) resolved else "$resolved/"
    }

    private val directRenderUrl = "https://trukings.onrender.com/trukings/"

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityMainBinding.inflate(layoutInflater)
        setContentView(binding.root)

        applySystemBarInsets()

        val verText = "v${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})"
        binding.versionLabel.text = verText
        binding.loadingVersionLabel.text = verText

        configureWebView()
        setupBackNavigation()

        binding.retryHubButton.setOnClickListener {
            loadUrlIntoWebView(primaryHubUrl)
        }

        binding.fallbackDirectButton.setOnClickListener {
            loadUrlIntoWebView(directRenderUrl)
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

        // Open Kings Hub TruKings directly so APK matches the Web experience
        loadUrlIntoWebView(primaryHubUrl)

        // Automatic update check once on app launch (silent if already up-to-date)
        checkUpdatesOnStartup()
    }

    override fun onPause() {
        super.onPause()
        try {
            CookieManager.getInstance().flush()
        } catch (_: Exception) {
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

    private fun isInAppAuthOrGameHost(host: String): Boolean {
        val h = host.lowercase()
        return h == "kings.qzz.io" ||
            h.endsWith(".qzz.io") ||
            h == "trukings.onrender.com" ||
            h.endsWith(".supabase.co") ||
            h == "accounts.google.com" ||
            h.endsWith(".google.com") ||
            h.endsWith(".gstatic.com") ||
            h.endsWith(".googleusercontent.com") ||
            h.endsWith(".googleapis.com")
    }

    private fun isTruKingsBridgeTrusted(url: String?): Boolean {
        if (url.isNullOrBlank()) return false
        val parsed = Uri.parse(url)
        val scheme = parsed.scheme?.lowercase().orEmpty()
        val host = parsed.host?.lowercase().orEmpty()
        return scheme == "https" && (
            host == "kings.qzz.io" ||
                host.endsWith(".qzz.io") ||
                host == "trukings.onrender.com"
            )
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

            // Remove WebView "; wv" token so Kings Hub Google OAuth works cleanly inside the WebView
            val defaultUa = WebSettings.getDefaultUserAgent(this@MainActivity)
            userAgentString = defaultUa
                .replace("; wv)", ")")
                .replace("; wv;", ";")
                .replace("Version/4.0 ", "")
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
                        val scheme = targetUri.scheme?.lowercase().orEmpty()
                        val host = targetUri.host.orEmpty()
                        if (scheme == "https" && isInAppAuthOrGameHost(host)) {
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
            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                val uri = request?.url ?: return true
                val scheme = uri.scheme?.lowercase().orEmpty()
                val host = uri.host.orEmpty()

                if (scheme == "https" && isInAppAuthOrGameHost(host)) {
                    return false
                }

                openExternalUri(uri)
                return true
            }

            override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                super.onPageStarted(view, url, favicon)
                mainFrameLoadFailed = false
                if (!url.isNullOrBlank()) {
                    currentTargetUrl = url
                }
                binding.errorContainer.visibility = View.GONE
                binding.webView.visibility = View.VISIBLE
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                try {
                    CookieManager.getInstance().flush()
                } catch (_: Exception) {
                }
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
                            "No se pudo conectar con Kings Hub ($desc)."
                        } else {
                            "No se pudo conectar con Kings Hub TruKings. Verifica tu conexión."
                        }
                    )
                }
            }

            override fun onReceivedHttpError(
                view: WebView?,
                request: WebResourceRequest?,
                errorResponse: WebResourceResponse?
            ) {
                super.onReceivedHttpError(view, request, errorResponse)
                if (request?.isForMainFrame != true) return
                val urlStr = request.url?.toString().orEmpty()
                val statusCode = errorResponse?.statusCode ?: 0

                if (urlStr.contains("accounts.google.com") && statusCode == 403) {
                    Toast.makeText(
                        this@MainActivity,
                        "Google restringió el acceso integrado. Inicia con tu correo y contraseña en Kings Hub.",
                        Toast.LENGTH_LONG
                    ).show()
                    binding.webView.post {
                        binding.webView.loadUrl("https://kings.qzz.io/login?redirect=%2Ftrukings%2F")
                    }
                    return
                }

                if (statusCode >= 500 && urlStr.contains("kings.qzz.io")) {
                    mainFrameLoadFailed = true
                    showErrorScreen("Kings Hub respondió con error HTTP $statusCode.")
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

    private fun loadUrlIntoWebView(url: String) {
        currentTargetUrl = url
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
        fun getGoogleIdToken(): String? {
            return null
        }

        @JavascriptInterface
        fun getAppVersion(): String {
            return "${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})"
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
        fun signOut() {
            if (!isTruKingsBridgeTrusted(currentTargetUrl)) return
            uiScope.launch {
                CookieManager.getInstance().removeAllCookies(null)
                CookieManager.getInstance().flush()
                binding.webView.clearHistory()
                loadUrlIntoWebView("https://kings.qzz.io/login?redirect=%2Ftrukings%2F")
            }
        }
    }
}

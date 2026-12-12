package io.qzz.kings.trukings

import android.annotation.SuppressLint
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.os.Bundle
import android.os.Message
import android.util.Base64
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
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.NoCredentialException
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import io.qzz.kings.trukings.databinding.ActivityMainBinding
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

class MainActivity : AppCompatActivity() {

    private lateinit var binding: ActivityMainBinding
    private lateinit var credentialManager: CredentialManager
    private val uiScope = CoroutineScope(SupervisorJob() + Dispatchers.Main)

    @Volatile
    private var currentIdToken: String? = null

    @Volatile
    private var isTrustedOriginLoaded: Boolean = false

    private var currentTargetUrl: String = ""
    private var hasCompletedInitialLoad: Boolean = false
    private var mainFrameLoadFailed: Boolean = false

    private val kingsHubUrl: String by lazy {
        val raw = BuildConfig.WEB_APP_URL.trim()
        val resolved = if (raw.isNotBlank()) raw else "https://kings.qzz.io/trukings/"
        if (resolved.endsWith("/")) resolved else "$resolved/"
    }

    private val directRenderUrl = "https://trukings.onrender.com/trukings/"
    private val guestRenderUrl = "https://trukings.onrender.com/trukings/?guest=1"
    private val kingsHubLoginUrl = "https://kings.qzz.io/login?redirect=%2Ftrukings%2F"

    private val supabaseUrl = "https://msleoaqoyydmzldaswmp.supabase.co"
    private val supabaseAnonKey =
        "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1zbGVvYXFveXlkbXpsZGFzd21wIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUxMDQ2NzksImV4cCI6MjExMDY4MDY3OX0.wzxIwHJdfpfnRj7wOXNo4e4z-yo5LKlHfoI1AfgrnKM"
    private val supabaseCookieName = "sb-msleoaqoyydmzldaswmp-auth-token"

    private val googleWebClientId: String by lazy {
        BuildConfig.GOOGLE_WEB_CLIENT_ID.trim()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityMainBinding.inflate(layoutInflater)
        setContentView(binding.root)

        applySystemBarInsets()

        credentialManager = CredentialManager.create(this)
        binding.versionLabel.text = "v${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})"

        configureWebView()
        setupBackNavigation()

        binding.googleSignInButton.setOnClickListener {
            signInWithGoogle()
        }

        binding.guestContinueButton.setOnClickListener {
            currentIdToken = null
            loadUrlIntoWebView(guestRenderUrl, "Entrando en modo invitado…")
        }

        binding.hubEmailLoginButton.setOnClickListener {
            currentIdToken = null
            loadUrlIntoWebView(kingsHubLoginUrl, "Abriendo Kings Hub…")
        }

        binding.retryButton.setOnClickListener {
            val target = if (currentTargetUrl.isNotBlank()) currentTargetUrl else kingsHubUrl
            loadUrlIntoWebView(target, "Reintentando conexión…")
        }

        binding.backToMenuButton.setOnClickListener {
            showLoginReady(null)
        }

        binding.checkUpdatesButton.setOnClickListener {
            Toast.makeText(this, "Buscando actualizaciones…", Toast.LENGTH_SHORT).show()
            uiScope.launch {
                AppUpdater.checkAndPromptUpdate(
                    this@MainActivity,
                    currentIdToken,
                    silentIfUpToDate = false
                )
            }
        }

        // If user already has an active Kings Hub session cookie, open Kings Hub TruKings directly
        if (hasActiveKingsHubCookie()) {
            loadUrlIntoWebView(kingsHubUrl, "Conectando con Kings Hub…")
        } else {
            showLoginReady(null)
        }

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

    private fun hasActiveKingsHubCookie(): Boolean {
        return try {
            val cookies = CookieManager.getInstance().getCookie("https://kings.qzz.io").orEmpty()
            cookies.contains(supabaseCookieName)
        } catch (_: Exception) {
            false
        }
    }

    private fun checkUpdatesOnStartup() {
        uiScope.launch {
            AppUpdater.checkAndPromptUpdate(
                this@MainActivity,
                currentIdToken,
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
                if (binding.webView.visibility == View.VISIBLE &&
                    binding.errorContainer.visibility == View.GONE &&
                    binding.webView.canGoBack()
                ) {
                    binding.webView.goBack()
                } else if (binding.webView.visibility == View.VISIBLE || binding.errorContainer.visibility == View.VISIBLE) {
                    showLoginReady(null)
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })
    }

    private fun signInWithGoogle() {
        if (googleWebClientId.isBlank()) {
            showLoginReady(getString(R.string.google_client_id_missing))
            return
        }

        showStatus(getString(R.string.checking_session), loading = true)

        val signInWithGoogleOption = GetSignInWithGoogleOption.Builder(googleWebClientId)
            .build()

        val request = GetCredentialRequest.Builder()
            .addCredentialOption(signInWithGoogleOption)
            .build()

        uiScope.launch {
            try {
                val result = credentialManager.getCredential(
                    request = request,
                    context = this@MainActivity
                )
                val credential = result.credential
                if (credential is CustomCredential &&
                    credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
                ) {
                    val googleCred = GoogleIdTokenCredential.createFrom(credential.data)
                    onGoogleIdTokenReady(googleCred.idToken)
                } else {
                    showLoginReady("No se recibió una credencial válida de Google.")
                }
            } catch (_: GetCredentialCancellationException) {
                showLoginReady("Selección de cuenta cancelada.")
            } catch (e: NoCredentialException) {
                val detail = e.errorMessage?.toString().orEmpty()
                showLoginReady(
                    "No se encontraron cuentas Google en el dispositivo ($detail). " +
                        "Puedes entrar como invitado o con tu correo de Kings Hub."
                )
            } catch (e: GetCredentialException) {
                val detail = e.errorMessage?.toString() ?: e.type
                showLoginReady(
                    "No se pudo abrir el selector de Google ($detail). " +
                        "Intenta de nuevo o entra con tu correo de Kings Hub."
                )
            } catch (_: Exception) {
                showLoginReady("Error inesperado al iniciar sesión con Google. Intenta nuevamente.")
            }
        }
    }

    private fun onGoogleIdTokenReady(idToken: String) {
        currentIdToken = idToken
        showStatus("Conectando tu cuenta con Kings Hub…", loading = true)

        uiScope.launch {
            val (hubSynced, hubError) = withContext(Dispatchers.IO) {
                exchangeGoogleTokenWithKingsHubSupabase(idToken)
            }

            if (hubSynced) {
                loadUrlIntoWebView(kingsHubUrl, "Abriendo TruKings en Kings Hub…")
                AppUpdater.checkAndPromptUpdate(this@MainActivity, idToken, silentIfUpToDate = true)
                return@launch
            }

            // Fallback: authenticate directly against TruKings Render backend
            showStatus("Conectando con servidor TruKings…", loading = true)
            val (renderSynced, renderError) = withContext(Dispatchers.IO) {
                exchangeGoogleTokenWithTruKingsServer(idToken)
            }

            if (renderSynced) {
                loadUrlIntoWebView(directRenderUrl, "Abriendo mesa de TruKings…")
                AppUpdater.checkAndPromptUpdate(this@MainActivity, idToken, silentIfUpToDate = true)
                return@launch
            }

            currentIdToken = null
            val detail = hubError ?: renderError ?: "No se pudo validar el token de Google."
            showLoginReady("No se pudo iniciar sesión con Google: $detail")
        }
    }

    private fun exchangeGoogleTokenWithKingsHubSupabase(idToken: String): Pair<Boolean, String?> {
        var conn: HttpURLConnection? = null
        return try {
            val endpoint = "$supabaseUrl/auth/v1/token?grant_type=id_token"
            conn = (URL(endpoint).openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = 10000
                readTimeout = 10000
                doOutput = true
                setRequestProperty("apikey", supabaseAnonKey)
                setRequestProperty("Authorization", "Bearer $supabaseAnonKey")
                setRequestProperty("Content-Type", "application/json")
            }
            val payload = JSONObject().apply {
                put("provider", "google")
                put("id_token", idToken)
            }
            conn.outputStream.use { it.write(payload.toString().toByteArray(Charsets.UTF_8)) }

            if (conn.responseCode !in 200..299) {
                val errText = conn.errorStream?.bufferedReader()?.use { it.readText() } ?: ""
                val msg = try {
                    val j = JSONObject(errText)
                    j.optString("error_description").ifBlank { j.optString("msg", "HTTP ${conn.responseCode}") }
                } catch (_: Exception) {
                    "HTTP ${conn.responseCode}"
                }
                return Pair(false, msg)
            }

            val body = conn.inputStream.bufferedReader().use { it.readText() }
            if (!body.contains("access_token")) {
                return Pair(false, "Respuesta sin token de sesión")
            }

            writeSupabaseSsrCookie(body)
            Pair(true, null)
        } catch (e: Exception) {
            Pair(false, e.localizedMessage ?: "Error de red")
        } finally {
            conn?.disconnect()
        }
    }

    private fun writeSupabaseSsrCookie(sessionJson: String) {
        val cookieManager = CookieManager.getInstance()
        cookieManager.setAcceptCookie(true)
        val origins = listOf("https://kings.qzz.io", "https://kings.qzz.io/")

        // Clear any previous chunked or unchunked Supabase SSR cookies
        for (origin in origins) {
            cookieManager.setCookie(origin, "$supabaseCookieName=; Path=/; Max-Age=0; Secure; SameSite=Lax")
            for (i in 0..9) {
                cookieManager.setCookie(origin, "$supabaseCookieName.$i=; Path=/; Max-Age=0; Secure; SameSite=Lax")
            }
        }

        val b64 = Base64.encodeToString(
            sessionJson.toByteArray(Charsets.UTF_8),
            Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING
        )
        val encodedValue = "base64-$b64"
        val chunkLimit = 3180

        if (encodedValue.length <= chunkLimit) {
            for (origin in origins) {
                cookieManager.setCookie(
                    origin,
                    "$supabaseCookieName=$encodedValue; Path=/; Max-Age=34560000; Secure; SameSite=Lax"
                )
            }
        } else {
            val chunks = encodedValue.chunked(chunkLimit)
            for (origin in origins) {
                for ((idx, chunk) in chunks.withIndex()) {
                    cookieManager.setCookie(
                        origin,
                        "$supabaseCookieName.$idx=$chunk; Path=/; Max-Age=34560000; Secure; SameSite=Lax"
                    )
                }
            }
        }
        cookieManager.flush()
    }

    private fun exchangeGoogleTokenWithTruKingsServer(idToken: String): Pair<Boolean, String?> {
        var conn: HttpURLConnection? = null
        return try {
            val authEndpoint = "${directRenderUrl}api/auth/google"
            conn = (URL(authEndpoint).openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = 25000
                readTimeout = 25000
                doOutput = true
                setRequestProperty("Authorization", "Bearer $idToken")
                setRequestProperty("Content-Type", "application/json")
            }
            conn.outputStream.use { it.write("{}".toByteArray(Charsets.UTF_8)) }

            if (conn.responseCode !in 200..299) {
                val errText = conn.errorStream?.bufferedReader()?.use { it.readText() } ?: ""
                val msg = try {
                    JSONObject(errText).optString("error", "Código HTTP ${conn.responseCode}")
                } catch (_: Exception) {
                    "Código HTTP ${conn.responseCode}"
                }
                return Pair(false, msg)
            }

            val cookieManager = CookieManager.getInstance()
            cookieManager.setAcceptCookie(true)
            for ((headerName, values) in conn.headerFields) {
                if (headerName != null && headerName.equals("Set-Cookie", ignoreCase = true)) {
                    for (cookie in values) {
                        cookieManager.setCookie(directRenderUrl, cookie)
                    }
                }
            }
            cookieManager.flush()
            Pair(true, null)
        } catch (e: Exception) {
            Pair(false, e.localizedMessage ?: "Fallo de conexión")
        } finally {
            conn?.disconnect()
        }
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

    private fun isInAppUrl(uri: Uri): Boolean {
        val scheme = uri.scheme?.lowercase().orEmpty()
        if (scheme != "https") return false
        val host = uri.host?.lowercase().orEmpty()
        return host == "kings.qzz.io" ||
            host.endsWith(".qzz.io") ||
            host == "trukings.onrender.com" ||
            host.endsWith(".supabase.co")
    }

    private fun isGoogleOAuthNavigation(uri: Uri): Boolean {
        val host = uri.host?.lowercase().orEmpty()
        val urlStr = uri.toString().lowercase()
        return host == "accounts.google.com" ||
            (host.endsWith(".supabase.co") && urlStr.contains("/auth/v1/authorize") && urlStr.contains("provider=google"))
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
                        if (isGoogleOAuthNavigation(targetUri)) {
                            signInWithGoogle()
                        } else if (isInAppUrl(targetUri)) {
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

                // Intercept Kings Hub web "Continuar con Google" button and open the native Google account selector!
                if (isGoogleOAuthNavigation(uri)) {
                    signInWithGoogle()
                    return true
                }

                if (isInAppUrl(uri)) {
                    isTrustedOriginLoaded = isTruKingsBridgeTrusted(uri.toString())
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
                val trusted = isTruKingsBridgeTrusted(url)
                isTrustedOriginLoaded = trusted
                binding.errorContainer.visibility = View.GONE

                val token = currentIdToken
                if (trusted && !token.isNullOrBlank()) {
                    val quotedToken = JSONObject.quote(token)
                    view?.evaluateJavascript(
                        "window.TruKingsAndroidAuthToken = $quotedToken;",
                        null
                    )
                }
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
                            "No se pudo cargar la página ($desc)."
                        } else {
                            "No se pudo cargar TruKings. Verifica tu conexión a internet."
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
                if (statusCode >= 500 && isTruKingsBridgeTrusted(urlStr)) {
                    mainFrameLoadFailed = true
                    showErrorScreen("El servidor respondió con error HTTP $statusCode.")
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

    private fun loadUrlIntoWebView(url: String, loadingText: String = "Cargando TruKings…") {
        currentTargetUrl = url
        mainFrameLoadFailed = false
        hasCompletedInitialLoad = false
        isTrustedOriginLoaded = isTruKingsBridgeTrusted(url)
        binding.authContainer.visibility = View.GONE
        binding.errorContainer.visibility = View.GONE
        binding.loadingMessage.text = loadingText
        binding.loadingOverlay.visibility = View.VISIBLE
        binding.webView.visibility = View.VISIBLE
        binding.webView.loadUrl(url)
    }

    private fun showStatus(message: String, loading: Boolean) {
        binding.authContainer.visibility = View.VISIBLE
        binding.webView.visibility = View.GONE
        binding.loadingOverlay.visibility = View.GONE
        binding.errorContainer.visibility = View.GONE
        binding.progressBar.visibility = if (loading) View.VISIBLE else View.GONE
        binding.statusText.text = message
        binding.statusText.visibility = View.VISIBLE
        binding.googleSignInButton.isEnabled = !loading
        binding.guestContinueButton.isEnabled = !loading
        binding.hubEmailLoginButton.isEnabled = !loading
    }

    private fun showLoginReady(message: String?) {
        binding.authContainer.visibility = View.VISIBLE
        binding.webView.visibility = View.GONE
        binding.loadingOverlay.visibility = View.GONE
        binding.errorContainer.visibility = View.GONE
        binding.topProgressBar.visibility = View.GONE
        binding.progressBar.visibility = View.GONE
        binding.googleSignInButton.isEnabled = true
        binding.guestContinueButton.isEnabled = true
        binding.hubEmailLoginButton.isEnabled = true
        if (message.isNullOrBlank()) {
            binding.statusText.visibility = View.GONE
        } else {
            binding.statusText.text = message
            binding.statusText.visibility = View.VISIBLE
        }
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
            return if (isTrustedOriginLoaded) currentIdToken else null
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
                    currentIdToken,
                    silentIfUpToDate = false
                )
            }
        }

        @JavascriptInterface
        fun signOut() {
            currentIdToken = null
            isTrustedOriginLoaded = false
            uiScope.launch {
                try {
                    credentialManager.clearCredentialState(ClearCredentialStateRequest())
                } catch (_: Exception) {
                }
                CookieManager.getInstance().removeAllCookies(null)
                CookieManager.getInstance().flush()
                binding.webView.clearHistory()
                binding.webView.loadUrl("about:blank")
                showLoginReady("Sesión cerrada. Elige cómo entrar.")
            }
        }
    }
}

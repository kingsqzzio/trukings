package io.qzz.kings.trukings

import android.annotation.SuppressLint
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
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

    @Volatile
    private var cachedGoogleClientId: String? = null

    private val baseWebUrl: String by lazy {
        val raw = BuildConfig.WEB_APP_URL.trim()
        if (raw.endsWith("/")) raw else "$raw/"
    }

    private val allowedHost: String by lazy {
        Uri.parse(baseWebUrl).host.orEmpty()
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
            launchGameWebView()
        }

        showLoginReady(null)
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
                if (binding.webView.visibility == View.VISIBLE && binding.webView.canGoBack()) {
                    binding.webView.goBack()
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })
    }

    private suspend fun resolveGoogleWebClientId(): String {
        val buildTime = BuildConfig.GOOGLE_WEB_CLIENT_ID.trim()
        if (buildTime.isNotEmpty()) {
            return buildTime
        }
        cachedGoogleClientId?.takeIf { it.isNotEmpty() }?.let { return it }

        return withContext(Dispatchers.IO) {
            if (!baseWebUrl.startsWith("https://")) return@withContext ""
            var conn: HttpURLConnection? = null
            try {
                val configUrl = "${baseWebUrl}api/public-config"
                conn = (URL(configUrl).openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 8000
                    readTimeout = 8000
                }
                if (conn.responseCode !in 200..299) {
                    return@withContext ""
                }
                val body = conn.inputStream.bufferedReader().use { it.readText() }
                val remoteId = JSONObject(body).optString("googleWebClientId", "").trim()
                if (remoteId.isNotEmpty()) {
                    cachedGoogleClientId = remoteId
                }
                remoteId
            } catch (_: Exception) {
                ""
            } finally {
                conn?.disconnect()
            }
        }
    }

    private fun signInWithGoogle() {
        showStatus(getString(R.string.checking_session), loading = true)

        uiScope.launch {
            val serverClientId = resolveGoogleWebClientId()
            if (serverClientId.isBlank()) {
                showLoginReady(getString(R.string.google_client_id_missing))
                return@launch
            }

            // GetSignInWithGoogleOption explicitly opens the Android Gmail Account Picker sheet
            val signInWithGoogleOption = GetSignInWithGoogleOption.Builder(serverClientId)
                .build()

            val request = GetCredentialRequest.Builder()
                .addCredentialOption(signInWithGoogleOption)
                .build()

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
            } catch (_: NoCredentialException) {
                showLoginReady(
                    "No se encontró ninguna cuenta Google disponible o el Client ID Web no coincide con la app."
                )
            } catch (e: GetCredentialException) {
                showLoginReady(
                    "No se pudo abrir el selector de cuentas Google (${e.errorMessage ?: e.type})."
                )
            } catch (_: Exception) {
                showLoginReady("No se pudo iniciar sesión con Google. Intenta nuevamente.")
            }
        }
    }

    private fun onGoogleIdTokenReady(idToken: String) {
        currentIdToken = idToken
        showStatus("Recuperando perfil y preparando mesa…", loading = true)

        uiScope.launch {
            val synced = withContext(Dispatchers.IO) {
                exchangeGoogleTokenWithServer(idToken)
            }

            if (!synced) {
                currentIdToken = null
                showLoginReady("No se pudo validar la sesión con el servidor. Verifica tu conexión.")
                return@launch
            }

            launchGameWebView()
            AppUpdater.checkAndPromptUpdate(this@MainActivity, idToken, silentIfUpToDate = true)
        }
    }

    private fun exchangeGoogleTokenWithServer(idToken: String): Boolean {
        if (!baseWebUrl.startsWith("https://")) return false
        var conn: HttpURLConnection? = null
        return try {
            val authEndpoint = "${baseWebUrl}api/auth/google"
            conn = (URL(authEndpoint).openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = 10000
                readTimeout = 10000
                doOutput = true
                setRequestProperty("Authorization", "Bearer $idToken")
                setRequestProperty("Content-Type", "application/json")
            }
            conn.outputStream.use { it.write("{}".toByteArray()) }

            if (conn.responseCode !in 200..299) {
                return false
            }

            val cookieManager = CookieManager.getInstance()
            cookieManager.setAcceptCookie(true)
            for ((headerName, values) in conn.headerFields) {
                if (headerName != null && headerName.equals("Set-Cookie", ignoreCase = true)) {
                    for (cookie in values) {
                        cookieManager.setCookie(baseWebUrl, cookie)
                    }
                }
            }
            cookieManager.flush()
            true
        } catch (_: Exception) {
            false
        } finally {
            conn?.disconnect()
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView() {
        val cookieManager = CookieManager.getInstance()
        cookieManager.setAcceptCookie(true)
        cookieManager.setAcceptThirdPartyCookies(binding.webView, false)

        binding.webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            cacheMode = WebSettings.LOAD_DEFAULT
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            allowFileAccess = false
            allowContentAccess = false
        }

        binding.webView.addJavascriptInterface(TruKingsWebBridge(), "TruKingsNative")
        binding.webView.webChromeClient = WebChromeClient()
        binding.webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                val uri = request?.url ?: return true
                val scheme = uri.scheme?.lowercase().orEmpty()
                val host = uri.host.orEmpty()

                if (scheme == "https" && host.equals(allowedHost, ignoreCase = true)) {
                    isTrustedOriginLoaded = true
                    return false
                }

                // Allow opening HTTPS external links outside WebView safely; block all non-HTTPS schemes
                if (scheme == "https") {
                    startActivity(Intent(Intent.ACTION_VIEW, uri))
                }
                return true
            }

            override fun onPageStarted(view: WebView?, url: String?, favicon: android.graphics.Bitmap?) {
                super.onPageStarted(view, url, favicon)
                val trusted = isUrlTrusted(url)
                isTrustedOriginLoaded = trusted
                val token = currentIdToken
                if (trusted && !token.isNullOrBlank()) {
                    val quotedToken = JSONObject.quote(token)
                    view?.evaluateJavascript(
                        "window.TruKingsAndroidAuthToken = $quotedToken;",
                        null
                    )
                }
            }
        }
    }

    private fun isUrlTrusted(url: String?): Boolean {
        if (url.isNullOrBlank()) return false
        val parsed = Uri.parse(url)
        return parsed.scheme.equals("https", ignoreCase = true) &&
            parsed.host.equals(allowedHost, ignoreCase = true)
    }

    private fun launchGameWebView() {
        binding.authContainer.visibility = View.GONE
        binding.webView.visibility = View.VISIBLE
        isTrustedOriginLoaded = true
        binding.webView.loadUrl(baseWebUrl)
    }

    private fun showStatus(message: String, loading: Boolean) {
        binding.authContainer.visibility = View.VISIBLE
        binding.webView.visibility = View.GONE
        binding.progressBar.visibility = if (loading) View.VISIBLE else View.GONE
        binding.statusText.text = message
        binding.statusText.visibility = View.VISIBLE
        binding.googleSignInButton.isEnabled = !loading
        binding.guestContinueButton.isEnabled = !loading
    }

    private fun showLoginReady(message: String?) {
        binding.authContainer.visibility = View.VISIBLE
        binding.webView.visibility = View.GONE
        binding.progressBar.visibility = View.GONE
        binding.googleSignInButton.isEnabled = true
        binding.guestContinueButton.isEnabled = true
        if (message.isNullOrBlank()) {
            binding.statusText.visibility = View.GONE
        } else {
            binding.statusText.text = message
            binding.statusText.visibility = View.VISIBLE
        }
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
            val token = currentIdToken ?: return
            uiScope.launch {
                AppUpdater.checkAndPromptUpdate(
                    this@MainActivity,
                    token,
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
                showLoginReady("Sesión cerrada. Elige una cuenta para volver a entrar.")
            }
        }
    }
}

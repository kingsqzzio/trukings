package io.qzz.kings.trukings

import android.app.DownloadManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.content.pm.Signature
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.Settings
import android.webkit.CookieManager
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

object AppUpdater {
    private const val APK_FILE_NAME = "trukings-latest.apk"
    private const val RENDER_UPDATE_ENDPOINT = "https://trukings.onrender.com/trukings/api/apk/latest"

    private var pendingInstallFile: File? = null

    data class ReleaseInfo(
        val versionCode: Int,
        val versionName: String,
        val apkUrl: String,
    )

    private fun resolveSessionCookies(endpoint: String): String? {
        return try {
            val cm = CookieManager.getInstance()
            val endpointCookies = cm.getCookie(endpoint)
            val hubCookies = cm.getCookie("https://kings.qzz.io")
            listOfNotNull(endpointCookies, hubCookies)
                .filter { it.isNotBlank() }
                .distinct()
                .joinToString("; ")
                .takeIf { it.isNotBlank() }
        } catch (_: Exception) {
            null
        }
    }

    fun resumePendingInstallIfAuthorized(activity: AppCompatActivity) {
        val file = pendingInstallFile ?: return
        if (!file.exists()) {
            pendingInstallFile = null
            return
        }
        if (activity.packageManager.canRequestPackageInstalls()) {
            pendingInstallFile = null
            promptInstallApk(activity, file)
        }
    }

    suspend fun checkAndPromptUpdate(
        activity: AppCompatActivity,
        idToken: String?,
        silentIfUpToDate: Boolean = true,
    ) {
        val githubRepo = BuildConfig.GITHUB_REPO.trim()
        val updateEndpoint = BuildConfig.APK_UPDATE_URL.trim()
        val sessionCookies = resolveSessionCookies(updateEndpoint)

        val (release, unauthorized) = withContext(Dispatchers.IO) {
            resolveLatestRelease(githubRepo, updateEndpoint, idToken, sessionCookies)
        }

        if (activity.isFinishing || activity.isDestroyed) return

        if (release == null) {
            if (!silentIfUpToDate) {
                val msg = if (unauthorized) {
                    "No se pudo verificar la actualización sin sesión de Kings Hub."
                } else {
                    "No se pudo verificar si hay actualizaciones ahora."
                }
                Toast.makeText(activity, msg, Toast.LENGTH_SHORT).show()
            }
            return
        }

        if (release.versionCode > BuildConfig.VERSION_CODE) {
            AlertDialog.Builder(activity)
                .setTitle("Actualización disponible")
                .setMessage(
                    "Hay una nueva versión de TruKings (${release.versionName}). " +
                        "¿Deseas descargarla e instalarla ahora?"
                )
                .setPositiveButton("Actualizar") { _, _ ->
                    startAuthorizedDownload(activity, release, idToken, sessionCookies)
                }
                .setNegativeButton("Más tarde", null)
                .show()
        } else if (!silentIfUpToDate) {
            Toast.makeText(
                activity,
                "TruKings ya está actualizado (v${BuildConfig.VERSION_NAME}).",
                Toast.LENGTH_SHORT
            ).show()
        }
    }

    private fun resolveLatestRelease(
        githubRepo: String,
        kingsHubEndpoint: String,
        idToken: String?,
        sessionCookies: String?,
    ): Pair<ReleaseInfo?, Boolean> {
        if (githubRepo.contains("/")) {
            val ghRelease = fetchGitHubLatestRelease(githubRepo)
            if (ghRelease != null) {
                return Pair(ghRelease, false)
            }
        }

        val renderEndpoint = if (githubRepo.contains("/")) {
            "$RENDER_UPDATE_ENDPOINT?repo=${Uri.encode(githubRepo)}"
        } else {
            RENDER_UPDATE_ENDPOINT
        }
        val (renderRelease, _) = fetchLatestReleaseJson(renderEndpoint, idToken = null, sessionCookies = null)
        if (renderRelease != null) {
            return Pair(renderRelease, false)
        }

        if (kingsHubEndpoint.startsWith("https://")) {
            return fetchLatestReleaseJson(kingsHubEndpoint, idToken, sessionCookies)
        }

        return Pair(null, false)
    }

    private fun fetchGitHubLatestRelease(repo: String): ReleaseInfo? {
        var conn: HttpURLConnection? = null
        return try {
            val endpoint = "https://api.github.com/repos/$repo/releases/latest"
            conn = (URL(endpoint).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 8000
                readTimeout = 8000
                setRequestProperty("Accept", "application/vnd.github+json")
                setRequestProperty("User-Agent", "TruKings-Android/${BuildConfig.VERSION_NAME}")
            }
            if (conn.responseCode !in 200..299) return null
            val raw = conn.inputStream.bufferedReader().use { it.readText() }
            val json = JSONObject(raw)
            val tagName = json.optString("tag_name", "").trim()
            val body = json.optString("body", "")

            val codeFromBody = Regex("versionCode:\\s*(\\d+)").find(body)?.groupValues?.getOrNull(1)?.toIntOrNull()
            val codeFromTag = Regex("(\\d+)$").find(tagName)?.groupValues?.getOrNull(1)?.toIntOrNull()
            val versionCode = codeFromBody ?: codeFromTag ?: 0

            val nameFromBody = Regex("versionName:\\s*([^\\s|\\n]+)").find(body)?.groupValues?.getOrNull(1)?.trim()
            val versionName = nameFromBody
                ?: tagName.removePrefix("v").takeIf { it.isNotBlank() }
                ?: "1.0.$versionCode"

            var apkUrl = ""
            val assets = json.optJSONArray("assets")
            if (assets != null) {
                for (i in 0 until assets.length()) {
                    val asset = assets.optJSONObject(i) ?: continue
                    val name = asset.optString("name", "").lowercase()
                    val url = asset.optString("browser_download_url", "").trim()
                    if (name.endsWith(".apk") && url.startsWith("https://")) {
                        apkUrl = url
                        break
                    }
                }
            }

            if (versionCode <= 0 || apkUrl.isEmpty()) {
                null
            } else {
                ReleaseInfo(versionCode = versionCode, versionName = versionName, apkUrl = apkUrl)
            }
        } catch (_: Exception) {
            null
        } finally {
            conn?.disconnect()
        }
    }

    private fun fetchLatestReleaseJson(
        endpoint: String,
        idToken: String?,
        sessionCookies: String?,
    ): Pair<ReleaseInfo?, Boolean> {
        var conn: HttpURLConnection? = null
        return try {
            conn = (URL(endpoint).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 8000
                readTimeout = 8000
                if (!idToken.isNullOrBlank()) {
                    setRequestProperty("Authorization", "Bearer $idToken")
                }
                if (!sessionCookies.isNullOrBlank()) {
                    setRequestProperty("Cookie", sessionCookies)
                }
                setRequestProperty("Accept", "application/json")
            }
            if (conn.responseCode == 401) {
                return Pair(null, true)
            }
            if (conn.responseCode !in 200..299) return Pair(null, false)
            val body = conn.inputStream.bufferedReader().use { it.readText() }
            val json = JSONObject(body)
            val versionCode = json.optInt("version_code", 0)
            val versionName = json.optString("version_name", "1.0.$versionCode")
            val apkUrl = json.optString("apk_url", "").trim()
            if (versionCode <= 0 || !apkUrl.startsWith("https://")) {
                Pair(null, false)
            } else {
                Pair(
                    ReleaseInfo(versionCode = versionCode, versionName = versionName, apkUrl = apkUrl),
                    false
                )
            }
        } catch (_: Exception) {
            Pair(null, false)
        } finally {
            conn?.disconnect()
        }
    }

    private fun startAuthorizedDownload(
        activity: AppCompatActivity,
        release: ReleaseInfo,
        idToken: String?,
        sessionCookies: String?,
    ) {
        val targetFile = File(
            activity.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS),
            APK_FILE_NAME
        )
        if (targetFile.exists()) {
            targetFile.delete()
        }
        pendingInstallFile = null

        val downloadHost = Uri.parse(release.apkUrl).host?.lowercase().orEmpty()
        val isKingsHubHost = downloadHost.endsWith("kings.qzz.io")

        val dm = activity.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
        val request = DownloadManager.Request(Uri.parse(release.apkUrl))
            .setTitle("TruKings ${release.versionName}")
            .setDescription("Descargando actualización...")
            .apply {
                if (isKingsHubHost && !idToken.isNullOrBlank()) {
                    addRequestHeader("Authorization", "Bearer $idToken")
                }
                if (isKingsHubHost && !sessionCookies.isNullOrBlank()) {
                    addRequestHeader("Cookie", sessionCookies)
                }
            }
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
            .setDestinationInExternalFilesDir(
                activity,
                Environment.DIRECTORY_DOWNLOADS,
                APK_FILE_NAME
            )

        val downloadId = dm.enqueue(request)
        Toast.makeText(activity, "Descargando TruKings ${release.versionName}…", Toast.LENGTH_SHORT).show()

        val appContext = activity.applicationContext
        val receiver = object : BroadcastReceiver() {
            override fun onReceive(context: Context, intent: Intent) {
                val completedId = intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1L)
                if (completedId != downloadId) return
                try {
                    appContext.unregisterReceiver(this)
                } catch (_: IllegalArgumentException) {
                }

                val query = DownloadManager.Query().setFilterById(downloadId)
                var succeeded = false
                try {
                    dm.query(query)?.use { cursor ->
                        if (cursor.moveToFirst()) {
                            val statusIdx = cursor.getColumnIndex(DownloadManager.COLUMN_STATUS)
                            if (statusIdx >= 0 && cursor.getInt(statusIdx) == DownloadManager.STATUS_SUCCESSFUL) {
                                succeeded = true
                            }
                        }
                    }
                } catch (_: Exception) {
                    succeeded = targetFile.exists()
                }

                if (!activity.isFinishing && !activity.isDestroyed) {
                    if (succeeded && targetFile.exists()) {
                        promptInstallApk(activity, targetFile)
                    } else {
                        Toast.makeText(
                            activity,
                            "No se pudo completar la descarga de la actualización.",
                            Toast.LENGTH_LONG
                        ).show()
                    }
                }
            }
        }

        ContextCompat.registerReceiver(
            appContext,
            receiver,
            IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE),
            ContextCompat.RECEIVER_EXPORTED
        )
    }

    private fun promptInstallApk(activity: AppCompatActivity, apkFile: File) {
        if (!apkFile.exists()) {
            Toast.makeText(activity, "No se encontró el archivo APK descargado.", Toast.LENGTH_LONG).show()
            return
        }

        if (!verifyApkMatchesInstalledApp(activity, apkFile)) {
            apkFile.delete()
            AlertDialog.Builder(activity)
                .setTitle("Actualización rechazada")
                .setMessage(
                    "El APK descargado no coincide con el paquete o la firma de seguridad de TruKings."
                )
                .setPositiveButton("Entendido", null)
                .show()
            return
        }

        if (!activity.packageManager.canRequestPackageInstalls()) {
            pendingInstallFile = apkFile
            AlertDialog.Builder(activity)
                .setTitle("Permiso necesario")
                .setMessage("Autoriza la instalación de actualizaciones para TruKings en los ajustes del sistema y regresa para instalar.")
                .setPositiveButton("Abrir ajustes") { _, _ ->
                    val settingsIntent = Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:${activity.packageName}")
                    )
                    activity.startActivity(settingsIntent)
                }
                .setNegativeButton("Cancelar") { _, _ ->
                    pendingInstallFile = null
                }
                .show()
            return
        }

        val contentUri = FileProvider.getUriForFile(
            activity,
            "${activity.packageName}.fileprovider",
            apkFile
        )
        val installIntent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(contentUri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        activity.startActivity(installIntent)
    }

    private fun verifyApkMatchesInstalledApp(context: Context, apkFile: File): Boolean {
        val pm = context.packageManager
        val installedSha256 = getInstalledSigningSha256(pm, context.packageName) ?: return false
        val archiveInfo = getArchivePackageInfo(pm, apkFile.absolutePath) ?: return false

        if (archiveInfo.packageName != context.packageName) return false

        val downloadedVersionCode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            archiveInfo.longVersionCode
        } else {
            @Suppress("DEPRECATION")
            archiveInfo.versionCode.toLong()
        }
        if (downloadedVersionCode <= BuildConfig.VERSION_CODE.toLong()) return false

        val downloadedSha256 = extractFirstSignatureSha256(archiveInfo) ?: return false
        return downloadedSha256.equals(installedSha256, ignoreCase = true)
    }

    private fun getInstalledSigningSha256(pm: PackageManager, packageName: String): String? {
        return try {
            val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                pm.getPackageInfo(packageName, PackageManager.GET_SIGNING_CERTIFICATES)
            } else {
                @Suppress("DEPRECATION")
                pm.getPackageInfo(packageName, PackageManager.GET_SIGNATURES)
            }
            extractFirstSignatureSha256(info)
        } catch (_: Exception) {
            null
        }
    }

    private fun getArchivePackageInfo(pm: PackageManager, apkPath: String): PackageInfo? {
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                val pInfo = pm.getPackageArchiveInfo(apkPath, PackageManager.GET_SIGNING_CERTIFICATES)
                if (pInfo?.signingInfo != null) {
                    pInfo
                } else {
                    @Suppress("DEPRECATION")
                    pm.getPackageArchiveInfo(apkPath, PackageManager.GET_SIGNATURES)
                }
            } else {
                @Suppress("DEPRECATION")
                pm.getPackageArchiveInfo(apkPath, PackageManager.GET_SIGNATURES)
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun extractFirstSignatureSha256(info: PackageInfo): String? {
        @Suppress("DEPRECATION")
        val signatures: Array<Signature>? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            info.signingInfo?.apkContentsSigners ?: info.signatures
        } else {
            info.signatures
        }
        val certBytes = signatures?.firstOrNull()?.toByteArray() ?: return null
        val digest = MessageDigest.getInstance("SHA-256").digest(certBytes)
        return digest.joinToString(":") { "%02X".format(it) }
    }
}

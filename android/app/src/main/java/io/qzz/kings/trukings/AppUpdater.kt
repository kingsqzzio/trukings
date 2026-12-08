package io.qzz.kings.trukings

import android.app.DownloadManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.Uri
import android.os.Environment
import android.provider.Settings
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

object AppUpdater {
    private const val APK_FILE_NAME = "trukings-latest.apk"

    data class ReleaseInfo(
        val versionCode: Int,
        val versionName: String,
        val apkUrl: String,
    )

    suspend fun checkAndPromptUpdate(
        activity: AppCompatActivity,
        idToken: String,
        silentIfUpToDate: Boolean = true,
    ) {
        val updateEndpoint = BuildConfig.APK_UPDATE_URL.trim()
        if (!updateEndpoint.startsWith("https://")) return

        val release = withContext(Dispatchers.IO) {
            fetchLatestRelease(updateEndpoint, idToken)
        }

        if (activity.isFinishing || activity.isDestroyed) return

        if (release == null) {
            if (!silentIfUpToDate) {
                Toast.makeText(
                    activity,
                    "No se pudo verificar si hay actualizaciones ahora.",
                    Toast.LENGTH_SHORT
                ).show()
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
                    startAuthorizedDownload(activity, release, idToken)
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

    private fun fetchLatestRelease(endpoint: String, idToken: String): ReleaseInfo? {
        var conn: HttpURLConnection? = null
        return try {
            conn = (URL(endpoint).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 8000
                readTimeout = 8000
                setRequestProperty("Authorization", "Bearer $idToken")
                setRequestProperty("Accept", "application/json")
            }
            if (conn.responseCode !in 200..299) return null
            val body = conn.inputStream.bufferedReader().use { it.readText() }
            val json = JSONObject(body)
            val versionCode = json.optInt("version_code", 0)
            val versionName = json.optString("version_name", "1.0.$versionCode")
            val apkUrl = json.optString("apk_url", "").trim()
            if (versionCode <= 0 || !apkUrl.startsWith("https://")) {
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

    private fun startAuthorizedDownload(
        activity: AppCompatActivity,
        release: ReleaseInfo,
        idToken: String,
    ) {
        val targetFile = File(
            activity.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS),
            APK_FILE_NAME
        )
        if (targetFile.exists()) {
            targetFile.delete()
        }

        val dm = activity.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
        val request = DownloadManager.Request(Uri.parse(release.apkUrl))
            .setTitle("TruKings ${release.versionName}")
            .setDescription("Descargando actualización...")
            .addRequestHeader("Authorization", "Bearer $idToken")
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

                if (!activity.isFinishing && !activity.isDestroyed) {
                    promptInstallApk(activity, targetFile)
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

        if (!activity.packageManager.canRequestPackageInstalls()) {
            AlertDialog.Builder(activity)
                .setTitle("Permiso necesario")
                .setMessage("Autoriza la instalación de actualizaciones para TruKings en los ajustes del sistema.")
                .setPositiveButton("Abrir ajustes") { _, _ ->
                    val settingsIntent = Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:${activity.packageName}")
                    )
                    activity.startActivity(settingsIntent)
                }
                .setNegativeButton("Cancelar", null)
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
}

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val resolvedVersionCode =
    (System.getenv("ANDROID_VERSION_CODE")?.toIntOrNull()
        ?: (project.findProperty("TRUKINGS_VERSION_CODE") as String?)?.toIntOrNull()
        ?: 1)

val resolvedVersionName =
    (System.getenv("ANDROID_VERSION_NAME")?.takeIf { it.isNotBlank() }
        ?: (project.findProperty("TRUKINGS_VERSION_NAME") as String?)?.takeIf { it.isNotBlank() }
        ?: "1.0.$resolvedVersionCode")

val webAppUrl =
    (System.getenv("TRUKINGS_WEB_URL")?.takeIf { it.isNotBlank() }
        ?: (project.findProperty("TRUKINGS_WEB_URL") as String?)?.takeIf { it.isNotBlank() }
        ?: "https://localhost/trukings/")

val apkUpdateUrl =
    (System.getenv("TRUKINGS_UPDATE_URL")?.takeIf { it.isNotBlank() }
        ?: (project.findProperty("TRUKINGS_UPDATE_URL") as String?)?.takeIf { it.isNotBlank() }
        ?: "https://kings.qzz.io/api/apk/trukings/latest")

val githubRepo =
    (System.getenv("TRUKINGS_GITHUB_REPO")?.takeIf { it.isNotBlank() }
        ?: (project.findProperty("TRUKINGS_GITHUB_REPO") as String?)?.takeIf { it.isNotBlank() }
        ?: "")

val googleWebClientId =
    (System.getenv("GOOGLE_WEB_CLIENT_ID")?.takeIf { it.isNotBlank() }
        ?: (project.findProperty("GOOGLE_WEB_CLIENT_ID") as String?)?.takeIf { it.isNotBlank() }
        ?: "398666941265-pobjnguvd1nm7g2tpvle430oju00vghc.apps.googleusercontent.com")

fun escapeBuildConfig(value: String): String =
    value.replace("\\", "\\\\").replace("\"", "\\\"")

android {
    namespace = "io.qzz.kings.trukings"
    compileSdk = 35

    defaultConfig {
        applicationId = "io.qzz.kings.trukings"
        minSdk = 26
        targetSdk = 35
        versionCode = resolvedVersionCode
        versionName = resolvedVersionName

        buildConfigField("String", "WEB_APP_URL", "\"${escapeBuildConfig(webAppUrl)}\"")
        buildConfigField("String", "APK_UPDATE_URL", "\"${escapeBuildConfig(apkUpdateUrl)}\"")
        buildConfigField("String", "GITHUB_REPO", "\"${escapeBuildConfig(githubRepo)}\"")
        buildConfigField("String", "GOOGLE_WEB_CLIENT_ID", "\"${escapeBuildConfig(googleWebClientId)}\"")
    }

    signingConfigs {
        create("trukingsRelease") {
            storeFile = file("trukings-signing.p12")
            storeType = "PKCS12"
            storePassword = System.getenv("ANDROID_KEYSTORE_PASS") ?: "android"
            keyAlias = System.getenv("ANDROID_KEY_ALIAS") ?: "androiddebugkey"
            keyPassword = System.getenv("ANDROID_KEY_PASS") ?: "android"
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            signingConfig = signingConfigs.getByName("trukingsRelease")
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
        debug {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("trukingsRelease")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        buildConfig = true
        viewBinding = true
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.credentials:credentials:1.3.0")
    implementation("androidx.credentials:credentials-play-services-auth:1.3.0")
    implementation("com.google.android.libraries.identity.googleid:googleid:1.1.1")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
}

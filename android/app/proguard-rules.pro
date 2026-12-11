-keepclassmembers class io.qzz.kings.trukings.MainActivity$TruKingsWebBridge {
    @android.webkit.JavascriptInterface <methods>;
}

# Preserve Credential Manager & Google Identity Services classes in Release R8 builds
-keep class androidx.credentials.** { *; }
-keep class com.google.android.libraries.identity.googleid.** { *; }
-keep class com.google.android.gms.auth.api.identity.** { *; }
-dontwarn androidx.credentials.**

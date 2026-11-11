package com.rk800.android.features.auth

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.util.Base64
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.security.SecureRandom
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject

sealed interface OAuthStart {
    data object Unavailable : OAuthStart
    data class Started(val message: String) : OAuthStart
    data class Failed(val message: String) : OAuthStart
}

data class VerifiedIdentity(val userId: String, val email: String, val accessToken: String)

/** Minimal public-client PKCE adapter; no privileged key or persistent session storage. */
class SupabaseGoogleOAuth(private val context: Context) {
    private val prefs = context.getSharedPreferences("rk800_auth_pkce", Context.MODE_PRIVATE)
    private val redirectUri = BuildConfig.OAUTH_REDIRECT_URI

    fun start(): OAuthStart {
        val base = BuildConfig.SUPABASE_URL.trimEnd('/')
        val anon = BuildConfig.SUPABASE_ANON_KEY
        if (base.isBlank() || anon.isBlank()) return OAuthStart.Unavailable
        if (!base.startsWith("https://")) return OAuthStart.Unavailable
        val verifier = randomToken(48)
        val challenge = Base64.encodeToString(
            MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray(Charsets.US_ASCII)),
            Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING
        )
        prefs.edit().putString("verifier", verifier).apply()
        val url = Uri.parse("$base/auth/v1/authorize").buildUpon()
            .appendQueryParameter("provider", "google")
            .appendQueryParameter("apikey", anon)
            .appendQueryParameter("redirect_to", redirectUri)
            .appendQueryParameter("code_challenge", challenge)
            .appendQueryParameter("code_challenge_method", "s256")
            .build()
        return try {
            context.startActivity(Intent(Intent.ACTION_VIEW, url).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            OAuthStart.Started("Google sign-in opened in the browser. Complete provider verification to continue.")
        } catch (_: Exception) {
            OAuthStart.Failed("No browser is available to start Google sign-in.")
        }
    }

    suspend fun complete(uri: Uri): VerifiedIdentity = withContext(Dispatchers.IO) {
        require(uri.scheme == "app.rk800" && uri.host == "auth" && uri.path == "/callback") { "Unexpected sign-in callback." }
        uri.getQueryParameter("error_description")?.let { throw IllegalStateException("Sign-in was not completed: $it") }
        val code = uri.getQueryParameter("code") ?: throw IllegalStateException("Sign-in callback did not include an authorization code.")
        val verifier = prefs.getString("verifier", null) ?: throw IllegalStateException("Sign-in expired. Start again.")
        prefs.edit().remove("verifier").apply()
        val base = BuildConfig.SUPABASE_URL.trimEnd('/')
        val anon = BuildConfig.SUPABASE_ANON_KEY
        check(base.startsWith("https://") && anon.isNotBlank()) { "Supabase OAuth is not configured." }
        val connection = URL("$base/auth/v1/token?grant_type=pkce").openConnection() as HttpURLConnection
        try {
            connection.requestMethod = "POST"
            connection.connectTimeout = 12_000
            connection.readTimeout = 15_000
            connection.doOutput = true
            connection.setRequestProperty("apikey", anon)
            connection.setRequestProperty("Content-Type", "application/json")
            connection.outputStream.use {
                it.write(JSONObject().put("auth_code", code).put("code_verifier", verifier).toString().toByteArray())
            }
            val status = connection.responseCode
            val stream = if (status in 200..299) connection.inputStream else connection.errorStream
            val body = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
            check(status in 200..299) { "Sign-in could not be completed (HTTP $status). Start again; no command was replayed." }
            val json = JSONObject(body)
            val user = json.optJSONObject("user") ?: error("Sign-in response did not contain a user.")
            val email = user.optString("email").takeIf(String::isNotBlank) ?: error("Google did not provide an email.")
            val verified = !user.isNull("email_confirmed_at") && user.optString("email_confirmed_at").isNotBlank()
            check(verified) { "Google email verification is required before continuing." }
            VerifiedIdentity(user.getString("id"), email, json.getString("access_token"))
        } finally {
            connection.disconnect()
        }
    }

    private fun randomToken(size: Int): String {
        val bytes = ByteArray(size)
        SecureRandom().nextBytes(bytes)
        return Base64.encodeToString(bytes, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
    }
}

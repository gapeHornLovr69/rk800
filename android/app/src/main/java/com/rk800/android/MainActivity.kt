package com.rk800.android

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.lifecycleScope
import com.rk800.android.features.auth.SupabaseGoogleOAuth
import com.rk800.android.features.auth.VerifiedIdentity
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    private val oauth by lazy { SupabaseGoogleOAuth(applicationContext) }
    private var identity by mutableStateOf<VerifiedIdentity?>(null)
    private var authMessage by mutableStateOf("")

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            RK800App(
                identity = identity,
                authMessage = authMessage,
                onStartGoogleSignIn = {
                    when (val result = oauth.start()) {
                        is com.rk800.android.features.auth.OAuthStart.Started -> authMessage = result.message
                        is com.rk800.android.features.auth.OAuthStart.Failed -> authMessage = "SIGN-IN UNAVAILABLE / ${result.message}"
                        com.rk800.android.features.auth.OAuthStart.Unavailable -> authMessage = "AUTH UNAVAILABLE / Configure the public Supabase URL and anon key at build time, then configure Google OAuth in Supabase."
                    }
                },
                onSignOut = { identity = null; authMessage = "Signed out on this device. Remote session revocation is not configured." }
            )
        }
        intent?.data?.let(::handleAuthCallback)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        intent.data?.let(::handleAuthCallback)
    }

    private fun handleAuthCallback(uri: Uri) {
        lifecycleScope.launch {
            authMessage = "VERIFYING / Completing secure sign-in…"
            runCatching { oauth.complete(uri) }
                .onSuccess { user ->
                    identity = user
                    authMessage = "VERIFIED / ${user.email}. Complete your profile registration."
                }
                .onFailure { error ->
                    identity = null
                    authMessage = "SIGN-IN FAILED / ${error.message ?: "Try again."}"
                }
        }
    }
}

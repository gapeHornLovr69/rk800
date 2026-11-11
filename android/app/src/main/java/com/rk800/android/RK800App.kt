package com.rk800.android

import android.content.pm.PackageManager
import android.Manifest
import android.os.Build
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rk800.android.features.auth.VerifiedIdentity
import com.rk800.android.features.activation.NotificationActivation
import com.rk800.android.features.gallery.GalleryPermissionState
import com.rk800.android.features.gallery.GalleryRepository
import com.rk800.core.ActivationMethod
import com.rk800.core.DeviceCapabilities
import com.rk800.core.GENDER_OPTIONS
import com.rk800.core.PRESET_ASSISTANT_NAMES
import com.rk800.core.ageOn
import java.time.LocalDate

private val Bg = Color(0xFF080B0A)
private val Panel = Color(0xFF111914)
private val Olive = Color(0xFF829B59)
private val Phosphor = Color(0xFFA7C98A)
private val Ink = Color(0xFFE1E5D9)
private val Muted = Color(0xFF89958A)
private val Amber = Color(0xFFC99B43)
private val Red = Color(0xFFB94B45)

private enum class Route { SPLASH, LOGIN, REGISTER, ASSISTANT, CALIBRATION, ACTIVATION, CONSOLE, GALLERY, HISTORY, SETTINGS }

@Composable
fun RK800App(identity: VerifiedIdentity?, authMessage: String, onStartGoogleSignIn: () -> Unit, onSignOut: () -> Unit) {
    var route by rememberSaveable { mutableStateOf(Route.SPLASH) }
    var assistant by rememberSaveable { mutableStateOf("Cicada") }
    var activation by rememberSaveable { mutableStateOf(ActivationMethod.NOTIFICATION_SHADE.name) }
    var profileEmail by rememberSaveable { mutableStateOf("") }
    var notificationEnabled by rememberSaveable { mutableStateOf(false) }
    val context = LocalContext.current
    val notificationPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        notificationEnabled = granted && NotificationActivation.publish(context)
    }
    val enableNotification: () -> Unit = {
        if (Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            notificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
        } else notificationEnabled = NotificationActivation.publish(context)
    }
    val capabilities = remember { DeviceCapabilities(powerButtonActivationSupported = false, onDeviceWakeModelAvailable = false) }
    val navigation = remember { mutableStateOf<Route?>(null) }
    LaunchedEffect(identity) {
        if (identity != null) {
            profileEmail = identity.email
            route = Route.REGISTER
        }
    }
    BackHandler(enabled = route != Route.SPLASH && route != Route.LOGIN) {
        route = navigation.value ?: Route.CONSOLE
        navigation.value = null
    }
    MaterialTheme(colorScheme = darkColorScheme(
        primary = Phosphor, secondary = Olive, background = Bg, surface = Panel,
        onPrimary = Bg, onBackground = Ink, onSurface = Ink, error = Red
    )) {
        Surface(modifier = Modifier.fillMaxSize(), color = Bg) {
            Column(Modifier.fillMaxSize().systemBarsPadding()) {
                StatusRail(route)
                when (route) {
                    Route.SPLASH -> SplashScreen { route = Route.LOGIN }
                    Route.LOGIN -> LoginScreen(authMessage, onStartGoogleSignIn) { route = Route.REGISTER }
                    Route.REGISTER -> RegistrationScreen(profileEmail) { route = Route.ASSISTANT }
                    Route.ASSISTANT -> AssistantSelectionScreen(assistant, { assistant = it }) { route = Route.CALIBRATION }
                    Route.CALIBRATION -> CalibrationScreen(assistant) { route = Route.ACTIVATION }
                    Route.ACTIVATION -> ActivationScreen(capabilities, activation, notificationEnabled, { activation = it.name }, enableNotification) { route = Route.CONSOLE }
                    Route.CONSOLE -> TacticalConsole(assistant, activation, onGallery = { route = Route.GALLERY }, onHistory = { route = Route.HISTORY }, onSettings = { route = Route.SETTINGS }, onAssistant = { route = Route.ASSISTANT })
                    Route.GALLERY -> GalleryScreen { route = Route.CONSOLE }
                    Route.HISTORY -> HistoryScreen { route = Route.CONSOLE }
                    Route.SETTINGS -> SettingsScreen(assistant, activation, onSignOut) { route = Route.CONSOLE }
                }
            }
        }
    }
}

@Composable private fun StatusRail(route: Route) {
    Row(Modifier.fillMaxWidth().background(Panel).padding(horizontal = 16.dp, vertical = 10.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
        Text("RK800  /  FIELD TERMINAL", color = Phosphor, fontFamily = FontFamily.Monospace, fontSize = 12.sp, fontWeight = FontWeight.Bold)
        Text("${route.name}   •   LOCAL", color = Muted, fontFamily = FontFamily.Monospace, fontSize = 10.sp)
    }
    HorizontalDivider(color = Olive.copy(alpha = .55f), thickness = 1.dp)
}

@Composable private fun ScreenColumn(content: @Composable ColumnScope.() -> Unit) {
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 18.dp), verticalArrangement = Arrangement.spacedBy(14.dp), content = content)
}

@Composable private fun SectionLabel(text: String) = Text(text.uppercase(), color = Olive, fontFamily = FontFamily.Monospace, fontSize = 11.sp, letterSpacing = 1.2.sp)
@Composable private fun Heading(text: String, subtitle: String? = null) {
    Text(text, color = Ink, fontSize = 27.sp, fontWeight = FontWeight.SemiBold)
    if (subtitle != null) Text(subtitle, color = Muted, fontFamily = FontFamily.Monospace, fontSize = 12.sp)
}

@Composable private fun TacticalPanel(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    Column(modifier.fillMaxWidth().background(Panel, RoundedCornerShape(3.dp)).padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp), content = content)
}

@Composable private fun PrimaryButton(label: String, onClick: () -> Unit, enabled: Boolean = true) {
    Button(onClick = onClick, enabled = enabled, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(3.dp), colors = ButtonDefaults.buttonColors(containerColor = Olive, contentColor = Bg, disabledContainerColor = Muted.copy(alpha = .3f))) { Text(label, fontFamily = FontFamily.Monospace, fontWeight = FontWeight.Bold) }
}

@Composable private fun OutlineButton(label: String, onClick: () -> Unit) {
    OutlinedButton(onClick = onClick, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(3.dp), border = BorderStroke(1.dp, Olive.copy(alpha = .8f)), colors = ButtonDefaults.outlinedButtonColors(contentColor = Phosphor)) { Text(label, fontFamily = FontFamily.Monospace) }
}

@Composable private fun SplashScreen(continueAction: () -> Unit) {
    ScreenColumn {
        Spacer(Modifier.height(50.dp))
        SectionLabel("TACTICAL SYSTEM // BOOT SEQUENCE")
        Text("RK800", fontFamily = FontFamily.Monospace, color = Phosphor, fontSize = 54.sp, fontWeight = FontWeight.Bold)
        Text("PERSONAL FIELD ASSISTANT", color = Ink, letterSpacing = 2.sp)
        Spacer(Modifier.height(16.dp))
        TacticalPanel { Text("SYSTEM STATUS / READY FOR OPERATOR AUTHENTICATION", color = Muted, fontFamily = FontFamily.Monospace, fontSize = 12.sp) }
        PrimaryButton("INITIALIZE SESSION", continueAction)
        Text("Native Android client • privacy-conscious controls", color = Muted, fontSize = 12.sp)
    }
}

@Composable private fun LoginScreen(message: String, signIn: () -> Unit, register: () -> Unit) {
    ScreenColumn {
        SectionLabel("IDENTITY / SUPABASE AUTH")
        Heading("Operator login", "Google sign-in • verified email required")
        TacticalPanel {
            Text("AUTH PROVIDER", color = Olive, fontFamily = FontFamily.Monospace, fontSize = 11.sp)
            Text("Google via your Supabase project. The Android app uses only the public project URL and anon key supplied at build time.", color = Ink, fontSize = 14.sp)
        }
        PrimaryButton("CONTINUE WITH GOOGLE", signIn)
        if (message.isNotBlank()) TacticalPanel { Text(message, color = if (message.contains("FAILED") || message.contains("UNAVAILABLE")) Amber else Muted, fontFamily = FontFamily.Monospace, fontSize = 12.sp) }
        Text("No provider credentials configured? Sign-in is unavailable; no demo login or backdoor is provided.", color = Muted, fontSize = 12.sp)
        OutlineButton("OPEN REGISTRATION PREVIEW", register)
    }
}

@Composable private fun RegistrationScreen(email: String, next: () -> Unit) {
    var fullName by rememberSaveable { mutableStateOf("") }
    var dob by rememberSaveable { mutableStateOf("") }
    var gender by rememberSaveable { mutableStateOf(GENDER_OPTIONS.first()) }
    val validDob = remember(dob) { runCatching { ageOn(LocalDate.parse(dob), LocalDate.now()) >= 0 }.getOrDefault(false) }
    ScreenColumn {
        SectionLabel("PROFILE / REGISTRATION")
        Heading("Operator profile", "DOB is captured; age is calculated only when needed")
        TacticalPanel {
            OutlinedTextField(fullName, { fullName = it }, label = { Text("Full name") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
            OutlinedTextField(email, {}, label = { Text("Verified Google email") }, modifier = Modifier.fillMaxWidth(), readOnly = true, singleLine = true)
            OutlinedTextField(dob, { dob = it }, label = { Text("Date of birth · YYYY-MM-DD") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
            Text("GENDER / SELECT ONE", color = Olive, fontFamily = FontFamily.Monospace, fontSize = 11.sp)
            GENDER_OPTIONS.forEach { option ->
                Row(verticalAlignment = Alignment.CenterVertically) {
                    RadioButton(selected = gender == option, onClick = { gender = option }, colors = RadioButtonDefaults.colors(selectedColor = Phosphor))
                    Text(option, color = Ink)
                }
            }
        }
        Text("Registration screen is ready; profile writes require the separately configured Supabase schema and RLS implementation.", color = Amber, fontSize = 12.sp)
        PrimaryButton("SAVE PROFILE / CONTINUE", next, fullName.isNotBlank() && validDob && email.isNotBlank())
    }
}

@Composable private fun AssistantSelectionScreen(selected: String, onSelect: (String) -> Unit, next: () -> Unit) {
    var custom by rememberSaveable { mutableStateOf("") }
    var isCustom by rememberSaveable { mutableStateOf(false) }
    ScreenColumn {
        SectionLabel("PERSONALIZATION / IDENTITY")
        Heading("Choose your assistant", "Three preset identities or one custom name")
        TacticalPanel {
            PRESET_ASSISTANT_NAMES.forEach { name ->
                Row(verticalAlignment = Alignment.CenterVertically) {
                    RadioButton(selected = !isCustom && selected == name, onClick = { isCustom = false; onSelect(name) }, colors = RadioButtonDefaults.colors(selectedColor = Phosphor))
                    Text(name, color = Ink)
                }
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                RadioButton(selected = isCustom, onClick = { isCustom = true; if (custom.isNotBlank()) onSelect(custom) }, colors = RadioButtonDefaults.colors(selectedColor = Phosphor))
                Text("Custom", color = Ink)
            }
            if (isCustom) OutlinedTextField(custom, { custom = it; onSelect(it) }, label = { Text("Custom assistant name") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
        }
        PrimaryButton("CONTINUE TO VOICE CALIBRATION", next, !isCustom || custom.isNotBlank())
    }
}

@Composable private fun CalibrationScreen(assistant: String, next: () -> Unit) {
    var pronunciation by rememberSaveable { mutableStateOf(assistant) }
    ScreenColumn {
        SectionLabel("VOICE / CALIBRATION")
        Heading("Name pronunciation", "Calibration metadata only; no custom wake model is included")
        TacticalPanel {
            Text("ASSISTANT / $assistant", color = Phosphor, fontFamily = FontFamily.Monospace)
            OutlinedTextField(pronunciation, { pronunciation = it }, label = { Text("Preferred pronunciation") }, modifier = Modifier.fillMaxWidth())
            Text("VOICE ACTIVATION / UNAVAILABLE", color = Amber, fontFamily = FontFamily.Monospace, fontSize = 12.sp)
            Text("No supported on-device wake-word model is bundled. Idle audio is not recorded or sent.", color = Muted, fontSize = 12.sp)
        }
        PrimaryButton("SAVE CALIBRATION", next)
    }
}

@Composable private fun ActivationScreen(capabilities: DeviceCapabilities, selected: String, notificationEnabled: Boolean, onSelect: (ActivationMethod) -> Unit, onEnableNotification: () -> Unit, next: () -> Unit) {
    val methods = listOf(ActivationMethod.PERSONALIZED_VOICE, ActivationMethod.POWER_BUTTON, ActivationMethod.NOTIFICATION_SHADE)
    val labels = mapOf(
        ActivationMethod.PERSONALIZED_VOICE to "Personalized-name voice activation",
        ActivationMethod.POWER_BUTTON to "Power-button activation",
        ActivationMethod.NOTIFICATION_SHADE to "Notification-shade activation"
    )
    ScreenColumn {
        SectionLabel("ACTIVATION / DEVICE CAPABILITIES")
        Heading("Activation method", "Exactly three methods • capability-gated")
        TacticalPanel {
            methods.forEach { method ->
                val available = capabilities.isAvailable(method)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    RadioButton(selected = selected == method.name, onClick = { onSelect(method) }, enabled = available, colors = RadioButtonDefaults.colors(selectedColor = Phosphor, disabledSelectedColor = Muted))
                    Column(Modifier.weight(1f)) {
                        Text(labels.getValue(method), color = if (available) Ink else Muted)
                        val stateText = when {
                            !available -> "CAPABILITY UNAVAILABLE / Not supported in this build or on this device"
                            method == ActivationMethod.NOTIFICATION_SHADE && !notificationEnabled -> "NOT ENABLED / create a notification entry below"
                            else -> "AVAILABLE / USER-CONTROLLED"
                        }
                        Text(stateText, color = if (available && (method != ActivationMethod.NOTIFICATION_SHADE || notificationEnabled)) Phosphor else Amber, fontSize = 10.sp, fontFamily = FontFamily.Monospace)
                    }
                }
            }
        }
        if (!notificationEnabled) OutlineButton("ENABLE NOTIFICATION-SHADE ENTRY", onEnableNotification)
        Text("Power-button activation is not claimed on ordinary Android. The notification entry is user-visible and opens RK800; no background microphone service is installed.", color = Amber, fontSize = 12.sp)
        PrimaryButton("ENTER TACTICAL CONSOLE", next)
    }
}

@Composable private fun TacticalConsole(assistant: String, activation: String, onGallery: () -> Unit, onHistory: () -> Unit, onSettings: () -> Unit, onAssistant: () -> Unit) {
    var command by rememberSaveable { mutableStateOf("") }
    var result by rememberSaveable { mutableStateOf("PREDICTION / Awaiting operator input.") }
    ScreenColumn {
        SectionLabel("FIELD CONSOLE / SESSION ACTIVE")
        Heading(assistant, "RK800 PERSONAL ASSISTANT")
        TacticalPanel {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text("VOICE PIPELINE", color = Olive, fontFamily = FontFamily.Monospace, fontSize = 11.sp)
                Text("IDLE", color = Phosphor, fontFamily = FontFamily.Monospace, fontSize = 11.sp)
            }
            Text("▂ ▅ ▃ ▆ ▂ ▄ ▇ ▃ ▂", color = Phosphor, fontFamily = FontFamily.Monospace, fontSize = 24.sp)
            Text("Microphone inactive • no wake detector installed", color = Muted, fontSize = 12.sp)
            PrimaryButton("VOICE ACTIVATION UNAVAILABLE", {}, enabled = false)
        }
        TacticalPanel {
            Text("COMMAND INPUT", color = Olive, fontFamily = FontFamily.Monospace, fontSize = 11.sp)
            OutlinedTextField(command, { command = it }, label = { Text("Enter a command") }, modifier = Modifier.fillMaxWidth())
            PrimaryButton("INTERPRET COMMAND", { result = "UNAVAILABLE / No command interpretation backend is configured. No action was executed." }, command.isNotBlank())
            Text(result, color = Muted, fontFamily = FontFamily.Monospace, fontSize = 12.sp)
        }
        TacticalPanel {
            Text("SYSTEM HUD", color = Olive, fontFamily = FontFamily.Monospace, fontSize = 11.sp)
            HudLine("ASSISTANT", assistant)
            HudLine("ACTIVATION", activation.replace('_', ' '))
            HudLine("NETWORK", if (com.rk800.android.BuildConfig.SUPABASE_URL.isBlank()) "AUTH NOT CONFIGURED" else "CLIENT CONFIGURED")
            HudLine("SAFETY", "EXPLICIT CONFIRMATION GATE")
        }
        OutlineButton("COMMAND HISTORY", onHistory)
        OutlineButton("SEARCH DECEMBER 2023 PHOTOS", onGallery)
        OutlineButton("ASSISTANT SELECTION", onAssistant)
        OutlineButton("USER SETTINGS", onSettings)
    }
}

@Composable private fun GalleryScreen(back: () -> Unit) {
    val context = LocalContext.current
    val permissions = remember { GalleryRepository.requiredPermissions() }
    var additionalGrants by remember { mutableStateOf(emptySet<String>()) }
    var status by remember { mutableStateOf("Permission is not requested until you choose SEARCH.") }
    var result by remember { mutableStateOf<com.rk800.android.features.gallery.GallerySearchResult?>(null) }
    val permissionLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { grants ->
        additionalGrants = additionalGrants + grants.filterValues { it }.keys
        val permissionState = resolveGalleryPermissions(context, permissions, additionalGrants)
        if (permissionState == GalleryPermissionState.Denied) status = "ACCESS DENIED / Photos remain unavailable. You can grant access in Android Settings."
        else {
            result = GalleryRepository(context.contentResolver).findDecember2023(permissionState)
            status = if (permissionState == GalleryPermissionState.Partial) "PARTIAL ACCESS / Searching only user-selected photos." else "ACCESS GRANTED / Searching capture dates only."
        }
    }
    val currentPermissionState = resolveGalleryPermissions(context, permissions, additionalGrants)
    ScreenColumn {
        SectionLabel("GALLERY MODULE / MEDIastore")
        Heading("December 2023 photos", "Capture date only • no gallery upload or analytics")
        TacticalPanel {
            Text("The app asks for photo access only after you press SEARCH. Partial access is respected.", color = Ink, fontSize = 13.sp)
            Text("No capture timestamp? That item is excluded from date results and counted separately; import/modified date is never substituted.", color = Muted, fontSize = 12.sp)
            Text(status, color = if (currentPermissionState == GalleryPermissionState.Denied && result == null) Amber else Phosphor, fontFamily = FontFamily.Monospace, fontSize = 11.sp)
        }
        PrimaryButton("SEARCH DECEMBER 2023", {
            val state = resolveGalleryPermissions(context, permissions, additionalGrants)
            if (state == GalleryPermissionState.Denied) permissionLauncher.launch(permissions)
            else {
                result = GalleryRepository(context.contentResolver).findDecember2023(state)
                status = if (state == GalleryPermissionState.Partial) "PARTIAL ACCESS / Selected photos only." else "SEARCH COMPLETE / Capture dates checked."
            }
        })
        result?.let { found ->
            TacticalPanel {
                if (found.permissionRevokedDuringQuery) Text("ACCESS REVOKED / Reopen this screen after restoring photo permission.", color = Amber)
                else {
                    Text("${found.items.size} matching item(s)", color = Phosphor, fontFamily = FontFamily.Monospace)
                    Text("${found.imagesWithoutCaptureDate} item(s) did not include a capture timestamp and were not date-matched.", color = Muted, fontSize = 12.sp)
                    found.items.take(25).forEach { item -> Text("${item.label}  •  ${java.time.Instant.ofEpochMilli(item.captureTimeMillis)}", color = Ink, fontFamily = FontFamily.Monospace, fontSize = 10.sp) }
                }
            }
        }
        PrimaryButton("RETURN TO CONSOLE", back)
    }
}

private fun resolveGalleryPermissions(context: android.content.Context, permissions: Array<String>, extra: Set<String>): GalleryPermissionState {
    val granted = permissions.filter { context.checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }.toSet() + extra
    return GalleryRepository.permissionState(granted, permissions)
}

@Composable private fun HudLine(label: String, value: String) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(label, color = Muted, fontFamily = FontFamily.Monospace, fontSize = 11.sp)
        Text(value, color = Ink, fontFamily = FontFamily.Monospace, fontSize = 11.sp)
    }
}

@Composable private fun HistoryScreen(back: () -> Unit) {
    ScreenColumn {
    SectionLabel("COMMAND LOG / LOCAL SESSION")
    Heading("Command history", "No transcript retention is configured")
    TacticalPanel {
            Text("NO COMMANDS RECORDED", color = Muted, fontFamily = FontFamily.Monospace, fontSize = 12.sp)
            Text("No demonstration activity is shown. Aggregate action categories and outcomes can appear here only after a real authenticated backend session is connected.", color = Ink, fontSize = 13.sp)
        }
        PrimaryButton("RETURN TO CONSOLE", back)
    }
}

@Composable private fun SettingsScreen(assistant: String, activation: String, signOut: () -> Unit, back: () -> Unit) {
    ScreenColumn {
        SectionLabel("OPERATOR / SETTINGS")
        Heading("User settings", "Current session preferences")
        TacticalPanel {
            HudLine("ASSISTANT", assistant)
            HudLine("ACTIVATION", activation.replace('_', ' '))
            HudLine("VOICE", "Device default • not configured")
            HudLine("LANGUAGE", "Device default")
            HudLine("SESSION", "In-memory token only")
        }
        Text("Settings are session-local in this client slice; per-account persistence and remote session revocation are not configured.", color = Amber, fontSize = 12.sp)
        OutlineButton("SIGN OUT THIS DEVICE", signOut)
        PrimaryButton("RETURN TO CONSOLE", back)
    }
}

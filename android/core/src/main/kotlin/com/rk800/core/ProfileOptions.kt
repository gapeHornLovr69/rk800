package com.rk800.core

import java.time.LocalDate
import java.time.Period

val GENDER_OPTIONS = listOf("Top", "Bottom", "Gay", "Walmart Bag", "Chipkali", "Attack Helicopter")
val PRESET_ASSISTANT_NAMES = listOf("Cicada", "Snake", "Chipkali")

enum class ActivationMethod { PERSONALIZED_VOICE, POWER_BUTTON, NOTIFICATION_SHADE }

data class DeviceCapabilities(val powerButtonActivationSupported: Boolean = false, val onDeviceWakeModelAvailable: Boolean = false) {
    fun isAvailable(method: ActivationMethod): Boolean = when (method) {
        ActivationMethod.PERSONALIZED_VOICE -> onDeviceWakeModelAvailable
        ActivationMethod.POWER_BUTTON -> powerButtonActivationSupported
        ActivationMethod.NOTIFICATION_SHADE -> true
    }
}

/** Computes age from DOB only; callers must not persist the result. */
fun ageOn(dateOfBirth: LocalDate, today: LocalDate): Int {
    require(!dateOfBirth.isAfter(today)) { "Date of birth cannot be in the future." }
    return Period.between(dateOfBirth, today).years
}

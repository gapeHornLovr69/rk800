package com.rk800.core

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

data class EpochMillisRange(val startInclusive: Long, val endExclusive: Long) {
    fun contains(timestampMillis: Long): Boolean = timestampMillis >= startInclusive && timestampMillis < endExclusive
}

fun captureDateRange(start: LocalDate, endInclusive: LocalDate, zone: ZoneId = ZoneId.systemDefault()): EpochMillisRange {
    require(!endInclusive.isBefore(start)) { "End date must not precede start date." }
    return EpochMillisRange(
        start.atStartOfDay(zone).toInstant().toEpochMilli(),
        endInclusive.plusDays(1).atStartOfDay(zone).toInstant().toEpochMilli()
    )
}

fun december2023CaptureRange(zone: ZoneId = ZoneId.systemDefault()): EpochMillisRange =
    captureDateRange(LocalDate.of(2023, 12, 1), LocalDate.of(2023, 12, 31), zone)

fun Instant.isWithin(range: EpochMillisRange): Boolean = range.contains(toEpochMilli())

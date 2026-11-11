package com.rk800.android.features.gallery

import android.content.ContentResolver
import android.content.ContentUris
import android.os.Build
import android.provider.MediaStore
import com.rk800.core.december2023CaptureRange

sealed interface GalleryPermissionState { data object Granted : GalleryPermissionState; data object Denied : GalleryPermissionState; data object Partial : GalleryPermissionState }
data class GalleryItem(val uri: android.net.Uri, val captureTimeMillis: Long, val label: String)
data class GallerySearchResult(
    val items: List<GalleryItem>,
    val imagesWithoutCaptureDate: Int,
    val permissionRevokedDuringQuery: Boolean = false
)

class GalleryRepository(private val resolver: ContentResolver) {
    companion object {
        fun requiredPermissions(): Array<String> = when {
            Build.VERSION.SDK_INT >= 34 -> arrayOf(android.Manifest.permission.READ_MEDIA_IMAGES, android.Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED)
            Build.VERSION.SDK_INT >= 33 -> arrayOf(android.Manifest.permission.READ_MEDIA_IMAGES)
            else -> arrayOf(android.Manifest.permission.READ_EXTERNAL_STORAGE)
        }

        fun permissionState(granted: Set<String>, required: Array<String>): GalleryPermissionState {
            val full = android.Manifest.permission.READ_MEDIA_IMAGES
            val selected = android.Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED
            if (required.contains(full) && required.contains(selected)) return when {
                full in granted -> GalleryPermissionState.Granted
                selected in granted -> GalleryPermissionState.Partial
                else -> GalleryPermissionState.Denied
            }
            return if (required.all(granted::contains)) GalleryPermissionState.Granted else GalleryPermissionState.Denied
        }
    }

    /** Caller must check/request permission at point of use. Selected-only access is honored by MediaStore. */
    fun findDecember2023(state: GalleryPermissionState): GallerySearchResult {
        if (state == GalleryPermissionState.Denied) return GallerySearchResult(emptyList(), 0)
        val range = december2023CaptureRange()
        val collection = MediaStore.Images.Media.EXTERNAL_CONTENT_URI
        val projection = arrayOf(MediaStore.Images.Media._ID, MediaStore.Images.Media.DATE_TAKEN)
        val results = mutableListOf<GalleryItem>()
        var missingCaptureDate = 0
        return try {
            resolver.query(collection, projection, null, null, "${MediaStore.Images.Media.DATE_TAKEN} DESC")?.use { cursor ->
                val idColumn = cursor.getColumnIndexOrThrow(MediaStore.Images.Media._ID)
                val dateColumn = cursor.getColumnIndex(MediaStore.Images.Media.DATE_TAKEN)
                while (cursor.moveToNext()) {
                    val id = cursor.getLong(idColumn)
                    val taken = if (dateColumn >= 0 && !cursor.isNull(dateColumn)) cursor.getLong(dateColumn) else null
                    if (taken == null) missingCaptureDate++
                    else if (range.contains(taken)) results += GalleryItem(ContentUris.withAppendedId(collection, id), taken, "Capture date")
                }
            }
            GallerySearchResult(results, missingCaptureDate)
        } catch (_: SecurityException) {
            GallerySearchResult(emptyList(), 0, permissionRevokedDuringQuery = true)
        }
    }
}

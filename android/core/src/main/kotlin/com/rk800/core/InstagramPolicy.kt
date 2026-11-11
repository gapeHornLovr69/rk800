package com.rk800.core

data class SemanticControl(val label: String, val clickable: Boolean, val performClick: () -> Boolean)
data class SemanticNodeState(val label: String?, val className: String?, val isVisibleToUser: Boolean = true)
data class InstagramScreenSnapshot(
    val packageName: String,
    val controls: List<SemanticControl>,
    val semanticNodes: List<SemanticNodeState>,
) {
    val isReelContext: Boolean
        get() = InstagramReelContextPolicy.isReelContext(packageName, semanticNodes)
}
enum class ReelDirection { NEXT, PREVIOUS }
sealed interface InstagramResult {
    data object Performed : InstagramResult
    data object WrongApp : InstagramResult
    data object NotReelContext : InstagramResult
    data object ControlMissing : InstagramResult
    data object ActionUnavailable : InstagramResult
}

object InstagramReelContextPolicy {
    private val playbackLabels = setOf("play", "pause", "play video", "pause video", "play reel", "pause reel")

    fun isReelContext(packageName: String, nodes: List<SemanticNodeState>): Boolean {
        if (packageName != "com.instagram.android") return false
        // A generic bottom-navigation label like “Reels” is not enough to identify a playing Reel.
        val hasReelSurfaceMarker = nodes.any { node ->
            if (!node.isVisibleToUser) return@any false
            val label = node.label?.lowercase()?.trim().orEmpty()
            label.contains("reel") && listOf("video", "player", "playing").any(label::contains)
        }
        val hasPlaybackControl = nodes.any { node ->
            node.isVisibleToUser && (
                node.className?.substringAfterLast('.') == "SeekBar" ||
                    node.label?.trim()?.let { label -> playbackLabels.any { it.equals(label, ignoreCase = true) } } == true
                )
        }
        return hasReelSurfaceMarker && hasPlaybackControl
    }
}

/** Adapter exposes semantic state/actions only; coordinates are intentionally absent. */
class InstagramSemanticController(private val instagramPackage: String = "com.instagram.android") {
    fun moveReel(snapshot: InstagramScreenSnapshot, direction: ReelDirection): InstagramResult {
        if (snapshot.packageName != instagramPackage) return InstagramResult.WrongApp
        if (!snapshot.isReelContext) return InstagramResult.NotReelContext
        val expectedLabels = when (direction) {
            ReelDirection.NEXT -> setOf("Next reel", "Reel next")
            ReelDirection.PREVIOUS -> setOf("Previous reel", "Reel previous")
        }
        val target = snapshot.controls.firstOrNull { control ->
            control.clickable && expectedLabels.any { it.equals(control.label.trim(), ignoreCase = true) }
        } ?: return InstagramResult.ControlMissing
        return if (target.performClick()) InstagramResult.Performed else InstagramResult.ActionUnavailable
    }
}

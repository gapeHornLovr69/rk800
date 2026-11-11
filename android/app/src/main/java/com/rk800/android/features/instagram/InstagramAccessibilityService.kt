package com.rk800.android.features.instagram

import android.accessibilityservice.AccessibilityService
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import com.rk800.core.InstagramReelContextPolicy
import com.rk800.core.InstagramResult
import com.rk800.core.InstagramScreenSnapshot
import com.rk800.core.ReelDirection
import com.rk800.core.SemanticControl
import com.rk800.core.SemanticNodeState

/** Not enabled or declared automatically. User must explicitly enable the service in system Settings. */
class InstagramAccessibilityService : AccessibilityService() {
    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        // Intentionally do not observe/copy text or other app activity. No implicit automation.
    }
    override fun onInterrupt() = Unit

    fun currentSemanticSnapshot(): InstagramScreenSnapshot? {
        val root = rootInActiveWindow ?: return null
        val packageName = root.packageName?.toString() ?: return null
        if (packageName != "com.instagram.android") return null
        val nodes = mutableListOf<SemanticControl>()
        val stateNodes = mutableListOf<SemanticNodeState>()
        collect(root, nodes)
        collectNodeStates(root, stateNodes)
        return InstagramScreenSnapshot(packageName, nodes, stateNodes)
    }

    fun performReelNavigation(direction: ReelDirection): InstagramResult {
        val root = rootInActiveWindow ?: return InstagramResult.ControlMissing
        val packageName = root.packageName?.toString() ?: return InstagramResult.WrongApp
        if (packageName != "com.instagram.android") return InstagramResult.WrongApp
        val semanticNodes = mutableListOf<SemanticNodeState>()
        collectNodeStates(root, semanticNodes)
        if (!InstagramReelContextPolicy.isReelContext(packageName, semanticNodes)) return InstagramResult.NotReelContext
        val expected = when (direction) {
            ReelDirection.NEXT -> setOf("Next reel", "Reel next")
            ReelDirection.PREVIOUS -> setOf("Previous reel", "Reel previous")
        }
        val match = findNode(root, expected) ?: return InstagramResult.ControlMissing
        return if (match.isClickable && match.performAction(AccessibilityNodeInfo.ACTION_CLICK)) InstagramResult.Performed
        else InstagramResult.ActionUnavailable
    }

    private fun collect(node: AccessibilityNodeInfo?, out: MutableList<SemanticControl>) {
        if (node == null || !node.isVisibleToUser) return
        val text = node.contentDescription?.toString() ?: node.text?.toString()
        if (!text.isNullOrBlank() && (text.contains("next", true) || text.contains("previous", true) || text.contains("share", true))) {
            val label = text
            val clickable = node.isClickable
            out += SemanticControl(label, clickable) { node.performAction(AccessibilityNodeInfo.ACTION_CLICK) }
        }
        for (i in 0 until node.childCount) collect(node.getChild(i), out)
    }

    private fun collectNodeStates(node: AccessibilityNodeInfo?, out: MutableList<SemanticNodeState>) {
        if (node == null || !node.isVisibleToUser) return
        out += SemanticNodeState(
            label = node.contentDescription?.toString() ?: node.text?.toString(),
            className = node.className?.toString(),
            isVisibleToUser = node.isVisibleToUser,
        )
        for (i in 0 until node.childCount) collectNodeStates(node.getChild(i), out)
    }

    private fun findNode(node: AccessibilityNodeInfo?, expected: Set<String>): AccessibilityNodeInfo? {
        if (node == null || !node.isVisibleToUser) return null
        val value = node.contentDescription?.toString() ?: node.text?.toString()
        if (node.isClickable && expected.any { value.equals(it, ignoreCase = true) }) return node
        for (i in 0 until node.childCount) findNode(node.getChild(i), expected)?.let { return it }
        return null
    }
}

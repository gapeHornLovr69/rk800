package com.rk800.core

import java.time.LocalDate
import org.junit.Assert.*
import org.junit.Test

class CorePolicyTest {
    @Test fun ageUsesBirthdayAndNeverNeedsStoredAge() {
        assertEquals(20, ageOn(LocalDate.of(2004, 5, 4), LocalDate.of(2025, 5, 3)))
        assertEquals(21, ageOn(LocalDate.of(2004, 5, 4), LocalDate.of(2025, 5, 4)))
        assertEquals(20, ageOn(LocalDate.of(2004, 2, 29), LocalDate.of(2025, 2, 28)))
        assertTrue(runCatching { ageOn(LocalDate.now().plusDays(1), LocalDate.now()) }.isFailure)
    }

    @Test fun registrationAndSelectionsAreExact() {
        assertEquals(listOf("Top", "Bottom", "Gay", "Walmart Bag", "Chipkali", "Attack Helicopter"), GENDER_OPTIONS)
        assertEquals(listOf("Cicada", "Snake", "Chipkali"), PRESET_ASSISTANT_NAMES)
        assertEquals(3, ActivationMethod.entries.size)
        val caps = DeviceCapabilities()
        assertFalse(caps.isAvailable(ActivationMethod.POWER_BUTTON))
        assertTrue(caps.isAvailable(ActivationMethod.NOTIFICATION_SHADE))
    }

    @Test fun decemberRangeIncludesFirstAndLastMillisecondOnly() {
        val range = december2023CaptureRange(java.time.ZoneOffset.UTC)
        assertTrue(range.contains(LocalDate.of(2023, 12, 1).atStartOfDay().toInstant(java.time.ZoneOffset.UTC).toEpochMilli()))
        assertTrue(range.contains(range.endExclusive - 1))
        assertFalse(range.contains(range.startInclusive - 1))
        assertFalse(range.contains(range.endExclusive))
    }

    @Test fun everyTypedActionKindIsReviewedAndDangerousActionsRequireConfirmation() {
        val examples = listOf<CommandAction>(
            CommandAction.OpenApp("com.example"), CommandAction.CallContact("1", "A"),
            CommandAction.SendMessage("1", "A", "Hello"), CommandAction.SetAlarm(8, 30),
            CommandAction.OpenGallery, CommandAction.FindPhotos(1, 2), CommandAction.OpenInstagram,
            CommandAction.NextReel, CommandAction.PreviousReel, CommandAction.ShareCurrentReel("1", "A"),
            CommandAction.NavigateBack, CommandAction.NavigateHome, CommandAction.DeleteData("selected item")
        )
        assertEquals(13, examples.size)
        examples.forEach { assertNotEquals(SafetyDecision.DENY, ActionSafetyPolicy.review(it).decision) }
        listOf(
            CommandAction.CallContact("1", "A"), CommandAction.SendMessage("1", "A", "Hello"),
            CommandAction.ShareCurrentReel("1", "A"), CommandAction.DeleteData("selected item")
        ).forEach { assertEquals(SafetyDecision.REQUIRE_CONFIRMATION, ActionSafetyPolicy.review(it).decision) }
        assertEquals(SafetyDecision.DENY, ActionSafetyPolicy.review(CommandAction.SetAlarm(25, 99)).decision)
        assertFalse(ActionSafetyPolicy.shouldAutoRetry(CommandAction.CallContact("1", "A"), outcomeUncertain = true))
        assertFalse(ActionSafetyPolicy.shouldAutoRetry(CommandAction.OpenApp("com.example"), outcomeUncertain = true))
    }

    @Test fun cancelAndWrongOperationNeverInvokeCommit() {
        val coordinator = ConfirmationCoordinator()
        val proposed = ProposedAction("op-1", CommandAction.ShareCurrentReel("contact", "Mina"))
        assertEquals(SafetyDecision.REQUIRE_CONFIRMATION, coordinator.begin(proposed).decision)
        var invocations = 0
        assertEquals(CommitResult.STALE_CONFIRMATION, coordinator.confirmAndCommit("wrong", { invocations++ }))
        assertEquals(CommitResult.CANCELLED, coordinator.cancel("op-1"))
        assertEquals(CommitResult.STALE_CONFIRMATION, coordinator.confirmAndCommit("op-1", { invocations++ }))
        assertEquals(0, invocations)
    }

    @Test fun confirmationCommitsExactlyOnce() {
        val coordinator = ConfirmationCoordinator()
        val proposed = ProposedAction("op-2", CommandAction.CallContact("contact", "Alex"))
        coordinator.begin(proposed)
        var invocations = 0
        assertEquals(CommitResult.COMMITTED, coordinator.confirmAndCommit("op-2", { invocations++ }))
        assertEquals(CommitResult.STALE_CONFIRMATION, coordinator.confirmAndCommit("op-2", { invocations++ }))
        assertEquals(1, invocations)
    }

    @Test fun safeActionCanOnlyUseTheNonConfirmationCommitPath() {
        val coordinator = ConfirmationCoordinator()
        coordinator.begin(ProposedAction("op-3", CommandAction.OpenGallery))
        var committed = 0
        assertEquals(CommitResult.NEEDS_CONFIRMATION, coordinator.confirmAndCommit("op-3") { committed++ })
        assertEquals(CommitResult.COMMITTED, coordinator.commitIfAllowed("op-3") { committed++ })
        assertEquals(1, committed)
    }

    @Test fun instagramNavigationRequiresReelContextAndDoesNotGuessControls() {
        var clicks = 0
        val next = SemanticControl("Next reel", clickable = true) { clicks++; true }
        val genericNext = SemanticControl("Next", clickable = true) { clicks++; true }
        val controller = InstagramSemanticController()
        val nonReel = InstagramScreenSnapshot("com.instagram.android", listOf(next), listOf(SemanticNodeState("Home", "android.widget.TextView")))
        assertEquals(InstagramResult.NotReelContext, controller.moveReel(nonReel, ReelDirection.NEXT))
        assertEquals(0, clicks)

        val reel = InstagramScreenSnapshot(
            "com.instagram.android", listOf(next),
            listOf(SemanticNodeState("Reel video player", "android.widget.FrameLayout"), SemanticNodeState(null, "android.widget.SeekBar")),
        )
        assertEquals(InstagramResult.Performed, controller.moveReel(reel, ReelDirection.NEXT))
        assertEquals(1, clicks)
        assertEquals(InstagramResult.ControlMissing, controller.moveReel(reel.copy(controls = listOf(genericNext)), ReelDirection.NEXT))
        assertEquals(1, clicks)
        assertEquals(InstagramResult.WrongApp, controller.moveReel(reel.copy(packageName = "com.example"), ReelDirection.NEXT))
        assertEquals(InstagramResult.ControlMissing, controller.moveReel(reel.copy(controls = emptyList()), ReelDirection.PREVIOUS))
    }

    @Test fun reelContextRequiresBothReelAndPlaybackSemantics() {
        val reelLabel = SemanticNodeState("Reels", "android.widget.TextView")
        val reelSurface = SemanticNodeState("Reel video player", "android.widget.FrameLayout")
        val seekBar = SemanticNodeState(null, "android.widget.SeekBar")
        val playButton = SemanticNodeState("Pause video", "android.widget.Button")
        assertTrue(InstagramReelContextPolicy.isReelContext("com.instagram.android", listOf(reelSurface, seekBar)))
        assertTrue(InstagramReelContextPolicy.isReelContext("com.instagram.android", listOf(reelSurface, playButton)))
        assertFalse(InstagramReelContextPolicy.isReelContext("com.instagram.android", listOf(reelLabel, seekBar, playButton)))
        assertFalse(InstagramReelContextPolicy.isReelContext("com.instagram.android", listOf(seekBar, playButton)))
        assertFalse(InstagramReelContextPolicy.isReelContext("com.instagram.android", listOf(reelSurface.copy(isVisibleToUser = false), seekBar, playButton)))
        assertFalse(InstagramReelContextPolicy.isReelContext("com.instagram.android", listOf(reelSurface, seekBar.copy(isVisibleToUser = false))))
        assertFalse(InstagramReelContextPolicy.isReelContext("com.example", listOf(reelSurface, seekBar)))
    }
}

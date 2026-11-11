package com.rk800.core

import java.util.UUID

sealed interface CommandAction {
    data class OpenApp(val packageName: String) : CommandAction
    data class CallContact(val contactId: String, val displayName: String) : CommandAction
    data class SendMessage(val contactId: String, val displayName: String, val body: String) : CommandAction
    data class SetAlarm(val hour: Int, val minute: Int) : CommandAction
    data object OpenGallery : CommandAction
    data class FindPhotos(val startInclusiveMillis: Long, val endExclusiveMillis: Long) : CommandAction
    data object OpenInstagram : CommandAction
    data object NextReel : CommandAction
    data object PreviousReel : CommandAction
    data class ShareCurrentReel(val contactId: String, val displayName: String) : CommandAction
    data object NavigateBack : CommandAction
    data object NavigateHome : CommandAction
    data class DeleteData(val description: String) : CommandAction
}

enum class ActionKind { OPEN_APP, CALL, SEND_MESSAGE, SET_ALARM, OPEN_GALLERY, FIND_PHOTOS, OPEN_INSTAGRAM, NEXT_REEL, PREVIOUS_REEL, SHARE_REEL, BACK, HOME, DELETE_DATA }

data class ProposedAction(val operationId: String = UUID.randomUUID().toString(), val action: CommandAction)

enum class SafetyDecision { ALLOW, REQUIRE_CONFIRMATION, DENY }

data class SafetyReview(val decision: SafetyDecision, val explanation: String)

/** Model-independent allowlist and safety policy. Unknown/unimplemented action types fail closed. */
object ActionSafetyPolicy {
    private val allowlistedKinds = setOf(
        ActionKind.OPEN_APP, ActionKind.CALL, ActionKind.SEND_MESSAGE, ActionKind.SET_ALARM,
        ActionKind.OPEN_GALLERY, ActionKind.FIND_PHOTOS, ActionKind.OPEN_INSTAGRAM,
        ActionKind.NEXT_REEL, ActionKind.PREVIOUS_REEL, ActionKind.SHARE_REEL,
        ActionKind.BACK, ActionKind.HOME, ActionKind.DELETE_DATA
    )

    fun kindOf(action: CommandAction): ActionKind = when (action) {
        is CommandAction.OpenApp -> ActionKind.OPEN_APP
        is CommandAction.CallContact -> ActionKind.CALL
        is CommandAction.SendMessage -> ActionKind.SEND_MESSAGE
        is CommandAction.SetAlarm -> ActionKind.SET_ALARM
        CommandAction.OpenGallery -> ActionKind.OPEN_GALLERY
        is CommandAction.FindPhotos -> ActionKind.FIND_PHOTOS
        CommandAction.OpenInstagram -> ActionKind.OPEN_INSTAGRAM
        CommandAction.NextReel -> ActionKind.NEXT_REEL
        CommandAction.PreviousReel -> ActionKind.PREVIOUS_REEL
        is CommandAction.ShareCurrentReel -> ActionKind.SHARE_REEL
        CommandAction.NavigateBack -> ActionKind.BACK
        CommandAction.NavigateHome -> ActionKind.HOME
        is CommandAction.DeleteData -> ActionKind.DELETE_DATA
    }

    fun review(action: CommandAction): SafetyReview {
        if (kindOf(action) !in allowlistedKinds) return SafetyReview(SafetyDecision.DENY, "Action is not allowlisted.")
        val invalid = when (action) {
            is CommandAction.OpenApp -> action.packageName.isBlank()
            is CommandAction.CallContact -> action.contactId.isBlank() || action.displayName.isBlank()
            is CommandAction.SendMessage -> action.contactId.isBlank() || action.displayName.isBlank() || action.body.isBlank()
            is CommandAction.SetAlarm -> action.hour !in 0..23 || action.minute !in 0..59
            is CommandAction.FindPhotos -> action.startInclusiveMillis >= action.endExclusiveMillis
            is CommandAction.ShareCurrentReel -> action.contactId.isBlank() || action.displayName.isBlank()
            is CommandAction.DeleteData -> action.description.isBlank()
            else -> false
        }
        if (invalid) return SafetyReview(SafetyDecision.DENY, "Required action details are invalid.")
        return if (action.requiresExplicitConfirmation()) {
            SafetyReview(SafetyDecision.REQUIRE_CONFIRMATION, confirmationText(action))
        } else SafetyReview(SafetyDecision.ALLOW, "Safe allowlisted action.")
    }

    fun shouldAutoRetry(action: CommandAction, outcomeUncertain: Boolean): Boolean =
        !outcomeUncertain && !action.requiresExplicitConfirmation()

    private fun confirmationText(action: CommandAction): String = when (action) {
        is CommandAction.CallContact -> "Place a call to ${action.displayName}?"
        is CommandAction.SendMessage -> "Send this message to ${action.displayName}: ${action.body}"
        is CommandAction.ShareCurrentReel -> "Share the current Reel with ${action.displayName}?"
        is CommandAction.DeleteData -> "Delete ${action.description}?"
        else -> "Confirm this action?"
    }
}

enum class CommitResult { COMMITTED, CANCELLED, NEEDS_CONFIRMATION, DENIED, STALE_CONFIRMATION }

/** A commit callback is unreachable until an exact pending operation is explicitly confirmed. */
class ConfirmationCoordinator {
    private var pending: ProposedAction? = null

    @Synchronized fun begin(proposed: ProposedAction): SafetyReview {
        pending = null
        val review = ActionSafetyPolicy.review(proposed.action)
        if (review.decision != SafetyDecision.DENY) pending = proposed
        return review
    }

    @Synchronized fun cancel(operationId: String): CommitResult {
        if (pending?.operationId != operationId) return CommitResult.STALE_CONFIRMATION
        pending = null
        return CommitResult.CANCELLED
    }

    @Synchronized fun commitIfAllowed(operationId: String, commit: (CommandAction) -> Unit): CommitResult {
        val current = pending ?: return CommitResult.STALE_CONFIRMATION
        if (current.operationId != operationId) return CommitResult.STALE_CONFIRMATION
        when (ActionSafetyPolicy.review(current.action).decision) {
            SafetyDecision.DENY -> return CommitResult.DENIED
            SafetyDecision.REQUIRE_CONFIRMATION -> return CommitResult.NEEDS_CONFIRMATION
            SafetyDecision.ALLOW -> {
                pending = null
                commit(current.action)
                return CommitResult.COMMITTED
            }
        }
    }

    @Synchronized fun confirmAndCommit(operationId: String, commit: (CommandAction) -> Unit): CommitResult {
        val current = pending ?: return CommitResult.STALE_CONFIRMATION
        if (current.operationId != operationId) return CommitResult.STALE_CONFIRMATION
        if (ActionSafetyPolicy.review(current.action).decision != SafetyDecision.REQUIRE_CONFIRMATION) return CommitResult.NEEDS_CONFIRMATION
        pending = null
        commit(current.action)
        return CommitResult.COMMITTED
    }
}

private fun CommandAction.requiresExplicitConfirmation(): Boolean = when (this) {
    is CommandAction.CallContact, is CommandAction.SendMessage, is CommandAction.ShareCurrentReel, is CommandAction.DeleteData -> true
    else -> false
}

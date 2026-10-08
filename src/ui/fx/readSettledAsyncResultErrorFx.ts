import { Cause, Effect } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";

/**
 * Projects only a settled typed failure into UI state.
 * Defects and interruption are lifecycle failures and must reach the nearest error boundary.
 * Waiting failures and composite Causes never become ordinary UI errors.
 */
export const readSettledAsyncResultErrorFx = Effect.fnUntraced(function* <Value, Error>(
	result: AsyncResult.AsyncResult<Value, Error>,
) {
	if (!AsyncResult.isFailure(result) || result.waiting) return undefined;
	if (result.cause.reasons.length !== 1) throw result.cause;
	const reason = result.cause.reasons[0];
	if (!Cause.isFailReason(reason)) throw result.cause;
	return reason.error;
});

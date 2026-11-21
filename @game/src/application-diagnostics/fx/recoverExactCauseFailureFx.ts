import { Cause, Effect, Option, Result } from "effect";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";

/**
 * Recovers only an isolated typed failure. A Cause whose typed failure has sibling reasons dies
 * whole, so no typed handler above can recover part of it; a Cause with no typed failure (defects
 * or interruption only) is re-raised unchanged, so interruption stays interruption.
 */
export const recoverExactCauseFailureFx = <Failure, Value, RecoveryFailure, Requirements>(
	cause: Cause.Cause<Failure>,
	recoverFx: (failure: Failure) => Effect.Effect<Value, RecoveryFailure, Requirements>,
) => {
	const failure = readExactCauseFailureFn(cause);
	if (Option.isSome(failure)) return recoverFx(failure.value);
	const error = Cause.findError(cause);
	return Result.isFailure(error) ? Effect.failCause(error.failure) : Effect.die(cause);
};

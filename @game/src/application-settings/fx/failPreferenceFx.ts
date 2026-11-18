import { Cause, Effect, Option, Result } from "effect";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { PreferenceError } from "~/application-settings/error/PreferenceError";

/** Only one typed rejection becomes PreferenceError; all other reasons retain their full Cause. */
export const failPreferenceFx = (operation: string, cause: Cause.Cause<unknown>) => {
	const failure = readExactCauseFailureFn(cause);
	if (Option.isSome(failure))
		return Effect.fail(
			new PreferenceError({
				operation,
				cause: failure.value,
			}),
		);
	const error = Cause.findError(cause);
	// Mixed reasons stay fatal across typed handlers; interruption alone remains interruption.
	return Result.isFailure(error) ? Effect.failCause(error.failure) : Effect.die(cause);
};

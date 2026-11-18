import { Cause, Exit, Option } from "effect";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";

/** Only an aborted route's pure interruption is expected; other Causes retain every reason. */
export const readActionRouteFailureFn = (
	completed: Exit.Exit<unknown, unknown>,
	aborted: boolean,
	abortReason: unknown,
) => {
	if (Exit.isSuccess(completed)) return null;
	const cause = completed.cause;
	if (aborted && Cause.hasInterruptsOnly(cause))
		return {
			type: "aborted" as const,
			error: abortReason,
		};
	const failure = readExactCauseFailureFn(cause);
	return {
		type: "failed" as const,
		error: Option.isSome(failure) ? failure.value : cause,
	};
};

import { Cause, Effect } from "effect";
import { recoverExactCauseFailureFx } from "~/application-diagnostics/fx/recoverExactCauseFailureFx";
import { PreferenceError } from "~/application-settings/error/PreferenceError";

/** Only one typed rejection becomes PreferenceError; all other reasons retain their full Cause. */
export const failPreferenceFx = (operation: string, cause: Cause.Cause<unknown>) => {
	return recoverExactCauseFailureFx(cause, (failure) =>
		Effect.fail(
			new PreferenceError({
				operation,
				cause: failure,
			}),
		),
	);
};

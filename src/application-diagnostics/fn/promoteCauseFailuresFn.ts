import { Cause } from "effect";

/** Promotes typed failures at a no-failure boundary without losing sibling reasons or annotations. */
export const promoteCauseFailuresFn = (cause: Cause.Cause<unknown>): Cause.Cause<never> =>
	Cause.fromReasons(
		cause.reasons.map((reason) =>
			Cause.isFailReason(reason)
				? Cause.makeDieReason(reason.error).annotate(Cause.reasonAnnotations(reason))
				: reason,
		),
	);

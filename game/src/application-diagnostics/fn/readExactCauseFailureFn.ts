import { type Cause, Option } from "effect";
import { match, P } from "ts-pattern";

/** Reads one typed failure only when the Cause has no defect, interruption, or sibling reason. */
export const readExactCauseFailureFn = <Error>(cause: Cause.Cause<Error>): Option.Option<Error> =>
	match(cause.reasons)
		.with(
			[
				P.select({
					_tag: "Fail",
				}),
			],
			(reason) => Option.some(reason.error),
		)
		.otherwise(() => Option.none<Error>());

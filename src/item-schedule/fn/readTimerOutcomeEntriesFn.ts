import type { DirectOutcomeSequenceSchema } from "~/outcome/schema/DirectOutcomeSequenceSchema";

type Action<Outcomes> =
	| {
			readonly type?: never;
	  }
	| (Omit<DirectOutcomeSequenceSchema.Type, "outcome"> & {
			readonly outcome: Outcomes;
	  });

/** Direct sequences belong to the timer itself. Their paths never traverse a Line. */
export const readTimerOutcomeEntriesFn = <Outcomes>(owner: {
	readonly interval?: Action<Outcomes>;
	readonly lifetime?: Action<Outcomes>;
}) =>
	(
		[
			"interval",
			"lifetime",
		] as const
	).flatMap((kind) => {
		const outcome = owner[kind];
		return outcome?.type === "sequence"
			? [
					{
						kind,
						outcome,
					},
				]
			: [];
	});

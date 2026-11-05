import { match } from "ts-pattern";
import type { RollSetSchema } from "~/outcome/schema/RollSetSchema";

type Set<Rolls> = Omit<RollSetSchema.Type, "roll"> & {
	roll: Rolls;
};

/** Both authored roots use the same gated weighted-selection pipeline; drafts retain their array guarantees. */
export const readOutcomeSetsFn = <Rolls extends readonly unknown[]>(
	outcome:
		| (Omit<Set<Rolls>, "weight"> & {
				readonly type: "roll";
		  })
		| {
				readonly type: "roll-set";
				readonly sets: readonly Set<Rolls>[];
		  }
		| undefined,
): readonly Set<Rolls>[] =>
	match(outcome)
		.returnType<readonly Set<Rolls>[]>()
		.with(undefined, () => [])
		.with(
			{
				type: "roll-set",
			},
			({ sets }) => sets,
		)
		.with(
			{
				type: "roll",
			},
			({ enable, disable, roll }) => [
				{
					weight: 1,
					enable,
					disable,
					roll,
				},
			],
		)
		.exhaustive();

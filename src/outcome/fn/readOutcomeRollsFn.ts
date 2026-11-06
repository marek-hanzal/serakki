import { match } from "ts-pattern";

/** A direct sequence is one certain resolution group, never an authored Roll. */
export const readOutcomeRollsFn = <Outcomes extends readonly unknown[]>(
	group:
		| {
				readonly type: "sequence";
				readonly outcome: Outcomes;
		  }
		| {
				readonly type: "roll";
				readonly roll: readonly {
					readonly chance: number;
					readonly outcome: Outcomes;
				}[];
		  },
): readonly {
	readonly chance: number;
	readonly outcome: Outcomes;
}[] =>
	match(group)
		.with(
			{
				type: "sequence",
			},
			({ outcome }) => [
				{
					chance: 1,
					outcome,
				},
			],
		)
		.with(
			{
				type: "roll",
			},
			({ roll }) => roll,
		)
		.exhaustive();

import { match } from "ts-pattern";

interface Roll<Outcomes extends readonly unknown[]> {
	readonly chance: number;
	readonly outcome: Outcomes;
}

/** A direct sequence is one certain resolution group, never an authored Roll. */
export const readOutcomeRollsFn = <Outcomes extends readonly unknown[]>(
	group:
		| {
				readonly type: "sequence";
				readonly outcome: Outcomes;
		  }
		| {
				readonly type: "roll";
				readonly roll: readonly Roll<Outcomes>[];
		  },
): readonly Roll<Outcomes>[] =>
	match(group)
		.with(
			{
				type: "sequence",
			},
			({ outcome }) => [
				{
					chance: 100,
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

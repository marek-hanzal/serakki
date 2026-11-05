import { match } from "ts-pattern";
import type { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import type { OutcomeSetSchema } from "~/outcome/schema/OutcomeSetSchema";
import type { OutcomeSequenceSchema } from "~/outcome/schema/OutcomeSequenceSchema";
import type { OutcomeRollSchema } from "~/outcome/schema/OutcomeRollSchema";

/** Certainty can remove rolls; chance zero retains its seeded draw. */
export const optimizeOutcomeTableFn = (
	outcome: OutcomeTableSchema.Type,
): OutcomeTableSchema.Type => {
	const flattenCertainFn = (
		rolls: OutcomeRollSchema.Type["roll"],
	): OutcomeSequenceSchema.Type["outcome"] => [
		...rolls[0].outcome,
		...rolls.slice(1).flatMap(({ outcome }) => outcome),
	];
	const optimizeSetFn = (set: OutcomeSetSchema.Type): OutcomeSetSchema.Type =>
		match(set)
			.returnType<OutcomeSetSchema.Type>()
			.with(
				{
					type: "sequence",
				},
				(sequence) => sequence,
			)
			.with(
				{
					type: "roll",
				},
				(entry) => {
					const roll = entry.roll;
					if (roll.every(({ chance }) => chance === 1))
						return {
							type: "sequence",
							weight: entry.weight,
							...(entry.available === undefined
								? {}
								: {
										available: entry.available,
									}),
							outcome: flattenCertainFn(roll),
						};
					return entry;
				},
			)
			.exhaustive();
	return match(outcome)
		.returnType<OutcomeTableSchema.Type>()
		.with(
			{
				type: "sequence",
			},
			(sequence) => sequence,
		)
		.with(
			{
				type: "roll",
			},
			(entry) => {
				const roll = entry.roll;
				if (entry.available === undefined && roll.every(({ chance }) => chance === 1))
					return {
						type: "sequence",
						outcome: flattenCertainFn(roll),
					};
				return entry;
			},
		)
		.with(
			{
				type: "roll-set",
			},
			(table) => {
				const sets = [
					optimizeSetFn(table.sets[0]),
					...table.sets.slice(1).map(optimizeSetFn),
				] satisfies OutcomeSetSchema.Type[];
				const first = sets[0];
				if (sets.length === 1) {
					if (first.type === "sequence" && first.available === undefined)
						return {
							type: "sequence",
							outcome: first.outcome,
						};
					if (first.type === "roll") {
						const { weight: _weight, ...roll } = first;
						return roll;
					}
				}
				return sets.every((set, index) => set === table.sets[index])
					? table
					: {
							...table,
							sets: [
								first,
								...sets.slice(1),
							],
						};
			},
		)
		.exhaustive();
};

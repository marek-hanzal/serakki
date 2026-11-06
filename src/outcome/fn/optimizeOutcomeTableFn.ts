import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import type { OutcomeSequenceSchema } from "~/outcome/schema/OutcomeSequenceSchema";
import type { OutcomeRollsSchema } from "~/outcome/schema/OutcomeRollsSchema";
import type { WeightedOutcomeSchema } from "~/outcome/schema/WeightedOutcomeSchema";

type Block = OutcomeSequenceSchema.Type | OutcomeRollsSchema.Type;

const optimizeBlockFn = (block: Block): Block => {
	if (block.type === "sequence" || block.roll.some(({ chance }) => chance !== 1)) return block;
	const [first, ...rest] = block.roll;
	return {
		type: "sequence",
		...(block.available === undefined
			? {}
			: {
					available: block.available,
				}),
		outcome: [
			...first.outcome,
			...rest.flatMap(({ outcome }) => outcome),
		],
	};
};

/** Certainty can remove rolls; chance zero retains its seeded draw. */
export const optimizeOutcomeTableFn = (outcome: OutcomePlanSchema.Type): OutcomePlanSchema.Type => {
	if (outcome.type !== "roll-set") return optimizeBlockFn(outcome);

	const [first, ...rest] = outcome.sets;
	if (rest.length === 0) {
		// A singleton weighted choice checks availability and never draws.
		const { weight: _weight, ...block } = first;
		return optimizeBlockFn(block);
	}

	const optimizeWeightedFn = (entry: WeightedOutcomeSchema.Type): WeightedOutcomeSchema.Type => {
		const block = optimizeBlockFn(entry);
		return block === entry
			? entry
			: {
					...block,
					weight: entry.weight,
				};
	};
	const sets = [
		optimizeWeightedFn(first),
		...rest.map(optimizeWeightedFn),
	] satisfies [
		WeightedOutcomeSchema.Type,
		...WeightedOutcomeSchema.Type[],
	];
	return sets.every((entry, index) => entry === outcome.sets[index])
		? outcome
		: {
				...outcome,
				sets,
			};
};

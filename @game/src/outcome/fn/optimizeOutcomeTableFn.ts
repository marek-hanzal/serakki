import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import type { OutcomeSequenceSchema } from "~/outcome/schema/OutcomeSequenceSchema";
import type { OutcomeRollsSchema } from "~/outcome/schema/OutcomeRollsSchema";
import type { WeightedOutcomeSchema } from "~/outcome/schema/WeightedOutcomeSchema";
import type { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";

type Block = OutcomeSequenceSchema.Type | OutcomeRollsSchema.Type;

const optimizeBlockFn = (block: Block): Block => {
	if (block.type === "sequence" || block.roll.some(({ chance }) => chance !== 1)) return block;
	const [first, ...rest] = block.roll;
	return {
		type: "sequence",
		outcome: [
			...first.outcome,
			...rest.flatMap(({ outcome }) => outcome),
		],
	};
};

/** Certainty can remove rolls; chance zero retains its seeded draw.
 * Only existing leaves are rearranged, preserving the participant's admitted operation subset. */
export function optimizeOutcomeTableFn(
	outcome: InteractionBranchSchema.Type,
): InteractionBranchSchema.Type;
export function optimizeOutcomeTableFn(outcome: OutcomePlanSchema.Type): OutcomePlanSchema.Type;
export function optimizeOutcomeTableFn(outcome: OutcomePlanSchema.Type): OutcomePlanSchema.Type {
	if (outcome.type !== "roll-set") return optimizeBlockFn(outcome);

	const [first, ...rest] = outcome.sets;
	if (rest.length === 0 && first.available === undefined) {
		// A gated singleton still owns selection even when no draw is needed.
		const { weight: _weight, available: _available, ...block } = first;
		return optimizeBlockFn(block);
	}

	const optimizeWeightedFn = (entry: WeightedOutcomeSchema.Type): WeightedOutcomeSchema.Type => {
		const block = optimizeBlockFn(entry);
		return block === entry
			? entry
			: {
					...block,
					...(entry.available === undefined
						? {}
						: {
								available: entry.available,
							}),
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
}

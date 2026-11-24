import type { z } from "zod";
import type { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";
import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import type { OutcomeRollsSchema } from "~/outcome/schema/OutcomeRollsSchema";
import type { OutcomeSequenceSchema } from "~/outcome/schema/OutcomeSequenceSchema";
import type { WeightedOutcomeSchema } from "~/outcome/schema/WeightedOutcomeSchema";

type Block = z.infer<typeof OutcomeSequenceSchema> | z.infer<typeof OutcomeRollsSchema>;

const optimizeBlockFn = (block: Block): Block => {
	if (block.type === "sequence" || block.roll.some(({ chance }) => chance !== 100)) return block;
	const [first, ...rest] = block.roll;
	return {
		type: "sequence",
		outcome: [
			...first.outcome,
			...rest.flatMap(({ outcome }) => outcome),
		],
	};
};

/** Guaranteed rolls can become a sequence because they spend no draw.
 * Only existing leaves are rearranged, preserving the participant's admitted operation subset. */
export function optimizeOutcomeTableFn(
	outcome: z.infer<typeof InteractionBranchSchema>,
): z.infer<typeof InteractionBranchSchema>;
export function optimizeOutcomeTableFn(
	outcome: z.infer<typeof OutcomePlanSchema>,
): z.infer<typeof OutcomePlanSchema>;
export function optimizeOutcomeTableFn(
	outcome: z.infer<typeof OutcomePlanSchema>,
): z.infer<typeof OutcomePlanSchema> {
	if (outcome.type !== "roll-set") return optimizeBlockFn(outcome);

	const [first, ...rest] = outcome.sets;
	if (rest.length === 0 && first.available === undefined) {
		// A gated singleton still owns selection even when no draw is needed.
		const { weight: _weight, available: _available, ...block } = first;
		return optimizeBlockFn(block);
	}

	const optimizeWeightedFn = (
		entry: z.infer<typeof WeightedOutcomeSchema>,
	): z.infer<typeof WeightedOutcomeSchema> => {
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
		z.infer<typeof WeightedOutcomeSchema>,
		...z.infer<typeof WeightedOutcomeSchema>[],
	];
	return sets.every((entry, index) => entry === outcome.sets[index])
		? outcome
		: {
				...outcome,
				sets,
			};
}

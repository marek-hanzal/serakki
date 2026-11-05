import { match, P } from "ts-pattern";
import { readStaticConditionResultFn } from "~/condition/fn/readStaticConditionResultFn";
import type { ConditionDefinitions } from "~/condition/type/ConditionDefinitions";
import type { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { OutcomeConditionsSchema } from "~/outcome/schema/OutcomeConditionsSchema";
import type { OutcomeSetSchema } from "~/outcome/schema/OutcomeSetSchema";
import type { OutcomeSequenceSchema } from "~/outcome/schema/OutcomeSequenceSchema";
import type { OutcomeRollSchema } from "~/outcome/schema/OutcomeRollSchema";

/** Only wholly static neutral gates and certainty disappear; chance zero retains its draw. */
export const optimizeOutcomeTableFn = (
	outcome: OutcomeTableSchema.Type,
	definitions: ConditionDefinitions,
): OutcomeTableSchema.Type => {
	const neutralFn = ({ enable, disable }: OutcomeConditionsSchema.Type) =>
		readStaticConditionResultFn({
			definitions,
			conditionUid: enable,
		})?.active === true &&
		readStaticConditionResultFn({
			definitions,
			conditionUid: disable,
		})?.active === false;
	const optimizeLeafFn = (leaf: OutcomeSchema.Type): OutcomeSchema.Type =>
		match(leaf)
			.returnType<OutcomeSchema.Type>()
			.with(
				{
					enable: P.string,
					disable: P.string,
				},
				({ enable, disable, ...operation }) =>
					neutralFn({
						enable,
						disable,
					})
						? operation
						: leaf,
			)
			.otherwise(() => leaf);
	const optimizeLeavesFn = (
		leaves: OutcomeSequenceSchema.Type["outcome"],
	): OutcomeSequenceSchema.Type["outcome"] => {
		const next = [
			optimizeLeafFn(leaves[0]),
			...leaves.slice(1).map(optimizeLeafFn),
		] satisfies OutcomeSequenceSchema.Type["outcome"];
		return next.every((leaf, index) => leaf === leaves[index]) ? leaves : next;
	};
	const optimizeRollsFn = (
		rolls: OutcomeRollSchema.Type["roll"],
	): OutcomeRollSchema.Type["roll"] => {
		const optimizeRollFn = (roll: OutcomeRollSchema.Type["roll"][number]) => {
			const outcome = optimizeLeavesFn(roll.outcome);
			return outcome === roll.outcome
				? roll
				: {
						...roll,
						outcome,
					};
		};
		const next = [
			optimizeRollFn(rolls[0]),
			...rolls.slice(1).map(optimizeRollFn),
		] satisfies OutcomeRollSchema.Type["roll"];
		return next.every((roll, index) => roll === rolls[index]) ? rolls : next;
	};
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
				(sequence) => {
					const outcome = optimizeLeavesFn(sequence.outcome);
					return outcome === sequence.outcome
						? sequence
						: {
								...sequence,
								outcome,
							};
				},
			)
			.with(
				{
					type: "roll",
				},
				(entry) => {
					const roll = optimizeRollsFn(entry.roll);
					if (roll.every(({ chance }) => chance === 1))
						return {
							type: "sequence",
							weight: entry.weight,
							enable: entry.enable,
							disable: entry.disable,
							outcome: flattenCertainFn(roll),
						};
					return roll === entry.roll
						? entry
						: {
								...entry,
								roll,
							};
				},
			)
			.exhaustive();
	return match(outcome)
		.returnType<OutcomeTableSchema.Type>()
		.with(
			{
				type: "sequence",
			},
			(sequence) => {
				const outcome = optimizeLeavesFn(sequence.outcome);
				return outcome === sequence.outcome
					? sequence
					: {
							...sequence,
							outcome,
						};
			},
		)
		.with(
			{
				type: "roll",
			},
			(entry) => {
				const roll = optimizeRollsFn(entry.roll);
				if (neutralFn(entry) && roll.every(({ chance }) => chance === 1))
					return {
						type: "sequence",
						outcome: flattenCertainFn(roll),
					};
				return roll === entry.roll
					? entry
					: {
							...entry,
							roll,
						};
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
					if (first.type === "sequence" && neutralFn(first))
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

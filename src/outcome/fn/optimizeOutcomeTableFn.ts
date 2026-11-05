import { match } from "ts-pattern";
import { readStaticConditionResultFn } from "~/condition/fn/readStaticConditionResultFn";
import type { ConditionDefinitions } from "~/condition/type/ConditionDefinitions";
import type { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import type { OutcomeSetSchema } from "~/outcome/schema/OutcomeSetSchema";
import type { OutcomeSequenceSchema } from "~/outcome/schema/OutcomeSequenceSchema";

const optimizeSetFn = (set: OutcomeSetSchema.Type): OutcomeSetSchema.Type =>
	match(set)
		.returnType<OutcomeSetSchema.Type>()
		.with(
			{
				type: "roll",
			},
			(roll) =>
				roll.roll.every(({ chance }) => chance === 1)
					? {
							type: "sequence",
							weight: roll.weight,
							enable: roll.enable,
							disable: roll.disable,
							outcome: [
								...roll.roll[0].outcome,
								...roll.roll.slice(1).flatMap(({ outcome }) => outcome),
							],
						}
					: roll,
		)
		.with(
			{
				type: "sequence",
			},
			(sequence) => sequence,
		)
		.exhaustive();

/** Only certainty and statically neutral gates disappear; chance zero still owns a random draw. */
export const optimizeOutcomeTableFn = (
	outcome: OutcomeTableSchema.Type,
	definitions: ConditionDefinitions,
): OutcomeTableSchema.Type => {
	const neutralFn = ({
		enable,
		disable,
	}: {
		readonly enable: string;
		readonly disable: string;
	}) =>
		readStaticConditionResultFn({
			definitions,
			conditionUid: enable,
		})?.active === true &&
		readStaticConditionResultFn({
			definitions,
			conditionUid: disable,
		})?.active === false;
	const sequenceFn = (
		set: Extract<
			OutcomeSetSchema.Type,
			{
				type: "sequence";
			}
		>,
	): OutcomeSequenceSchema.Type => ({
		type: "sequence",
		outcome: set.outcome,
	});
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
			(roll) => {
				if (!neutralFn(roll) || !roll.roll.every(({ chance }) => chance === 1)) return roll;
				return {
					type: "sequence",
					outcome: [
						...roll.roll[0].outcome,
						...roll.roll.slice(1).flatMap(({ outcome }) => outcome),
					],
				};
			},
		)
		.with(
			{
				type: "roll-set",
			},
			(table) => {
				const first = optimizeSetFn(table.sets[0]);
				if (table.sets.length === 1) {
					if (first.type === "sequence" && neutralFn(first)) return sequenceFn(first);
					if (first.type === "roll") {
						const { weight: _weight, ...roll } = first;
						return roll;
					}
				}
				const sets = [
					first,
					...table.sets.slice(1).map(optimizeSetFn),
				] satisfies OutcomeSetSchema.Type[];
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

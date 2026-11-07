import { DirectOutcomePlanSchema } from "~/outcome/schema/DirectOutcomePlanSchema";
import { DirectOutcomeSequenceSchema } from "~/outcome/schema/DirectOutcomeSequenceSchema";
import type { WeightedLinesSchema } from "~/production-line/schema/WeightedLinesSchema";
import { optimizeWeightedLinesFn } from "./optimizeWeightedLinesFn";

/** Flatten a singleton only when the direct consumer can preserve its requirements. */
export function optimizeLinePoolFn(
	pool: WeightedLinesSchema.Type,
	translatedLineUids?: ReadonlySet<string>,
): WeightedLinesSchema.Type | DirectOutcomeSequenceSchema.Type;
export function optimizeLinePoolFn(
	pool: WeightedLinesSchema.Type,
	translatedLineUids: ReadonlySet<string> | undefined,
	options: {
		readonly allowRolls: true;
	},
): WeightedLinesSchema.Type | DirectOutcomePlanSchema.Type;
export function optimizeLinePoolFn(
	pool: WeightedLinesSchema.Type,
	translatedLineUids?: ReadonlySet<string>,
	options?: {
		readonly allowRolls: true;
	},
): WeightedLinesSchema.Type | DirectOutcomePlanSchema.Type {
	const lines = optimizeWeightedLinesFn(pool);
	if (lines.length !== 1) return lines;
	const [line] = lines;
	if (
		line.input.length > 0 ||
		(line.available !== undefined && options === undefined) ||
		line.description !== undefined ||
		translatedLineUids?.has(line.uid)
	)
		return lines;
	const schema = options === undefined ? DirectOutcomeSequenceSchema : DirectOutcomePlanSchema;
	const plan = schema.safeParse(
		line.available === undefined
			? line.outcome
			: {
					...line.outcome,
					available: line.available,
				},
	);
	return plan.success ? plan.data : lines;
}

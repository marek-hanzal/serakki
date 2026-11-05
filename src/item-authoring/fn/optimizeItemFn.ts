import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { optimizeOutcomeTableFn } from "~/outcome/fn/optimizeOutcomeTableFn";

/** Simplifies authored results while preserving every Item/Line identity and unrelated capability. */
export const optimizeItemFn = (item: ItemSchema.Type): ItemSchema.Type => {
	const lines = item.lines.map((line) => {
		if (line.outcome === undefined) return line;
		const outcome = optimizeOutcomeTableFn(line.outcome, item);
		return outcome === line.outcome
			? line
			: {
					...line,
					outcome,
				};
	});
	return lines.every((line, index) => line === item.lines[index])
		? item
		: {
				...item,
				lines,
			};
};

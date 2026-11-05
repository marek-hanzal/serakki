import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { optimizeOutcomeTableFn } from "~/outcome/fn/optimizeOutcomeTableFn";
import type { LineSchema } from "~/production-line/schema/LineSchema";

const optimizeLineFn = (line: LineSchema.Type): LineSchema.Type => {
	if (line.outcome === undefined) return line;
	const outcome = optimizeOutcomeTableFn(line.outcome);
	return outcome === line.outcome
		? line
		: {
				...line,
				outcome,
			};
};

/** Simplifies authored results while preserving every Item/Line identity and unrelated capability. */
export const optimizeItemFn = (item: ItemSchema.Type): ItemSchema.Type => {
	const lines = item.lines.map(optimizeLineFn);
	const productions = item.production?.lines.map((production) => {
		const line = optimizeLineFn(production.line);
		return line === production.line
			? production
			: {
					...production,
					line,
				};
	});
	const production =
		item.production === undefined ||
		productions === undefined ||
		productions.every((value, index) => value === item.production?.lines[index])
			? item.production
			: {
					...item.production,
					lines: productions,
				};
	return lines.every((line, index) => line === item.lines[index]) &&
		production === item.production
		? item
		: {
				...item,
				lines,
				production,
			};
};

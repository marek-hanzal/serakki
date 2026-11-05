import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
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

const optimizeBranchFn = (branch: InteractionSchema.Candidate[] | undefined) => {
	const optimized = branch?.map((candidate) => {
		const line = optimizeLineFn(candidate.line);
		return line === candidate.line
			? candidate
			: {
					...candidate,
					line,
				};
	});
	return optimized?.every((candidate, index) => candidate === branch?.[index])
		? branch
		: optimized;
};

const optimizeInteractionsFn = (
	interactions: ItemSchema.Type["interactions"],
): ItemSchema.Type["interactions"] => {
	if (interactions === undefined) return undefined;
	const optimizeFn = (interaction: InteractionSchema.Type): InteractionSchema.Type => {
		const dragged = optimizeBranchFn(interaction.dragged);
		const receiver = optimizeBranchFn(interaction.receiver);
		return dragged === interaction.dragged && receiver === interaction.receiver
			? interaction
			: {
					...interaction,
					dragged,
					receiver,
				};
	};
	const [first, ...rest] = interactions;
	const head = optimizeFn(first);
	const tail = rest.map(optimizeFn);
	return head === first && tail.every((value, index) => value === rest[index])
		? interactions
		: [
				head,
				...tail,
			];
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
	const interactions = optimizeInteractionsFn(item.interactions);
	return lines.every((line, index) => line === item.lines[index]) &&
		production === item.production &&
		interactions === item.interactions
		? item
		: {
				...item,
				lines,
				production,
				interactions,
			};
};

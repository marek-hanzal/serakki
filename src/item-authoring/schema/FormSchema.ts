import { normalizeLineDraftFn } from "~/production-authoring/fn/normalizeLineDraftFn";
import { normalizeReactionDraftFn } from "~/production-authoring/fn/normalizeReactionDraftFn";
import { z } from "zod";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readItemSchemaIssuesFn } from "~/item-authoring/fn/readItemSchemaIssuesFn";

import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import type { FormValues } from "~/item-authoring/type/FormValues";

const normalizeWeightedLinesFn = (branch: ProductionDraft.WeightedLine[] | undefined) =>
	branch?.map(normalizeLineDraftFn);

/**
 * Validates the local item-form representation and emits one canonical item.
 *
 * Blank required numbers remain `NaN`, so the canonical ItemSchema reports them
 * at their exact field path instead of silently coercing them to zero.
 */
export const FormSchema = z.custom<FormValues>().transform((candidate, context) => {
	const {
		description,
		keywords,
		groupMembershipChanges: _groupMembershipChanges,
		...item
	} = candidate;
	const canonical = {
		...item,
		reactions: item.reactions.map(normalizeReactionDraftFn),
		...(item.production === undefined
			? {}
			: {
					production: {
						...item.production,
						lines: item.production.lines.map(normalizeLineDraftFn),
					},
				}),
		...(item.interval === undefined || item.interval.type === "sequence"
			? {}
			: {
					interval: {
						...item.interval,
						lines: normalizeWeightedLinesFn(item.interval.lines),
					},
				}),
		...(item.lifetime === undefined || item.lifetime.type === "sequence"
			? {}
			: {
					lifetime: {
						...item.lifetime,
						lines: normalizeWeightedLinesFn(item.lifetime.lines),
					},
				}),
		...(item.interactions === undefined
			? {}
			: {
					interactions: item.interactions.map((interaction) => ({
						...interaction,
						...(!Array.isArray(interaction.dragged)
							? {}
							: {
									dragged: normalizeWeightedLinesFn(interaction.dragged),
								}),
						...(!Array.isArray(interaction.receiver)
							? {}
							: {
									receiver: normalizeWeightedLinesFn(interaction.receiver),
								}),
					})),
				}),
		...((keywords?.trim() ?? "") === ""
			? {}
			: {
					keywords,
				}),
		...(description.trim() === ""
			? {}
			: {
					description,
				}),
	};
	const result = ItemSchema.safeParse(canonical);
	if (result.success) return result.data;
	for (const issue of readItemSchemaIssuesFn(canonical, result.error)) {
		context.addIssue({
			...issue,
			path: [
				...issue.path,
			],
		});
	}
	return z.NEVER;
});

export type FormSchema = typeof FormSchema;

export namespace FormSchema {
	export type Type = z.infer<FormSchema>;
}

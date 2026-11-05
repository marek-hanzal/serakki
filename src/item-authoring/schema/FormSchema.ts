import { z } from "zod";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readItemSchemaIssuesFn } from "~/item-authoring/fn/readItemSchemaIssuesFn";

import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import type { FormValues } from "~/item-authoring/type/FormValues";

const normalizeLineFn = (line: ProductionDraft.Line): ProductionDraft.Line => ({
	...line,
	description: line.description?.trim() ? line.description : undefined,
});

const normalizeBranchFn = (branch: ProductionDraft.InteractionCandidate[] | undefined) =>
	branch?.map((candidate) => ({
		...candidate,
		line: normalizeLineFn(candidate.line),
	}));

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
		...(item.lines === undefined
			? {}
			: {
					lines: item.lines.map(normalizeLineFn),
				}),
		...(item.production === undefined
			? {}
			: {
					production: {
						...item.production,
						lines: item.production.lines.map((production) => ({
							...production,
							line: normalizeLineFn(production.line),
						})),
					},
				}),
		...(item.interactions === undefined
			? {}
			: {
					interactions: item.interactions.map((interaction) => ({
						...interaction,
						...(interaction.dragged === undefined
							? {}
							: {
									dragged: normalizeBranchFn(interaction.dragged),
								}),
						...(interaction.receiver === undefined
							? {}
							: {
									receiver: normalizeBranchFn(interaction.receiver),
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

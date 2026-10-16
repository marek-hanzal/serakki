import { z } from "zod";

import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { bindSelfPaidUnitsInputsToOwnerFn } from "~/item-authoring/fn/bindSelfPaidUnitsInputsToOwnerFn";
import { readItemSchemaIssuesFn } from "~/item-authoring/fn/readItemSchemaIssuesFn";

/** Local presentation values owned only by one mounted item form. */
export type FormValues = Omit<
	ItemSchema.Type,
	"artwork" | "description" | "keywords" | "merge" | "lines" | "maxQueueSize" | "lifetime"
> & {
	readonly artwork: {
		readonly scale: number;
		readonly effect?: ItemSchema.Type["artwork"]["effect"];
		readonly default: [
			string,
			string,
		];
	};
	readonly description: string;
	readonly keywords: string;
	readonly lines?: ProductionDraft.Line[];
	readonly maxQueueSize?: number;
	readonly merge?: ProductionDraft.Merge[];
	readonly lifetime?: Omit<NonNullable<ItemSchema.Type["lifetime"]>, "rules"> & {
		readonly rules: ProductionDraft.Rule<"enable" | "disable">[];
	};
};

/** Removes empty optional artwork slots from the local form representation. */
export const readCanonicalItemArtworkFn = (
	artwork: FormValues["artwork"],
): ItemSchema.Type["artwork"] => {
	const overlay = artwork.default[1];
	return {
		scale: artwork.scale,
		...(artwork.effect === undefined
			? {}
			: {
					effect: artwork.effect,
				}),
		default:
			overlay === ""
				? [
						artwork.default[0],
					]
				: [
						artwork.default[0],
						overlay,
					],
	};
};

/**
 * Validates the local item-form representation and emits one canonical item.
 *
 * Blank required numbers remain `NaN`, so the canonical ItemSchema reports them
 * at their exact field path instead of silently coercing them to zero.
 */
export const FormSchema = z.custom<FormValues>().transform((candidate, context) => {
	const normalized = {
		...candidate,
		...(candidate.lines === undefined
			? {}
			: {
					lines: bindSelfPaidUnitsInputsToOwnerFn(candidate.lines, candidate.uid),
				}),
	};
	const { description, keywords, ...item } = normalized;
	const canonical = {
		...item,
		...(item.lines === undefined
			? {}
			: {
					lines: item.lines.map((line) => ({
						...line,
						...(line.description?.trim()
							? {
									description: line.description,
								}
							: {
									description: undefined,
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
		artwork: readCanonicalItemArtworkFn(normalized.artwork),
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

import { match, P } from "ts-pattern";
import { z } from "zod";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { createItemAuthoringValidatorFn } from "~studio/item-authoring/fn/createItemAuthoringValidatorFn";
import { prepareItemForSaveFn } from "~studio/item-authoring/fn/prepareItemForSaveFn";
import type { FormValues } from "~studio/item-authoring/type/FormValues";

/** The canonical Item candidate of one local draft: blank text is absent, never authored empty. */
const readCandidateFn = ({ description, keywords, ...item }: FormValues) => ({
	...item,
	...(item.production === undefined
		? {}
		: {
				production: {
					...item.production,
					lines: item.production.lines.map(({ description, ...line }) =>
						description?.trim()
							? {
									...line,
									description,
								}
							: line,
					),
				},
			}),
	interval: item.interval?.length ? item.interval : undefined,
	...(keywords.trim() === ""
		? {}
		: {
				keywords,
			}),
	...(description.trim() === ""
		? {}
		: {
				description,
			}),
});

/** Item pickers phrase their empty selections; other schema issues keep their Zod details. */
const readSchemaIssueFn = (issue: z.core.$ZodIssue): z.core.$ZodIssue =>
	match(issue)
		.with(
			{
				code: "too_small",
				path: [
					...P.array(),
					"cells",
				],
			},
			({ path }) => ({
				code: "custom" as const,
				message: "Set at least one neighbor.",
				path,
				input: undefined,
			}),
		)
		.with(
			{
				code: "too_small",
				path: [
					...P.array(),
					"itemUid",
				],
			},
			({ path }) => ({
				code: "custom" as const,
				message: "Select an item.",
				path,
				input: undefined,
			}),
		)
		.otherwise((issue) => issue);

/**
 * Parses one local Item draft through the single Item save decision, so field feedback and the
 * write share it. Blank required numbers stay `NaN` and fail at their exact field path. Live
 * feedback parses on every edit, so the config-wide validator is prepared once, on first parse.
 */
export const createFormSchema = (config: GameConfig) => {
	let validateFn: createItemAuthoringValidatorFn.Validate | undefined;
	return z.custom<FormValues>().transform((value, context) => {
		validateFn ??= createItemAuthoringValidatorFn(config);
		const result = prepareItemForSaveFn({
			candidate: readCandidateFn(value),
			config,
			validateFn,
		});
		if (result.success) return result.item;
		for (const issue of match(result)
			.with(
				{
					kind: "schema",
				},
				({ issues }) => issues.map(readSchemaIssueFn),
			)
			.with(
				{
					kind: "authoring",
				},
				({ issues }) =>
					issues.map(({ path, message }) => ({
						code: "custom" as const,
						message,
						path: [
							...path,
						],
						input: undefined,
					})),
			)
			.exhaustive())
			context.addIssue({
				...issue,
				path: [
					...issue.path,
				],
			});
		return z.NEVER;
	});
};

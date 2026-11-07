import { isMatching, match, P } from "ts-pattern";
import type { z } from "zod";
import { LifetimeSchema } from "~/item-schedule/schema/LifetimeSchema";
import { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import { ReactionSchema } from "~/reaction/schema/ReactionSchema";
import { readStudioFormValueAtPathFn } from "~/studio-control/fn/readStudioFormValueAtPathFn";

/** Reports exact fields from the selected action when the complete draft is invalid. */
export const readImmediateActionSchemaIssuesFn = (
	issues: readonly z.core.$ZodIssue[],
	owner: unknown,
) =>
	issues.flatMap((issue) => {
		if (issue.code !== "invalid_union")
			return [
				issue,
			];
		const options = match(issue.path)
			.with(
				[
					"interval",
				],
				() => IntervalSchema.options,
			)
			.with(
				[
					"lifetime",
				],
				() => LifetimeSchema.options,
			)
			.with(
				[
					"reactions",
					P.number,
				],
				() => ReactionSchema.options,
			)
			.otherwise(() => undefined);
		if (options === undefined)
			return [
				issue,
			];
		const action = readStudioFormValueAtPathFn(owner, issue.path);
		const type = isMatching(
			{
				type: P.string,
			},
			action,
		)
			? action.type
			: undefined;
		const schema = options.find((option) => option.shape.type.safeParse(type).success);
		if (schema === undefined)
			return [
				issue,
			];
		const parsed = schema.safeParse(action);
		return parsed.success
			? [
					issue,
				]
			: parsed.error.issues.map((detail) => ({
					...detail,
					path: [
						...issue.path,
						...detail.path,
					],
				}));
	});

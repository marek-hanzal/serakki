import { isMatching, match, P } from "ts-pattern";
import type { z } from "zod";
import { LifetimeSchema } from "~/item-schedule/schema/LifetimeSchema";
import { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";

/** Reports fields from the selected timer action when the complete draft is invalid. */
export const readTimerSchemaIssuesFn = (issues: readonly z.core.$ZodIssue[], owner: unknown) =>
	issues.flatMap((issue) => {
		const kind = match(issue)
			.with(
				{
					code: "invalid_union",
					path: [
						P.select(P.union("interval", "lifetime")),
					],
				},
				(kind) => kind,
			)
			.otherwise(() => undefined);
		if (kind === undefined)
			return [
				issue,
			];
		const timer: unknown =
			typeof owner === "object" && owner !== null ? Reflect.get(owner, kind) : undefined;
		const [sequence, lines] = (kind === "interval" ? IntervalSchema : LifetimeSchema).options;
		const schema = isMatching(
			{
				type: "sequence",
			},
			timer,
		)
			? sequence
			: lines;
		const parsed = schema.safeParse(timer);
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

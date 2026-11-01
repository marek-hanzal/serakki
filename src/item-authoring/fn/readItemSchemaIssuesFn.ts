import { match } from "ts-pattern";
import type { z } from "zod";

import { ItemOutcomeSchema } from "~/outcome/schema/ItemOutcomeSchema";
import { ReplaceOutcomeSchema } from "~/outcome/schema/ReplaceOutcomeSchema";
import { StackOutcomeSchema } from "~/outcome/schema/StackOutcomeSchema";
import { RestoreOutcomeSchema } from "~/outcome/schema/RestoreOutcomeSchema";
import { RemoveOutcomeSchema } from "~/outcome/schema/RemoveOutcomeSchema";
import { CounterOutcomeSchema } from "~/outcome/schema/CounterOutcomeSchema";
import { MoveOutcomeSchema } from "~/outcome/schema/MoveOutcomeSchema";
import { SpaceOutcomeSchema } from "~/outcome/schema/SpaceOutcomeSchema";
import { SpaceResetOutcomeSchema } from "~/outcome/schema/SpaceResetOutcomeSchema";
import { TimeOutcomeSchema } from "~/outcome/schema/TimeOutcomeSchema";

/** Explains a rejected item through its authored outcome variant, retaining exact field paths. */
export const readItemSchemaIssuesFn = (
	candidate: unknown,
	error: z.ZodError,
): readonly z.core.$ZodIssue[] =>
	error.issues.flatMap((issue) => {
		if (issue.code !== "invalid_union")
			return [
				issue,
			];
		let value: unknown = candidate;
		for (const segment of issue.path) {
			if (typeof value !== "object" || value === null)
				return [
					issue,
				];
			value = Reflect.get(value, segment);
		}
		if (typeof value !== "object" || value === null)
			return [
				issue,
			];
		// Admission already failed. Reuse its exact schemas to report only the
		// represented variant's fields, not requirements from unrelated branches.
		const schema = match(Reflect.get(value, "type"))
			.with("item", () =>
				ItemOutcomeSchema.options.find(
					(option) =>
						option.shape.subject.value === Reflect.get(value, "subject") &&
						option.shape.target.isOptional() ===
							(Reflect.get(value, "target") === undefined) &&
						option.shape.position.isOptional() ===
							(Reflect.get(value, "position") === undefined),
				),
			)
			.with("move", () => MoveOutcomeSchema)
			.with("replace", () => ReplaceOutcomeSchema)
			.with("stack", () => StackOutcomeSchema)
			.with("restore", () => RestoreOutcomeSchema)
			.with("remove", () => RemoveOutcomeSchema)
			.with("counter", () => CounterOutcomeSchema)
			.with("space", () => SpaceOutcomeSchema)
			.with("space-reset", () => SpaceResetOutcomeSchema)
			.with("time", () => TimeOutcomeSchema)
			.otherwise(() => undefined);
		const diagnosed = schema?.safeParse(value);
		if (diagnosed === undefined || diagnosed.success)
			return [
				issue,
			];
		return diagnosed.error.issues.map((detail) => ({
			...detail,
			path: [
				...issue.path,
				...detail.path,
			],
		}));
	});

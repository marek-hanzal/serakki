import { AtmosphereOutcomeSchema } from "~/outcome/schema/AtmosphereOutcomeSchema";
import { PlaylistOutcomeSchema } from "~/outcome/schema/PlaylistOutcomeSchema";
import { OrderOutcomeSchema } from "~/outcome/schema/OrderOutcomeSchema";
import { LockOutcomeSchema } from "~/outcome/schema/LockOutcomeSchema";
import { OutcomeConditionsSchema } from "~/outcome/schema/OutcomeConditionsSchema";
import { match, P } from "ts-pattern";
import type { z } from "zod";

import { ItemOutcomeSchema } from "~/outcome/schema/ItemOutcomeSchema";
import { ReplaceOutcomeSchema } from "~/outcome/schema/ReplaceOutcomeSchema";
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
		const schema = match(value)
			.with(
				{
					type: "item",
					subject: P.optional(P.select("subject")),
					target: P.optional(P.select("target")),
					position: P.optional(P.select("position")),
				},
				({ subject, target, position }) =>
					ItemOutcomeSchema.options.find(
						(option) =>
							option.shape.subject.value === subject &&
							option.shape.target.isOptional() === (target === undefined) &&
							option.shape.position.isOptional() === (position === undefined),
					),
			)
			.with(
				{
					type: "move",
				},
				() => MoveOutcomeSchema,
			)
			.with(
				{
					type: "replace",
				},
				() => ReplaceOutcomeSchema,
			)
			.with(
				{
					type: "remove",
				},
				() => RemoveOutcomeSchema,
			)
			.with(
				{
					type: "counter",
				},
				() => CounterOutcomeSchema,
			)
			.with(
				{
					type: "space",
				},
				() => SpaceOutcomeSchema,
			)
			.with(
				{
					type: "space-reset",
				},
				() => SpaceResetOutcomeSchema,
			)
			.with(
				{
					type: "time",
				},
				() => TimeOutcomeSchema,
			)
			.with(
				{
					type: "lock",
				},
				() => LockOutcomeSchema,
			)
			.with(
				{
					type: "order",
				},
				() => OrderOutcomeSchema,
			)
			.with(
				{
					type: "playlist",
				},
				() => PlaylistOutcomeSchema,
			)
			.with(
				{
					type: "atmosphere",
				},
				() => AtmosphereOutcomeSchema,
			)
			.otherwise(() => undefined);
		// Presence selects the authored variant even when a required gate value is invalid.
		const conditional = Object.hasOwn(value, "enable") || Object.hasOwn(value, "disable");
		const represented = conditional ? schema?.extend(OutcomeConditionsSchema.shape) : schema;
		const diagnosed = represented?.safeParse(value);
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

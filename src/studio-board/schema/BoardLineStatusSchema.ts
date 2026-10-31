import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import { TimeSchema } from "~/game-value/schema/TimeSchema";
import { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { LineRuleBlockerSchema } from "~/line-execution/schema/LineRuleBlockerSchema";
import { JobStatusEnumSchema } from "~/line-execution/schema/JobStatusEnumSchema";

const AdmissionBlockerSchema = z.union([
	LineRuleBlockerSchema,
	z.strictObject({
		type: z.enum([
			"owner-unavailable",
			"queue-full",
			"owner-busy",
			"pending-delivery",
			"expired-input",
			"enqueue-conditions",
			"invalid-runtime",
		]),
	}),
	z.strictObject({
		type: z.enum([
			"input-unavailable",
			"units-unavailable",
		]),
		inputIndex: NonNegativeIntegerSchema,
	}),
	z.strictObject({
		type: z.literal("missing-material"),
		inputIndex: NonNegativeIntegerSchema,
		missingQuantity: NonNegativeIntegerSchema,
	}),
]);
const AdmissionSchema = z.strictObject({
	allowed: z.boolean(),
	blockers: z.array(AdmissionBlockerSchema),
});

/** One pinned owner projection; accepted intent, new starts and committed Jobs remain distinct. */
export const BoardLineStatusSchema = z
	.strictObject({
		ownerItemId: IdSchema,
		itemUid: IdSchema,
		title: z.string(),
		location: BoardLocationSchema,
		defaultProductionUid: IdSchema.nullable(),
		queue: z
			.strictObject({
				used: NonNegativeIntegerSchema,
				capacity: NonNegativeIntegerSchema,
				available: z.boolean(),
			})
			.nullable(),
		jobs: z.array(
			z.strictObject({
				jobId: IdSchema,
				executionUid: IdSchema,
				lineTitle: z.string().nullable(),
				durationMs: TimeSchema,
				remainingMs: TimeSchema,
				status: JobStatusEnumSchema,
				canContinue: z.boolean(),
				blockers: z.array(
					z.union([
						LineRuleBlockerSchema,
						z.strictObject({
							type: z.literal("sleeping-owner"),
						}),
						z.strictObject({
							type: z.literal("expired-material"),
							itemId: IdSchema,
						}),
					]),
				),
				materials: z.strictObject({
					consumed: NonNegativeIntegerSchema,
					reserved: NonNegativeIntegerSchema,
				}),
			}),
		),
		requests: z.array(
			z.strictObject({
				requestId: IdSchema,
				executionUid: IdSchema,
				lineTitle: z.string().nullable(),
			}),
		),
		lines: z.array(
			z.strictObject({
				executionUid: IdSchema,
				title: z.string(),
				shown: z.boolean(),
				enabled: z.boolean(),
				runtimeMs: TimeSchema.nullable(),
				inputsReady: z.boolean(),
				inputs: z.array(
					z.strictObject({
						inputIndex: NonNegativeIntegerSchema,
						type: z.enum([
							"materials",
							"units",
						]),
						ready: z.boolean(),
						missingQuantity: NonNegativeIntegerSchema.optional(),
					}),
				),
				ruleBlockers: z.array(LineRuleBlockerSchema),
				enqueue: AdmissionSchema,
				start: AdmissionSchema,
				autofill: z.strictObject({
					complete: z.boolean(),
					selectedItemCount: NonNegativeIntegerSchema,
					missingQuantity: NonNegativeIntegerSchema,
				}),
			}),
		),
	})
	.meta({
		id: "BoardLineStatusSchema",
		description:
			"Compact live Line admission and Job continuation from one pinned Runtime; zero remaining time does not confirm completion.",
	});
export type BoardLineStatusSchema = typeof BoardLineStatusSchema;
export namespace BoardLineStatusSchema {
	export type Type = z.infer<BoardLineStatusSchema>;
}

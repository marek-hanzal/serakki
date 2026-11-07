import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import { TimeSchema } from "~/game-value/schema/TimeSchema";
import { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { ProductionLineRuleBlockerSchema } from "~/production/schema/ProductionLineRuleBlockerSchema";
import { JobStatusEnumSchema } from "~/production-job/schema/JobStatusEnumSchema";
import { CounterNumberSchema } from "~/counter/schema/CounterNumberSchema";

const AdmissionBlockerSchema = z.union([
	ProductionLineRuleBlockerSchema,
	z.strictObject({
		type: z.enum([
			"owner-unavailable",
			"owner-busy",
		]),
	}),
	z.strictObject({
		type: z.literal("input-unavailable"),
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

/** One pinned owner projection; new starts and committed Jobs remain distinct. */
export const BoardLineStatusSchema = z
	.strictObject({
		ownerItemId: IdSchema,
		itemUid: IdSchema,
		title: z.string(),
		location: BoardLocationSchema,
		defaultProductionUid: IdSchema.nullable(),
		jobs: z.array(
			z.strictObject({
				jobId: IdSchema,
				productionUid: IdSchema,
				lineTitle: z.string().nullable(),
				durationMs: TimeSchema,
				remainingMs: TimeSchema,
				status: JobStatusEnumSchema,
				canContinue: z.boolean(),
				blockers: z.array(ProductionLineRuleBlockerSchema),
			}),
		),
		lines: z.array(
			z.strictObject({
				productionUid: IdSchema,
				title: z.string(),
				shown: z.boolean(),
				enabled: z.boolean(),
				runtimeMs: TimeSchema,
				inputsReady: z.boolean(),
				inputs: z.array(
					z.discriminatedUnion("type", [
						z.strictObject({
							inputIndex: NonNegativeIntegerSchema,
							type: z.literal("materials"),
							ready: z.boolean(),
							availableQuantity: NonNegativeIntegerSchema,
							missingQuantity: NonNegativeIntegerSchema.optional(),
						}),
						z.strictObject({
							inputIndex: NonNegativeIntegerSchema,
							type: z.literal("counter"),
							ready: z.boolean(),
							counterUid: IdSchema,
							cost: CounterNumberSchema.positive(),
							available: z.number().finite().nonnegative(),
							payerItemId: IdSchema.optional(),
							payerItemUid: IdSchema.optional(),
						}),
					]),
				),
				ruleBlockers: z.array(ProductionLineRuleBlockerSchema),
				start: AdmissionSchema,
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

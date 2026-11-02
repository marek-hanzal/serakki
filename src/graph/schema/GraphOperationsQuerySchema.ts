import { z } from "zod";
import { GraphDiscoveryBoundsSchema } from "~/graph/schema/GraphDiscoveryBoundsSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { LineTriggerEnumSchema } from "~/item-definition/schema/LineTriggerEnumSchema";
import { LineUseCauseSchema } from "~/item-definition/schema/LineUseCauseSchema";
import { OutcomeEnumSchema } from "~/outcome/schema/OutcomeEnumSchema";
const NumericRangeSchema = z
	.object({
		gte: z.number().nonnegative().optional(),
		lte: z.number().nonnegative().optional(),
		gt: z.number().nonnegative().optional(),
		lt: z.number().nonnegative().optional(),
	})
	.strict()
	.superRefine((range, context) => {
		const lower = Math.max(range.gte ?? -Infinity, range.gt ?? -Infinity);
		const upper = Math.min(range.lte ?? Infinity, range.lt ?? Infinity);
		// biome-ignore-start lint/plugin/review-long-condition: An empty, inverted, or exclusively equal interval is the same invalid range state.
		if (
			Object.values(range).every((value) => value === undefined) ||
			lower > upper ||
			(lower === upper && (range.gt === lower || range.lt === upper))
		)
			context.addIssue({
				code: "custom",
				message: "Provide bounds defining a nonempty numeric range.",
			});
		// biome-ignore-end lint/plugin/review-long-condition: Numeric range admission ends here.
	})
	.meta({
		minProperties: 1,
		// Standard JSON Schema cannot compare sibling bound values. This annotation requires tool admission.
		"x-serakki-canonical-validation": [
			"nonempty-numeric-range",
		],
		description:
			"At least one bound; effective lower must be below effective upper, or equal with both inclusive. Canonical tool admission validates cross-bound ordering.",
	});

export const GraphOperationsQuerySchema = GraphDiscoveryBoundsSchema.extend({
	cursor: z.string().min(1).max(128).optional(),
	aggregate: z
		.discriminatedUnion("mode", [
			z
				.object({
					mode: z.literal("count"),
				})
				.strict(),
			z
				.object({
					mode: z.literal("group"),
					by: z.enum([
						"kind",
						"owner",
						"on",
						"first",
						"ownership",
						"lineTitle",
					]),
				})
				.strict(),
		])
		.optional()
		.describe(
			"Count the whole filtered operation scope, or group it by one property. limit bounds returned groups, never scanned operations. Missing properties form a not-applicable group.",
		),
	operationKinds: z
		.array(
			z.enum([
				"line",
				"interaction",
				"lifetime",
				"interval",
			]),
		)
		.max(4)
		.optional(),
	owner: IdSchema.optional(),

	participant: IdSchema.optional(),
	role: z
		.enum([
			"owner",
			"source",
			"target",
			"input",
			"output",
			"reference",
		])
		.optional()
		.describe(
			"Authored participant role. Output includes Move of an existing instance; it does not by itself mean item production.",
		),
	search: z
		.object({
			text: z.string().trim().min(1).max(500),
			scope: z
				.enum([
					"title",
					"owner",
					"participant",
					"all",
				])
				.default("all"),
		})
		.strict()
		.optional()
		.describe(
			"Canonical Studio fuzzy search over operation titles, owner titles, participant titles, or all three; results use relevance order.",
		),
	filter: z
		.object({
			hasOutcomes: z.boolean().optional(),
			on: z
				.enum([
					"apply",
					"receive",
				])
				.optional(),
			first: z
				.enum([
					"dragged",
					"target",
				])
				.optional(),
			interactionBranch: z
				.enum([
					"dragged",
					"target",
				])
				.optional(),
			outcomeType: OutcomeEnumSchema.optional().describe(
				"Presence of an authored Outcome object of this type in any set or roll, including disabled and zero-chance branches. Interaction replacement alone is not an Item outcome.",
			),
			ownership: z
				.enum([
					"source",
					"receiver",
				])
				.optional(),
			trigger: z
				.union([
					LineTriggerEnumSchema,
					z.literal("space-lifetime"),
				])
				.optional(),
			terminationCause: LineUseCauseSchema.optional(),
			default: z.boolean().optional(),
			showConditionUid: IdSchema.optional(),
			hideConditionUid: IdSchema.optional(),
			enableConditionUid: IdSchema.optional(),
			disableConditionUid: IdSchema.optional(),
			reactionConditionUid: IdSchema.optional(),
			runtimeSeconds: NumericRangeSchema.optional(),
			weight: NumericRangeSchema.optional(),
			durationSeconds: NumericRangeSchema.optional(),
			intervalSeconds: NumericRangeSchema.optional(),
		})
		.strict()
		.optional()
		.describe(
			"AND-combined summary filters. A property absent from an operation kind never matches, including false. gte/lte inclusive; gt/lt exclusive.",
		),
})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:graph-operations-input",
		title: "Graph operations",
		description:
			"Search and filter authored operations without a root node; compact, snapshot-bound continuation.",
	});
export type GraphOperationsQuerySchema = typeof GraphOperationsQuerySchema;
export namespace GraphOperationsQuerySchema {
	export type Type = z.infer<GraphOperationsQuerySchema>;
}

import { ItemLightingSchema } from "~/item-definition/schema/ItemLightingSchema";
import { ItemProgressEnumSchema } from "~/item-definition/schema/ItemProgressEnumSchema";
import { DescriptionSchema } from "~/game-value/schema/DescriptionSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";
import { MergeSchema } from "~/item-merge/schema/MergeSchema";
import { ArtworkSchema } from "./ArtworkSchema";
import { UnitsSchema } from "./UnitsSchema";

import { z } from "zod";
import { LifetimeSchema } from "~/item-schedule/schema/LifetimeSchema";
import { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";

import { LineSchema } from "~/production-line/schema/LineSchema";
import { ProductionSchema } from "~/production/schema/ProductionSchema";
import { PositiveIntegerSchema } from "~/game-value/schema/PositiveIntegerSchema";

/**
 * An Item's independent authored capabilities and reusable Line definitions.
 */
export const ItemSchema = z
	.object({
		/** Immutable identity used by every canonical item reference. */
		uid: IdSchema.describe("The immutable UID of this canonical game item."),
		/**
		 * Human-readable title of this item.
		 */
		title: TitleSchema.describe("The human-readable title of this item."),
		/**
		 * Optional human-readable explanation of this item's purpose.
		 */
		description: DescriptionSchema.optional().describe(
			"The optional human-readable explanation of this item's purpose.",
		),
		keywords: z
			.string()
			.trim()
			.min(1)
			.optional()
			.describe("Optional free-text search keywords and aliases for this item."),
		ui: z
			.enum([
				"direct",
				"simple",
				"default",
			])
			.default("simple")
			.describe(
				"Player interface: default shows item information and all visible manual lines; simple uses the same layout with only the visible effective Default manual line and no line-selection toggle; direct uses that single-line Detail for references, while a Board click only enqueues its effective Default manual line without a Detail fallback. A missing or hidden Default leaves single-line Detail with item information only. Engine production admission is independent of this setting.",
			),
		progress: ItemProgressEnumSchema.describe(
			"Required Board progress visibility: default shows progress; hidden hides it. Item Detail progress and timers are independent of this setting.",
		),
		music: IdSchema.optional().describe(
			"Music resource requested while this item detail is open; omission keeps the global playlist.",
		),
		/**
		 * Visual artwork definition used to render this item.
		 */
		artwork: ArtworkSchema.describe("The visual artwork definition used to render this item."),
		lighting: ItemLightingSchema.optional(),
		/**
		 * Optional finite unit supply initialized separately for each fresh item instance.
		 */
		units: UnitsSchema.optional().describe(
			"The optional supply of units, such as health, resource stock, or uses, in each item instance.",
		),
		/**
		 * Optional target-specific merges initiated when this item is dropped onto another item.
		 */
		merge: z
			.tuple(
				[
					MergeSchema,
				],
				MergeSchema,
			)
			.superRefine((merges, context) => {
				let hasSpace = false;
				for (const [index, merge] of merges.entries()) {
					if (merge.action !== "space") continue;
					if (hasSpace)
						context.addIssue({
							code: "custom",
							path: [
								index,
								"action",
							],
							message: "Only one Space interaction is allowed per item.",
						});
					hasSpace = true;
				}
			})
			.meta({
				contains: {
					type: "object",
					properties: {
						action: {
							const: "space",
						},
					},
					required: [
						"action",
					],
				},
				minContains: 0,
				maxContains: 1,
			})
			.optional()
			.describe(
				"Optional directional merges and at most one receiver-owned Space interaction.",
			),
		lifetime: LifetimeSchema.optional(),
		interval: IntervalSchema.optional(),
		production: z
			.object({
				maxQueueSize: PositiveIntegerSchema.default(1).describe(
					"Maximum accepted active and queued work for this Item.",
				),
				lines: z
					.array(ProductionSchema)
					.default([])
					.describe("Timed uses of this Item's Line definitions."),
			})
			.strict()
			.optional()
			.describe("Optional Production capability and its shared queue capacity."),
		/**
		 * Definitions shared by this Item's explicit consumers.
		 */
		lines: z
			.array(LineSchema)
			.default([])
			.describe("Standalone Line definitions; their callers own execution and timing."),
	})
	.strict()
	.superRefine((item, context) => {
		for (const consumer of [
			"interval",
			"lifetime",
			"units",
		] as const)
			for (const [index, { lineUid }] of (item[consumer]?.lines ?? []).entries()) {
				const line = item.lines.find(({ uid }) => uid === lineUid);
				if (!line?.input.some((input) => input.type === "materials")) continue;
				context.addIssue({
					code: "custom",
					path: [
						consumer,
						"lines",
						index,
						"lineUid",
					],
					message: `Line ${line.title} requires material delivery. Use it in Production; immediate reactions support Unit inputs only.`,
				});
			}
	})
	.meta({
		id: "ItemSchema",
		description:
			"An ordinary Item with standalone Lines, optional Production, Lifetime and Interval.",
	});

export type ItemSchema = typeof ItemSchema;

export namespace ItemSchema {
	export type Type = z.infer<ItemSchema>;
}

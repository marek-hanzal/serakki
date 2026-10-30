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
import { LineTriggerEnumSchema } from "~/production-line/schema/LineTriggerEnumSchema";
import { PositiveIntegerSchema } from "~/game-value/schema/PositiveIntegerSchema";
import { TerminalModeSchema } from "~/item-terminal/schema/TerminalModeSchema";

/**
 * An ordinary item with optional production, independent Lifetime and Interval timers, or one immediate action.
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
		terminationMode: TerminalModeSchema.optional().describe(
			"How existing work and blocked output are handled when lifetime or units end this item; omission uses loose-kill.",
		),
		/**
		 * Maximum accepted work count: one active job plus pending requests.
		 */
		maxQueueSize: PositiveIntegerSchema.default(1).describe(
			"The maximum number of accepted active and queued runs for this item; defaults to one.",
		),
		/**
		 * Zero or more product lines provided by this item.
		 */
		lines: z
			.array(LineSchema)
			.default([])
			.describe("Optional production lines; an item without lines is passive."),
	})
	.strict()
	.superRefine((item, context) => {
		item.lines.forEach((line, index) => {
			if (
				line.trigger === LineTriggerEnumSchema.enum["clock-interval"] &&
				item.interval === undefined
			)
				context.addIssue({
					code: "custom",
					path: [
						"lines",
						index,
						"trigger",
					],
					message: "An interval line requires Interval.",
				});
		});
	})
	.meta({
		id: "ItemSchema",
		if: {
			properties: {
				lines: {
					contains: {
						properties: {
							trigger: {
								const: LineTriggerEnumSchema.enum["clock-interval"],
							},
						},
						required: [
							"trigger",
						],
					},
				},
			},
			required: [
				"lines",
			],
		},
		then: {
			required: [
				"interval",
			],
		},
		description:
			"An ordinary item with optional production and independent Lifetime and Interval timers.",
	});

export type ItemSchema = typeof ItemSchema;

export namespace ItemSchema {
	export type Type = z.infer<ItemSchema>;
}

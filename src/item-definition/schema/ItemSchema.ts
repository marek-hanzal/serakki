import { ItemLightingSchema } from "~/item-definition/schema/ItemLightingSchema";
import { ItemProgressEnumSchema } from "~/item-definition/schema/ItemProgressEnumSchema";
import { DescriptionSchema } from "~/game-value/schema/DescriptionSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";
import { MergeSchema } from "~/item-merge/schema/MergeSchema";
import { ArtworkSchema } from "./ArtworkSchema";

import { z } from "zod";
import { LifetimeSchema } from "~/item-schedule/schema/LifetimeSchema";
import { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";

import { LineSchema } from "~/production-line/schema/LineSchema";
import { ProductionSchema } from "~/production/schema/ProductionSchema";
import { PositiveIntegerSchema } from "~/game-value/schema/PositiveIntegerSchema";
import { RuleSetSchema } from "~/ruleset/schema/RuleSetSchema";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { InfluenceSchema } from "~/influence/schema/InfluenceSchema";
import { CounterSchema } from "~/counter/schema/CounterSchema";
import { ReactionSchema } from "~/reaction/schema/ReactionSchema";
import { GroupNameSchema } from "~/item-definition/schema/GroupNameSchema";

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
		groups: z
			.array(GroupNameSchema)
			.refine(
				(groups) => new Set(groups).size === groups.length,
				"Item group memberships must be unique.",
			)
			.optional()
			.describe(
				"Zero or more case-sensitive group names shared by every runtime instance of this definition.",
			)
			.meta({
				"x-serakki-canonical-validation": [
					"unique-item-group-memberships",
				],
			}),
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
				"detail",
				"reaction",
				"simple-production",
				"production",
			])
			.describe(
				"Required authored presentation: detail shows Item information; reaction shows Reactions and their requirements; simple-production shows the visible effective Default Production; production shows all visible Productions. Presentation never selects gameplay capabilities or primary activation.",
			),
		trigger: z
			.enum([
				"open",
				"default-production",
			])
			.describe(
				"Required primary Board activation: open displays the authored Item UI; default-production attempts the canonical effective Default Production enqueue and opens that UI when no Default exists or admission is unavailable. Accepted queued work may wait for material and Autofill. References always open UI. Neither choice changes Reactions, timers or other gameplay.",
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
		counters: z
			.array(CounterSchema)
			.refine(
				(values) => new Set(values.map((counter) => counter.uid)).size === values.length,
				"Counter UIDs must be unique within this Item.",
			)
			.refine(
				(values) => new Set(values.map((counter) => counter.name)).size === values.length,
				"Counter technical names must be unique within this Item.",
			)
			.optional()
			.describe("This Item's named Counters; each runtime instance owns independent values.")
			.meta({
				"x-serakki-canonical-validation": [
					"unique-item-counter-uids",
					"unique-item-counter-names",
				],
			}),
		ruleSets: z
			.array(RuleSetSchema)
			.refine(
				(entries) => new Set(entries.map(({ uid }) => uid)).size === entries.length,
				"RuleSet UIDs must be unique within this Item.",
			)
			.default([])
			.describe("This Item's named AND groups of Rules.")
			.meta({
				"x-serakki-canonical-validation": [
					"unique-item-ruleset-uids",
				],
			}),
		conditions: z
			.array(ConditionSchema)
			.refine(
				(entries) => new Set(entries.map(({ uid }) => uid)).size === entries.length,
				"Condition UIDs must be unique within this Item.",
			)
			.default([])
			.describe("This Item's named OR combinations of its own RuleSets.")
			.meta({
				"x-serakki-canonical-validation": [
					"unique-item-condition-uids",
				],
			}),
		influences: z
			.array(InfluenceSchema)
			.refine(
				(entries) => new Set(entries.map(({ uid }) => uid)).size === entries.length,
				"Influence UIDs must be unique within this Item.",
			)
			.default([])
			.describe("This Item's changes gated by its own Conditions.")
			.meta({
				"x-serakki-canonical-validation": [
					"unique-item-influence-uids",
				],
			}),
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
				if (new Set(merges.map(({ uid }) => uid)).size !== merges.length)
					context.addIssue({
						code: "custom",
						message: "Merge UIDs must be unique within this Item.",
					});
				let hasSpace = false;
				for (const [index, merge] of merges.entries()) {
					if (merge.on !== "received") continue;
					if (hasSpace)
						context.addIssue({
							code: "custom",
							path: [
								index,
								"on",
							],
							message: "Only one receiver-owned Merge is allowed per Item.",
						});
					hasSpace = true;
				}
			})
			.meta({
				contains: {
					type: "object",
					properties: {
						on: {
							const: "received",
						},
					},
					required: [
						"on",
					],
				},
				minContains: 0,
				maxContains: 1,
			})
			.optional()
			.describe(
				"Ordered source-owned Merge selectors and at most one receiver-owned fallback, executing two weighted Line branches atomically.",
			),
		lifetime: LifetimeSchema.optional(),
		interval: IntervalSchema.optional(),
		reactions: z
			.array(ReactionSchema)
			.refine(
				(entries) => new Set(entries.map(({ uid }) => uid)).size === entries.length,
				"Reaction UIDs must be unique within this Item.",
			)
			.optional()
			.describe(
				"This Item's Condition-gated weighted Line reactions, waiting until success or no-op.",
			)
			.meta({
				"x-serakki-canonical-validation": [
					"unique-item-reaction-uids",
				],
			}),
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
		] as const)
			for (const [index, { lineUid }] of (item[consumer]?.lines ?? []).entries()) {
				const line = item.lines.find(({ uid }) => uid === lineUid);
				if (line === undefined || line.input.length === 0) continue;
				context.addIssue({
					code: "custom",
					path: [
						consumer,
						"lines",
						index,
						"lineUid",
					],
					message: `Line ${line.title} requires inputs. Interval and Lifetime require input-free Lines.`,
				});
			}
	})
	.meta({
		id: "ItemSchema",
		description:
			"An ordinary Item with standalone Lines, optional Production, Lifetime, Interval and Reactions.",
	});

export type ItemSchema = typeof ItemSchema;

export namespace ItemSchema {
	export type Type = z.infer<ItemSchema>;
}

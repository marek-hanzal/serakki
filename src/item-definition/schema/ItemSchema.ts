import { requiresLineSelectionFn } from "~/outcome/fn/requiresLineSelectionFn";
import { ItemLightingSchema } from "~/item-definition/schema/ItemLightingSchema";
import { ItemProgressEnumSchema } from "~/item-definition/schema/ItemProgressEnumSchema";
import { DescriptionSchema } from "~/game-value/schema/DescriptionSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";
import { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import { ArtworkSchema } from "./ArtworkSchema";

import { z } from "zod";
import { LifetimeSchema } from "~/item-schedule/schema/LifetimeSchema";
import { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";

import { LineSchema } from "~/production-line/schema/LineSchema";
import { ProductionSchema } from "~/production/schema/ProductionSchema";
import { PositiveIntegerSchema } from "~/game-value/schema/PositiveIntegerSchema";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";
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
			.optional()
			.describe("This Item's named Counters; each runtime instance owns independent values.")
			.meta({
				"x-serakki-canonical-validation": [
					"unique-item-counter-uids",
				],
			}),
		conditions: z
			.array(ConditionSchema)
			.refine(
				(entries) => new Set(entries.map(({ uid }) => uid)).size === entries.length,
				"Condition UIDs must be unique within this Item.",
			)
			.default([])
			.describe("This Item's named Conditions, each embedding its own AND groups.")
			.meta({
				"x-serakki-canonical-validation": [
					"unique-item-condition-uids",
					"unique-item-ruleset-uids",
				],
			}),
		interactions: z
			.tuple(
				[
					InteractionSchema,
				],
				InteractionSchema,
			)
			.refine(
				(entries) => new Set(entries.map(({ uid }) => uid)).size === entries.length,
				"Interaction UIDs must be unique within this Item.",
			)
			.optional()
			.describe(
				"Ordered Apply and Receive rules. First matching Apply on the source wins, then first matching Receive on the target. Apply Any shadows every Receive. A selected rejection never tries another rule or Swap.",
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
		const groups = new Set<string>();
		for (const [conditionIndex, condition] of item.conditions.entries())
			for (const [groupIndex, group] of condition.ruleSets.entries()) {
				if (groups.has(group.uid))
					context.addIssue({
						code: "custom",
						path: [
							"conditions",
							conditionIndex,
							"ruleSets",
							groupIndex,
							"uid",
						],
						message: "Rule group UIDs must be unique within this Item.",
					});
				groups.add(group.uid);
			}
		for (const [index, production] of (item.production?.lines ?? []).entries()) {
			const line = item.lines.find(({ uid }) => uid === production.lineUid);
			if (requiresLineSelectionFn(line?.outcome))
				context.addIssue({
					code: "custom",
					path: [
						"production",
						"lines",
						index,
						"lineUid",
					],
					message:
						"Lock requires a weighted Line pool. Production schedules a fixed Line and cannot use Lock.",
				});
		}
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
			"An ordinary Item with standalone Lines, Production, Lifetime, Interval and Reactions.",
	});

export type ItemSchema = typeof ItemSchema;

export namespace ItemSchema {
	export type Type = z.infer<ItemSchema>;
}

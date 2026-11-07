import { readConditionNodesFn } from "~/condition/fn/readConditionNodesFn";
import { z } from "zod";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";
import { SizeSchema } from "~/item-location/schema/SizeSchema";
import { SpaceLayoutSchema } from "./SpaceLayoutSchema";
import { SpaceMaskSchema } from "./SpaceMaskSchema";
import { PositionSchema } from "~/item-location/schema/PositionSchema";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { ReactionSchema } from "~/reaction/schema/ReactionSchema";
import { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import { isSpaceCellFn } from "~/space/fn/isSpaceCellFn";
import { readSpaceExecutionContextIssuesFn } from "~/space/fn/readSpaceExecutionContextIssuesFn";

/** A reusable authored board owns its dimensions and has no world-space identity. */
export const SpaceSchema = SpaceLayoutSchema.safeExtend({
	uid: IdSchema.describe("The immutable identity of this board definition."),
	title: TitleSchema,
	atmosphereUid: IdSchema.describe("The Atmosphere used whenever this Space is active."),
	...SizeSchema.shape,
	mask: SpaceMaskSchema.default([]),
	board: SpaceLayoutSchema.shape.board.unwrap(),
	origin: PositionSchema.optional().describe(
		"Exact execution origin; omission selects floor(width/2), floor(height/2). It occupies no cell.",
	),
	conditions: z.array(ConditionSchema).default([]),
	reactions: z.array(ReactionSchema).optional(),
	interval: z
		.array(IntervalSchema)
		.nonempty()
		.refine(
			(entries) => new Set(entries.map(({ uid }) => uid)).size === entries.length,
			"Interval UIDs must be unique within this owner.",
		)
		.optional(),
})
	.superRefine((space, context) => {
		const rejectFn = (path: PropertyKey[], message: string) =>
			context.addIssue({
				code: "custom",
				path,
				message,
			});
		for (const field of [
			"conditions",
			"reactions",
		] as const) {
			const seen = new Set<string>();
			for (const [index, entry] of (space[field] ?? []).entries()) {
				if (seen.has(entry.uid))
					rejectFn(
						[
							field,
							index,
							"uid",
						],
						`${field} UIDs must be unique within this Space.`,
					);
				seen.add(entry.uid);
			}
		}
		const groups = new Set<string>();
		for (const [conditionIndex, condition] of space.conditions.entries())
			for (const { node: group, path } of readConditionNodesFn(condition.root)) {
				if (group.type !== "group") continue;
				if (groups.has(group.uid))
					rejectFn(
						[
							"conditions",
							conditionIndex,
							...path,
							"uid",
						],
						"Rule group UIDs must be unique within this Space.",
					);
				groups.add(group.uid);
			}
		if (
			space.origin !== undefined ||
			space.interval !== undefined ||
			(space.reactions?.length ?? 0) > 0
		) {
			const position = space.origin ?? {
				x: Math.floor(space.width / 2),
				y: Math.floor(space.height / 2),
			};
			if (
				!isSpaceCellFn({
					geometry: space,
					position,
				})
			)
				rejectFn(
					[
						"origin",
					],
					"Space execution requires an enabled origin cell; set an explicit origin when the geometric center is disabled.",
				);
		}
		for (const { path, message } of readSpaceExecutionContextIssuesFn(space))
			rejectFn(path, message);
	})
	.meta({
		...SpaceLayoutSchema.meta(),
		id: "SpaceSchema",
		"x-serakki-canonical-validation": [
			"definition-board-bounds",
			"distinct-definition-cells",
			"distinct-in-bounds-mask-cells",
			"nonempty-enabled-board",
			"initial-items-on-enabled-cells",
			"unique-space-local-logic-uids",
			"space-supported-execution-context",
			"enabled-space-execution-origin",
			"project-unique-line-uids",
			"space-local-consumer-references",
		],
		description:
			"A named Space definition that owns its Board geometry, initial Board contents, local Conditions, Reactions and timers. Every exact instance executes independently with no Self Item. Active consumers require an enabled exact origin, defaulting to the geometric center. Canonical validation checks local references, supported operations and project-wide Line identities.",
	});

export type SpaceSchema = typeof SpaceSchema;
export namespace SpaceSchema {
	export type Type = z.infer<SpaceSchema>;
}

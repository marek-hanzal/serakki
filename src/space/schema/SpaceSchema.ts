import { readConditionNodesFn } from "~/condition/fn/readConditionNodesFn";
import { z } from "zod";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";
import { SizeSchema } from "~/item-location/schema/SizeSchema";
import { SpaceLayoutSchema } from "./SpaceLayoutSchema";
import { SpaceMaskSchema } from "./SpaceMaskSchema";
import { PositionSchema } from "~/item-location/schema/PositionSchema";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { isSpaceCellFn } from "~/space/fn/isSpaceCellFn";
import { readSpaceConditionIssuesFn } from "~/space/fn/readSpaceConditionIssuesFn";

/** A reusable authored board owns its dimensions and has no world-space identity. */
export const SpaceSchema = SpaceLayoutSchema.safeExtend({
	uid: IdSchema.describe("The immutable identity of this board definition."),
	title: TitleSchema,
	atmosphereUid: IdSchema.describe("The Atmosphere used whenever this Space is active."),
	...SizeSchema.shape,
	mask: SpaceMaskSchema.default([]),
	board: SpaceLayoutSchema.shape.board.unwrap(),
	origin: PositionSchema.optional().describe(
		"Optional reference cell; when present it must be enabled and occupies no cell.",
	),
	conditions: z.array(ConditionSchema).default([]),
})
	.superRefine((space, context) => {
		const rejectFn = (path: PropertyKey[], message: string) =>
			context.addIssue({
				code: "custom",
				path,
				message,
			});
		const seen = new Set<string>();
		for (const [index, condition] of space.conditions.entries()) {
			if (seen.has(condition.uid))
				rejectFn(
					[
						"conditions",
						index,
						"uid",
					],
					"conditions UIDs must be unique within this Space.",
				);
			seen.add(condition.uid);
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
		if (space.origin !== undefined) {
			if (
				!isSpaceCellFn({
					geometry: space,
					position: space.origin,
				})
			)
				rejectFn(
					[
						"origin",
					],
					"Space origin must be an enabled cell.",
				);
		}
		for (const { path, message } of readSpaceConditionIssuesFn(space)) rejectFn(path, message);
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
			"space-supported-condition-context",
			"enabled-space-origin",
		],
		description:
			"A named Space definition that owns its Board geometry, initial contents, Atmosphere, local Conditions and optional origin. It has no autonomous actions or Self Item. Canonical validation checks geometry, Condition identities and supported Rules.",
	});

export type SpaceSchema = typeof SpaceSchema;
export namespace SpaceSchema {
	export type Type = z.infer<SpaceSchema>;
}

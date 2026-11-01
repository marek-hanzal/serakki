import { z } from "zod";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";
import { SizeSchema } from "~/item-location/schema/SizeSchema";
import { SpaceLayoutSchema } from "./SpaceLayoutSchema";
import { SpaceMaskSchema } from "./SpaceMaskSchema";
import { PositionSchema } from "~/item-location/schema/PositionSchema";
import { LineSchema } from "~/production-line/schema/LineSchema";
import { RuleSetSchema } from "~/ruleset/schema/RuleSetSchema";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { ReactionSchema } from "~/reaction/schema/ReactionSchema";
import { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import { LifetimeSchema } from "~/item-schedule/schema/LifetimeSchema";
import { isSpaceCellFn } from "~/space/fn/isSpaceCellFn";
import { match, P } from "ts-pattern";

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
	ruleSets: z.array(RuleSetSchema).default([]),
	conditions: z.array(ConditionSchema).default([]),
	lines: z.array(LineSchema).default([]),
	reactions: z.array(ReactionSchema).optional(),
	interval: IntervalSchema.optional(),
	lifetime: LifetimeSchema.optional(),
})
	.superRefine((space, context) => {
		const rejectFn = (path: PropertyKey[], message: string) =>
			context.addIssue({
				code: "custom",
				path,
				message,
			});
		for (const field of [
			"ruleSets",
			"conditions",
			"lines",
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
		if (
			space.origin !== undefined ||
			space.interval !== undefined ||
			space.lifetime !== undefined ||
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
		for (const [setIndex, set] of space.ruleSets.entries())
			for (const [ruleIndex, rule] of set.rules.entries())
				if (
					match(rule)
						.with(
							{
								type: "in-stack",
							},
							{
								type: "counter",
								target: {
									type: "self",
								},
							},
							() => true,
						)
						.otherwise(() => false)
				)
					rejectFn(
						[
							"ruleSets",
							setIndex,
							"rules",
							ruleIndex,
						],
						"Space Conditions have no Self Item; in-stack and Self Counters are unavailable.",
					);
		for (const [lineIndex, line] of space.lines.entries()) {
			for (const [inputIndex, input] of line.input.entries())
				if (
					match(input)
						.with(
							{
								type: "counter",
								target: {
									type: "self",
								},
							},
							() => true,
						)
						.otherwise(() => false)
				)
					rejectFn(
						[
							"lines",
							lineIndex,
							"input",
							inputIndex,
							"target",
						],
						"Space inputs require a query Counter target; Space has no Self Item.",
					);
			for (const [setIndex, set] of (line.outcome ?? []).entries())
				for (const [rollIndex, roll] of set.roll.entries())
					for (const [outcomeIndex, outcome] of roll.outcome.entries()) {
						const unsupported = match(outcome)
							.with(
								{
									type: P.union("move", "remove", "replace", "stack", "restore"),
								},
								{
									type: "item",
									subject: "self",
								},
								{
									type: "item",
									destination: {
										type: "inventory",
									},
								},
								{
									type: "counter",
									target: {
										type: "self",
									},
								},
								{
									type: "space",
									space: {
										type: "inventory",
									},
								},
								() => true,
							)
							.otherwise(() => false);
						if (unsupported)
							rejectFn(
								[
									"lines",
									lineIndex,
									"outcome",
									setIndex,
									"roll",
									rollIndex,
									"outcome",
									outcomeIndex,
								],
								"This Outcome requires an Item subject or Inventory owner; a Space supplies neither.",
							);
					}
		}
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
			"A named Space owning its Board geometry, local Lines/logic and Reactions/Interval/Lifetime. Every exact instance executes independently with no Self Item. Active consumers require an enabled exact origin, defaulting to the geometric center. Canonical validation checks local references, supported operations and project-wide Line identities.",
	});

export type SpaceSchema = typeof SpaceSchema;
export namespace SpaceSchema {
	export type Type = z.infer<SpaceSchema>;
}

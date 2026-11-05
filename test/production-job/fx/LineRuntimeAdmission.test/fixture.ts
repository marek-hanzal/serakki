import { timeConditions } from "~test/condition/support/timeConditions";
import { Effect } from "effect";
import {
	createRootSource,
	createSimpleItem,
	createLine,
} from "~test/game-config-validation/support/gameValidationTestSource";
import { compileGameSourceFx } from "~/game-config-compiler/fx/compileGameSourceFx";
import { assertGameConfigValidFx } from "~/game-config-compiler/fx/assertGameConfigValidFx";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";

/** Compile the real start boundary before proving blocked work preserves accepted material. */
export const createLineRuntimeAdmissionConfigFx = Effect.fn("createLineRuntimeAdmissionConfigFx")(
	function* (mode: "disable" | "unsafe-duration" | "nonfinite-duration" = "disable") {
		const modifiesDuration = mode !== "disable";
		const owner = ItemSchema.parse({
			...timeConditions,
			...createSimpleItem("owner"),

			production: {
				maxQueueSize: 2,
				lines: [
					{
						uid: "line:bounded",
						line: {
							...createLine({
								uid: "line:bounded",
							}),
							input: [
								{
									type: "materials",
									mode: "consume",
									query: {
										distance: "far",
										selector: {
											type: "item",
											itemUid: "water",
										},
									},
									quantity: 1,
								},
							],
						},
						available: modifiesDuration ? undefined : "condition:unblocked",
						runtimeMs: 1000,
						default: false,
						ui: "default",
						influences: modifiesDuration
							? [
									{
										uid: "influence:bounded",
										title: "Conditional duration",
										conditionUid: "condition:blocked",
										modifier: {
											type: "duration-multiplier",
											multiplier:
												mode === "nonfinite-duration"
													? Number.MAX_VALUE
													: Number.MAX_SAFE_INTEGER,
										},
									},
								]
							: undefined,
					},
				],
			},
			conditions: [
				...timeConditions.conditions,
				{
					uid: "condition:unblocked",
					title: "No nearby blocker",
					root: {
						type: "group" as const,
						operator: "and" as const,
						uid: "ruleset:unblocked",
						title: "No nearby blocker",
						not: false,
						children: [
							{
								type: "range",
								max: 0,
								not: false,
								hint: "Remove the blocker.",
								query: {
									distance: "far",
									selector: {
										type: "item",
										itemUid: "modifier",
									},
								},
							},
						],
					},
				},
				{
					uid: "condition:blocked",
					title: "Blocker nearby",
					root: {
						type: "group" as const,
						operator: "and" as const,
						uid: "ruleset:blocked",
						title: "Blocker nearby",
						children: [
							{
								type: "range",
								min: 1,
								not: false,
								hint: "Remove the blocker.",
								query: {
									distance: "far",
									selector: {
										type: "item",
										itemUid: "modifier",
									},
								},
							},
						],
						not: false,
					},
				},
			],
		});
		const modifier = ItemSchema.parse({
			...timeConditions,
			...createSimpleItem("modifier"),

			lifetime: {
				durationMs: 200,
				lines: [
					{
						line: createLine({
							uid: "remove:modifier",
							outcome: {
								type: "roll-set",
								sets: [
									{
										type: "roll",
										weight: 1,
										roll: [
											{
												chance: 1,
												outcome: [
													{
														type: "remove",
													},
												],
											},
										],
									},
								],
							},
						}),
						weight: 1,
					},
				],
			},
		});
		const source = createRootSource({
			items: {
				owner,
				modifier,
				water: ItemSchema.parse(createSimpleItem("water")),
			},
			spaces: [
				{
					conditions: [],

					atmosphereUid: "atmosphere:default",
					mask: [],
					uid: "initial",
					title: "Initial",
					width: 3,
					height: 3,
					board: [
						{
							itemUid: owner.uid,
							x: 0,
							y: 0,
						},
					],
				},
			],
		});
		const compiled = yield* compileGameSourceFx(source);
		return yield* assertGameConfigValidFx(compiled);
	},
);

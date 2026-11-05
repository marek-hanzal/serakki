import { timeConditions } from "~test/condition/support/timeConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { Effect } from "effect";
import { expect } from "vitest";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { validateGameConfigFx } from "~/game-config-validation/fx/validateGameConfigFx";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { LineSchema } from "~/production-line/schema/LineSchema";
import { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import { assertRuntimeFx } from "~/game-runtime/fx/assertRuntimeFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";

const itemFn = (uid: string, fields: Partial<ItemSchema.Type>) =>
	ItemSchema.parse({
		ui: "simple-production",
		trigger: "open",
		...timeConditions,
		uid,
		progress: "default",
		title: uid,
		artwork: {
			scale: 0.8,
			materialUid: `art:${uid}`,
		},
		...fields,
	});

export const createConfigFn = (
	timer: Pick<ItemSchema.Type, "lifetime" | "interval">,
	sameDefinition = false,
) => {
	const replacement = itemFn(sameDefinition ? "old" : "new", {
		...timer,
		lines: [
			...(timer.lifetime === undefined
				? []
				: [
						LineSchema.parse({
							uid: "remove",
							title: "Remove",
							input: [],
							outcome: {
								type: "roll-set",
								sets: [
									{
										type: "roll",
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
					]),
			...(timer.interval === undefined
				? []
				: [
						LineSchema.parse({
							uid: "pulse",
							title: "Pulse",
							input: [],
						}),
					]),
		],
	});
	return GameConfigSchema.parse({
		materials: [
			"mover",
			"old",
			...(sameDefinition
				? []
				: [
						"new",
					]),
		].map((uid) => createTestMaterial(`art:${uid}`, `art:${uid}`)),
		atmospheres: [
			{
				lighting: {
					type: "off",
					maxBrightness: 0.9,
					shadowCapacity: 1,
				},
				uid: "atmosphere:default",
				title: "Default",
			},
		],
		cursors: {},
		resources: {
			hero: "hero",
		},
		meta: {
			id: "replacement-schedule",
			title: "Replacement schedule",
			board: {
				width: 2,
				height: 1,
			},
		},
		spaces: [
			{
				atmosphereUid: "atmosphere:default",
				uid: "initial",
				title: "Initial",
				width: 2,
				height: 1,
				board: [],
			},
			{
				uid: "room-7",
				title: "room-7",
				width: 2,
				height: 1,
				atmosphereUid: "atmosphere:default",
				board: [],
			},
		],
		start: {
			time: 720,
			currentSpaceUid: "initial",
			initialSpaceUids: [
				"initial",
			],
		},
		items: {
			mover: itemFn("mover", {
				interactions: [
					{
						uid: "interaction:26f92694327e9efd3d6b81cd",
						on: "apply" as const,
						selector: {
							type: "item",
							itemUid: "old",
						},
						dragged: [
							{
								line: {
									uid: "interaction-line:26f92694327e9efd3d6b81cd:dragged",
									title: "dragged Apply/Receive",
									input: [],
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
								},
								weight: 1,
							},
						],
						receiver: [
							{
								line: {
									uid: "interaction-line:26f92694327e9efd3d6b81cd:target",
									title: "target Apply/Receive",
									input: [],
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
																type: "replace",
																itemUid: replacement.uid,
															},
														],
													},
												],
											},
										],
									},
								},
								weight: 1,
							},
						],
					},
				],
				lines: [
					...[],
				],
				production: {
					maxQueueSize: 1,
					lines: [
						{
							uid: "move",
							line: LineSchema.parse({
								uid: "move",
								title: "Move",
								input: [],
								outcome: OutcomeTableSchema.parse({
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
															type: "move",
														},
													],
												},
											],
										},
									],
								}),
							}),
							runtimeMs: 100,
							default: false,
							ui: "default",
						},
					],
				},
			}),
			old: sameDefinition
				? replacement
				: itemFn("old", {
						lifetime: {
							durationMs: 10000,
							lines: [],
						},
						interval: {
							intervalMs: 10000,
							lines: [],
						},
					}),
			...(sameDefinition
				? {}
				: {
						new: replacement,
					}),
		},
	});
};

export const readCheckedFx = Effect.gen(function* () {
	const transition = yield* (yield* CommittedTransitionsFx).read;
	yield* assertRuntimeFx({
		runtime: transition.runtime,
	});
	const state = StateSchema.parse(
		JSON.parse(
			JSON.stringify(
				fromRuntimeFn({
					runtime: transition.runtime,
				}),
			),
		),
	);
	const restored = yield* fromStateFx({
		state,
	});
	expect(
		fromRuntimeFn({
			runtime: restored,
		}),
	).toEqual(state);
	return transition;
});

export const setupFx = Effect.gen(function* () {
	const config = yield* GameConfigFx;
	const diagnostics = yield* validateGameConfigFx({
		config: serializeGameConfigFn(config),
		provenance: {
			items: {},
		},
	});
	expect(diagnostics.filter((entry) => entry.severity === "error")).toEqual([]);
	yield* spawnItemFx({
		id: "mover",
		itemUid: "mover",
		location: {
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "initial",
			}),
			position: {
				x: 0,
				y: 0,
			},
		},
	});
	yield* spawnItemFx({
		id: "target",
		itemUid: "old",
		location: {
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "initial",
			}),
			position: {
				x: 1,
				y: 0,
			},
		},
	});
	return yield* readCheckedFx;
});
